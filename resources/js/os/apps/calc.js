// Калькулятор 2.1 — звичайний калькулятор у стилі програм середини 1990-х. Встановлюється майстром
// з дистрибутива; обчислення — скінченний автомат у lib/calc.js (покритий тестами).
import { h, alertBox, contextMenu, errorBox } from '../ui.js';
import { createCalc, press, shown } from '../lib/calc.js';

// [клавіша автомата, напис, клас кольору]
const ROWS = [
    [['MC', 'MC', 'red'], ['7', '7'], ['8', '8'], ['9', '9'], ['/', '/', 'red'], ['sqrt', 'sqrt']],
    [['MR', 'MR', 'red'], ['4', '4'], ['5', '5'], ['6', '6'], ['*', '*', 'red'], ['%', '%']],
    [['MS', 'MS', 'red'], ['1', '1'], ['2', '2'], ['3', '3'], ['-', '-', 'red'], ['inv', '1/x']],
    [['M+', 'M+', 'red'], ['0', '0'], ['neg', '+/-'], ['.', ','], ['+', '+', 'red'], ['=', '=', 'red']],
];
const KEYBOARD = { Enter: '=', '=': '=', Backspace: 'BS', Escape: 'C', Delete: 'CE', ',': '.', '.': '.', '+': '+', '-': '-', '*': '*', '/': '/', '%': '%', r: 'inv', '@': 'sqrt', F9: 'neg' };

export default {
    id: 'calc',
    title: 'Калькулятор',
    icon: 'calc',
    package: 'calc',

    launch(ctx, proc) {
        const { wm, kernel } = ctx;
        let state = createCalc();

        const display = h('output', { class: 'c95-display', 'aria-live': 'polite' }, '0,');
        const memory = h('span', { class: 'c95-mem', title: 'Пам’ять' });
        const menu = h('div', { class: 'm95-bar' });
        const keyButton = ([key, label, tone = 'blue'], extra = '') => h('button', { type: 'button', class: `c95-key c95-${tone}${extra}`, dataset: { key } }, label);
        const top = h('div', { class: 'c95-top' }, memory,
            keyButton(['BS', 'Backspace', 'red'], ' c95-wide'), keyButton(['CE', 'CE', 'red'], ' c95-wide'), keyButton(['C', 'C', 'red'], ' c95-wide'));
        const grid = h('div', { class: 'c95-grid' }, ...ROWS.flat().map((k, i) => keyButton(k, i % 6 === 0 ? ' c95-memkey' : '')));
        const body = h('div', { class: 'w95 c95', tabindex: 0 }, menu, h('div', { class: 'c95-face' }, display, top, grid));

        const render = () => {
            const text = shown(state);
            display.textContent = state.error || text.includes(',') || text.includes('e') ? text : `${text},`;
            memory.textContent = state.memory !== 0 ? 'M' : '';
        };
        const input = (key) => { state = press(state, key); render(); };

        kernel.listen(proc, body, 'click', (e) => {
            const key = e.target.closest('[data-key]')?.dataset.key;
            if (key) input(key);
        });
        kernel.listen(proc, body, 'keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') { e.preventDefault(); actions.copy(); return; }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') { e.preventDefault(); actions.paste(); return; }
            const key = /^\d$/.test(e.key) ? e.key : KEYBOARD[e.key];
            if (!key) return;
            e.preventDefault();
            input(key);
            const btn = body.querySelector(`[data-key="${CSS.escape(key)}"]`);
            btn?.classList.add('pressed');
            setTimeout(() => btn?.classList.remove('pressed'), 110);
        });

        const actions = {
            copy: async () => {
                try { await navigator.clipboard.writeText(shown(state)); } catch (e) { errorBox('Калькулятор', { message: `Не вдалося скопіювати: ${e.message}` }, proc); }
            },
            paste: async () => {
                try {
                    const text = await navigator.clipboard.readText();
                    for (const ch of text.trim()) {
                        const key = /\d/.test(ch) ? ch : KEYBOARD[ch];
                        if (key) state = press(state, key);
                    }
                    render();
                } catch (e) {
                    errorBox('Калькулятор', { message: `Буфер обміну недоступний: ${e.message}` }, proc);
                }
            },
            about: () => alertBox('Про Калькулятор', 'Калькулятор 2.1\n© Vikno Labs, 1995 (навчальна реконструкція)\n\nДії виконуються зліва направо: 2 + 3 × 4 = 20.\nКлавіатура: цифри, + − * /, Enter, Esc (C), Del (CE), Backspace, % , R (1/x), @ (√), F9 (±).', 'info', proc),
        };
        const menus = {
            'Правка': [{ label: 'Копіювати (Ctrl+C)', action: actions.copy }, { label: 'Вставити (Ctrl+V)', action: actions.paste }],
            'Довідка': [{ label: 'Про Калькулятор', action: actions.about }],
        };
        for (const [label, items] of Object.entries(menus)) {
            const btn = h('button', { type: 'button' }, label);
            btn.addEventListener('click', () => {
                const r = btn.getBoundingClientRect();
                contextMenu(r.left, r.bottom, items.map((item) => ({ ...item, action: kernel.track(proc, item.action) })));
            });
            menu.append(btn);
        }

        const win = wm.open({ proc, title: 'Калькулятор', icon: 'calc', width: 280, height: 'auto', resizable: false, content: body });
        render();
        setTimeout(() => body.focus({ preventScroll: true }), 30);
        return win;
    },
};
