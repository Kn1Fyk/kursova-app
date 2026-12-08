// Значки робочого столу, як у Windows 95: стоять у клітинках сітки й перетягуються мишею — по одному
// чи групою (Ctrl+клацання, рамка виділення). Відпущений значок стає в найближчу вільну клітинку;
// кинутий на «Кошик» ярлик видаляється, на «Документи» чи «Спільні» — переміщується в цю папку.
// Розташування зберігається в налаштуваннях (desktop_icons), розрахунки сітки — у lib/desklayout.js.
import { kernel } from './kernel.js';
import { TRASH } from './fs.js';
import { icon } from './icons.js';
import { h, contextMenu, confirmBox, errorBox, onDoubleClick } from './ui.js';
import { arrange, cellAt, gridSize, layoutToSave, moveIcons, neighbour, sequentialLayout } from './lib/desklayout.js';

const DRAG_THRESHOLD = 4; // px: менший зсув миші — ще клацання, а не перетягування
const SYSTEM_FOLDERS = ['pc', 'docs', 'shared', 'trash'];
const ARROWS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

export class DesktopIcons {
    /**
     * @param {import('./shell.js').Shell} shell
     * @param {HTMLElement} container .desk-icons — сітка значків усередині .desk
     */
    constructor(shell, container) {
        this.shell = shell;
        this.container = container;
        this.desk = container.parentElement;
        this.items = new Map(); // id → { shortcut, el }
        this.cells = new Map(); // id → [стовпчик, рядок]; порожня, коли значки йдуть потоком (вузький екран)
        this.selected = new Set();
        this.swallowClick = false;

        this.desk.addEventListener('pointerdown', (e) => this.pointerDown(e));
        this.desk.addEventListener('contextmenu', (e) => this.menu(e));
        this.container.addEventListener('keydown', (e) => this.keyDown(e));
        // Після перетягування браузер ще надсилає click — він не має відкривати значок чи рахуватися в подвійне клацання
        this.container.addEventListener('click', (e) => {
            if (!this.swallowClick) return;
            this.swallowClick = false;
            e.stopPropagation();
            e.preventDefault();
        }, true);
        // Розмір області значків змінюють вікно браузера, тема (док у «Мінімалізмі»), автоприховування панелі задач
        let frame = 0;
        new ResizeObserver(() => { frame ||= requestAnimationFrame(() => { frame = 0; this.layout(); }); }).observe(container);
    }

    // ---------- значки й сітка ----------
    render(shortcuts) {
        this.items = new Map(shortcuts.map((s) => [s.id, { shortcut: s, el: this.iconElement(s) }]));
        this.container.replaceChildren(...[...this.items.values()].map((item) => item.el));
        this.select([...this.selected].filter((id) => this.items.has(id)));
        this.layout();
    }

    iconElement(s) {
        const el = h('button', { type: 'button', class: 'desk-icon' + (s.link ? ' is-link' : ''), role: 'listitem', dataset: { id: s.id } },
            h('span', { class: 'desk-icon-img', html: icon(s.icon, 48) }), h('span', { class: 'desk-icon-label' }, s.label));
        el.addEventListener('click', (e) => {
            if (e.detail === 0) this.select([s.id]); // Пробіл на значку
            if (matchMedia('(pointer: coarse)').matches) s.run(); // на сенсорному екрані відкривається одним дотиком
        });
        onDoubleClick(el, () => { if (!matchMedia('(pointer: coarse)').matches) s.run(); }, `desk:${s.id}`);
        return el;
    }

    /** На вузькому екрані значки йдуть потоком (CSS), сітки й перетягування немає. */
    compact() {
        return matchMedia('(max-width: 700px)').matches;
    }

    grid() {
        const style = getComputedStyle(this.container);
        return gridSize({
            width: this.container.clientWidth,
            height: this.container.clientHeight,
            track: [parseFloat(style.gridAutoColumns), parseFloat(style.gridAutoRows)],
            gap: [parseFloat(style.columnGap) || 0, parseFloat(style.rowGap) || 0],
        });
    }

    /** Ставить значки в клітинки зі збереженого розташування (решту — по порядку у вільні клітинки). */
    layout() {
        if (!this.container.clientHeight) return; // ще не показано
        if (this.compact()) {
            this.cells = new Map();
            for (const { el } of this.items.values()) el.style.gridArea = '';
            return;
        }
        this.cells = arrange([...this.items.keys()], kernel.session.settings?.desktop_icons ?? null, this.grid());
        for (const [id, [col, row]] of this.cells) this.items.get(id).el.style.gridArea = `${row + 1} / ${col + 1}`;
    }

    /** layout: { id: [стовпчик, рядок] } або null — «Типове розташування». */
    save(layout) {
        this.shell.saveSettings({ desktop_icons: layout }).catch((e) => errorBox('Робочий стіл', e));
    }

    arrangeBy(order) {
        const byName = (a, b) => a.label.localeCompare(b.label, 'uk');
        const rank = (s) => (s.link ? 2 : SYSTEM_FOLDERS.includes(s.id) ? 0 : 1);
        const list = [...this.items.values()].map((item) => item.shortcut)
            .sort(order === 'name' ? byName : (a, b) => rank(a) - rank(b) || byName(a, b));
        this.save(layoutToSave(sequentialLayout(list.map((s) => s.id), this.grid()), kernel.session.settings?.desktop_icons));
    }

    // ---------- виділення ----------
    select(ids) {
        this.selected = new Set(ids);
        for (const [id, { el }] of this.items) el.classList.toggle('selected', this.selected.has(id));
    }

    /** Значки, до яких застосовується дія над значком id: усе виділення, якщо id у ньому, інакше лише він. */
    selection(id) {
        return this.selected.has(id) ? [id, ...[...this.selected].filter((x) => x !== id)] : [id];
    }

    pointerDown(e) {
        if (e.button !== 0 || !(e.target === this.desk || this.container.contains(e.target))) return; // вікна — не наша справа
        const el = e.target.closest('.desk-icon');
        const draggable = e.pointerType !== 'touch' && !this.compact();
        if (!el) {
            if (!e.ctrlKey) this.select([]);
            if (draggable) this.lasso(e);
            return;
        }
        const id = el.dataset.id;
        if (e.ctrlKey) {
            this.select(this.selected.has(id) ? [...this.selected].filter((x) => x !== id) : [...this.selected, id]);
            return;
        }
        const wasSelected = this.selected.has(id);
        if (!wasSelected) this.select([id]);
        if (draggable) this.press(e, id, wasSelected);
    }

    /** Відстеження миші після натискання: move — під час руху, end(event, cancelled) — відпускання чи Esc. */
    follow(onMove, end) {
        const move = (ev) => {
            // Кнопку відпустили за межами вікна браузера — pointerup сюди не дійшов
            if (ev.pointerType === 'mouse' && !(ev.buttons & 1)) return cancel(ev);
            onMove(ev);
        };
        const stop = () => {
            document.removeEventListener('pointermove', move);
            document.removeEventListener('pointerup', up);
            document.removeEventListener('pointercancel', cancel);
            document.removeEventListener('keydown', key, true);
        };
        const up = (ev) => { stop(); end(ev, false); };
        const cancel = (ev) => { stop(); end(ev, true); };
        const key = (ev) => {
            if (ev.key !== 'Escape') return;
            ev.stopPropagation();
            cancel(ev);
        };
        document.addEventListener('pointermove', move);
        document.addEventListener('pointerup', up);
        document.addEventListener('pointercancel', cancel);
        document.addEventListener('keydown', key, true);
    }

    /** Рамка виділення: тягнемо по порожньому місцю — виділяються значки, яких вона торкається. */
    lasso(e) {
        const start = { x: e.clientX, y: e.clientY };
        const origin = this.desk.getBoundingClientRect();
        const before = e.ctrlKey ? [...this.selected] : [];
        const rects = [...this.items].map(([id, { el }]) => [id, el.getBoundingClientRect()]);
        let box = null;
        this.follow((ev) => {
            if (!box && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < DRAG_THRESHOLD) return;
            box ??= this.desk.appendChild(h('div', { class: 'desk-lasso', 'aria-hidden': 'true' }));
            const left = Math.min(start.x, ev.clientX);
            const top = Math.min(start.y, ev.clientY);
            const right = Math.max(start.x, ev.clientX);
            const bottom = Math.max(start.y, ev.clientY);
            Object.assign(box.style, { left: `${left - origin.left}px`, top: `${top - origin.top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
            const hit = rects.filter(([, r]) => r.left < right && r.right > left && r.top < bottom && r.bottom > top).map(([id]) => id);
            this.select([...before, ...hit]);
        }, () => box?.remove());
    }

    // ---------- перетягування ----------
    press(e, id, wasSelected) {
        const start = { x: e.clientX, y: e.clientY };
        let drag = null;
        this.follow((ev) => {
            if (!drag && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < DRAG_THRESHOLD) return;
            drag ??= this.beginDrag(id, start);
            this.dragTo(drag, ev);
        }, (ev, cancelled) => {
            if (!drag) {
                // Клацання по значку з групи виділення лишає виділеним лише його
                if (wasSelected && !cancelled) this.select([id]);
                return;
            }
            this.endDrag(drag);
            this.swallowClick = true;
            setTimeout(() => { this.swallowClick = false; }); // click приходить одразу після pointerup — або не приходить зовсім
            if (!cancelled) this.drop(drag, ev);
        });
    }

    /** Напівпрозорі копії значків, що їдуть за вказівником (оригінали стоять на місці до відпускання). */
    beginDrag(id, start) {
        const ids = this.selection(id).filter((other) => this.items.has(other));
        const ghosts = ids.map((other) => {
            const source = this.items.get(other).el;
            const r = source.getBoundingClientRect();
            const ghost = source.cloneNode(true);
            ghost.classList.add('desk-ghost');
            ghost.removeAttribute('data-id');
            ghost.setAttribute('aria-hidden', 'true');
            Object.assign(ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, gridArea: '' });
            this.shell.root.append(ghost); // усередині .os-root діють розмір значків і тема
            return ghost;
        });
        return { ids, ghosts, start, target: null };
    }

    dragTo(drag, ev) {
        const dx = ev.clientX - drag.start.x;
        const dy = ev.clientY - drag.start.y;
        for (const ghost of drag.ghosts) ghost.style.transform = `translate(${dx}px, ${dy}px)`;
        const target = this.dropTarget(ev.clientX, ev.clientY, drag.ids);
        if (target.el !== drag.target?.el) {
            drag.target?.el?.classList.remove('drop-target');
            target.el?.classList.add('drop-target');
        }
        document.documentElement.classList.toggle('icon-no-drop', target.kind === 'none'); // курсор «не можна» і над вікнами
        drag.target = target;
    }

    /**
     * Куди впаде значок: trash — «Кошик», folder — «Документи»/«Спільні» (лише для ярликів),
     * desk — вільне місце робочого столу, none — вікно чи панель задач (перетягування скасовується).
     */
    dropTarget(x, y, ids) {
        const under = document.elementFromPoint(x, y);
        if (!under || !(under === this.desk || this.container.contains(under))) return { kind: 'none' };
        const el = under.closest('.desk-icon');
        const id = el?.dataset.id;
        if (!id || ids.includes(id)) return { kind: 'desk' };
        if (id === 'trash') return { kind: 'trash', el };
        const hasLinks = ids.some((other) => this.items.get(other)?.shortcut.link);
        if ((id === 'docs' || id === 'shared') && hasLinks) return { kind: 'folder', el, dir: id === 'docs' ? this.shell.disk.docs : this.shell.disk.shared };
        return { kind: 'desk' };
    }

    endDrag(drag) {
        drag.ghosts.forEach((ghost) => ghost.remove());
        drag.target?.el?.classList.remove('drop-target');
        document.documentElement.classList.remove('icon-no-drop');
    }

    drop(drag, ev) {
        const { kind, dir } = drag.target ?? { kind: 'none' };
        if (kind === 'trash') return this.remove(drag.ids);
        if (kind === 'folder') return this.moveTo(drag.ids, dir);
        if (kind !== 'desk' || !this.cells.size) return;
        // Значок, за який тягнули, лягає в клітинку, найближчу до того місця, де його відпустили
        const grid = this.grid();
        const [col, row] = this.cells.get(drag.ids[0]);
        const [toCol, toRow] = cellAt(col * grid.pitchX + ev.clientX - drag.start.x, row * grid.pitchY + ev.clientY - drag.start.y, grid);
        if (toCol === col && toRow === row) return;
        const cells = moveIcons(this.cells, drag.ids, [toCol - col, toRow - row], grid);
        this.save(layoutToSave(cells, kernel.session.settings?.desktop_icons));
    }

    // ---------- дії ----------
    /** Видалення в Кошик: лише ярлики; системні значки («Мій комп’ютер», «Кошик»…) видалити не можна. */
    async remove(ids) {
        const links = ids.map((id) => this.items.get(id)?.shortcut).filter((s) => s?.link);
        if (!links.length) {
            const label = this.items.get(ids[0])?.shortcut.label;
            return errorBox('Робочий стіл', {
                code: 'EPERM',
                message: ids.length === 1 ? `«${label}» — системний значок Vikno OS, його не можна видалити.` : 'Системні значки Vikno OS не можна видалити.',
            });
        }
        // Без права видалення не питаємо: сервер сам відмовить і запише fs.denied у журнал (як у Провіднику)
        if (kernel.can('files.delete')) {
            const ok = await confirmBox('Видалення ярлика', links.length === 1
                ? `Перемістити ярлик «${links[0].label}» у Кошик?\nВидаляється лише ярлик — програма лишається встановленою.`
                : `Перемістити ярлики (${links.length}) у Кошик?`, 'warning');
            if (!ok) return;
        }
        try {
            for (const s of links) await this.shell.disk.remove(s.node);
        } catch (e) {
            errorBox('Робочий стіл', e);
        }
    }

    async moveTo(ids, dir) {
        try {
            for (const id of ids) {
                const s = this.items.get(id)?.shortcut;
                if (s?.link) await this.shell.disk.move(s.node, dir);
            }
        } catch (e) {
            errorBox('Робочий стіл', e);
        }
    }

    async emptyTrash() {
        const disk = this.shell.disk;
        const count = disk.children(TRASH).length;
        if (!count || !(await confirmBox('Кошик', `Видалити всі об’єкти (${count}) назавжди?`, 'warning'))) return;
        try {
            await disk.emptyTrash();
        } catch (e) {
            errorBox('Кошик', e);
        }
    }

    refresh() {
        this.shell.disk.load().then(() => this.shell.renderIcons(), (e) => errorBox('Диск C:', e));
    }

    // ---------- меню й клавіатура ----------
    menu(e) {
        if (!(e.target === this.desk || this.container.contains(e.target))) return;
        e.preventDefault();
        const el = e.target.closest('.desk-icon');
        if (!el) {
            this.select([]);
            return this.deskMenu(e.clientX, e.clientY);
        }
        if (!this.selected.has(el.dataset.id)) this.select([el.dataset.id]);
        // Меню з клавіатури (Shift+F10) приходить із координатами 0,0 — тоді біля самого значка
        const r = el.getBoundingClientRect();
        const fromKeyboard = e.button !== 2 && !e.clientX && !e.clientY;
        this.iconMenu(el.dataset.id, fromKeyboard ? r.left + r.width / 2 : e.clientX, fromKeyboard ? r.top + r.height / 2 : e.clientY);
    }

    iconMenu(id, x, y) {
        const ids = this.selection(id);
        const deletable = ids.some((other) => this.items.get(other)?.shortcut.link);
        contextMenu(x, y, [
            { label: 'Відкрити', bold: true, action: () => ids.forEach((other) => this.items.get(other)?.shortcut.run()) },
            id === 'trash' ? { label: 'Очистити кошик', disabled: !this.shell.disk.children(TRASH).length, action: () => this.emptyTrash() } : null,
            '-',
            { label: 'Видалити', icon: 'trash', disabled: !deletable, hint: deletable ? null : 'Системні значки видалити не можна', action: () => this.remove(ids) },
            id === 'pc' ? { label: 'Властивості', icon: 'info', action: () => this.shell.launch('settings', { tab: 'about' }) } : null,
        ]);
    }

    deskMenu(x, y) {
        const compact = this.compact();
        contextMenu(x, y, [
            { label: 'Упорядкувати за назвою', disabled: compact, action: () => this.arrangeBy('name') },
            { label: 'Упорядкувати за типом', disabled: compact, hint: 'Спершу системні папки, далі програми, потім ярлики', action: () => this.arrangeBy('type') },
            { label: 'Типове розташування', disabled: compact || !kernel.session.settings?.desktop_icons, action: () => this.save(null) },
            '-',
            { label: 'Оновити', action: () => this.refresh() },
            '-',
            { label: 'Властивості', icon: 'display', action: () => this.shell.launch('settings', { tab: 'display' }) },
        ]);
    }

    keyDown(e) {
        const el = e.target.closest?.('.desk-icon');
        if (!el) return;
        const id = el.dataset.id;
        if (e.key === 'Enter') {
            e.preventDefault();
            this.select([id]);
            this.items.get(id)?.shortcut.run();
        } else if (e.key === 'Delete') {
            this.remove(this.selection(id));
        } else if (ARROWS[e.key]) {
            e.preventDefault();
            const ids = [...this.items.keys()];
            const next = this.cells.size
                ? neighbour(this.cells, id, ARROWS[e.key])
                : ids[ids.indexOf(id) + (ARROWS[e.key][0] + ARROWS[e.key][1] > 0 ? 1 : -1)];
            if (!next) return;
            this.select([next]);
            this.items.get(next).el.focus();
        }
    }
}
