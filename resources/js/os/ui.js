// Допоміжні елементи інтерфейсу: побудова DOM, діалоги, контекстне меню, вибір файлу.
// Діалог — окремий дочірній процес вікна, що його відкрило: завершення батька (навіть SIGKILL)
// закриває діалог, а Promise діалогу завершується значенням null — ніхто не «зависає» в очікуванні.
import { icon } from './icons.js';
import { kernel } from './kernel.js';
import { createClickTracker, isDoubleClick } from './lib/input.js';
import { play } from './sound.js';

export function h(tag, attrs = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs ?? {})) {
        if (v === false || v === null || v === undefined) continue;
        if (k === 'class') el.className = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else el.setAttribute(k, v === true ? '' : v);
    }
    for (const child of children.flat()) {
        if (child === null || child === undefined || child === false) continue;
        el.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return el;
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Інтервал подвійного клацання з налаштувань миші (мс). */
export const doubleClickMs = () => Number(kernel.session?.settings?.double_click_ms) || 500;

let lastKeyed = null;

/**
 * Подвійне клацання за налаштуваннями Vikno OS, а не браузера (lib/input.js).
 * «Клацання» з клавіатури (Enter/Space на кнопці, detail = 0) не рахуються.
 * key — для рядків списків, які перемальовуються після першого клацання: серію клацань
 * тоді веде логічний об’єкт (рядок), а не DOM-елемент, що встиг замінитися.
 */
export function onDoubleClick(el, fn, key = null) {
    const isDouble = key === null ? createClickTracker(doubleClickMs) : null;
    el.addEventListener('click', (e) => {
        if (e.detail === 0) return;
        const click = { time: e.timeStamp, x: e.clientX, y: e.clientY };
        if (isDouble) {
            if (isDouble(click)) fn(e);
            return;
        }
        if (lastKeyed?.key === key && isDoubleClick(lastKeyed, click, doubleClickMs())) {
            lastKeyed = null;
            fn(e);
        } else {
            lastKeyed = { key, ...click };
        }
    });
}

let wm = null;
export function bindWindowManager(manager) { wm = manager; }

/**
 * Модальне вікно з кнопками. buttons: [{label, value, primary}] → Promise зі значенням натиснутої кнопки
 * (null — якщо діалог закрито хрестиком, Escape або процес діалогу завершено).
 */
export function dialog({ title = 'Vikno OS', message = '', type = 'info', buttons = [{ label: 'OK', value: true, primary: true }], input = null, width = 380, extra = null, parent = null }) {
    return new Promise((resolve) => {
        let field = null;
        const body = h('div', { class: 'dlg' },
            h('div', { class: 'dlg-main' },
                h('span', { class: 'dlg-icon', html: icon(type, 32) }),
                h('div', { class: 'dlg-text' },
                    ...String(message).split('\n').map((line) => h('p', {}, line)),
                    input ? (field = h('input', { class: 'input', type: input.type ?? 'text', value: input.value ?? '', 'aria-label': input.label ?? title })) : null,
                    extra,
                ),
            ),
            h('div', { class: 'dlg-buttons' }),
        );
        const win = wm.open({ title, icon: type, width, height: 'auto', modal: true, content: body, resizable: false, parent });
        kernel.onExit(win.proc, () => resolve(null));
        play(type); // звук події зі звукової схеми: info / question / warning / error
        const done = (value) => { resolve(value); win.close(true); };
        for (const b of buttons) {
            const btn = h('button', { class: 'btn' + (b.primary ? ' btn-primary' : ''), type: 'button' }, b.label);
            btn.addEventListener('click', () => done(input && b.value === true ? field.value : b.value));
            body.querySelector('.dlg-buttons').append(btn);
        }
        body.addEventListener('keydown', (e) => {
            // Enter на кнопці натискає саме її (а не головну): інакше «Ні» з фокусом спрацьовувало б як «Так»
            if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
                e.preventDefault();
                done(input ? field.value : buttons.find((b) => b.primary)?.value ?? true);
            }
            if (e.key === 'Escape') done(null);
        });
        setTimeout(() => (field ?? body.querySelector('.btn-primary') ?? body.querySelector('button'))?.focus(), 30);
        if (field) setTimeout(() => field.select(), 40);
    });
}

export const alertBox = (title, message, type = 'info', parent = null) => dialog({ title, message, type, parent });
export const confirmBox = (title, message, type = 'question', yes = 'Так', no = 'Ні') =>
    dialog({ title, message, type, buttons: [{ label: yes, value: true, primary: true }, { label: no, value: false }] }).then(Boolean);
export const promptBox = (title, message, value = '', type = 'question') =>
    dialog({ title, message, type, input: { value }, buttons: [{ label: 'OK', value: true, primary: true }, { label: 'Скасувати', value: null }] });

export function errorBox(title, err, parent = null) {
    const type = err?.name === 'PermissionError' || err?.status === 403 || err?.code === 'EPERM' ? 'warning' : 'error';
    return alertBox(title, err?.message ?? String(err), type, parent);
}

// Контекстне меню в координатах вказівника
let openMenu = null;
export function contextMenu(x, y, items) {
    closeMenu();
    const menu = h('div', { class: 'menu', role: 'menu' });
    for (const item of items) {
        if (!item) continue;
        if (item === '-') { menu.append(h('hr')); continue; }
        const btn = h('button', { type: 'button', role: 'menuitem', class: item.bold ? 'menu-default' : null, disabled: item.disabled ? true : null, title: item.hint ?? null },
            item.icon ? h('span', { class: 'menu-icon', html: icon(item.icon, 16) }) : h('span', { class: 'menu-icon' }), item.label);
        btn.addEventListener('click', () => { closeMenu(); item.action?.(); });
        menu.append(btn);
    }
    document.body.append(menu);
    const r = menu.getBoundingClientRect();
    menu.style.left = Math.max(0, Math.min(x, innerWidth - r.width - 4)) + 'px';
    menu.style.top = Math.max(0, Math.min(y, innerHeight - r.height - 4)) + 'px';
    openMenu = menu;
    setTimeout(() => menu.querySelector('button:not([disabled])')?.focus(), 0);
}
export function closeMenu() { openMenu?.remove(); openMenu = null; }
document.addEventListener('pointerdown', (e) => { if (openMenu && !openMenu.contains(e.target)) closeMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

/** Вікно вибору файлу на диску C: (Відкрити / Зберегти як). Повертає {dir, name, id} або null. */
export function filePicker(disk, { title = 'Відкрити', mode = 'open', dir = disk.docs, name = '' } = {}) {
    return new Promise((resolve) => {
        let current = disk.canEnter(dir) ? dir : disk.home;
        const pathEl = h('div', { class: 'picker-path' });
        const list = h('div', { class: 'list picker-list', tabindex: 0 });
        const nameInput = h('input', { class: 'input', value: name, 'aria-label': 'Ім’я файлу' });
        const note = h('small', { class: 'picker-note' });
        const render = () => {
            pathEl.textContent = disk.path(current);
            list.replaceChildren();
            const parent = disk.get(current)?.parent;
            if (parent !== null && parent !== undefined) list.append(row({ id: parent, name: '..', type: 'dir', perms: { r: true, x: true } }, true));
            for (const n of disk.children(current)) list.append(row(n));
        };
        const row = (n, up = false) => {
            const locked = n.type === 'dir' && !up && !disk.canEnter(n.id);
            const r = h('div', { class: 'list-row' + (locked ? ' locked' : ''), tabindex: -1, title: locked ? 'Доступ заборонено' : null },
                h('span', { class: 'list-icon', html: icon(n.type === 'dir' ? (locked ? 'folder-locked' : 'folder') : 'file', 16) }), h('span', {}, n.name));
            r.addEventListener('click', () => {
                list.querySelectorAll('.selected').forEach((x) => x.classList.remove('selected'));
                r.classList.add('selected');
                if (n.type === 'file') nameInput.value = n.name;
            });
            onDoubleClick(r, () => {
                if (n.type !== 'dir') return finish();
                if (locked) { note.textContent = `Доступ до «${n.name}» заборонено (немає прав r/x).`; return; }
                current = n.id;
                note.textContent = '';
                render();
            });
            return r;
        };
        const finish = () => {
            const value = nameInput.value.trim();
            if (!value) return;
            const existing = disk.children(current).find((n) => n.name.toLowerCase() === value.toLowerCase());
            if (mode === 'open' && (!existing || existing.type !== 'file')) { note.textContent = 'Оберіть наявний файл.'; return; }
            resolve({ dir: current, name: value, id: existing?.id ?? null });
            win.close(true);
        };
        const body = h('div', { class: 'picker' }, pathEl, list, note,
            h('div', { class: 'picker-bottom' }, h('label', {}, 'Ім’я файлу: ', nameInput),
                h('button', { class: 'btn btn-primary', type: 'button', onclick: finish }, mode === 'open' ? 'Відкрити' : 'Зберегти'),
                h('button', { class: 'btn', type: 'button', onclick: () => { resolve(null); win.close(true); } }, 'Скасувати')));
        const win = wm.open({ title, icon: 'folder-open', width: 460, height: 380, modal: true, content: body });
        kernel.onExit(win.proc, () => resolve(null));
        nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(); });
        render();
        setTimeout(() => nameInput.focus(), 30);
    });
}
