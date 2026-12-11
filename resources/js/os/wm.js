// Віконний менеджер: створення вікон, перетягування, зміна розміру за будь-яким краєм чи кутом (як у Windows 95),
// системне меню (Перемістити / Розмір з клавіатури), фокус, згортання й розгортання з анімацією,
// модальні діалоги (завжди над іншими вікнами), призупинені вікна (SIGSTOP) і вивантаження у файл підкачки.
// Закриття вікна = завершення процесу: ресурси звільняє ядро (kernel.exit), тож нічого не «витікає».
import { kernel } from './kernel.js';
import { icon } from './icons.js';
import { h, contextMenu, closeMenu, onDoubleClick, doubleClickMs } from './ui.js';
import { EDGES, cascadePosition, edgeCursor, moveRect, resizeRect } from './lib/geometry.js';
import { createClickTracker } from './lib/input.js';
import { play } from './sound.js';

const MOBILE = 700;
const SWAPPED_FOOTPRINT = 64 * 1024; // таблиця сторінок вивантаженого вікна
const KEY_STEP = 8; // крок переміщення / зміни розміру стрілками в режимі системного меню
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Налаштування сеансу з типовим значенням (старі сеанси можуть не мати нових ключів). */
const pref = (key, fallback) => kernel.session?.settings?.[key] ?? fallback;
const animated = () => pref('window_animation', true) && !matchMedia('(prefers-reduced-motion: reduce)').matches;

export class WindowManager {
    constructor(layer, tasksEl) {
        this.layer = layer;
        this.tasks = tasksEl;
        this.windows = new Map();
        this.z = 10;
        this.cascade = 0;
        this.active = null;
        kernel.wm = this;
    }

    get mobile() { return this.layer.clientWidth < MOBILE; }

    open(o) {
        const proc = o.proc ?? kernel.spawn({
            appId: 'dialog', name: o.title, icon: o.icon, kind: 'dialog',
            parent: o.parent ?? this.active?.proc ?? kernel.system.shell,
        });
        const resizable = o.resizable !== false && !o.modal;
        const el = h('section', { class: 'win' + (o.modal ? ' win-modal' : ''), role: 'dialog', 'aria-label': o.title, tabindex: -1, dataset: { pid: proc.pid } });
        const title = h('span', { class: 'win-title' }, o.title);
        const controls = h('div', { class: 'win-controls' },
            o.modal ? null : h('button', { type: 'button', class: 'wc-min', 'aria-label': 'Згорнути', title: 'Згорнути', dataset: { act: 'min' } }, h('span')),
            resizable ? h('button', { type: 'button', class: 'wc-max', 'aria-label': 'Розгорнути', title: 'Розгорнути', dataset: { act: 'max' } }, h('span')) : null,
            h('button', { type: 'button', class: 'wc-close', 'aria-label': 'Закрити', title: 'Закрити', dataset: { act: 'close' } }, h('span')));
        const sysIcon = h('span', { class: 'win-icon', html: icon(o.icon, 16), title: 'Системне меню (подвійне клацання — закрити)' });
        const bar = h('header', { class: 'win-titlebar' }, sysIcon, title, controls);
        const body = h('div', { class: 'win-body' });
        if (o.content) body.append(o.content);
        el.append(bar, body);
        // Рамка вікна: чотири краї й чотири кути тягнуться окремо; у правому нижньому куті — «рубчик» як у рядку стану
        if (resizable) {
            el.append(...EDGES.map((edge) => h('div', { class: `win-edge win-edge-${edge}`, dataset: { edge }, 'aria-hidden': 'true' })),
                h('div', { class: 'win-resize', dataset: { edge: 'se' }, 'aria-hidden': 'true' }));
        }

        const w = {
            id: proc.pid, el, bar, body, proc, modal: !!o.modal, resizable, minimized: false, maximized: false,
            onClose: o.onClose, title: o.title, icon: o.icon, task: null, overlay: null, noSwap: Boolean(o.noSwap),
            swapped: null, lastFocus: performance.now(),
            setTitle: (t) => {
                w.title = t; title.textContent = t; el.setAttribute('aria-label', t); proc.title = t;
                if (w.task) { w.task.querySelector('.task-label').textContent = t; w.task.title = t; }
            },
            close: (force = false) => this.close(w, force),
            focus: () => this.focus(w),
            minimize: () => this.minimize(w),
        };
        proc.window = w;
        proc.title = o.title;
        const dataMemory = o.memory ?? (() => 0);
        // Оцінка пам’яті: базові 256 КБ + DOM-вузли вікна + дані програми; вивантажене вікно — лише таблиця сторінок
        proc.memory = () => (w.swapped ? SWAPPED_FOOTPRINT : 262144 + el.getElementsByTagName('*').length * 1536 + dataMemory());

        const L = this.layer.getBoundingClientRect();
        const width = Math.min(o.width ?? 560, L.width - 16);
        el.style.width = width + 'px';
        if (o.height !== 'auto') el.style.height = Math.min(o.height ?? 380, L.height - 16) + 'px';
        if (o.modal) {
            w.overlay = h('div', { class: 'modal-overlay' }, el);
            this.layer.append(w.overlay);
            const r = el.getBoundingClientRect();
            el.style.left = Math.max(8, (L.width - r.width) / 2) + 'px';
            el.style.top = Math.max(8, (L.height - r.height) / 3) + 'px';
        } else {
            this.layer.append(el);
            // Висоту беремо після вставлення: у вікон з height: 'auto' вона відома лише тепер
            const pos = cascadePosition(this.cascade++, width, el.offsetHeight, L, o.offsetX ?? 0);
            el.style.left = pos.left + 'px';
            el.style.top = pos.top + 'px';
            w.task = this.createTask(w);
            if (this.mobile) this.toggleMax(w, true, { quiet: true });
        }

        this.windows.set(w.id, w);
        this.bind(w, bar, controls, sysIcon);
        this.focus(w);
        kernel.emit('windows', { type: 'open', w });
        return w;
    }

    createTask(w) {
        const btn = h('button', { type: 'button', class: 'task', title: w.title },
            h('span', { class: 'task-icon', html: icon(w.icon, 16) }), h('span', { class: 'task-label' }, w.title));
        btn.addEventListener('click', () => {
            if (this.active === w && !w.minimized) this.minimize(w); else { this.restore(w); this.focus(w); }
        });
        // Права кнопка на кнопці панелі задач — системне меню вікна, як у Windows 95
        btn.addEventListener('contextmenu', (e) => { e.preventDefault(); this.systemMenu(w, e.clientX, e.clientY); });
        this.tasks.append(btn);
        return btn;
    }

    bind(w, bar, controls, sysIcon) {
        w.el.addEventListener('pointerdown', () => this.focus(w), true);
        controls.addEventListener('click', (e) => {
            const act = e.target.closest('button')?.dataset.act;
            if (act === 'min') this.minimize(w);
            if (act === 'max') this.toggleMax(w);
            if (act === 'close') this.close(w);
        });
        if (w.resizable) onDoubleClick(bar, (e) => { if (!e.target.closest('button, .win-icon')) this.toggleMax(w); });

        // Значок у заголовку: клацання — системне меню, подвійне клацання — закрити вікно
        const isDouble = createClickTracker(doubleClickMs);
        sysIcon.addEventListener('click', (e) => {
            e.stopPropagation();
            if (e.detail !== 0 && isDouble({ time: e.timeStamp, x: e.clientX, y: e.clientY })) {
                closeMenu();
                this.close(w);
                return;
            }
            const r = sysIcon.getBoundingClientRect();
            this.systemMenu(w, r.left, r.bottom + 2);
        });
        bar.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.systemMenu(w, e.clientX, e.clientY);
        });

        // Перетягування за заголовок (pointer events: миша, тачпад, сенсорний екран)
        bar.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 || e.target.closest('button, .win-icon') || w.maximized) return;
            this.drag(w, e, bar, 'move');
        });
        for (const handle of w.el.querySelectorAll('[data-edge]')) {
            handle.addEventListener('pointerdown', (e) => {
                if (e.button !== 0 || w.maximized) return;
                e.preventDefault();
                e.stopPropagation();
                this.drag(w, e, handle, handle.dataset.edge);
            });
        }
    }

    // ---------- геометрія ----------
    bounds() {
        return { width: this.layer.clientWidth, height: this.layer.clientHeight };
    }

    rect(w) {
        return { left: w.el.offsetLeft, top: w.el.offsetTop, width: w.el.offsetWidth, height: w.el.offsetHeight };
    }

    /** Застосування прямокутника: під час переміщення розмір не чіпаємо (вікна з height: auto лишаються такими). */
    apply(w, r, mode) {
        w.el.style.left = r.left + 'px';
        w.el.style.top = r.top + 'px';
        if (mode === 'move') return;
        w.el.style.width = r.width + 'px';
        w.el.style.height = r.height + 'px';
    }

    /** Контур вікна для режиму «без вмісту під час перетягування» (як у Windows 95 без Plus!). */
    outline(r) {
        const el = h('div', { class: 'win-outline', 'aria-hidden': 'true' });
        this.layer.append(el);
        this.place(el, r);
        return el;
    }

    place(el, r) {
        Object.assign(el.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    }

    /** Курсор на весь екран, поки триває перетягування (вказівник може випередити край вікна). */
    busyCursor(cursor) {
        const html = document.documentElement;
        html.classList.toggle('wm-busy', Boolean(cursor));
        if (cursor) html.style.setProperty('--wm-cursor', cursor); else html.style.removeProperty('--wm-cursor');
    }

    /**
     * Перетягування мишею: mode = 'move' або край ('n', 'se', …). Esc під час перетягування скасовує зміну.
     * Якщо вимкнено «Показувати вміст вікна під час перетягування», рухається лише контур, а вікно — після відпускання.
     */
    drag(w, e, target, mode) {
        const wmProc = kernel.system.wm;
        const bounds = this.bounds();
        const start = this.rect(w);
        const outline = pref('drag_full_windows', true) ? null : this.outline(start);
        const kind = mode === 'move' ? 'move' : 'size';
        let current = start;
        target.setPointerCapture(e.pointerId);
        w.el.classList.add(kind === 'move' ? 'dragging' : 'resizing');
        this.busyCursor(kind === 'move' ? 'default' : edgeCursor(mode));

        const move = kernel.track(wmProc, (ev) => {
            const dx = ev.clientX - e.clientX;
            const dy = ev.clientY - e.clientY;
            current = kind === 'move' ? moveRect(start, dx, dy, bounds) : resizeRect(start, mode, dx, dy, { bounds });
            if (outline) this.place(outline, current); else this.apply(w, current, kind);
        });
        const finish = (commit) => {
            target.removeEventListener('pointermove', move);
            target.removeEventListener('pointerup', up);
            target.removeEventListener('pointercancel', up);
            document.removeEventListener('keydown', key, true);
            if (target.hasPointerCapture?.(e.pointerId)) target.releasePointerCapture(e.pointerId);
            w.el.classList.remove('dragging', 'resizing');
            outline?.remove();
            this.busyCursor(null);
            this.apply(w, commit ? current : start, kind);
            if (commit && kind === 'size') kernel.emit('windows', { type: 'resize', w });
        };
        const up = () => finish(true);
        const key = (ev) => {
            if (ev.key !== 'Escape') return;
            ev.preventDefault();
            ev.stopPropagation();
            finish(false);
        };
        target.addEventListener('pointermove', move);
        target.addEventListener('pointerup', up);
        target.addEventListener('pointercancel', up);
        document.addEventListener('keydown', key, true);
    }

    // ---------- системне меню ----------
    systemMenu(w, x, y) {
        if (!this.windows.has(w.id)) return;
        this.focus(w);
        const normal = !w.maximized && !w.minimized;
        contextMenu(x, y, [
            { label: 'Відновити', disabled: !(w.maximized || w.minimized), action: () => (w.minimized ? (this.restore(w), this.focus(w)) : this.toggleMax(w, false)) },
            { label: 'Перемістити', disabled: !normal, hint: 'Стрілки — перемістити, Enter — готово, Esc — скасувати', action: () => this.keyboardMode(w, 'move') },
            { label: 'Розмір', disabled: !normal || !w.resizable, hint: 'Стрілка обирає край, далі стрілки змінюють розмір; Enter — готово, Esc — скасувати', action: () => this.keyboardMode(w, 'size') },
            { label: 'Згорнути', disabled: w.modal || w.minimized, action: () => this.minimize(w) },
            { label: 'Розгорнути', disabled: !w.resizable || w.maximized, action: () => { this.restore(w); this.toggleMax(w, true); } },
            '-',
            { label: 'Закрити', bold: true, action: () => this.close(w) },
        ]);
    }

    /**
     * «Перемістити» / «Розмір» із системного меню: керування стрілками, як у Windows 95.
     * Для розміру перша стрілка обирає край (друга, перпендикулярна, додає ще один — виходить кут).
     */
    keyboardMode(w, mode) {
        if (w.maximized || w.minimized || !this.windows.has(w.id)) return;
        const bounds = this.bounds();
        const start = this.rect(w);
        const outline = pref('drag_full_windows', true) ? null : this.outline(start);
        const kind = mode === 'move' ? 'move' : 'size';
        let current = start;
        let vertical = '';
        let horizontal = '';
        w.el.classList.add(kind === 'move' ? 'dragging' : 'resizing');
        this.busyCursor(kind === 'move' ? 'move' : 'default');

        const show = () => { if (outline) this.place(outline, current); else this.apply(w, current, kind); };
        const finish = (commit) => {
            document.removeEventListener('keydown', key, true);
            document.removeEventListener('pointerdown', click, true);
            w.el.classList.remove('dragging', 'resizing');
            outline?.remove();
            this.busyCursor(null);
            this.apply(w, commit ? current : start, kind);
            if (commit && kind === 'size') kernel.emit('windows', { type: 'resize', w });
        };
        const key = kernel.track(kernel.system.wm, (e) => {
            const dir = ARROWS[e.key];
            if (!dir && e.key !== 'Enter' && e.key !== 'Escape') return;
            e.preventDefault();
            e.stopPropagation();
            if (e.key === 'Enter') return finish(true);
            if (e.key === 'Escape') return finish(false);
            const [dx, dy] = dir.map((v) => v * KEY_STEP);
            if (kind === 'move') {
                current = moveRect(current, dx, dy, bounds);
            } else if (dx && !horizontal) {
                horizontal = dx < 0 ? 'w' : 'e';
            } else if (dy && !vertical) {
                vertical = dy < 0 ? 'n' : 's';
            } else {
                current = resizeRect(current, vertical + horizontal, dx, dy, { bounds });
            }
            if (kind === 'size' && (vertical || horizontal)) this.busyCursor(edgeCursor(vertical + horizontal));
            show();
        });
        // Клацання мишею завершує режим, як у Windows 95
        const click = (e) => {
            e.preventDefault();
            e.stopPropagation();
            finish(true);
        };
        document.addEventListener('keydown', key, true);
        document.addEventListener('pointerdown', click, true);
    }

    // ---------- анімація ----------
    /** Анімація заголовка, що «летить» між вікном і кнопкою панелі задач (Ефекти → Анімація вікон). */
    zoom(from, to) {
        if (!animated() || !from?.width || !to?.width) return;
        const box = h('div', { class: 'win-zoom', 'aria-hidden': 'true' });
        document.body.append(box);
        const frame = (r) => ({ left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
        const anim = box.animate([frame(from), frame(to)], { duration: 200, easing: 'ease-in' });
        anim.onfinish = () => box.remove();
        anim.oncancel = () => box.remove();
    }

    raise(w) {
        const z = ++this.z;
        (w.overlay ?? w.el).style.zIndex = z;
        if (w.overlay) w.el.style.zIndex = z;
    }

    /** Фокус. Поки відкритий модальний діалог, він лишається над усіма вікнами й отримує фокус. */
    focus(w) {
        if (!this.windows.has(w.id)) return;
        w.lastFocus = performance.now();
        if (this.active === w) return;
        const modals = [...this.windows.values()].filter((x) => x.modal);
        let target = w;
        this.raise(w);
        if (!w.modal && modals.length) {
            for (const m of modals) this.raise(m);
            target = modals.at(-1);
            target.el.classList.remove('attention');
            void target.el.offsetWidth;
            target.el.classList.add('attention');
        }
        if (this.active && this.active !== target) {
            this.active.el.classList.remove('active');
            this.active.task?.classList.remove('active');
        }
        this.active = target;
        target.el.classList.add('active');
        target.task?.classList.add('active');
        kernel.emit('windows', { type: 'focus', w: target });
    }

    minimize(w) {
        if (w.modal || w.minimized) return;
        const from = w.bar.getBoundingClientRect();
        w.minimized = true;
        w.el.classList.add('minimized');
        w.task?.classList.remove('active');
        this.zoom(from, w.task?.getBoundingClientRect());
        play('minimize');
        if (this.active === w) {
            w.el.classList.remove('active');
            this.active = null;
            const next = this.topmost();
            if (next) this.focus(next);
        }
        kernel.emit('windows', { type: 'minimize', w });
    }

    restore(w) {
        const wasMinimized = w.minimized;
        w.minimized = false;
        w.el.classList.remove('minimized');
        if (w.swapped) this.swapIn(w);
        if (wasMinimized) {
            this.zoom(w.task?.getBoundingClientRect(), w.bar.getBoundingClientRect());
            play('restore');
        }
    }

    toggleMax(w, force, { quiet = false } = {}) {
        const max = force ?? !w.maximized;
        if (max === w.maximized) return;
        const from = w.el.getBoundingClientRect();
        w.maximized = max;
        w.el.classList.toggle('maximized', max);
        const button = w.el.querySelector('.wc-max');
        button?.setAttribute('aria-label', max ? 'Відновити' : 'Розгорнути');
        button?.setAttribute('title', max ? 'Відновити' : 'Розгорнути');
        if (quiet) return;
        this.zoom(from, w.el.getBoundingClientRect());
        play(max ? 'maximize' : 'restore');
        kernel.emit('windows', { type: 'resize', w });
    }

    topmost() {
        return [...this.windows.values()]
            .filter((x) => !x.minimized)
            .sort((a, b) => Number((b.overlay ?? b.el).style.zIndex) - Number((a.overlay ?? a.el).style.zIndex))[0] ?? null;
    }

    /** Закриття кнопкою або SIGTERM: програма може відмовитись (onClose → false), далі процес завершує ядро. */
    async close(w, force = false) {
        if (!this.windows.has(w.id)) return true;
        if (w.proc.stopped) kernel.resume(w.proc);
        if (!force && w.onClose) {
            // Програма може запитати «Зберегти зміни?» — показуємо її вікно (важливо для SIGTERM з Диспетчера)
            this.restore(w);
            this.focus(w);
            const ok = await w.onClose();
            if (ok === false) return false;
        }
        if (!kernel.exit(w.proc.pid)) this.destroy(w);
        return true;
    }

    /** Знищення вікна без питань — викликає ядро під час завершення процесу. */
    destroy(w) {
        if (!this.windows.has(w.id)) return;
        this.windows.delete(w.id);
        (w.overlay ?? w.el).remove();
        w.task?.remove();
        if (this.active === w) {
            this.active = null;
            const next = this.topmost();
            if (next) this.focus(next);
        }
        kernel.emit('windows', { type: 'close', w });
    }

    setSuspended(w, on) {
        w.el.classList.toggle('suspended', on);
        w.body.inert = on;
        w.task?.classList.toggle('suspended', on);
    }

    /** Вивантаження у «файл підкачки»: вміст вікна виймається з дерева документа. Повертає звільнені байти. */
    swapOut(w) {
        // Пісочницю (iframe) не можна вийняти з документа: браузер перезавантажив би програму й утратив її стан
        if (w.swapped || !w.minimized || w.modal || w.noSwap) return 0;
        const before = w.proc.memory();
        const pages = document.createDocumentFragment();
        pages.append(...w.body.childNodes);
        w.swapped = pages;
        w.proc.swapped = before - SWAPPED_FOOTPRINT;
        w.task?.classList.add('swapped');
        return Math.max(0, before - w.proc.memory());
    }

    swapIn(w) {
        if (!w.swapped) return;
        const t0 = performance.now();
        w.body.replaceChildren(w.swapped);
        w.swapped = null;
        const bytes = w.proc.swapped;
        w.proc.swapped = 0;
        w.task?.classList.remove('swapped');
        kernel.pageIn(w.proc, bytes, performance.now() - t0);
    }

    byApp(appId) {
        return [...this.windows.values()].find((w) => w.proc.appId === appId) ?? null;
    }
}
