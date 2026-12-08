// Блокнот: створення, відкриття та збереження текстових файлів на диску C: (сервер).
// Файл без права запису (w) відкривається лише для читання — наприклад boot.ini для не-адміністратора.
import { h, dialog, errorBox, filePicker, contextMenu } from '../ui.js';

export default {
    id: 'notepad',
    title: 'Блокнот',
    icon: 'notepad',

    launch(ctx, proc, args = {}) {
        const { disk, wm, kernel } = ctx;
        let fileId = null;
        let saved = '';
        let wrap = true;

        const area = h('textarea', { class: 'notepad-area', spellcheck: 'false', 'aria-label': 'Текст документа' });
        const status = h('div', { class: 'statusbar' });
        const menu = h('div', { class: 'menubar' });
        const body = h('div', { class: 'notepad' }, menu, area, status);

        const name = () => (fileId ? disk.get(fileId)?.name ?? 'Без назви' : 'Без назви');
        const isDirty = () => area.value !== saved;
        const refreshTitle = () => {
            proc.dirty = isDirty();
            win.setTitle(`${proc.dirty ? '*' : ''}${name()} — Блокнот`);
        };
        const refreshStatus = () => {
            const pos = area.selectionStart ?? 0;
            const before = area.value.slice(0, pos).split('\n');
            const node = fileId ? disk.get(fileId) : null;
            status.textContent = `Рядок ${before.length}, стовпець ${before.at(-1).length + 1} · ${area.value.length} симв. · `
                + (node ? `${disk.path(fileId)} · ${node.modeText} ${node.owner}` : 'файл не збережено')
                + (area.readOnly ? ' · лише читання' : '');
        };

        const load = async (id) => {
            const node = disk.get(id);
            if (!node || node.type !== 'file') return;
            area.value = 'Читання з диска…';
            area.readOnly = true;
            try {
                const content = await disk.read(id);
                fileId = id;
                area.value = content;
                saved = content;
                area.readOnly = !node.perms.w;
            } catch (e) {
                area.value = saved;
                area.readOnly = false;
                errorBox('Блокнот', e);
            }
            refreshTitle();
            refreshStatus();
        };

        const saveTo = async (asNew) => {
            try {
                if (!asNew && fileId && disk.get(fileId)) {
                    await disk.write(fileId, area.value);
                } else {
                    const start = fileId ? disk.get(fileId)?.parent : disk.docs;
                    const target = await filePicker(disk, { title: 'Зберегти як', mode: 'save', dir: start, name: fileId ? name() : 'Новий документ.txt' });
                    if (!target) return false;
                    if (target.id) {
                        const ok = await dialog({ parent: proc, title: 'Зберегти як', type: 'warning', message: `«${target.name}» уже існує. Замінити?`,
                            buttons: [{ label: 'Так', value: true, primary: true }, { label: 'Ні', value: false }] });
                        if (!ok) return false;
                        await disk.write(target.id, area.value);
                        fileId = target.id;
                    } else {
                        fileId = (await disk.create(target.dir, target.name, 'file', area.value)).id;
                    }
                }
                saved = area.value;
                area.readOnly = !disk.get(fileId)?.perms.w;
                refreshTitle();
                refreshStatus();
                return true;
            } catch (e) {
                errorBox('Блокнот', e);
                return false;
            }
        };

        const confirmDiscard = async () => {
            if (!isDirty()) return true;
            const answer = await dialog({
                parent: proc, title: 'Блокнот', type: 'warning', message: `Зберегти зміни у файлі «${name()}»?`,
                buttons: [{ label: 'Зберегти', value: 'save', primary: true }, { label: 'Не зберігати', value: 'discard' }, { label: 'Скасувати', value: null }],
            });
            if (answer === 'save') return saveTo(false);
            return answer === 'discard';
        };

        const actions = {
            new: async () => { if (await confirmDiscard()) { fileId = null; area.value = ''; saved = ''; area.readOnly = false; refreshTitle(); refreshStatus(); } },
            open: async () => {
                if (!(await confirmDiscard())) return;
                const f = await filePicker(disk, { title: 'Відкрити', mode: 'open', dir: fileId ? disk.get(fileId)?.parent : disk.docs });
                if (f?.id) await load(f.id);
            },
            save: () => saveTo(false),
            saveAs: () => saveTo(true),
            wrap: () => { wrap = !wrap; area.classList.toggle('nowrap', !wrap); },
            close: () => win.close(),
        };

        const menus = {
            'Файл': [
                { label: 'Новий', action: actions.new }, { label: 'Відкрити…', action: actions.open },
                { label: 'Зберегти (Ctrl+S)', action: actions.save }, { label: 'Зберегти як…', action: actions.saveAs }, '-',
                { label: 'Закрити', action: actions.close },
            ],
            'Формат': [{ label: 'Перенесення слів', action: actions.wrap }],
        };
        for (const [label, items] of Object.entries(menus)) {
            const btn = h('button', { type: 'button' }, label);
            btn.addEventListener('click', () => {
                const r = btn.getBoundingClientRect();
                contextMenu(r.left, r.bottom, items.map((item) => (item === '-' ? item : { ...item, action: kernel.track(proc, item.action) })));
            });
            menu.append(btn);
        }

        // Обробники введення зараховуються процесу Блокнота в диспетчері завдань
        kernel.listen(proc, area, 'input', () => { refreshTitle(); refreshStatus(); });
        kernel.listen(proc, area, 'click', refreshStatus);
        kernel.listen(proc, area, 'keyup', refreshStatus);
        kernel.listen(proc, area, 'keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); actions.save(); }
            if (e.key === 'Tab' && !area.readOnly) { e.preventDefault(); area.setRangeText('    ', area.selectionStart, area.selectionEnd, 'end'); refreshTitle(); }
        });

        const win = wm.open({
            proc, title: 'Без назви — Блокнот', icon: 'notepad', width: 560, height: 400, content: body,
            memory: () => area.value.length * 2,
            onClose: confirmDiscard,
        });
        proc.onArgs = (a) => { if (a.file) load(a.file); };
        if (args.file) load(args.file); else { refreshTitle(); refreshStatus(); }
        setTimeout(() => area.focus(), 30);
        return win;
    },
};
