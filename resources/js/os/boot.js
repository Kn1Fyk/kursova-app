// Завантаження Vikno OS: POST (самотестування) → менеджер завантаження (меню з boot.ini) →
// ініціалізація ядра (реальні кроки: таблиця процесів, віконний менеджер, монтування диска C:) → оболонка.
// Повне завантаження — під час першого відкриття вкладки й після «Перезавантаження»; інакше — швидке.
import { kernel } from './kernel.js';
import { parseBootIni } from './lib/bootini.js';
import { h } from './ui.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ENTRY_KEY = 'vikno.bootEntry';

export async function runBoot({ bootIni, full, steps }) {
    const config = parseBootIni(bootIni);
    const screen = h('div', { class: 'boot', role: 'status', 'aria-live': 'polite' });
    document.body.append(screen);

    if (full) await post(screen, config);

    const remembered = sessionStorage.getItem(ENTRY_KEY);
    let entry = config.entries.find((e) => e.id === (full ? config.default : remembered))
        ?? config.entries.find((e) => e.id === config.default);
    if (full && config.timeout > 0 && config.entries.length > 1) entry = await menu(screen, config, entry);
    sessionStorage.setItem(ENTRY_KEY, entry.id);
    for (const error of config.errors) kernel.log(`boot.ini: ${error}`);
    kernel.log(`Завантажувач: обрано «${entry.label}» (${entry.flags.map((f) => '/' + f).join(' ')})`);

    const verbose = entry.flags.includes('verbose');
    const view = verbose ? verboseView(screen) : splashView(screen, entry);
    for (const step of steps) {
        view.begin(step.text);
        const t0 = performance.now();
        const result = await step.run({ entry, config });
        const ms = performance.now() - t0;
        kernel.log(`${step.text}${result ? ` — ${result}` : ''} (${ms.toFixed(1)} мс)`);
        view.done(result, ms);
        if (full) await sleep(verbose ? 220 : 120);
    }
    if (verbose) await sleep(full ? 900 : 300);

    screen.classList.add('done');
    setTimeout(() => screen.remove(), 450);
    return { entry, config };
}

/** Самотестування «BIOS»: реальні характеристики браузера. */
async function post(screen, config) {
    const out = h('pre', { class: 'boot-post' });
    screen.replaceChildren(out);
    const line = async (text, ms = 140) => { out.append(text + '\n'); await sleep(ms); };
    await line('Vikno BIOS v2.0  (емуляція в браузері)\nCopyright (C) 2026 Vikno Labs\n', 300);
    await line(`Процесор: ${navigator.hardwareConcurrency ?? '?'} логічних ядер ........................ OK`);
    const counter = document.createTextNode('');
    out.append('Перевірка пам’яті: ', counter, '\n');
    for (let kb = 0; kb <= config.ram; kb += Math.ceil(config.ram / 12)) { counter.data = `${kb} КБ`; await sleep(35); }
    counter.data = `${config.ram} КБ (модель Vikno; пристрій: ${navigator.deviceMemory ? navigator.deviceMemory + ' ГБ' : 'невідомо'}) OK`;
    await line(`Дисплей: ${screen.ownerDocument.defaultView.screen.width}×${screen.ownerDocument.defaultView.screen.height}, масштаб ${devicePixelRatio}x ............ OK`);
    await line(`Мережа: ${navigator.onLine ? 'підключено' : 'немає з’єднання'}`);
    await line('Диск 0: сервер Laravel, файлова система fs_nodes .......... виявлено');
    await line('Завантажувальний сектор: C:\\Система\\boot.ini\n', 400);
}

/** Меню менеджера завантаження зі зворотним відліком timeout. */
function menu(screen, config, initial) {
    return new Promise((resolve) => {
        let index = Math.max(0, config.entries.indexOf(initial));
        let left = config.timeout;
        const list = h('div', { class: 'boot-menu-list', role: 'listbox', 'aria-label': 'Операційні системи' });
        const countdown = h('p', { class: 'boot-countdown' });
        const warnings = config.errors.length
            ? h('div', { class: 'boot-warn' }, h('b', {}, 'Попередження boot.ini:'), ...config.errors.map((e) => h('div', {}, e)))
            : null;
        screen.replaceChildren(h('div', { class: 'boot-menu' },
            h('h1', {}, 'Менеджер завантаження Vikno'),
            h('p', {}, 'Оберіть операційну систему для запуску:'),
            list, countdown,
            h('p', { class: 'boot-hint' }, '↑/↓ — вибір, Enter — запуск. Параметри: C:\\Система\\boot.ini'),
            warnings));
        const render = () => {
            list.replaceChildren(...config.entries.map((entry, i) => {
                const item = h('button', { type: 'button', role: 'option', class: 'boot-entry' + (i === index ? ' selected' : ''), 'aria-selected': String(i === index) }, entry.label);
                item.addEventListener('click', () => { index = i; finish(); });
                return item;
            }));
            countdown.textContent = left === null ? '' : `Автоматичний запуск через ${left} с`;
        };
        const timer = setInterval(() => { if (left !== null && --left <= 0) finish(); else render(); }, 1000);
        const onKey = (e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                index = (index + (e.key === 'ArrowDown' ? 1 : -1) + config.entries.length) % config.entries.length;
                left = null;
                render();
            } else if (e.key === 'Enter') {
                e.preventDefault();
                finish();
            } else {
                left = null;
                render();
            }
        };
        function finish() {
            clearInterval(timer);
            removeEventListener('keydown', onKey);
            resolve(config.entries[index]);
        }
        addEventListener('keydown', onKey);
        render();
    });
}

function splashView(screen, entry) {
    const text = h('span', { class: 'boot-step' }, '');
    const bar = h('div', { class: 'splash-bar' }, h('i'));
    screen.replaceChildren(h('div', { class: 'splash-box' },
        h('b', {}, 'Vikno OS'),
        entry.flags.includes('safemode') ? h('span', { class: 'boot-safe' }, 'Безпечний режим') : null,
        bar, text));
    let done = 0;
    return {
        begin(label) { text.textContent = label + '…'; },
        done() { done++; bar.firstChild.style.width = Math.min(100, done * 17) + '%'; },
    };
}

function verboseView(screen) {
    const out = h('pre', { class: 'boot-log' });
    screen.replaceChildren(out);
    let current = null;
    return {
        begin(label) {
            current = h('div', {}, `[${((performance.now() - kernel.bootTime) / 1000).toFixed(3).padStart(8)}] ${label}… `);
            out.append(current);
        },
        done(result, ms) {
            current.append(h('span', { class: 'ok' }, 'OK'), ` ${result ?? ''} (${ms.toFixed(1)} мс)`);
            out.scrollTop = out.scrollHeight;
        },
    };
}
