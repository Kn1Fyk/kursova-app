// Оболонка: завантаження системи, робочий стіл зі значками, панель задач / док, меню «Пуск», годинник,
// запуск програм (кожна — процес із PPID), реакція на збої програм і kernel panic, перезавантаження.
import { kernel, KernelError } from './kernel.js';
import { api, logEvent } from './api.js';
import { VirtualDisk, TRASH, formatBytes } from './fs.js';
import { WindowManager } from './wm.js';
import { BlockDevice } from './blockdev.js';
import { runBoot } from './boot.js';
import { showPanic } from './panic.js';
import { icon } from './icons.js';
import { h, bindWindowManager, confirmBox, errorBox, onDoubleClick } from './ui.js';
import { DesktopIcons } from './desktop.js';
import { schemeVars, patternUrl, patternInk, COLOR_TABLES } from './lib/appearance.js';
import { formatClock, formatDate } from './lib/clock.js';
import { play } from './sound.js';
import { ScreenSaverManager } from './screensaver.js';
import { PointerTrails } from './pointer.js';
import notepad from './apps/notepad.js';
import explorer from './apps/explorer.js';
import taskmgr from './apps/taskmgr.js';
import settings from './apps/settings.js';
import terminal from './apps/terminal.js';
import eventlog from './apps/eventlog.js';
import oslab from './apps/oslab.js';
import bench from './apps/bench.js';
import schedlab from './apps/schedlab.js';
import memlab from './apps/memlab.js';
import synclab from './apps/synclab.js';
import defrag from './apps/defrag.js';
import browser from './apps/browser.js';
import setup from './apps/setup.js';
import programs from './apps/programs.js';
import paint from './apps/paint.js';
import calc from './apps/calc.js';
import webapp, { findWebApp } from './apps/webapp.js';
import installer from './apps/installer.js';
import { PACKAGES, packageByExe, parseLauncher } from './lib/packages.js';
import { installedPrograms, isInstalled, desktopShortcuts, softwareSignature } from './software.js';

export const APPS = { explorer, notepad, taskmgr, settings, terminal, eventlog, browser, oslab, bench, schedlab, memlab, synclab, defrag, setup, programs, paint, calc, webapp, installer };
export const LABS = ['bench', 'schedlab', 'memlab', 'synclab', 'defrag'];
const SAFE_APPS = ['explorer', 'notepad', 'taskmgr', 'settings', 'terminal', 'eventlog', 'browser'];
const SCHEME_VARS = Object.keys(schemeVars('standard'));

export class Shell {
    constructor(root, boot) {
        this.root = root;
        this.boot = boot;
        this.safeMode = false;
        this.bootEntry = null;
        this.saveTimer = null;
        this.saveWaiters = []; // хто чекає результату відкладеного збереження налаштувань
        this.disk =new VirtualDisk({ api, io: (promise) => kernel.io(kernel.current ?? kernel.system?.shell, promise) });
    }

    async start({ full }) {
        kernel.on('panic', ({ error, proc, code }) => showPanic({ error, proc, code, onReboot: () => this.restart() }));
        try {
            const { entry } = await runBoot({
                bootIni: this.boot.bootIni,
                full,
                steps: [
                    { text: 'Ініціалізація ядра: таблиця процесів, планувальник', run: () => { kernel.init(this.boot); return 'PID 1 init'; } },
                    { text: 'Віконний менеджер (dwm)', run: () => { this.build(); return `PID ${kernel.system.wm.pid}`; } },
                    { text: 'Монтування C: (сервер Laravel, таблиця fs_nodes)', run: () => this.mount() },
                    { text: 'Драйвер блочного пристрою (кластери по 64 Б)', run: () => this.attachBlocks() },
                    { text: 'Пам’ять і файл підкачки', run: ({ config }) => { kernel.ramLimit = config.ram * 1024; return `RAM ${config.ram} КБ, підкачка ввімкнена`; } },
                    { text: 'Сеанс користувача', run: () => `${this.boot.name} (${this.boot.roleLabel}${this.boot.restricted ? ', гостьовий режим' : ''})` },
                    { text: 'Оболонка: робочий стіл і панель задач', run: ({ entry: e }) => { this.ready(e); return this.safeMode ? 'БЕЗПЕЧНИЙ РЕЖИМ' : `PID ${kernel.system.shell.pid}`; } },
                ],
            });
            kernel.log(`Систему завантажено (${entry.label}) за ${((performance.now() - kernel.bootTime) / 1000).toFixed(2)} с`);
        } catch (e) {
            kernel.panic(e, kernel.system?.init ?? null);
        }
    }

    async mount() {
        try {
            const count = await this.disk.load();
            return `${count} об’єктів, ${formatBytes(this.disk.quota.used)} з ${formatBytes(this.disk.quota.limit)}`;
        } catch (e) {
            throw new KernelError(`Не вдалося змонтувати диск C: — ${e.message}`, 'INACCESSIBLE_BOOT_DEVICE');
        }
    }

    attachBlocks() {
        this.blocks = new BlockDevice({ disk: this.disk, key: this.boot.user ? `user-${this.boot.user.id}` : 'guest' });
        this.blocks.sync();
        const s = this.blocks.stats();
        return s ? `${s.used} кластерів зайнято, фрагментовано ${s.percent} % файлів` : '';
    }

    // ---------- розмітка ----------
    build() {
        this.icons = h('div', { class: 'desk-icons', role: 'list', 'aria-label': 'Значки робочого столу' });
        this.layer = h('div', { class: 'win-layer' });
        this.desk = h('div', { class: 'desk' }, this.icons, this.layer);
        this.startBtn = h('button', { type: 'button', class: 'start-btn', 'aria-haspopup': 'menu', 'aria-expanded': 'false' },
            h('span', { class: 'start-icon', html: icon('start', 20) }), h('span', { class: 'start-label' }, 'Пуск'));
        this.tasks = h('div', { class: 'tasks', role: 'toolbar', 'aria-label': 'Відкриті вікна' });
        this.tray = h('div', { class: 'tray' });
        this.clock = h('time', { class: 'clock' });
        this.taskbar = h('footer', { class: 'taskbar' }, this.startBtn, this.tasks, h('div', { class: 'tray-wrap' }, this.tray, this.clock));
        this.startMenu = h('nav', { class: 'start-menu', 'aria-label': 'Меню Пуск', hidden: true });
        this.root.append(this.desk, this.startMenu, this.taskbar);
        this.wm = new WindowManager(this.layer, this.tasks);
        bindWindowManager(this.wm);
        this.ctx = { kernel, wm: this.wm, disk: this.disk, shell: this, api, apps: APPS };

        this.startBtn.addEventListener('click', () => this.toggleStart());
        document.addEventListener('pointerdown', (e) => {
            if (!this.startMenu.hidden && !this.startMenu.contains(e.target) && !this.startBtn.contains(e.target)) this.toggleStart(false);
        });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.toggleStart(false); });
        this.desktop = new DesktopIcons(this, this.icons);
        // ZIP-архів, HTML-сторінка чи папка, перетягнуті з провідника комп’ютера на робочий стіл, — в інсталятор
        this.desk.addEventListener('dragover', (e) => {
            if (!e.dataTransfer?.types?.includes('Files') || this.safeMode) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
        });
        this.desk.addEventListener('drop', (e) => {
            if (!e.dataTransfer?.types?.includes('Files') || this.safeMode) return;
            e.preventDefault();
            const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
            this.launch('installer', entries.length ? { entries } : { files: [...e.dataTransfer.files] });
        });
    }

    ready(entry) {
        this.bootEntry = entry;
        this.safeMode = entry.flags.includes('safemode');
        if (this.safeMode) this.root.dataset.safe = '';
        this.ctx.blocks = this.blocks;
        this.screensaver = new ScreenSaverManager();
        this.trails = new PointerTrails();
        this.applySettings(this.boot.settings);
        this.renderIcons();
        this.renderTray();
        this.renderStart();
        kernel.on('session', () => {
            this.renderIcons();
            this.renderTray();
            this.renderStart();
            this.disk.load().catch((e) => errorBox('Диск C:', e)); // гостьовий режим змінює профіль і права
        });
        kernel.on('fault', ({ proc, error, fatal }) => {
            if (!fatal) return errorBox(proc.title, error);
            errorBox(proc.title, { message: `Програма «${proc.name}» (PID ${proc.pid}) виконала неприпустиму операцію і буде закрита.\n${error?.message ?? error}` });
            logEvent('app.crashed', `PID ${proc.pid} «${proc.name}»: ${error?.message ?? error}`);
        });
        // Встановлення/видалення програм і ярликів змінює робочий стіл і меню «Пуск»
        this.softwareState = softwareSignature(this.disk);
        this.disk.subscribe(() => {
            const signature = softwareSignature(this.disk);
            if (signature === this.softwareState) return this.updateTrashIcon();
            this.softwareState = signature;
            this.renderIcons();
            this.renderStart();
        });
        // Інші вкладки й інші користувачі могли змінити файли — перечитуємо дерево, коли вкладка знову активна
        document.addEventListener('visibilitychange', () => { if (!document.hidden) this.disk.load().catch(() => {}); });
        this.startClock();
        play('startup');
    }

    shortcuts() {
        const d = this.disk;
        const list = [
            { id: 'pc', label: 'Мій комп’ютер', icon: 'computer', run: () => this.launch('explorer', { dir: d.root }) },
            { id: 'docs', label: 'Документи', icon: 'folder', run: () => this.launch('explorer', { dir: d.docs }) },
            { id: 'shared', label: 'Спільні', icon: 'folder-shared', run: () => this.launch('explorer', { dir: d.shared }) },
            { id: 'notepad', label: 'Блокнот', icon: 'notepad', run: () => this.launch('notepad') },
            { id: 'terminal', label: 'Термінал', icon: 'terminal', run: () => this.launch('terminal') },
            { id: 'taskmgr', label: 'Диспетчер завдань', icon: 'taskmgr', run: () => this.launch('taskmgr') },
            { id: 'browser', label: 'Vikno Academy', icon: 'browser', run: () => this.launch('browser') },
        ];
        if (!this.safeMode) list.push({ id: 'oslab', label: 'Лабораторія ОС', icon: 'lab', run: () => this.launch('oslab') });
        list.push({ id: 'settings', label: 'Налаштування', icon: 'settings', run: () => this.launch('settings') });
        if (kernel.can('events.view')) list.push({ id: 'eventlog', label: 'Журнал подій', icon: 'eventlog', run: () => this.launch('eventlog') });
        if (!this.safeMode) list.push({ id: 'programs', label: 'Встановлення програм', icon: 'programs', run: () => this.launch('programs') });
        list.push({ id: 'trash', label: 'Кошик', icon: d.children(TRASH).length ? 'trash-full' : 'trash', run: () => this.launch('explorer', { dir: TRASH }) });
        // Ярлики, створені майстром встановлення (~\Робочий стіл\*.lnk)
        for (const s of desktopShortcuts(d)) {
            list.push({ id: `lnk-${s.node.id}`, label: s.title, icon: s.icon, link: true, node: s.node.id, run: () => this.open(this.disk.get(s.node.id)) });
        }
        return list;
    }

    renderIcons() {
        this.desktop.render(this.shortcuts());
    }

    updateTrashIcon() {
        const el = this.icons.querySelector('[data-id="trash"] .desk-icon-img');
        if (el) el.innerHTML = icon(this.disk.children(TRASH).length ? 'trash-full' : 'trash', 48);
    }

    renderTray() {
        const s = kernel.session;
        const badge = h('button', {
            type: 'button', class: 'tray-user' + (s.role === 'guest' ? ' is-guest' : ''),
            title: `${s.name} · ${s.roleLabel}${s.restricted ? ' (гостьовий режим)' : ''}`,
            onclick: () => this.launch('settings', { tab: 'account' }),
        }, h('span', { html: icon(s.role === 'guest' ? 'guest' : 'user', 16) }), h('span', { class: 'tray-role' }, s.roleLabel));
        this.tray.replaceChildren(this.safeMode ? h('span', { class: 'tray-safe', title: 'Безпечний режим' }, 'Безпечний режим') : '', badge);
    }

    renderStart() {
        const s = kernel.session;
        const item = (label, ic, run, hint) => {
            const b = h('button', { type: 'button', role: 'menuitem', title: hint ?? null },
                h('span', { class: 'menu-icon', html: icon(ic, 24) }), h('span', {}, label));
            b.addEventListener('click', () => { this.toggleStart(false); run(); });
            return b;
        };
        const items = this.shortcuts().filter((x) => !['docs', 'shared', 'trash', 'programs'].includes(x.id) && !x.link).map((x) => item(x.label, x.icon, x.run));
        // Встановлені програми (як група «Програми» у меню «Пуск»); одна програма може стояти і «для всіх», і «для себе»
        const installed = [...new Map(installedPrograms(this.disk).map((p) => [p.pkg.id, p.pkg])).values()];
        this.startMenu.replaceChildren(
            h('div', { class: 'start-side', 'aria-hidden': 'true' }, h('span', {}, 'Vikno'), h('b', {}, 'OS')),
            h('div', { class: 'start-main' },
                h('div', { class: 'start-user' }, h('span', { html: icon(s.role === 'guest' ? 'guest' : 'user', 32) }),
                    h('div', {}, h('b', {}, s.name), h('small', {}, s.roleLabel + (s.restricted ? ' · гостьовий режим' : '') + (this.safeMode ? ' · безпечний режим' : '')))),
                ...items,
                installed.length || !this.safeMode ? h('hr') : null,
                ...installed.map((pkg) => item(pkg.title, pkg.icon, () => this.launch(pkg.app, pkg.args ?? {}),
                    `${pkg.title} ${pkg.version} — ${pkg.web ? `веб-програма (${pkg.publisher})` : 'встановлена програма'}`)),
                this.safeMode ? null : item('Встановлення програм', 'programs', () => this.launch('programs'), 'Встановлення й видалення програм'),
                this.safeMode || !kernel.can('software.install') ? null : item('Інсталятор програм', 'package', () => this.launch('installer'), 'Встановити веб-програму з комп’ютера: .zip, .html або папка'),
                h('hr'),
                item('Про систему', 'info', () => this.launch('settings', { tab: 'about' })),
                s.user && !s.restricted ? item('Гостьовий режим', 'lock', () => this.launch('settings', { tab: 'account' }), 'Обмежити права до ролі «Гість»') : null,
                item('Перезавантаження', 'reboot', () => this.reboot(), 'Повне завантаження: POST, меню boot.ini, журнал ядра'),
                item(s.guestSession ? 'Завершити сеанс гостя' : 'Вийти', 'power', () => this.logout()),
            ),
        );
    }

    toggleStart(force) {
        const open = force ?? this.startMenu.hidden;
        this.startMenu.hidden = !open;
        this.startBtn.classList.toggle('pressed', open);
        this.startBtn.setAttribute('aria-expanded', String(open));
        if (open) this.startMenu.querySelector('button')?.focus();
    }

    // ---------- програми ----------
    /** Запуск програми як процесу; parent — процес, що її запустив (PPID), типово оболонка. */
    launch(appId, args = {}, parent = null) {
        const app = APPS[appId];
        if (!app) return null;
        if (this.safeMode && !SAFE_APPS.includes(appId)) {
            errorBox(app.title, { code: 'EPERM', message: 'У безпечному режимі запускаються лише системні програми. Перезавантажтеся у звичайному режимі.' });
            return null;
        }
        if (app.permission && !kernel.can(app.permission)) {
            errorBox(app.title, { code: 'EPERM', message: 'Доступ заборонено: програма доступна лише адміністратору.' });
            return null;
        }
        if (app.package && !isInstalled(this.disk, app.package)) {
            errorBox(app.title, { message: `Програму «${app.title}» не встановлено.\nВстановіть її: Пуск → «Встановлення програм» (дистрибутиви лежать у C:\\Спільні\\Дистрибутиви).` });
            return null;
        }
        if (app.singleton) {
            const existing = this.wm.byApp(appId);
            if (existing) {
                this.wm.restore(existing);
                this.wm.focus(existing);
                if (existing.proc.onArgs) kernel.track(existing.proc, existing.proc.onArgs)(args);
                return existing;
            }
        }
        // Веб-програма бере назву й значок процесу зі свого маніфесту
        const meta = app.describe?.(args, this.ctx) ?? app;
        const proc = kernel.spawn({ appId, name: meta.title, icon: meta.icon, parent: parent ?? kernel.system.shell });
        const ctx = { ...this.ctx, proc, api: (method, url, body) => kernel.io(proc, api(method, url, body, { signal: proc.controller.signal })) };
        const previous = kernel.current;
        kernel.current = proc;
        try {
            return app.launch(ctx, proc, args);
        } catch (e) {
            kernel.fault(proc, e, { fatal: true });
            return null;
        } finally {
            kernel.current = previous;
        }
    }

    /**
     * Відкриття об’єкта диска за асоціаціями: папка → Провідник, .vpaint → Vikno Paint, setup.exe → майстер
     * встановлення, .exe/.lnk → програма, на яку вказує файл, решта → Блокнот.
     */
    async open(node, parent = null) {
        if (!node) return null;
        if (node.type === 'dir') return this.launch('explorer', { dir: node.id }, parent);
        if (this.disk.inTrash(node.id)) return errorBox('Vikno OS', { message: 'Файл у кошику. Спочатку відновіть його.' });
        const name = node.name.toLowerCase();
        if (name.endsWith('.vpaint')) return this.launch('paint', { file: node.id }, parent);
        if (!name.endsWith('.exe') && !name.endsWith('.lnk')) return this.launch('notepad', { file: node.id }, parent);

        const exe = packageByExe(name);
        if (exe) return this.launch(exe.app, {}, parent);
        let target = null;
        try {
            target = parseLauncher(await this.disk.read(node.id));
        } catch (e) {
            return errorBox(node.name, e);
        }
        if (!target) return errorBox(node.name, { message: `«${node.name}» не є програмою Vikno OS: неприпустимий формат виконуваного файла.` });
        if (target.web) {
            const app = findWebApp(this.disk, { app: target.web });
            if (!app) return errorBox('Проблема з ярликом', { message: `Програму «${target.web}», на яку посилається ярлик «${node.name}», видалено або вона недоступна цьому користувачу.\nЯрлик можна видалити.` });
            return this.launch('webapp', { app: app.slug, manifest: app.id }, parent);
        }
        if (target.setup) return this.launch('setup', { package: target.id }, parent);
        const pkg = PACKAGES[target.id];
        if (!isInstalled(this.disk, pkg.id)) {
            return errorBox('Проблема з ярликом', { message: `Об’єкт «${pkg.exe}», на який посилається ярлик «${node.name}», змінено або видалено.\nМожливо, програму ${pkg.title} було видалено — ярлик можна видалити.` });
        }
        return this.launch(pkg.app, {}, parent);
    }

    // ---------- налаштування ----------
    /**
     * Застосування налаштувань до всієї оболонки. Змінні оформлення ставляться на <html>: похідні змінні
     * (--select, --raised, --sunken) обчислюються там, де їх оголошено, тож інакше не підхопили б нові кольори.
     */
    applySettings(s) {
        kernel.session.settings = s;
        const html = document.documentElement;
        const desktop = s.desktop_color ?? '#008080';
        html.dataset.theme = s.theme;
        html.dataset.wallpaper = s.wallpaper;
        html.dataset.fontsize = s.font_size ?? 'normal';
        // Безпечний режим, як у Windows 95, — стандартний VGA: 16 кольорів
        html.dataset.colors = this.safeMode ? '16' : (s.color_depth ?? 'true');
        html.style.setProperty('--accent', s.accent);
        this.root.style.setProperty('--accent', s.accent);
        const scheme = s.theme === 'retro' ? schemeVars(s.scheme) : {};
        for (const name of SCHEME_VARS) {
            if (scheme[name]) html.style.setProperty(name, scheme[name]); else html.style.removeProperty(name);
        }
        html.style.setProperty('--desktop', desktop);
        html.style.setProperty('--pattern', patternUrl(s.pattern, patternInk(desktop)));
        this.root.dataset.icons = s.icon_size;
        this.root.toggleAttribute('data-autohide', Boolean(s.taskbar_autohide));
        this.root.toggleAttribute('data-noclock', s.show_clock === false);
        this.root.toggleAttribute('data-small-start', Boolean(s.small_start_icons));
        this.installColorFilters();
        this.tickClock?.();
        this.startBtn.querySelector('.start-label').textContent = s.theme === 'retro' ? 'Пуск' : '';
        this.screensaver?.configure(s);
        this.trails?.configure(s.pointer_trails ?? 0);
        this.desktop.layout(); // розмір значків і збережене розташування
        kernel.emit('settings', s); // тема для програм у пісочниці (Vikno SDK)
    }

    /**
     * Зміна налаштувань: застосовується одразу, а зберігається одним запитом PUT /api/settings через 350 мс
     * після останньої зміни — з «Панелі керування» й від перетягування значків разом, щоб жодна не затерла іншу.
     * @returns {Promise<{storage: string, settings: object}>}
     */
    saveSettings(patch) {
        this.applySettings({ ...kernel.session.settings, ...patch });
        clearTimeout(this.saveTimer);
        return new Promise((resolve, reject) => {
            this.saveWaiters.push({ resolve, reject });
            this.saveTimer = setTimeout(async () => {
                const waiters = this.saveWaiters.splice(0);
                try {
                    const res = await api('PUT', '/api/settings', kernel.session.settings);
                    waiters.forEach((w) => w.resolve(res));
                } catch (e) {
                    waiters.forEach((w) => w.reject(e));
                }
            }, 350);
        });
    }

    /**
     * Імітація відеорежимів 16 і 256 кольорів: SVG-фільтр квантує кожен канал R, G, B до кількох рівнів
     * (feComponentTransfer type="discrete"), як обмежена палітра відеоадаптера.
     */
    installColorFilters() {
        if (document.getElementById('vikno-color-depth')) return;
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.id = 'vikno-color-depth';
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('width', '0');
        svg.setAttribute('height', '0');
        svg.style.position = 'absolute';
        svg.innerHTML = Object.entries(COLOR_TABLES).map(([depth, table]) => `<filter id="depth-${depth}" color-interpolation-filters="sRGB"><feComponentTransfer>`
            + ['R', 'G', 'B'].map((c) => `<feFunc${c} type="discrete" tableValues="${table}"/>`).join('') + '</feComponentTransfer></filter>').join('');
        document.body.append(svg);
    }

    startClock() {
        // DOM змінюється лише тоді, коли змінився показ (раз на хвилину без секунд): кожен запис у DOM
        // означає перерахунок стилів і розкладки сторінки — щосекунди навіть на порожньому робочому столі
        const tick = () => {
            const s = kernel.session.settings ?? {};
            const d = new Date();
            const timeZone = s.timezone || undefined;
            const text = formatClock(d, { timeZone, hour12: s.clock_24h === false, seconds: Boolean(s.show_seconds) });
            if (this.clock.textContent !== text) {
                this.clock.textContent = text;
                this.clock.dateTime = d.toISOString();
            }
            const title = formatDate(d, timeZone) + '\nДвічі клацніть, щоб змінити дату й час';
            if (this.clock.title !== title) this.clock.title = title;
        };
        this.tickClock = tick;
        tick();
        kernel.interval(kernel.system.shell, tick, 1000);
        onDoubleClick(this.clock, () => this.launch('settings', { tab: 'datetime' }));
    }

    async confirmDirty(title) {
        const dirty = [...this.wm.windows.values()].filter((w) => w.proc.dirty);
        return !dirty.length || confirmBox(title, `Незбережені зміни у ${dirty.length} вікні(ах) буде втрачено. Продовжити?`, 'warning');
    }

    async logout() {
        if (!(await this.confirmDirty('Завершення роботи'))) return;
        try {
            const res = await api('POST', '/logout');
            location.href = res?.redirect ?? '/login';
        } catch {
            location.href = '/login';
        }
    }

    async reboot() {
        if (!(await this.confirmDirty('Перезавантаження'))) return;
        kernel.log('Перезавантаження за запитом користувача');
        this.restart();
    }

    /** Наступне завантаження буде повним: POST, меню boot.ini, журнал ядра. */
    restart() {
        sessionStorage.setItem('vikno.reboot', '1');
        location.reload();
    }
}
