// Провідник: навігація диском C:, створення, перейменування, вирізання/вставлення (переміщення),
// видалення в кошик, відновлення, властивості (власник, права rwx, chmod/chown, кластери на диску).
// Права перевіряє сервер; інтерфейс лише показує, що дозволено (стовпці «Власник» і «Права»).
import { TRASH, formatBytes, modeString, octal } from '../fs.js';
import { fileKind } from '../software.js';
import { icon } from '../icons.js';
import { h, contextMenu, confirmBox, promptBox, errorBox, dialog, onDoubleClick } from '../ui.js';

const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const typeOf = (n) => (n.type === 'dir' ? (n.home ? 'Домашня папка' : 'Папка') : n.system ? 'Системний файл' : fileKind(n).label);
const CLASS_LABEL = { owner: 'власник', group: 'користувачі', other: 'гості' };

let clipboard = null; // { id, name } — спільний для всіх вікон Провідника, як буфер обміну ОС

export default {
    id: 'explorer',
    title: 'Провідник',
    icon: 'computer',

    launch(ctx, proc, args = {}) {
        const { disk, wm, kernel, shell } = ctx;
        let dir = args.dir === TRASH || disk.canEnter(args.dir) ? args.dir : disk.root;
        let selected = null;
        const back = [];
        const inTrashView = () => disk.inTrash(dir);

        const btn = (label, ic, action) => {
            const b = h('button', { type: 'button', class: 'tool' }, h('span', { html: icon(ic, 16) }), h('span', {}, label));
            b.addEventListener('click', kernel.track(proc, action));
            return b;
        };
        const tools = {
            back: btn('Назад', 'back', () => { if (back.length) { dir = back.pop(); selected = null; render(); } }),
            up: btn('Вгору', 'up', () => { const p = disk.get(dir)?.parent; if (p !== null && p !== undefined && !disk.get(dir)?.trashTop) go(p); else if (dir !== TRASH && inTrashView()) go(TRASH); }),
            refresh: btn('Оновити', 'reboot', () => disk.load()),
            mkdir: btn('Нова папка', 'folder', () => create('dir')),
            touch: btn('Новий файл', 'file', () => create('file')),
            rename: btn('Перейменувати', 'notepad', () => rename()),
            cut: btn('Вирізати', 'cut', () => cut()),
            paste: btn('Вставити', 'paste', () => paste()),
            remove: btn('Видалити', 'trash', () => remove()),
            props: btn('Властивості', 'info', () => properties()),
            restore: btn('Відновити', 'folder-open', () => restore()),
            empty: btn('Очистити кошик', 'trash-full', () => emptyTrash()),
        };
        const toolbar = h('div', { class: 'toolbar' }, ...Object.values(tools));
        const address = h('input', { class: 'input address', readonly: true, 'aria-label': 'Адреса' });
        const tree = h('nav', { class: 'tree', 'aria-label': 'Папки' });
        const table = h('table', { class: 'grid-table' },
            h('thead', {}, h('tr', {}, ...['Ім’я', 'Тип', 'Розмір', 'Власник', 'Права', 'Змінено'].map((x, i) => h('th', { class: i === 2 ? 'num' : '' }, x)))),
            h('tbody'));
        const listWrap = h('div', { class: 'list-wrap', tabindex: 0 }, table);
        const usageBar = h('div', { class: 'usage', title: 'Квота диска' }, h('span'));
        const status = h('div', { class: 'statusbar' });
        const body = h('div', { class: 'explorer' }, toolbar,
            h('div', { class: 'addressbar' }, h('span', {}, 'Адреса'), address),
            h('div', { class: 'explorer-main' }, tree, listWrap),
            h('div', { class: 'statusbar-wrap' }, status, usageBar));

        const go = (id) => {
            if (id !== TRASH && !disk.canEnter(id)) {
                const n = disk.get(id);
                return errorBox('Провідник', { status: 403, message: `Доступ заборонено: «${n?.name ?? id}» (${n?.modeText ?? ''}).\nДля входу в папку потрібні права r і x для вашого класу доступу.` });
            }
            if (id !== dir) back.push(dir);
            dir = id;
            selected = null;
            render();
        };
        const attempt = async (fn) => { try { await fn(); } catch (e) { errorBox('Провідник', e); } };

        const open = (n) => {
            if (n.type === 'dir') go(n.id);
            else if (disk.inTrash(n.id)) errorBox('Провідник', { message: 'Файл у кошику. Спочатку відновіть його.' });
            else shell.open(n, proc);
        };

        const create = async (type) => {
            const name = await promptBox(type === 'dir' ? 'Нова папка' : 'Новий файл', 'Введіть ім’я:', type === 'dir' ? 'Нова папка' : 'Новий документ.txt');
            if (name === null) return;
            await attempt(async () => { selected = (await disk.create(dir, name, type, '')).id; render(); });
        };
        const rename = async () => {
            const n = disk.get(selected);
            if (!n) return;
            const name = await promptBox('Перейменування', `Нове ім’я для «${n.name}»:`, n.name);
            if (name !== null) await attempt(() => disk.rename(n.id, name));
        };
        const cut = () => {
            const n = disk.get(selected);
            if (!n) return;
            clipboard = { id: n.id, name: n.name };
            render();
        };
        const paste = () => {
            if (!clipboard) return;
            const item = clipboard;
            return attempt(async () => { await disk.move(item.id, dir); clipboard = null; selected = item.id; render(); });
        };
        const remove = async () => {
            const n = disk.get(selected);
            if (!n) return;
            const permanent = disk.inTrash(n.id);
            // Без права видалення не питаємо підтвердження: запит іде на сервер, який сам відмовляє й пише fs.denied у журнал
            if (!kernel.can('files.delete')) return attempt(() => disk.remove(n.id));
            const ok = await confirmBox(permanent ? 'Остаточне видалення' : 'Видалення',
                permanent ? `Видалити «${n.name}» назавжди? Відновити буде неможливо.` : `Перемістити «${n.name}» у Кошик?`, 'warning');
            if (ok) await attempt(async () => { await disk.remove(n.id); selected = null; });
        };
        const restore = () => {
            const n = disk.get(selected);
            if (!n?.trashTop) return errorBox('Провідник', { message: 'Відновити можна лише об’єкт верхнього рівня кошика.' });
            return attempt(async () => { await disk.restore(n.id); selected = null; });
        };
        const emptyTrash = async () => {
            const count = disk.children(TRASH).length;
            if (!count) return;
            if (await confirmBox('Кошик', `Видалити всі об’єкти (${count}) назавжди?`, 'warning')) await attempt(() => disk.emptyTrash());
        };

        // ---------- Властивості: власник, права, кластери ----------
        const properties = async () => {
            const n = disk.get(selected) ?? disk.get(dir);
            if (!n || n.id === TRASH) return;
            const mayChmod = !n.system && n.parent !== null && (n.class === 'owner' || disk.subject.root);
            const bits = h('table', { class: 'grid-table perm-bits' },
                h('thead', {}, h('tr', {}, h('th', {}, ''), ...['r', 'w', 'x'].map((b) => h('th', {}, b)))),
                h('tbody', {}, ...[['owner', 'Власник', 6], ['group', 'Користувачі', 3], ['other', 'Гості', 0]].map(([cls, label, shift]) =>
                    h('tr', { class: n.class === cls ? 'current' : '' }, h('td', {}, label + (n.class === cls ? ' (ви)' : '')),
                        ...[4, 2, 1].map((bit) => h('td', {}, h('input', { type: 'checkbox', dataset: { bit: bit << shift }, checked: Boolean(n.mode & (bit << shift)), disabled: !mayChmod, 'aria-label': `${label}: ${bit}` })))))));
            const sticky = n.type === 'dir' ? h('label', { class: 'check' }, h('input', { type: 'checkbox', dataset: { bit: 0o1000 }, checked: Boolean(n.mode & 0o1000), disabled: !mayChmod }), ' Sticky-біт (t): змінювати лише власні файли') : null;
            const modeOut = h('code', {}, `${octal(n.mode)} (${n.modeText})`);
            const collect = () => [...extra.querySelectorAll('input[data-bit]')].reduce((m, i) => (i.checked ? m | Number(i.dataset.bit) : m), 0);
            const runs = ctx.blocks?.runs(n.id) ?? [];
            const extra = h('div', { class: 'props' },
                h('dl', { class: 'tm-stats' },
                    h('dt', {}, 'Розташування'), h('dd', {}, disk.path(n.id)),
                    h('dt', {}, 'Тип'), h('dd', {}, typeOf(n)),
                    h('dt', {}, 'Розмір'), h('dd', {}, formatBytes(disk.size(n))),
                    h('dt', {}, 'Власник'), h('dd', {}, n.owner),
                    h('dt', {}, 'Ваш клас доступу'), h('dd', {}, disk.subject.root ? 'адміністратор (root): права не обмежують' : CLASS_LABEL[n.class]),
                    h('dt', {}, 'Права'), h('dd', {}, modeOut),
                    h('dt', {}, 'Кластери'), h('dd', {}, runs.length ? `${runs.map(([a, b]) => (a === b ? a : `${a}–${b}`)).join(', ')} (${runs.length} фрагм.)` : '—'),
                    h('dt', {}, 'Створено'), h('dd', {}, fmtDate(n.created)),
                ),
                bits, sticky,
                n.system ? h('p', { class: 'small' }, 'Системний об’єкт: права, власника й ім’я змінювати не можна.') : !mayChmod ? h('p', { class: 'small' }, 'Змінювати права може лише власник або адміністратор.') : null);
            extra.addEventListener('change', () => { const m = collect(); modeOut.textContent = `${octal(m)} (${modeString(m, n.type)})`; });

            let ownerSelect = null;
            let recursive = null;
            if (disk.subject.root && !n.system && !n.home && n.parent !== null) {
                try {
                    const users = await ctx.api('GET', '/api/users');
                    ownerSelect = h('select', { class: 'input', 'aria-label': 'Новий власник' }, h('option', { value: '' }, '— не змінювати —'),
                        ...users.data.map((u) => h('option', { value: u.id, selected: u.id === n.ownerId }, `${u.name} (${u.email})`)));
                    recursive = n.type === 'dir' ? h('input', { type: 'checkbox' }) : null;
                    extra.append(h('div', { class: 'inline' }, 'chown (лише root): ', ownerSelect, recursive ? h('label', { class: 'check' }, recursive, ' рекурсивно') : null));
                } catch { /* список користувачів недоступний */ }
            }

            const answer = await dialog({ title: `Властивості: ${n.name}`, message: '', type: n.type === 'dir' ? 'folder' : 'file', width: 460, extra,
                buttons: mayChmod || ownerSelect ? [{ label: 'Застосувати', value: true, primary: true }, { label: 'Скасувати', value: null }] : [{ label: 'Закрити', value: null, primary: true }] });
            if (answer !== true) return;
            await attempt(async () => {
                const mode = collect();
                if (mayChmod && mode !== (n.mode & 0o1777)) await disk.chmod(n.id, octal(mode));
                const owner = Number(ownerSelect?.value);
                if (owner && owner !== n.ownerId) await disk.chown(n.id, owner, Boolean(recursive?.checked));
            });
        };

        // ---------- відмальовування ----------
        const renderTree = () => {
            const item = (n, depth, label, ic) => {
                const locked = !disk.canEnter(n.id);
                const b = h('button', { type: 'button', class: 'tree-item' + (n.id === dir ? ' active' : '') + (locked ? ' locked' : ''), style: `padding-left:${6 + depth * 14}px` },
                    h('span', { html: icon(locked ? 'folder-locked' : ic, 16) }), h('span', {}, label ?? n.name));
                b.addEventListener('click', () => go(n.id));
                return b;
            };
            const nodes = [item(disk.get(disk.root), 0, 'Диск C:', 'computer')];
            const walk = (id, depth) => {
                for (const c of disk.children(id).filter((x) => x.type === 'dir')) {
                    nodes.push(item(c, depth, null, c.id === disk.shared ? 'folder-shared' : c.id === dir ? 'folder-open' : 'folder'));
                    if (depth < 4 && disk.canEnter(c.id)) walk(c.id, depth + 1);
                }
            };
            walk(disk.root, 1);
            const trashItem = h('button', { type: 'button', class: 'tree-item' + (dir === TRASH ? ' active' : '') },
                h('span', { html: icon(disk.children(TRASH).length ? 'trash-full' : 'trash', 16) }), h('span', {}, 'Кошик'));
            trashItem.addEventListener('click', () => go(TRASH));
            tree.replaceChildren(...nodes, trashItem);
        };

        const render = kernel.track(proc, () => {
            // Папку могли видалити або права змінилися (гостьовий режим, chmod) — повертаємося додому
            if (dir !== TRASH && !disk.canEnter(dir)) { dir = disk.canEnter(disk.home) ? disk.home : disk.root; selected = null; }
            const items = disk.children(dir);
            const trashView = inTrashView();
            address.value = disk.path(dir);
            win?.setTitle(`${dir === disk.root ? 'Мій комп’ютер' : disk.get(dir).name} — Провідник`);
            const tbody = table.tBodies[0];
            tbody.replaceChildren();
            for (const n of items) {
                const locked = n.type === 'dir' && !disk.canEnter(n.id);
                const tr = h('tr', { tabindex: -1, class: (n.id === selected ? 'selected' : '') + (clipboard?.id === n.id ? ' cut' : '') + (locked ? ' locked' : ''), dataset: { id: n.id } },
                    h('td', {}, h('span', { class: 'cell-name' + (n.type === 'file' && fileKind(n).link ? ' is-link' : '') }, h('span', { html: icon(n.type === 'dir' ? (locked ? 'folder-locked' : n.id === disk.shared ? 'folder-shared' : 'folder') : n.system ? 'file-sys' : fileKind(n).icon, 16) }), n.name)),
                    h('td', {}, dir === TRASH ? `з ${n.trashedFrom ?? '—'}` : typeOf(n)),
                    h('td', { class: 'num' }, n.type === 'dir' ? '' : formatBytes(n.size)),
                    h('td', {}, n.owner),
                    h('td', { class: 'mono' }, n.modeText),
                    h('td', {}, fmtDate(dir === TRASH ? n.trashedAt : n.modified)));
                tr.addEventListener('click', () => { selected = n.id; tbody.querySelectorAll('.selected').forEach((x) => x.classList.remove('selected')); tr.classList.add('selected'); updateTools(); });
                onDoubleClick(tr, () => open(n), `explorer:${proc.pid}:${n.id}`);
                tr.addEventListener('contextmenu', (e) => {
                    e.preventDefault();
                    tr.click();
                    contextMenu(e.clientX, e.clientY, trashView ? [
                        n.trashTop ? { label: 'Відновити', icon: 'folder-open', action: restore } : null,
                        { label: 'Видалити назавжди', icon: 'trash', action: remove },
                        '-', { label: 'Властивості', icon: 'info', action: properties },
                    ] : [
                        { label: 'Відкрити', icon: n.type === 'dir' ? 'folder-open' : fileKind(n).icon, action: () => open(n) },
                        n.type === 'file' && /\.(exe|lnk|vpaint)$/i.test(n.name) ? { label: 'Відкрити в Блокноті', icon: 'notepad', action: () => shell.launch('notepad', { file: n.id }, proc) } : null,
                        { label: 'Перейменувати', icon: 'notepad', action: rename, disabled: n.system || n.home },
                        { label: 'Вирізати', icon: 'cut', action: cut, disabled: n.system || n.home },
                        '-',
                        { label: 'Видалити', icon: 'trash', action: remove, disabled: n.system || n.home, hint: kernel.can('files.delete') ? null : 'Роль «Гість» не може видаляти файли — сервер відмовить' },
                        { label: 'Властивості', icon: 'info', action: properties },
                    ]);
                });
                tbody.append(tr);
            }
            if (!items.length) tbody.append(h('tr', {}, h('td', { colspan: 6, class: 'empty' }, dir === TRASH ? 'Кошик порожній' : 'Папка порожня')));
            renderTree();
            const u = disk.usage();
            const here = disk.get(dir);
            status.textContent = `Об’єктів: ${items.length} · ${here?.modeText ? `${here.modeText} ${here.owner}` : ''} · квота ${formatBytes(u.used)} з ${formatBytes(u.quota)}`
                + (clipboard ? ` · у буфері: «${clipboard.name}»` : '')
                + (kernel.can('files.delete') ? '' : ' · гість: видалення заборонене');
            usageBar.firstChild.style.width = Math.min(100, (u.used / Math.max(1, u.quota)) * 100).toFixed(2) + '%';
            updateTools();
        });

        const updateTools = () => {
            const trashView = inTrashView();
            const n = disk.get(selected);
            const here = disk.get(dir);
            for (const key of ['mkdir', 'touch', 'rename', 'cut', 'paste']) tools[key].hidden = trashView;
            tools.restore.hidden = tools.empty.hidden = !trashView;
            tools.back.disabled = !back.length;
            tools.up.disabled = dir === disk.root || dir === TRASH;
            tools.mkdir.disabled = tools.touch.disabled = !here?.perms?.w;
            tools.rename.disabled = tools.cut.disabled = !n || n.system || n.home;
            tools.paste.disabled = !clipboard || !here?.perms?.w;
            tools.remove.disabled = !n || n.system || n.home;
            tools.restore.disabled = !n?.trashTop;
            tools.props.disabled = dir === TRASH && !n;
            tools.remove.classList.toggle('denied', !kernel.can('files.delete'));
            tools.remove.title = kernel.can('files.delete') ? '' : 'Роль «Гість» не може видаляти файли — сервер відмовить';
        };

        kernel.listen(proc, listWrap, 'keydown', (e) => {
            const n = disk.get(selected);
            if (e.key === 'Delete' && n) remove();
            if (e.key === 'F2' && n) rename();
            if (e.key === 'Enter' && n) open(n);
            if (e.key === 'Backspace') tools.back.click();
            if (e.key === 'F5') { e.preventDefault(); disk.load(); }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x' && n) cut();
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') paste();
        });

        const win = wm.open({ proc, title: 'Провідник', icon: dir === TRASH ? 'trash' : 'computer', width: 760, height: 440, content: body });
        kernel.onExit(proc, disk.subscribe(render));
        kernel.watch(proc, 'session', updateTools);
        render();
        return win;
    },
};
