// Майстер встановлення в стилі інсталяторів середини 1990-х: синій градієнт на все вікно з назвою програми,
// поверх нього — покроковий майстер: ліцензія → для кого встановлювати → компоненти → копіювання з «дискет».
// Встановлення — справжні системні виклики до диска C: (права rwx, квота); маніфест <id>.app записується
// останнім (точка фіксації), а «Скасувати» чи помилка повертають диск до початкового стану (відкат).
import { PACKAGES, planInstall, fakeBinary, readmeText, licenseText, makeManifest, manifestName, shortcutName } from '../lib/packages.js';
import { PROGRAMS_DIR, DESKTOP_DIR, isInstalled } from '../software.js';
import { formatBytes } from '../fs.js';
import { logEvent } from '../api.js';
import { icon } from '../icons.js';
import { h, dialog } from '../ui.js';
import { samplePicture } from './paint.js';

const STEPS = ['welcome', 'license', 'dest', 'components', 'ready'];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const seedOf = (text) => [...text].reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 7);
const dosName = (name) => {
    // Файли на дистрибутивній дискеті — стиснені, у форматі 8.3: VPAINT.EX_
    const [base, ext = ''] = name.toUpperCase().split(/\.(?=[^.]+$)/);
    return `${base.replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'FILE'}.${(ext.slice(0, 2) || '').padEnd(2, '_')}_`;
};

class Cancelled extends Error {}

export default {
    id: 'setup',
    title: 'Майстер встановлення',
    icon: 'setup',

    launch(ctx, proc, args = {}) {
        const { disk, wm, kernel, shell } = ctx;
        const pkg = PACKAGES[args.package];
        if (!pkg) {
            kernel.exit(proc.pid);
            return shell.launch('programs');
        }

        const canAll = Boolean(disk.subject.root);
        const state = {
            step: 'prepare', accepted: false, scope: canAll ? 'all' : 'user',
            selected: new Set(pkg.components.filter((c) => !c.required).map((c) => c.id)),
        };
        let phase = 'wizard'; // wizard → copy → done
        let pause = null; // Promise<boolean> діалогу «Перервати?» під час копіювання
        let running = null;
        let finishOptions = null;

        const sys = (fn) => {
            // Системний виклик від імені процесу майстра: очікування I/O видно в Диспетчері завдань
            const previous = kernel.current;
            kernel.current = proc;
            try { return fn(); } finally { kernel.current = previous; }
        };

        // ---------- каркас ----------
        const page = h('div', { class: 'i95-page' });
        const btnBack = h('button', { type: 'button', class: 'b95' }, '< Назад');
        const btnNext = h('button', { type: 'button', class: 'b95 b95-default' }, 'Далі >');
        const btnCancel = h('button', { type: 'button', class: 'b95' }, 'Скасувати');
        const art = h('div', { class: 'i95-art', 'aria-hidden': 'true' },
            h('span', { class: 'i95-art-box', html: icon(pkg.icon, 64) }), h('span', { class: 'i95-art-disk', html: icon('floppy', 32) }));
        const caption = h('div', { class: 'i95-caption' }, h('span', { html: icon('setup', 16) }), h('span', {}, `Встановлення ${pkg.title}`));
        const panel = h('section', { class: 'i95-dialog', role: 'group', 'aria-label': 'Майстер встановлення' },
            caption,
            h('div', { class: 'i95-content' }, art, page),
            h('div', { class: 'i95-buttons' }, btnBack, btnNext, h('span', { class: 'i95-gap' }), btnCancel));
        const body = h('div', { class: 'w95 i95' },
            h('div', { class: 'i95-backdrop' },
                h('h1', { class: 'i95-title' }, `${pkg.title} ${pkg.version}`),
                h('p', { class: 'i95-subtitle' }, 'Програма встановлення'),
                h('p', { class: 'i95-vendor' }, `© ${pkg.publisher}`)),
            panel);

        const homePrograms = () => `${disk.path(disk.home)}\\${PROGRAMS_DIR}`;
        const destination = () => (state.scope === 'all' ? `C:\\${PROGRAMS_DIR}\\${pkg.folder}` : `${homePrograms()}\\${pkg.folder}`);
        const plan = () => planInstall(pkg, [...state.selected]);
        const free = () => Math.max(0, disk.quota.limit - disk.quota.used);

        const progressBar = () => {
            const fill = h('span', { class: 'i95-progress-fill' });
            const el = h('div', { class: 'i95-progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': 0 }, fill);
            el.set = (fraction) => {
                const pct = Math.max(0, Math.min(100, fraction * 100));
                fill.style.width = `${pct}%`;
                el.setAttribute('aria-valuenow', String(Math.round(pct)));
            };
            return el;
        };

        /** Відмальовування кроку: show({ content, back, next, nextLabel, cancel }). */
        const show = ({ content, back = false, next = true, nextLabel = 'Далі >', cancel = true }) => {
            page.replaceChildren(...[content].flat());
            btnBack.disabled = !back;
            btnNext.disabled = !next;
            btnNext.textContent = nextLabel;
            btnCancel.disabled = !cancel;
            btnBack.hidden = nextLabel !== 'Далі >' && !back;
            setTimeout(() => (btnNext.disabled ? btnCancel : btnNext).focus({ preventScroll: true }), 20);
        };
        const p = (text, cls = '') => h('p', { class: cls }, text);

        const render = () => {
            const s = state.step;
            if (s === 'prepare') {
                const bar = progressBar();
                show({ content: [h('h2', {}, 'Підготовка до встановлення'), p(`Програма встановлення ${pkg.title} готує майстер InstallVikno, який допоможе вам встановити програму. Зачекайте, будь ласка.`), bar], next: false });
                return bar;
            }
            if (s === 'denied') {
                return show({ content: [h('h2', {}, 'Недостатньо прав'),
                    p('Поточна роль не має привілею software.install («Встановлення програм»). Гість може користуватися вже встановленими програмами, але не може встановлювати нові.'),
                    p('Увійдіть під обліковим записом користувача або адміністратора й запустіть майстер ще раз.', 'i95-muted')], nextLabel: 'Вийти', cancel: false });
            }
            if (s === 'installed') {
                const found = isInstalled(disk, pkg.id);
                return show({ content: [h('h2', {}, 'Програму вже встановлено'),
                    p(`${pkg.title} ${pkg.version} уже встановлено в папку ${found ? disk.path(found.folder.id) : '—'}.`),
                    p('Щоб перевстановити програму, спочатку видаліть її: Пуск → «Встановлення програм» → «Видалити».', 'i95-muted')], nextLabel: 'Вийти', cancel: false });
            }
            if (s === 'welcome') {
                return show({ content: [h('h2', {}, `Ласкаво просимо до майстра встановлення ${pkg.title}`),
                    p(`Ця програма встановить ${pkg.title} ${pkg.version} на ваш комп’ютер.`),
                    p('Настійно рекомендується закрити всі інші програми Vikno перед запуском майстра встановлення.'),
                    p('Натисніть «Скасувати», щоб вийти з майстра, або «Далі», щоб продовжити.'),
                    p('УВАГА: ця програма захищена законами про авторське право та міжнародними угодами.', 'i95-fine')] });
            }
            if (s === 'license') {
                const text = h('textarea', { class: 'i95-license', readonly: true, 'aria-label': 'Ліцензійна угода' });
                text.value = licenseText(pkg);
                const radio = (value, label) => {
                    const input = h('input', { type: 'radio', name: `lic-${proc.pid}`, value, checked: state.accepted === (value === 'yes') });
                    input.addEventListener('change', kernel.track(proc, () => { state.accepted = value === 'yes'; btnNext.disabled = !state.accepted; }));
                    return h('label', { class: 'i95-radio' }, input, label);
                };
                return show({ content: [h('h2', {}, 'Ліцензійна угода'), p('Уважно прочитайте ліцензійну угоду. Щоб побачити решту тексту, прокрутіть його.'), text,
                    radio('yes', 'Я приймаю умови ліцензійної угоди'), radio('no', 'Я не приймаю умови ліцензійної угоди')], back: true, next: state.accepted });
            }
            if (s === 'dest') {
                const option = (value, title, path, hint, disabled) => {
                    const input = h('input', { type: 'radio', name: `dest-${proc.pid}`, value, checked: state.scope === value, disabled });
                    input.addEventListener('change', kernel.track(proc, () => { state.scope = value; folder.textContent = destination(); }));
                    return h('label', { class: 'i95-radio i95-option' + (disabled ? ' disabled' : '') }, input,
                        h('span', {}, h('b', {}, title), h('small', {}, path), hint ? h('small', { class: 'i95-warn' }, hint) : null));
                };
                const folder = h('code', { class: 'i95-path' }, destination());
                return show({ content: [h('h2', {}, 'Тип встановлення'), p('Виберіть, для кого встановити програму.'),
                    option('all', 'Для всіх користувачів', `C:\\${PROGRAMS_DIR}\\${pkg.folder}`,
                        canAll ? 'Потрібні права адміністратора (root) — у вас вони є.' : 'Недоступно: C:\\Програми належить root (drwxr-xr-x), запис дозволено лише адміністратору.', !canAll),
                    option('user', 'Лише для мене', `${homePrograms()}\\${pkg.folder}`, 'Файли потраплять у вашу домашню папку (rwx------) і займуть місце у вашій квоті.', false),
                    h('fieldset', { class: 'i95-field' }, h('legend', {}, 'Папка призначення'), folder)], back: true });
            }
            if (s === 'components') {
                const need = h('dd');
                const avail = h('dd', {}, formatBytes(free()));
                const warn = p('', 'i95-warn');
                const update = () => {
                    const total = plan().total;
                    need.textContent = formatBytes(total);
                    const enough = total <= free();
                    warn.textContent = enough ? '' : 'Недостатньо місця на диску C: (ваша квота). Зніміть позначки з необов’язкових компонентів або звільніть місце.';
                    btnNext.disabled = !enough;
                };
                const rows = pkg.components.map((c) => {
                    const size = planInstall({ ...pkg, components: [{ ...c, required: true }] }).total;
                    const input = h('input', { type: 'checkbox', checked: c.required || state.selected.has(c.id), disabled: c.required });
                    input.addEventListener('change', kernel.track(proc, () => { if (input.checked) state.selected.add(c.id); else state.selected.delete(c.id); update(); }));
                    return h('label', { class: 'i95-comp' }, input, h('span', {}, c.label + (c.required ? ' (обов’язково)' : '')), h('span', { class: 'i95-size' }, c.shortcut ? '1 КБ' : formatBytes(size)));
                });
                const content = [h('h2', {}, 'Вибір компонентів'), p('Позначте компоненти, які потрібно встановити, і зніміть позначки з тих, що не потрібні.'),
                    h('div', { class: 'i95-list' }, ...rows),
                    h('dl', { class: 'i95-space' }, h('dt', {}, 'Потрібно місця:'), need, h('dt', {}, 'Вільно на C: (квота):'), avail), warn];
                show({ content, back: true });
                update();
                return null;
            }
            if (s === 'ready') {
                const pl = plan();
                const labels = pkg.components.filter((c) => pl.components.includes(c.id) || (c.shortcut && pl.shortcut)).map((c) => c.label);
                const summary = h('pre', { class: 'i95-summary' },
                    `Тип встановлення:  ${state.scope === 'all' ? 'для всіх користувачів' : 'лише для мене'}\n`
                    + `Папка призначення: ${destination()}\n`
                    + `Компоненти:        ${labels.join(', ')}\n`
                    + `Файлів:            ${pl.files.length}${pl.shortcut ? ' + ярлик на робочому столі' : ''}\n`
                    + `Обсяг:             ${formatBytes(pl.total)}\n`
                    + `Носій:             ${pl.disks} ${pl.disks === 1 ? 'дискета' : 'дискети'} 3,5" (1,44 МБ)`);
                return show({ content: [h('h2', {}, 'Початок копіювання файлів'),
                    p('Майстер має достатньо відомостей, щоб почати копіювання файлів. Щоб переглянути або змінити параметри, натисніть «Назад». Якщо все правильно, натисніть «Далі».'),
                    summary], back: true });
            }
            if (s === 'finish') {
                const run = h('input', { type: 'checkbox', checked: true });
                const readme = h('input', { type: 'checkbox' });
                finishOptions = { run, readme };
                return show({ content: [h('h2', {}, 'Встановлення завершено'),
                    p(`Майстер успішно встановив ${pkg.title} ${pkg.version}. Програма з’явилася в меню «Пуск»${state.result?.shortcut ? ', а її ярлик — на робочому столі' : ''}.`),
                    p(`Маніфест ${manifestName(pkg)} записано в ${destination()} — за ним система знає, що програму встановлено, а деінсталятор — які файли видаляти.`, 'i95-muted'),
                    h('label', { class: 'i95-radio' }, run, `Запустити ${pkg.title}`),
                    h('label', { class: 'i95-radio' }, readme, 'Переглянути файл readme.txt')], nextLabel: 'Готово', cancel: false });
            }
            if (s === 'aborted') {
                return show({ content: [h('h2', {}, state.error ? 'Помилка встановлення' : 'Встановлення перервано'),
                    state.error ? p(state.error, 'i95-warn') : p(`${pkg.title} не встановлено.`),
                    p(state.rollback ?? 'Скопійовані файли видалено — диск повернувся до стану, що був до встановлення (відкат).', 'i95-muted')], nextLabel: 'Вийти', cancel: false });
            }
            return null;
        };

        // ---------- копіювання ----------
        const askAbort = () => {
            pause ??= dialog({ parent: proc, title: 'Вихід із програми встановлення', type: 'question',
                message: `Встановлення ще не завершено. Якщо вийти зараз, ${pkg.title} не буде встановлено.\nПерервати встановлення?`,
                buttons: [{ label: 'Так', value: true }, { label: 'Ні', value: false, primary: true }] }).then(Boolean);
            return pause;
        };
        const checkpoint = async () => {
            if (!kernel.alive(proc)) throw new Cancelled();
            if (pause) {
                const abort = await pause;
                pause = null;
                if (abort) throw new Cancelled();
            }
        };

        const install = async () => {
            phase = 'copy';
            const pl = plan();
            const bar = progressBar();
            const current = h('code', { class: 'i95-path' }, '');
            const log = h('div', { class: 'i95-log', 'aria-live': 'polite' });
            const percent = h('span', { class: 'i95-percent' }, '0 %');
            const status = p(`Майстер встановлює ${pkg.title}. Зачекайте…`);
            show({ content: [h('h2', {}, 'Копіювання файлів'), status, h('div', { class: 'i95-row' }, h('span', {}, 'Копіювання файла:'), percent), current, bar, log], next: false });
            const note = (text, cls = '') => { log.append(h('div', { class: cls }, text)); log.scrollTop = log.scrollHeight; };

            const undo = []; // що видалити під час відкату (у зворотному порядку)
            const steps = pl.total + 3 * 1024; // байти файлів + ярлик і маніфест
            let done = 0;
            let mediaDisk = 0;
            const ensureDir = async (parent, dirName) => {
                const existing = disk.children(parent).find((n) => n.type === 'dir' && n.name.toLowerCase() === dirName.toLowerCase());
                if (existing) return existing.id;
                const node = await sys(() => disk.create(parent, dirName, 'dir'));
                undo.push(node.id);
                return node.id;
            };
            const putFile = async (dir, fileName, content, track = true) => {
                const existing = disk.children(dir).find((n) => n.type === 'file' && n.name.toLowerCase() === fileName.toLowerCase());
                if (existing) return sys(() => disk.write(existing.id, content));
                const node = await sys(() => disk.create(dir, fileName, 'file', content));
                if (track) undo.push(node.id);
                return node;
            };
            const animate = async (bytes, ms) => {
                const start = done;
                const t0 = performance.now();
                for (;;) {
                    await checkpoint();
                    const k = Math.min(1, (performance.now() - t0) / ms);
                    done = start + bytes * k;
                    bar.set(done / steps);
                    percent.textContent = `${Math.floor((done / steps) * 100)} %`;
                    if (k >= 1) return;
                    await sleep(60);
                }
            };

            try {
                // 1. Папки: C:\Програми\<папка> або ~\Програми\<папка>
                const base = state.scope === 'all' ? disk.resolve(`C:\\${PROGRAMS_DIR}`) : await ensureDir(disk.home, PROGRAMS_DIR);
                if (base === null) throw new Error('Папку C:\\Програми не знайдено.');
                const existed = disk.children(base).some((n) => n.type === 'dir' && n.name.toLowerCase() === pkg.folder.toLowerCase());
                const folderId = await ensureDir(base, pkg.folder);
                if (existed) note(`Папка ${pkg.folder} уже існує (залишки перерваного встановлення?) — файли буде перезаписано.`, 'i95-muted');
                const trackFiles = existed; // якщо папку створили ми, відкат видалить її разом із файлами

                // 2. Файли з дискет
                let readmeId = null;
                let written = 0;
                for (const file of pl.files) {
                    if (file.disk !== mediaDisk) {
                        if (mediaDisk !== 0) {
                            const ok = await dialog({ parent: proc, title: 'Встановлення', type: 'floppy',
                                message: `Вставте диск ${file.disk} у дисковод A:\n«${pkg.title} ${pkg.version} — диск ${file.disk} з ${pkg.disks}»\nі натисніть «OK».`,
                                buttons: [{ label: 'OK', value: true, primary: true }, { label: 'Скасувати', value: false }] });
                            if (!ok) throw new Cancelled();
                        }
                        mediaDisk = file.disk;
                        note(`Диск ${file.disk}: читання каталогу дискети…`, 'i95-muted');
                    }
                    current.textContent = `A:\\${dosName(file.name)}  →  ${destination()}\\${file.name}`;
                    await animate(file.size, 250 + (file.size / 1024) * 60);
                    const content = file.kind === 'readme' ? readmeText(pkg) : file.kind === 'sample' ? samplePicture() : fakeBinary(file.size, seedOf(pkg.id + file.name));
                    const node = await putFile(folderId, file.name, content, trackFiles);
                    await checkpoint();
                    written += new TextEncoder().encode(content).length;
                    if (file.kind === 'readme') readmeId = node.id;
                    note(`✓ ${file.name} — ${formatBytes(node.size ?? file.size)}`);
                }

                // 3. Ярлик на робочому столі (~\Робочий стіл\<назва>.lnk)
                let shortcut = null;
                if (pl.shortcut) {
                    current.textContent = `Створення ярлика «${pkg.title}» на робочому столі`;
                    await animate(1024, 300);
                    const desk = await ensureDir(disk.home, DESKTOP_DIR);
                    const lnk = await putFile(desk, shortcutName(pkg), JSON.stringify({ target: pkg.id, path: `${destination()}\\${pkg.exe}` }, null, 2));
                    shortcut = disk.path(lnk.id);
                    note(`✓ Ярлик: ${shortcut}`);
                }

                // 4. Точка фіксації: маніфест. Поки його немає, програма не вважається встановленою
                current.textContent = `Реєстрація програми: ${manifestName(pkg)}`;
                await animate(2048, 400);
                await putFile(folderId, manifestName(pkg), makeManifest(pkg, { ...pl, total: written }, { scope: state.scope, folder: destination(), shortcut }));
                note(`✓ ${manifestName(pkg)} — програму зареєстровано`);
                bar.set(1);
                percent.textContent = '100 %';
                logEvent('app.installed', `${pkg.title} ${pkg.version} → ${destination()} (${state.scope === 'all' ? 'для всіх користувачів' : 'для себе'})`);
                kernel.log(`Встановлено ${pkg.title} ${pkg.version}: ${pl.files.length} файл(ів), ${formatBytes(written)}`);
                state.result = { readmeId, shortcut };
                await sleep(350);
                phase = 'done';
                state.step = 'finish';
                render();
            } catch (e) {
                if (!kernel.alive(proc)) {
                    // SIGKILL не дає процесу прибрати за собою: на диску лишається «половинка» програми без маніфесту
                    kernel.log(`Майстер встановлення ${pkg.title} завершено примусово — відкат не виконано, у ${destination()} могли лишитися файли`);
                    return;
                }
                phase = 'rollback';
                btnCancel.disabled = true;
                state.error = e instanceof Cancelled ? null : `Під час копіювання сталася помилка: ${e.message ?? e}`;
                status.textContent = 'Скасування змін: видалення скопійованих файлів…';
                current.textContent = '';
                // Відкат: у кошик і одразу остаточно (кошик не має засмічуватися «половинкою» програми)
                let failed = 0;
                for (const id of undo.reverse()) {
                    if (!disk.get(id)) continue;
                    try {
                        await sys(() => disk.remove(id));
                        if (disk.get(id)) await sys(() => disk.remove(id));
                    } catch {
                        failed++;
                    }
                }
                state.rollback = failed ? `Не вдалося видалити ${failed} об’єкт(и) — видаліть залишки вручну в ${destination()}.` : null;
                phase = 'done';
                state.step = 'aborted';
                if (kernel.alive(proc)) render();
            }
        };

        // ---------- кнопки ----------
        const go = (delta) => {
            const i = STEPS.indexOf(state.step);
            state.step = STEPS[Math.max(0, Math.min(STEPS.length - 1, i + delta))];
            render();
        };
        btnBack.addEventListener('click', kernel.track(proc, () => go(-1)));
        btnNext.addEventListener('click', kernel.track(proc, () => {
            if (state.step === 'ready') { running = install(); return; }
            if (state.step === 'finish') {
                const { run, readme } = finishOptions ?? {};
                const readmeId = state.result?.readmeId;
                win.close(true);
                if (run?.checked) shell.launch(pkg.app);
                if (readme?.checked && readmeId) shell.launch('notepad', { file: readmeId });
                return;
            }
            if (['aborted', 'denied', 'installed'].includes(state.step)) { win.close(true); return; }
            go(1);
        }));
        btnCancel.addEventListener('click', kernel.track(proc, () => (phase === 'copy' ? askAbort() : win.close())));

        const win = wm.open({
            proc, title: `Встановлення ${pkg.title}`, icon: 'setup', width: 700, height: 540, content: body,
            onClose: async () => {
                if (phase === 'copy' && !(await askAbort())) return false;
                if (phase === 'copy' || phase === 'rollback') {
                    await running;
                    return true;
                }
                if (phase === 'done' || !STEPS.includes(state.step)) return true;
                return dialog({ parent: proc, title: 'Вихід із програми встановлення', type: 'question',
                    message: `Встановлення ${pkg.title} не завершено. Якщо вийти зараз, програму не буде встановлено.\nВийти з майстра?`,
                    buttons: [{ label: 'Так', value: true }, { label: 'Ні', value: false, primary: true }] }).then(Boolean);
            },
        });

        // ---------- підготовка ----------
        const bar = render();
        (async () => {
            const t0 = performance.now();
            while (performance.now() - t0 < 1200) {
                if (!kernel.alive(proc)) return;
                bar.set((performance.now() - t0) / 1200);
                await sleep(60);
            }
            if (!kernel.alive(proc)) return;
            state.step = !kernel.can('software.install') ? 'denied' : isInstalled(disk, pkg.id) ? 'installed' : 'welcome';
            if (state.step !== 'welcome') phase = 'done';
            render();
        })();
        return win;
    },
};
