// «Встановлення й видалення програм» — аркуш властивостей у стилі панелі керування середини 1990-х:
// запуск майстра встановлення з «дискети» (дистрибутива), список встановлених програм, деінсталяція.
// Видалення програми «для всіх користувачів» дозволене лише адміністратору — C:\Програми належить root.
import { PACKAGES, parseManifest, shortcutName } from '../lib/packages.js';
import { installedPrograms, DESKTOP_DIR } from '../software.js';
import { formatBytes } from '../fs.js';
import { logEvent } from '../api.js';
import { icon } from '../icons.js';
import { h, dialog, errorBox, filePicker, onDoubleClick } from '../ui.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default {
    id: 'programs',
    title: 'Встановлення й видалення програм',
    icon: 'programs',
    singleton: true,

    launch(ctx, proc) {
        const { disk, wm, kernel, shell } = ctx;
        let selected = null; // id пакета й область: "paint:all"
        let tab = 'install';

        const tabs = h('div', { class: 't95-tabs', role: 'tablist' });
        const pane = h('div', { class: 't95-pane' });
        const btnOk = h('button', { type: 'button', class: 'b95 b95-default' }, 'OK');
        const btnClose = h('button', { type: 'button', class: 'b95' }, 'Скасувати');
        const body = h('div', { class: 'w95 ar95' }, tabs, pane, h('div', { class: 'ar95-buttons' }, btnOk, btnClose));
        btnOk.addEventListener('click', () => win.close());
        btnClose.addEventListener('click', () => win.close());

        const keyOf = (p) => `${p.pkg.id}:${p.scope}`;
        const canInstall = () => kernel.can('software.install');

        // ---------- «Встановити…»: майстер пошуку програми встановлення на дискеті ----------
        const findSetups = () => [...disk.nodes.values()]
            .filter((n) => n.type === 'file' && !n.trashed && /setup\.exe$/i.test(n.name))
            .sort((a, b) => disk.path(a.id).localeCompare(disk.path(b.id), 'uk'));

        const installWizard = () => new Promise((resolve) => {
            const content = h('div', { class: 'i95-page' });
            const back = h('button', { type: 'button', class: 'b95' }, '< Назад');
            const next = h('button', { type: 'button', class: 'b95 b95-default' }, 'Далі >');
            const cancel = h('button', { type: 'button', class: 'b95' }, 'Скасувати');
            const wiz = h('div', { class: 'w95 fw95' },
                h('div', { class: 'i95-content' }, h('div', { class: 'i95-art i95-art-small', 'aria-hidden': 'true' }, h('span', { class: 'i95-art-box', html: icon('floppy', 48) })), content),
                h('div', { class: 'i95-buttons' }, back, next, h('span', { class: 'i95-gap' }), cancel));
            const dlg = wm.open({ title: 'Встановлення програми з дискети або компакт-диска', icon: 'setup', width: 500, height: 'auto', modal: true, resizable: false, content: wiz, parent: proc });
            kernel.onExit(dlg.proc, () => resolve(null));
            let select = null;
            const done = (value) => { resolve(value); dlg.close(true); };

            const step1 = () => {
                content.replaceChildren(h('h2', {}, 'Встановлення з носія'),
                    h('p', {}, 'Вставте першу інсталяційну дискету або компакт-диск програми й натисніть «Далі».'),
                    h('p', { class: 'i95-muted' }, 'У Vikno OS роль «дискет» виконує папка C:\\Спільні\\Дистрибутиви: setup.exe містить маніфест пакета.'));
                back.disabled = true;
                next.textContent = 'Далі >';
                next.onclick = step2;
            };
            const step2 = async () => {
                next.disabled = true;
                content.replaceChildren(h('h2', {}, 'Пошук програми встановлення…'), h('p', {}, 'Перевірка дисководу A: і компакт-диска…'));
                await sleep(700);
                if (!kernel.alive(dlg.proc)) return;
                const found = findSetups();
                select = h('select', { class: 's95-select', 'aria-label': 'Програма встановлення' },
                    ...found.map((n) => h('option', { value: n.id }, disk.path(n.id))));
                const browse = h('button', { type: 'button', class: 'b95' }, 'Огляд…');
                browse.addEventListener('click', async () => {
                    const f = await filePicker(disk, { title: 'Огляд', mode: 'open', dir: found[0]?.parent ?? disk.shared });
                    if (!f?.id) return;
                    if (![...select.options].some((o) => o.value === String(f.id))) select.append(h('option', { value: f.id }, disk.path(f.id)));
                    select.value = String(f.id);
                    next.disabled = false;
                });
                content.replaceChildren(h('h2', {}, 'Запуск програми встановлення'),
                    h('p', {}, found.length ? 'Якщо це правильна програма встановлення, натисніть «Готово». Щоб знайти її самостійно, натисніть «Огляд».' : 'Програму встановлення не знайдено. Натисніть «Огляд», щоб указати її вручну.'),
                    h('label', { class: 'i95-field-label' }, 'Командний рядок програми встановлення:'), h('div', { class: 'i95-row' }, select, browse));
                back.disabled = false;
                next.disabled = !found.length;
                next.textContent = 'Готово';
                next.onclick = () => done(Number(select.value) || select.value);
            };
            back.onclick = step1;
            cancel.onclick = () => done(null);
            step1();
        });

        const install = async () => {
            if (!canInstall()) return errorBox('Встановлення програм', { code: 'EPERM', message: 'Гість не може встановлювати програми: роль не має привілею software.install.' }, proc);
            const id = await installWizard();
            if (id === null || id === undefined) return;
            const node = disk.get(id);
            if (node) await shell.open(node, proc);
        };

        // ---------- видалення ----------
        const uninstall = async (entry) => {
            const { pkg, scope, folder, manifest } = entry;
            if (!canInstall()) return errorBox('Видалення програм', { code: 'EPERM', message: 'Гість не може видаляти програми.' }, proc);
            if (scope === 'all' && !disk.subject.root) {
                return errorBox('Видалення програм', { code: 'EPERM', message: `${pkg.title} встановлено для всіх користувачів у C:\\Програми (власник root, drwxr-xr-x).\nВидалити її може лише адміністратор.` }, proc);
            }
            const ok = await dialog({ parent: proc, title: 'Підтвердження видалення', type: 'question',
                message: `Ви дійсно бажаєте повністю видалити «${pkg.title}» і всі її компоненти?`,
                buttons: [{ label: 'Так', value: true, primary: true }, { label: 'Ні', value: false }] });
            if (!ok) return;

            const steps = h('ol', { class: 'u95-steps' });
            const closeBtn = h('button', { type: 'button', class: 'b95 b95-default', disabled: true }, 'OK');
            const view = h('div', { class: 'w95 u95' }, h('p', {}, `Видалення «${pkg.title}» з комп’ютера…`), steps, h('div', { class: 'ar95-buttons' }, closeBtn));
            const dlg = wm.open({ title: 'Видалення програм', icon: 'programs', width: 420, height: 'auto', modal: true, resizable: false, content: view, parent: proc });
            closeBtn.addEventListener('click', () => dlg.close(true));
            const step = (label) => {
                const li = h('li', { class: 'running' }, label);
                steps.append(li);
                return li;
            };
            const sys = (fn) => { const previous = kernel.current; kernel.current = proc; try { return fn(); } finally { kernel.current = previous; } };
            const purge = async (id) => {
                await sys(() => disk.remove(id)); // у кошик
                if (disk.get(id)) await sys(() => disk.remove(id)); // з кошика — остаточно
            };
            let problems = 0;
            try {
                let data = null;
                try { data = parseManifest(await sys(() => disk.read(manifest.id))); } catch { /* пошкоджений маніфест — видаляємо за назвою */ }

                let li = step('Видалення ярликів');
                await sleep(350);
                const lnkPath = data?.shortcut ?? `~\\${DESKTOP_DIR}\\${shortcutName(pkg)}`;
                const lnk = disk.resolve(lnkPath, disk.home);
                if (lnk !== null && disk.get(lnk)?.type === 'file') await purge(lnk);
                li.className = 'ok';

                li = step(`Видалення запису реєстру (${manifest.name})`);
                await sleep(350);
                await purge(manifest.id);
                li.className = 'ok';

                const count = disk.children(folder.id).length;
                li = step(`Видалення файлів програми (${count}) і папки ${folder.name}`);
                await sleep(500);
                await purge(folder.id);
                li.className = 'ok';
                logEvent('app.removed', `${pkg.title} ${pkg.version}: ${data?.folder ?? folder.name}`);
                kernel.log(`Видалено ${pkg.title} ${pkg.version}`);
                if (pkg.web && disk.resolve(`~\\Дані програм\\${entry.web.slug}`, disk.home) !== null) {
                    steps.append(h('li', { class: 'ok' }, `Дані програми (~\\Дані програм\\${entry.web.slug}) залишено — як у Windows, їх можна видалити вручну.`));
                }
                steps.append(h('li', { class: 'ok done' }, 'Програму успішно видалено.'));
            } catch (e) {
                problems++;
                steps.lastElementChild?.classList.replace('running', 'fail');
                steps.append(h('li', { class: 'fail' }, `Деякі елементи не вдалося видалити: ${e.message ?? e}`));
            }
            closeBtn.disabled = false;
            closeBtn.focus();
            selected = null;
            render();
            return problems === 0;
        };

        // ---------- відмальовування ----------
        const renderTabs = () => {
            tabs.replaceChildren(...[['install', 'Встановлення/видалення'], ['about', 'Як це працює']].map(([id, label]) => {
                const b = h('button', { type: 'button', class: 't95-tab' + (tab === id ? ' active' : ''), role: 'tab', 'aria-selected': String(tab === id) }, label);
                b.addEventListener('click', () => { tab = id; render(); });
                return b;
            }));
        };

        const renderInstall = () => {
            const programs = installedPrograms(disk);
            const current = programs.find((p) => keyOf(p) === selected) ?? null;
            const installBtn = h('button', { type: 'button', class: 'b95', disabled: !canInstall(), title: canInstall() ? null : 'Роль «Гість» не має привілею software.install' }, 'Встановити…');
            installBtn.addEventListener('click', kernel.track(proc, install));
            // Сторонні програми (наприклад, від викладача) — ZIP, HTML-сторінка чи папка з цього комп’ютера
            const fromPcBtn = h('button', { type: 'button', class: 'b95', disabled: !canInstall(), title: 'ZIP-архів, HTML-сторінка або папка з index.html' }, 'З комп’ютера…');
            fromPcBtn.addEventListener('click', kernel.track(proc, () => shell.launch('installer', {}, proc)));
            const list = h('div', { class: 'ar95-list', role: 'listbox', tabindex: 0, 'aria-label': 'Встановлені програми' });
            for (const p of programs) {
                const row = h('div', { class: 'ar95-row' + (keyOf(p) === selected ? ' selected' : ''), role: 'option', 'aria-selected': String(keyOf(p) === selected) },
                    h('span', { html: icon(p.pkg.icon, 16) }), h('span', { class: 'ar95-name' }, `${p.pkg.title} ${p.pkg.version}`),
                    h('span', { class: 'ar95-scope' }, p.scope === 'all' ? 'для всіх' : 'лише для мене'));
                row.addEventListener('click', () => { selected = keyOf(p); render(); });
                onDoubleClick(row, () => shell.launch(p.pkg.app, p.pkg.args ?? {}, proc), `programs:${proc.pid}:${keyOf(p)}`);
                list.append(row);
            }
            if (!programs.length) list.append(h('div', { class: 'ar95-empty' }, 'Немає встановлених програм. Натисніть «Встановити…».'));
            const details = current
                ? `${current.pkg.web ? `Веб-програма (пісочниця) · автор ${current.pkg.publisher} · ` : ''}Папка: ${disk.path(current.folder.id)} · ${formatBytes(disk.size(current.folder))} · власник ${current.folder.owner} (${current.folder.modeText})`
                : 'Виберіть програму у списку.';
            const runBtn = h('button', { type: 'button', class: 'b95', disabled: !current }, 'Запустити');
            runBtn.addEventListener('click', () => current && shell.launch(current.pkg.app, current.pkg.args ?? {}, proc));
            const mayRemove = current && canInstall() && (current.scope === 'user' || disk.subject.root);
            const removeBtn = h('button', { type: 'button', class: 'b95', disabled: !current, title: current && !mayRemove ? 'Програму для всіх користувачів видаляє лише адміністратор' : null }, 'Видалити…');
            removeBtn.addEventListener('click', kernel.track(proc, () => current && uninstall(current)));
            const available = Object.values(PACKAGES).filter((pkg) => !programs.some((p) => p.pkg.id === pkg.id));

            pane.replaceChildren(
                h('div', { class: 'ar95-section' }, h('span', { class: 'ar95-icon', html: icon('setup', 32) }),
                    h('div', {}, h('p', {}, 'Щоб встановити програму з дискети, натисніть «Встановити…»; веб-програму з цього комп’ютера (.zip, .html, папка) — «З комп’ютера…».'),
                        available.length ? h('p', { class: 'i95-muted' }, `Доступні дистрибутиви: ${available.map((pkg) => `${pkg.title} ${pkg.version}`).join(', ')}.`) : null,
                        h('div', { class: 'ar95-actions' }, fromPcBtn, installBtn))),
                h('hr', { class: 'ar95-hr' }),
                h('div', { class: 'ar95-section' }, h('span', { class: 'ar95-icon', html: icon('programs', 32) }),
                    h('p', {}, 'Наведені нижче програми можна автоматично видалити. Щоб видалити програму, виберіть її у списку й натисніть «Видалити…».')),
                list,
                h('p', { class: 'ar95-details' }, details),
                h('div', { class: 'ar95-actions' }, runBtn, removeBtn));
        };

        const renderAbout = () => {
            pane.replaceChildren(h('div', { class: 'ar95-about' },
                h('h3', {}, 'Що робить майстер встановлення'),
                h('ol', {},
                    h('li', {}, 'Перевіряє привілей software.install (гість його не має) і вільне місце у квоті диска.'),
                    h('li', {}, 'Створює папку програми: C:\\Програми\\… (для всіх — потрібен root) або ~\\Програми\\… (лише для себе).'),
                    h('li', {}, 'Копіює файли з «дискет» — кожен файл є справжнім системним викликом до сервера (таблиця fs_nodes, права rwx).'),
                    h('li', {}, 'Створює ярлик .lnk у ~\\Робочий стіл.'),
                    h('li', {}, 'Останнім записує маніфест <id>.app — аналог запису в реєстрі. Без нього програма не вважається встановленою (точка фіксації).')),
                h('h3', {}, 'Відкат і збої'),
                h('p', {}, '«Скасувати» або помилка (квота, права) запускають відкат: усе, що встигли скопіювати, видаляється. '
                    + 'Якщо ж завершити майстер сигналом SIGKILL у Диспетчері завдань, процес не встигне прибрати за собою — у папці лишиться «половинка» програми без маніфесту.'),
                h('h3', {}, 'Сторонні веб-програми («З комп’ютера…»)'),
                h('p', {}, 'Інсталятор приймає ZIP-архів, HTML-сторінку або папку з index.html (необов’язковий vikno.json задає назву, версію, значок, вікно й дозволи). '
                    + 'Браузер розпаковує пакет, сервер перевіряє імена, типи й розміри файлів і записує програму однією транзакцією: або вся, або нічого. '
                    + 'Запускається вона в пісочниці (iframe sandbox) як окремий процес: без доступу до сеансу й інших вікон, а її localStorage зберігається у ~\\Дані програм.'),
                h('h3', {}, 'Видалення'),
                h('p', {}, 'Деінсталятор читає маніфест, видаляє ярлик, запис реєстру й папку програми. Програму для всіх користувачів видаляє лише адміністратор.')));
        };

        const render = kernel.track(proc, () => {
            renderTabs();
            if (tab === 'install') renderInstall(); else renderAbout();
        });

        const win = wm.open({ proc, title: 'Встановлення й видалення програм', icon: 'programs', width: 470, height: 500, content: body });
        kernel.onExit(proc, disk.subscribe(render));
        kernel.watch(proc, 'session', render);
        render();
        return win;
    },
};
