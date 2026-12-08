// Налаштування — «Панель керування» в дусі Windows 95: Екран (фон, заставка, оформлення, параметри, ефекти),
// Миша, Панель задач, Дата і час, Звуки; а також обліковий запис і права, користувачі (адмін), про систему.
import { formatBytes } from '../fs.js';
import { icon } from '../icons.js';
import { h, errorBox, confirmBox, onDoubleClick } from '../ui.js';
import { SCHEMES, schemeVars, patternUrl, patternInk, VGA_COLORS } from '../lib/appearance.js';
import { zonedParts, formatClock, monthGrid, handAngles, utcOffset } from '../lib/clock.js';
import { createSaver } from '../screensaver.js';
import { play, hasSound, SOUND_EVENTS } from '../sound.js';

const ACCENTS = ['#000080', '#008080', '#2563eb', '#7c3aed', '#db2777', '#dc2626', '#ea580c', '#16a34a', '#22d3ee', '#475569'];
const DISPLAY_TABS = [['background', 'Фон'], ['saver', 'Заставка'], ['appearance', 'Оформлення'], ['params', 'Параметри'], ['effects', 'Ефекти']];
const TAB_ALIASES = { look: 'display' }; // старі посилання на «Персоналізацію»
const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
const ICON_SIZES = { small: 'Малі', medium: 'Середні', large: 'Великі' };
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Тестова ділянка миші: віконниці, що відчиняються подвійним клацанням. */
const shutters = (open) => `<svg viewBox="0 0 48 48" width="64" height="64" shape-rendering="crispEdges" aria-hidden="true">
    <rect x="8" y="6" width="32" height="36" fill="${open ? '#7fdbff' : '#0b1e4a'}" stroke="#000"/>
    ${open ? '<circle cx="31" cy="15" r="5" fill="#ffd400"/><rect x="9" y="32" width="30" height="9" fill="#27c93f"/>' : ''}
    <rect x="23" y="6" width="2" height="36" fill="#c0c0c0"/><rect x="8" y="22" width="32" height="2" fill="#c0c0c0"/>
    ${open
        ? '<rect x="1" y="6" width="7" height="36" fill="#a0522d" stroke="#000"/><rect x="40" y="6" width="7" height="36" fill="#a0522d" stroke="#000"/>'
        : '<rect x="8" y="6" width="16" height="36" fill="#a0522d" stroke="#000"/><rect x="24" y="6" width="16" height="36" fill="#a0522d" stroke="#000"/>'
            + '<path d="M10 12h12M10 18h12M10 24h12M10 30h12M10 36h12M26 12h12M26 18h12M26 24h12M26 30h12M26 36h12" stroke="#6b3a1e"/>'}
    <rect x="5" y="42" width="38" height="3" fill="#c0c0c0" stroke="#000"/></svg>`;

const analogClockSvg = () => {
    const ticks = Array.from({ length: 12 }, (_, i) => `<rect x="49" y="6" width="2" height="${i % 3 ? 4 : 8}" transform="rotate(${i * 30} 50 50)"/>`).join('');
    return `<svg viewBox="0 0 100 100" width="150" height="150" aria-hidden="true"><circle class="face" cx="50" cy="50" r="46"/><g class="ticks">${ticks}</g>`
        + '<line class="hand hand-hour" x1="50" y1="50" x2="50" y2="27"/><line class="hand hand-minute" x1="50" y1="50" x2="50" y2="14"/>'
        + '<line class="hand hand-second" x1="50" y1="58" x2="50" y2="10"/><circle class="pin" cx="50" cy="50" r="3"/></svg>';
};

export default {
    id: 'settings',
    title: 'Налаштування',
    icon: 'settings',
    singleton: true,

    launch(ctx, proc, args = {}) {
        const { kernel, wm, shell, disk } = ctx;
        const api = ctx.api; // запити процесу: облік очікування I/O і скасування під час завершення
        let tab = TAB_ALIASES[args.tab] ?? args.tab ?? 'display';
        let page = args.page ?? 'background';
        let stopPreview = null; // анімація попереднього перегляду заставки
        let tickClock = null; // аналоговий годинник на сторінці «Дата і час»
        let calendar = null; // місяць, який показує календар: { year, month }
        const nav = h('nav', { class: 'settings-nav', 'aria-label': 'Розділи налаштувань' });
        const pane = h('div', { class: 'settings-pane' });
        const body = h('div', { class: 'settings' }, nav, pane);

        const sections = () => [
            ['display', 'Екран', 'display'],
            ['mouse', 'Миша', 'mouse'],
            ['taskbar', 'Панель задач', 'taskbar'],
            ['datetime', 'Дата і час', 'clock'],
            ['sounds', 'Звуки', 'sound'],
            ['account', 'Обліковий запис і права', kernel.session.role === 'guest' ? 'guest' : 'user'],
            ...(kernel.can('users.manage') ? [['users', 'Користувачі', 'user']] : []),
            ['about', 'Про систему', 'info'],
        ];

        const renderNav = () => {
            nav.replaceChildren(...sections().map(([id, label, ic]) => {
                const b = h('button', { type: 'button', class: id === tab ? 'active' : '', 'aria-current': id === tab ? 'page' : null }, h('span', { html: icon(ic, 16) }), label);
                b.addEventListener('click', () => { tab = id; render(); });
                return b;
            }));
        };

        // ---------- збереження ----------
        // Застосовується одразу; зберігає оболонка одним запитом разом зі змінами робочого столу (перетягнуті значки).
        // Збереження не скасовується разом із процесом: зміна, зроблена перед закриттям вікна, не губиться.
        const update = (patch, { rerender = true } = {}) => {
            shell.saveSettings(patch).then((res) => {
                const note = pane.querySelector('[data-save-note]');
                if (note) note.textContent = res.storage === 'account'
                    ? '✔ Збережено в обліковому записі (таблиця user_settings).'
                    : '⏳ Застосовано до кінця сеансу: у гостьовому режимі налаштування не зберігаються.';
            }, (e) => errorBox('Налаштування', e));
            if (rerender) render();
        };
        const saveNote = () => h('p', { class: 'note', dataset: { saveNote: '' } }, kernel.can('settings.save')
            ? 'Зміни застосовуються одразу й зберігаються в обліковому записі.'
            : 'Гостьовий режим: зміни діють лише до кінця сеансу.');

        // ---------- елементи керування (data-key — щоб після перемальовування повернути фокус) ----------
        const field = (legend, ...children) => h('fieldset', {}, h('legend', {}, legend), ...children);
        const checkbox = (key, label) => {
            const input = h('input', { type: 'checkbox', checked: Boolean(kernel.session.settings[key]), dataset: { key } });
            input.addEventListener('change', () => update({ [key]: input.checked }));
            return h('label', { class: 'check' }, input, ' ', label);
        };
        const radios = (key, options, value) => h('div', { class: 'radio-row', role: 'radiogroup' }, ...Object.entries(options).map(([v, label]) => {
            const r = h('input', { type: 'radio', name: key, value: v, checked: String(value) === v, dataset: { key: `${key}-${v}` } });
            r.addEventListener('change', () => update({ [key]: v }));
            return h('label', {}, r, ' ', label);
        }));
        const select = (key, options, value, { disabled = false, label = null, onPick = (v) => update({ [key]: v }) } = {}) => {
            const el = h('select', { class: 'input', disabled, 'aria-label': label, dataset: { key } },
                ...Object.entries(options).map(([v, text]) => h('option', { value: v, selected: String(value) === v }, text)));
            el.addEventListener('change', () => onPick(el.value));
            return el;
        };
        /** Список із вибором одного рядка — як списки «Візерунок» і «Шпалери» у Windows 95. */
        const listbox = (key, options, value, label) => {
            const ids = Object.keys(options);
            const box = h('div', { class: 'cp-list', role: 'listbox', tabindex: 0, 'aria-label': label, dataset: { key } });
            for (const id of ids) {
                const option = h('div', { class: 'cp-option' + (id === value ? ' selected' : ''), role: 'option', 'aria-selected': String(id === value) }, options[id]);
                option.addEventListener('click', () => { if (id !== value) update({ [key]: id }); });
                box.append(option);
            }
            box.addEventListener('keydown', (e) => {
                const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
                if (!step) return;
                e.preventDefault();
                const next = ids[clamp(ids.indexOf(value) + step, 0, ids.length - 1)];
                if (next !== value) update({ [key]: next });
            });
            return box;
        };
        const swatches = (key, colors, value, extra = '') => h('div', { class: 'swatches ' + extra },
            ...colors.map((c) => {
                const b = h('button', { type: 'button', class: 'swatch' + (value.toLowerCase() === c ? ' active' : ''), style: `background:${c}`, title: c, 'aria-label': c, dataset: { key: `${key}-${c}` } });
                b.addEventListener('click', () => update({ [key]: c }));
                return b;
            }),
            (() => {
                const input = h('input', { type: 'color', value, title: 'Інший колір…', 'aria-label': 'Інший колір', dataset: { key: `${key}-custom` } });
                input.addEventListener('change', () => update({ [key]: input.value }));
                return input;
            })());

        // ---------- попередній перегляд ----------
        const monitor = (...screen) => h('div', { class: 'monitor', 'aria-hidden': 'true' }, h('div', { class: 'monitor-screen' }, ...screen), h('i', { class: 'monitor-stand' }));
        const desktopPreview = (s) => h('div', { class: 'mini-desk wp-' + s.wallpaper, style: `--desktop:${s.desktop_color}` },
            h('i', { class: 'mini-pattern', style: `background-image:${patternUrl(s.pattern, patternInk(s.desktop_color))}` }),
            h('i', { class: 'mini-win' }));
        const startPreview = (kind, canvas, text) => {
            const saver = createSaver(kind, canvas, { text });
            let raf = 0;
            const step = kernel.track(proc, (now) => {
                saver.frame(now);
                raf = requestAnimationFrame(step);
            });
            raf = requestAnimationFrame(step);
            stopPreview = () => cancelAnimationFrame(raf);
        };
        /** Зразок колірної схеми: неактивне й активне вікна, меню, текст і повідомлення (як вкладка «Оформлення»). */
        const schemePreview = (id, accent) => {
            const vars = Object.entries(schemeVars(id)).map(([k, v]) => `${k}:${v}`).join(';');
            const win = (cls, title, ...content) => h('div', { class: 'sp-win ' + cls },
                h('div', { class: 'sp-title' }, h('span', {}, title), h('span', { class: 'sp-btns' }, h('i'), h('i'), h('i'))), ...content);
            return h('div', { class: 'scheme-preview', style: `${vars};--accent:${accent};--desktop:${SCHEMES[id]?.desktop ?? '#008080'}`, 'aria-hidden': 'true' },
                win('sp-inactive', 'Неактивне вікно'),
                win('sp-active', 'Активне вікно',
                    h('div', { class: 'sp-menu' }, h('span', {}, 'Звичайне'), h('span', { class: 'sp-disabled' }, 'Вимкнене'), h('span', { class: 'sp-selected' }, 'Вибране')),
                    h('div', { class: 'sp-text' }, 'Текст вікна')),
                win('sp-msg', 'Повідомлення', h('div', { class: 'sp-body' }, h('span', {}, 'Текст повідомлення'), h('span', { class: 'sp-btn' }, 'OK'))));
        };

        // ---------- Екран ----------
        const displayBackground = (s) => [
            monitor(desktopPreview(s)),
            h('div', { class: 'cp-cols' },
                field('Візерунок', listbox('pattern', kernel.boot.patterns, s.pattern, 'Візерунок')),
                field('Шпалери', listbox('wallpaper', kernel.boot.wallpapers, s.wallpaper, 'Шпалери'))),
            field('Колір робочого столу', swatches('desktop_color', VGA_COLORS, s.desktop_color, 'vga'),
                h('p', { class: 'small' }, 'Колір видно, коли вибрано «Без шпалер». Візерунок 8×8 пікселів малюється поверх будь-якого тла.')),
        ];

        const displaySaver = (s) => {
            const none = s.screensaver === 'none';
            const canvas = none ? null : h('canvas', { class: 'mini-saver' });
            if (canvas) startPreview(s.screensaver, canvas, s.screensaver_text);
            const wait = h('input', { type: 'number', class: 'input num-input', min: 1, max: 60, value: s.screensaver_wait, disabled: none, 'aria-label': 'Хвилин простою', dataset: { key: 'screensaver_wait' } });
            wait.addEventListener('change', () => update({ screensaver_wait: clamp(Math.round(Number(wait.value) || 5), 1, 60) }));
            const text = h('input', { class: 'input', maxlength: 60, value: s.screensaver_text, disabled: s.screensaver !== 'marquee', 'aria-label': 'Текст біжучого рядка', dataset: { key: 'screensaver_text' } });
            text.addEventListener('change', () => update({ screensaver_text: text.value.trim() || 'Vikno OS' }));
            const preview = h('button', { type: 'button', class: 'btn', disabled: none, dataset: { key: 'saver-preview' } }, 'Перегляд');
            preview.addEventListener('click', () => shell.screensaver.start({ kind: s.screensaver }));
            return [
                monitor(canvas ?? desktopPreview(s)),
                field('Заставка',
                    h('div', { class: 'inline' }, select('screensaver', kernel.boot.screensavers, s.screensaver, { label: 'Заставка' }), preview),
                    h('label', { class: 'inline cp-inline' }, 'Запускати після ', wait, ' хв простою'),
                    h('label', { class: 'field' }, 'Текст біжучого рядка', text)),
                h('p', { class: 'small' }, 'Заставка — окремий процес ядра: поки вона на екрані, її видно в Диспетчері завдань разом із часом ЦП. '
                    + 'Рух миші або будь-яка клавіша повертає до робочого столу.'),
            ];
        };

        const displayAppearance = (s) => {
            const retro = s.theme === 'retro';
            const themes = h('div', { class: 'theme-cards' }, ...Object.entries(kernel.boot.themes).map(([id, label]) => {
                const b = h('button', { type: 'button', class: 'theme-card' + (s.theme === id ? ' active' : ''), dataset: { preview: id, key: `theme-${id}` } },
                    h('span', { class: 'theme-preview' }, h('i'), h('i'), h('i')), h('span', {}, label));
                b.addEventListener('click', () => update({ theme: id }));
                return b;
            }));
            // Схема приносить і свої кольори заголовка та робочого столу — далі їх можна змінити окремо
            const scheme = select('scheme', kernel.boot.schemes, s.scheme, {
                disabled: !retro, label: 'Колірна схема',
                onPick: (id) => update({ scheme: id, accent: SCHEMES[id]?.accent ?? s.accent, desktop_color: SCHEMES[id]?.desktop ?? s.desktop_color }),
            });
            return [
                field('Тема оформлення', themes),
                field('Колірна схема', h('div', { class: 'scheme-row' }, schemePreview(s.scheme, s.accent),
                    h('div', { class: 'field' }, scheme, h('p', { class: 'small' }, retro
                        ? 'Схема задає колір вікон і об’ємних рамок (світлі й темні краї рахуються з кольору поверхні), а також заголовка й робочого столу.'
                        : 'Колірні схеми діють у темі «Ретро 95».')))),
                field('Колір заголовків і виділення', swatches('accent', ACCENTS, s.accent)),
            ];
        };

        const displayParams = (s) => [
            field('Кольори', select('color_depth', kernel.boot.colorDepths, s.color_depth, { label: 'Кольори' }),
                h('div', { class: 'depth-bar', 'aria-hidden': 'true' }), h('div', { class: 'depth-bar depth-gray', 'aria-hidden': 'true' }),
                h('p', { class: 'small' }, 'Імітація відеоадаптера з обмеженою палітрою: SVG-фільтр feComponentTransfer квантує канали R, G, B '
                    + '(«16 кольорів» — 4 рівні на канал, «256 кольорів» — 6 рівнів, як безпечна веб-палітра). Безпечний режим завжди працює в 16 кольорах.')),
            field('Розмір шрифту', radios('font_size', kernel.boot.fontSizes, s.font_size)),
            field('Робоча область', h('b', {}, `${innerWidth} × ${innerHeight} пікселів`),
                h('span', { class: 'small' }, `Масштаб пристрою: ${devicePixelRatio}×. Розмір робочої області задає вікно браузера.`)),
        ];

        const displayEffects = () => [
            field('Візуальні ефекти',
                checkbox('drag_full_windows', 'Показувати вміст вікна під час перетягування'),
                h('p', { class: 'small' }, 'Якщо вимкнено, під час переміщення чи зміни розміру рухається лише контур вікна, а вікно перемальовується один раз — так економили ресурси повільні комп’ютери.'),
                checkbox('window_animation', 'Анімація згортання й розгортання вікон')),
            field('Значки робочого столу', radios('icon_size', ICON_SIZES, kernel.session.settings.icon_size)),
            h('p', { class: 'small' }, 'Розмір вікна змінюється перетягуванням будь-якого краю чи кута рамки (Esc під час перетягування скасовує зміну). '
                + 'Системне меню (значок у заголовку або права кнопка на заголовку) дає змогу переміщувати вікно й змінювати розмір стрілками клавіатури.'),
        ];

        const renderDisplay = () => {
            const s = kernel.session.settings;
            const pages = { background: displayBackground, saver: displaySaver, appearance: displayAppearance, params: displayParams, effects: displayEffects };
            if (!pages[page]) page = 'background';
            const tabs = h('div', { class: 'tabs', role: 'tablist' }, ...DISPLAY_TABS.map(([id, label]) => {
                const b = h('button', { type: 'button', role: 'tab', class: 'tab' + (page === id ? ' active' : ''), 'aria-selected': String(page === id), dataset: { key: `page-${id}` } }, label);
                b.addEventListener('click', () => { page = id; render(); });
                return b;
            }));
            pane.replaceChildren(h('h2', {}, 'Властивості: Екран'),
                h('div', { class: 'cp-tabs' }, tabs, h('div', { class: 'tab-pane cp-pane', role: 'tabpanel' }, ...pages[page](s))), saveNote());
        };

        // ---------- Миша ----------
        const renderMouse = () => {
            const s = kernel.session.settings;
            // Повзунок: праворуч — швидше, тобто менший інтервал між клацаннями
            const speed = h('input', { type: 'range', min: 200, max: 900, step: 50, value: 1100 - s.double_click_ms, 'aria-label': 'Швидкість подвійного клацання', dataset: { key: 'double_click_ms' } });
            const speedLabel = h('span', { class: 'small' }, `${s.double_click_ms} мс між клацаннями`);
            speed.addEventListener('input', () => { speedLabel.textContent = `${1100 - Number(speed.value)} мс між клацаннями`; });
            speed.addEventListener('change', () => update({ double_click_ms: 1100 - Number(speed.value) }, { rerender: false }));
            let open = false;
            const test = h('button', { type: 'button', class: 'dbl-test', html: shutters(false), title: 'Двічі клацніть віконце', 'aria-label': 'Тестова ділянка: двічі клацніть віконце' });
            onDoubleClick(test, () => { open = !open; test.innerHTML = shutters(open); });

            const trailsOn = s.pointer_trails > 0;
            const trails = h('input', { type: 'range', min: 1, max: 7, step: 1, value: trailsOn ? s.pointer_trails : 3, disabled: !trailsOn, 'aria-label': 'Довжина сліду вказівника', dataset: { key: 'pointer_trails' } });
            trails.addEventListener('change', () => update({ pointer_trails: Number(trails.value) }, { rerender: false }));
            const toggle = h('input', { type: 'checkbox', checked: trailsOn, dataset: { key: 'trails-on' } });
            toggle.addEventListener('change', () => update({ pointer_trails: toggle.checked ? Number(trails.value) : 0 }));
            pane.replaceChildren(
                h('h2', {}, 'Властивості: Миша'),
                field('Швидкість подвійного клацання',
                    h('div', { class: 'slider-row' }, h('span', {}, 'Повільно'), speed, h('span', {}, 'Швидко')), speedLabel,
                    h('div', { class: 'dbl-row' }, test, h('p', { class: 'small' }, 'Тестова ділянка: двічі клацніть віконце — якщо віконниці відчиняються, швидкість підходить. '
                        + 'Vikno OS сама рахує інтервал між клацаннями (lib/input.js), а не бере його з налаштувань комп’ютера.'))),
                field('Слід вказівника', h('label', { class: 'check' }, toggle, ' Показувати слід вказівника миші'),
                    h('div', { class: 'slider-row' }, h('span', {}, 'Короткий'), trails, h('span', {}, 'Довгий'))),
                saveNote(),
            );
        };

        // ---------- Панель задач ----------
        const renderTaskbar = () => {
            const s = kernel.session.settings;
            const preview = h('div', { class: 'tb-preview' + (s.taskbar_autohide ? ' autohide' : '') + (s.small_start_icons ? ' small' : ''), 'aria-hidden': 'true' },
                h('div', { class: 'tb-menu' }, h('i', { class: 'tb-side' }), h('span', {}, h('i'), 'Програми'), h('span', {}, h('i'), 'Документи'), h('span', {}, h('i'), 'Налаштування')),
                h('div', { class: 'tb-bar' }, h('span', { class: 'tb-start' }, 'Пуск'), h('span', { class: 'tb-task' }, 'Блокнот'),
                    s.show_clock ? h('span', { class: 'tb-clock' }, formatClock(new Date(), { timeZone: s.timezone, hour12: !s.clock_24h })) : null));
            pane.replaceChildren(
                h('h2', {}, 'Властивості: Панель задач'),
                preview,
                field('Параметри панелі задач',
                    checkbox('taskbar_autohide', 'Автоматично приховувати'),
                    checkbox('show_clock', 'Показувати годинник'),
                    checkbox('small_start_icons', 'Дрібні значки в меню «Пуск»')),
                h('p', { class: 'small' }, 'Прихована панель задач з’являється, коли вказівник торкається нижнього краю екрана або відкрито меню «Пуск». '
                    + 'Права кнопка на кнопці вікна в панелі задач відкриває системне меню цього вікна.'),
                saveNote(),
            );
        };

        // ---------- Дата і час ----------
        const renderDatetime = () => {
            const s = kernel.session.settings;
            const today = zonedParts(new Date(), s.timezone);
            calendar ??= { year: today.year, month: today.month };
            const month = h('select', { class: 'input', 'aria-label': 'Місяць', dataset: { key: 'cal-month' } },
                ...MONTHS.map((m, i) => h('option', { value: i + 1, selected: i + 1 === calendar.month }, m)));
            month.addEventListener('change', () => { calendar.month = Number(month.value); render(); });
            const year = h('input', { type: 'number', class: 'input num-input', min: 1970, max: 2100, value: calendar.year, 'aria-label': 'Рік', dataset: { key: 'cal-year' } });
            year.addEventListener('change', () => { calendar.year = clamp(Math.round(Number(year.value) || today.year), 1970, 2100); render(); });
            const isToday = (day) => day && calendar.year === today.year && calendar.month === today.month && day === today.day;
            const cal = h('table', { class: 'cal' },
                h('thead', {}, h('tr', {}, ...WEEKDAYS.map((d, i) => h('th', { class: i >= 5 ? 'weekend' : null }, d)))),
                h('tbody', {}, ...monthGrid(calendar.year, calendar.month).map((week) => h('tr', {}, ...week.map((day, i) => h('td', {
                    class: [i >= 5 ? 'weekend' : '', isToday(day) ? 'today' : ''].join(' ').trim() || null,
                }, day ?? ''))))));
            const clock = h('div', { class: 'analog', html: analogClockSvg() });
            const digital = h('div', { class: 'dt-digital' });
            tickClock = () => {
                const now = new Date();
                const settings = kernel.session.settings;
                const angles = handAngles(zonedParts(now, settings.timezone));
                for (const hand of ['hour', 'minute', 'second']) clock.querySelector(`.hand-${hand}`).setAttribute('transform', `rotate(${angles[hand]} 50 50)`);
                digital.textContent = formatClock(now, { timeZone: settings.timezone, hour12: !settings.clock_24h, seconds: true });
            };
            tickClock();
            const zones = Object.fromEntries(Object.entries(kernel.boot.timezones).map(([id, label]) => [id, `(${utcOffset(id)}) ${label}`]));
            const serverTime = new Date(kernel.boot.serverTime);
            pane.replaceChildren(
                h('h2', {}, 'Властивості: Дата і час'),
                h('div', { class: 'dt-grid' },
                    field('Дата', h('div', { class: 'inline' }, month, year), cal),
                    field('Час', clock, digital)),
                field('Часовий пояс', select('timezone', zones, s.timezone, { label: 'Часовий пояс' })),
                field('Годинник на панелі задач', checkbox('clock_24h', '24-годинний формат'), checkbox('show_seconds', 'Показувати секунди')),
                h('p', { class: 'small' }, 'Системний час береться з годинника комп’ютера (змінити його браузер не дозволяє), а показується в обраному часовому поясі. '
                    + `Час сервера Laravel під час завантаження: ${Number.isNaN(serverTime.getTime()) ? '—' : formatClock(serverTime, { timeZone: s.timezone, seconds: true })}. `
                    + 'Двічі клацніть годинник на панелі задач, щоб відкрити це вікно.'),
                saveNote(),
            );
        };

        // ---------- Звуки ----------
        const renderSounds = () => {
            const s = kernel.session.settings;
            const status = h('p', { class: 'small', role: 'status' });
            const rows = Object.entries(SOUND_EVENTS).map(([event, label]) => {
                const assigned = hasSound(s.sound_scheme, event);
                const listen = h('button', { type: 'button', class: 'btn btn-small', disabled: !assigned, title: 'Прослухати', 'aria-label': `Прослухати: ${label}`, dataset: { key: `sound-${event}` } }, '▶');
                listen.addEventListener('click', () => {
                    status.textContent = play(event, s.sound_scheme) ? '' : 'Браузер не дозволив відтворення звуку (Web Audio API недоступний).';
                });
                return h('tr', {}, h('td', {}, h('span', { class: 'cell-name' }, h('span', { html: icon('sound', 16) }), label)),
                    h('td', {}, assigned ? kernel.boot.soundSchemes[s.sound_scheme] : '(немає)'), h('td', {}, listen));
            });
            pane.replaceChildren(
                h('h2', {}, 'Властивості: Звуки'),
                field('Звукова схема', select('sound_scheme', kernel.boot.soundSchemes, s.sound_scheme, {
                    label: 'Звукова схема',
                    onPick: (v) => { update({ sound_scheme: v }); play('info', v); },
                }), h('p', { class: 'small' }, 'Звуки синтезує Web Audio API (генератори коливань і огинаюча гучності) — аудіофайли не завантажуються. '
                    + 'Браузер дозволяє звук лише після першої дії користувача на сторінці.')),
                field('Події', h('div', { class: 'list-wrap cp-sounds' }, h('table', { class: 'grid-table' },
                    h('thead', {}, h('tr', {}, h('th', {}, 'Подія'), h('th', {}, 'Звук'), h('th', {}, ''))), h('tbody', {}, ...rows))), status),
                saveNote(),
            );
        };

        // ---------- Обліковий запис і права ----------
        const renderAccount = () => {
            const s = kernel.session;
            const roles = Object.keys(kernel.boot.roleLabels);
            const matrix = h('table', { class: 'grid-table perm-table' },
                h('thead', {}, h('tr', {}, h('th', {}, 'Право'), ...roles.map((r) => h('th', { class: r === s.role ? 'current' : '' }, kernel.boot.roleLabels[r])))),
                h('tbody', {}, ...Object.entries(kernel.boot.permissionLabels).map(([perm, label]) => h('tr', {}, h('td', {}, label),
                    ...roles.map((r) => {
                        const allowed = roleAllows(r, perm);
                        return h('td', { class: (r === s.role ? 'current ' : '') + (allowed ? 'yes' : 'no') }, allowed ? '✔' : '✖');
                    })))));
            let action;
            if (s.guestSession) {
                action = h('div', { class: 'note' }, 'Ви працюєте в гостьовому сеансі без облікового запису. Увійдіть або зареєструйтеся, щоб отримати повні права.',
                    h('div', {}, h('button', { type: 'button', class: 'btn btn-primary', onclick: () => shell.logout() }, 'Перейти до входу')));
            } else if (s.restricted) {
                const pw = h('input', { type: 'password', class: 'input', placeholder: 'Пароль облікового запису', 'aria-label': 'Пароль' });
                const unlock = async () => {
                    try {
                        const data = await api('POST', '/api/session/unlock', { password: pw.value });
                        kernel.setSession(data);
                        shell.applySettings(data.settings);
                        render();
                    } catch (e) { errorBox('Гостьовий режим', e); }
                };
                pw.addEventListener('keydown', (e) => { if (e.key === 'Enter') unlock(); });
                action = h('div', { class: 'note warn' }, h('p', {}, 'Увімкнено гостьовий режим: права обмежено до ролі «Гість». Для виходу введіть пароль.'),
                    h('div', { class: 'inline' }, pw, h('button', { type: 'button', class: 'btn btn-primary', onclick: unlock }, 'Вийти з гостьового режиму')));
            } else {
                action = h('div', { class: 'note' }, h('p', {}, 'Гостьовий режим тимчасово обмежує права цього сеансу: не можна видаляти файли й зберігати налаштування. Вийти з нього можна лише з паролем.'),
                    h('button', { type: 'button', class: 'btn', onclick: async () => {
                        if (!(await confirmBox('Гостьовий режим', 'Обмежити права цього сеансу до ролі «Гість»?', 'question'))) return;
                        try { kernel.setSession(await api('POST', '/api/session/restrict')); render(); } catch (e) { errorBox('Гостьовий режим', e); }
                    } }, 'Увімкнути гостьовий режим'));
            }
            pane.replaceChildren(
                h('h2', {}, 'Обліковий запис і права'),
                h('div', { class: 'account-card' }, h('span', { html: icon(s.role === 'guest' ? 'guest' : 'user', 48) }),
                    h('div', {}, h('b', {}, s.name), h('div', {}, s.user?.email ?? 'без облікового запису'),
                        h('div', {}, 'Роль: ', h('span', { class: 'role-badge role-' + s.role }, s.roleLabel),
                            s.restricted ? ` (власна роль: ${kernel.boot.roleLabels[s.baseRole]})` : ''),
                        h('div', { class: 'small' }, `Домашня папка: ${disk.subject.home ?? '—'}`
                            + (disk.subject.guest ? ' — тимчасовий профіль гостя, видаляється після виходу' : ' (rwx------)')))),
                action,
                h('h3', {}, 'Матриця прав (стовпець поточної ролі виділено)'), h('div', { class: 'table-scroll' }, matrix),
                h('p', { class: 'small' }, 'Права ролі перевіряє сервер Laravel (middleware os.can), а доступ до кожного файла — біти rwx на сервері '
                    + '(власник / користувачі / гості). Адміністратор — root: обходить rwx, але не змінює системні файли.'),
            );
        };
        const roleAllows = (role, perm) => (kernel.boot.matrix?.[perm] ?? []).includes(role);

        // ---------- Користувачі (адміністратор) ----------
        const renderUsers = async () => {
            pane.replaceChildren(h('h2', {}, 'Користувачі'), h('p', {}, 'Завантаження…'));
            let res;
            try { res = await api('GET', '/api/users'); } catch (e) { return e.name === 'AbortError' ? null : errorBox('Користувачі', e); }
            const table = h('table', { class: 'grid-table' }, h('thead', {}, h('tr', {}, ...['Ім’я', 'Email', 'Роль', 'Подій', 'Створено', ''].map((x) => h('th', {}, x)))), h('tbody'));
            for (const u of res.data) {
                const self = u.id === kernel.session.user?.id;
                const roleSelect = h('select', { class: 'input', disabled: self, 'aria-label': `Роль ${u.email}` },
                    // Роль облікового запису — лише user або admin; «Гість» — це сеанс без входу або гостьовий режим
                    ...kernel.boot.accountRoles.map((r) => h('option', { value: r, selected: r === u.role }, kernel.boot.roleLabels[r])));
                roleSelect.addEventListener('change', async () => {
                    try { await api('PATCH', `/api/users/${u.id}`, { role: roleSelect.value }); renderUsers(); }
                    catch (e) { roleSelect.value = u.role; errorBox('Зміна ролі', e); }
                });
                const del = h('button', { type: 'button', class: 'btn btn-small', disabled: self }, 'Видалити');
                del.addEventListener('click', async () => {
                    if (!(await confirmBox('Видалення користувача', `Видалити обліковий запис ${u.email}? Події журналу збережуться.`, 'warning'))) return;
                    try { await api('DELETE', `/api/users/${u.id}`); renderUsers(); } catch (e) { errorBox('Видалення користувача', e); }
                });
                table.tBodies[0].append(h('tr', {}, h('td', {}, u.name + (self ? ' (ви)' : '')), h('td', {}, u.email), h('td', {}, roleSelect),
                    h('td', { class: 'num' }, u.events), h('td', {}, u.created), h('td', {}, del)));
            }
            const counts = Object.entries(res.counts).map(([r, n]) => `${kernel.boot.roleLabels[r]}: ${n}`).join(' · ');
            if (tab === 'users') pane.replaceChildren(h('h2', {}, 'Користувачі'), h('p', { class: 'small' }, counts), h('div', { class: 'list-wrap' }, table),
                h('p', { class: 'small' }, 'Ролі облікових записів: адміністратор або користувач. Права гостя мають сеанс без входу та гостьовий режим. Власну роль змінити не можна; останнього адміністратора понизити не можна.'));
        };

        // ---------- Про систему ----------
        const renderAbout = () => {
            const b = kernel.boot;
            const u = disk.usage();
            const rows = [
                ['Версія', `Vikno OS ${b.version}`], ['Сервер', `Laravel ${b.laravel}, PHP ${b.php}`],
                ['Завантаження', shell.bootEntry ? `${shell.bootEntry.label} (${shell.bootEntry.flags.map((f) => '/' + f).join(' ')})` : '—'],
                ['Користувач', `${kernel.session.name} (${kernel.session.roleLabel})`],
                ['Диск C:', `сервер (fs_nodes), ${formatBytes(u.used)} з ${formatBytes(u.quota)}`],
                ['Пам’ять (модель)', `${formatBytes(kernel.ramLimit)}, підкачка: ${formatBytes(kernel.swapUsed())}`],
                ['Процесор', `${navigator.hardwareConcurrency ?? '?'} логічних ядер (ОС використовує головний потік + Web Workers)`],
                ['Екран', `${innerWidth} × ${innerHeight}`], ['Браузер', navigator.userAgent.match(/(Firefox|Edg|Chrome|Safari)\/[\d.]+/)?.[0] ?? navigator.userAgent],
                ['Процесів', kernel.processes.size],
            ];
            pane.replaceChildren(h('div', { class: 'about' }, h('span', { html: icon('computer', 64) }),
                h('div', {}, h('h2', {}, 'Vikno OS'), h('p', {}, 'Веб-ОС: ядро з процесами, сигналами й планувальником, віконний менеджер, '
                    + 'багатокористувацька файлова система з правами rwx, завантажувач з boot.ini і лабораторія алгоритмів ОС.'),
                    h('dl', { class: 'tm-stats' }, ...rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
                    h('p', { class: 'small' }, 'Курсова робота · Laravel + Blade + JavaScript, 2026'))));
        };

        const render = kernel.track(proc, () => {
            // Фокус повертається на той самий елемент керування після перемальовування (клавіатурна навігація)
            const focusKey = pane.contains(document.activeElement) ? document.activeElement.dataset?.key : null;
            stopPreview?.();
            stopPreview = null;
            tickClock = null;
            if (!sections().some(([id]) => id === tab)) tab = 'display';
            renderNav();
            ({ display: renderDisplay, mouse: renderMouse, taskbar: renderTaskbar, datetime: renderDatetime, sounds: renderSounds,
                account: renderAccount, users: renderUsers, about: renderAbout })[tab]();
            if (focusKey) pane.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus();
            for (const list of pane.querySelectorAll('.cp-list')) {
                const selected = list.querySelector('.selected');
                if (selected) list.scrollTop = Math.max(0, selected.offsetTop - list.clientHeight / 2);
            }
        });
        const win = wm.open({ proc, title: 'Налаштування', icon: 'settings', width: 820, height: 560, content: body });
        // Підписки знімає ядро під час завершення процесу (навіть після SIGKILL)
        kernel.watch(proc, 'session', render);
        kernel.onExit(proc, disk.subscribe(() => { if (tab === 'account' || tab === 'about') render(); }));
        kernel.onExit(proc, () => stopPreview?.());
        kernel.interval(proc, () => tickClock?.(), 1000);
        proc.onArgs = (a) => {
            if (!a.tab) return;
            tab = TAB_ALIASES[a.tab] ?? a.tab;
            if (a.page) page = a.page;
            render();
        };
        render();
        return win;
    },
};
