// Інсталятор сторонніх програм: веб-програму (наприклад, створену викладачем) — ZIP-архів, окрему
// HTML-сторінку або папку з комп’ютера — розпаковує браузер, сервер перевіряє й записує у файлову
// систему Vikno однією транзакцією: C:\Програми\<Назва> (для всіх, лише root) або ~\Програми\<Назва>,
// маніфест <id>.app («запис у реєстрі»), ярлик на робочому столі. Після цього програма з’являється в меню
// «Пуск» і запускається в пісочниці (apps/webapp.js) як окремий процес.
import { buildPackage, readFileList, readDropped, unzip, planChunks, PackageError, PERMISSIONS } from '../lib/webpackage.js';
import { formatBytes } from '../fs.js';
import { api } from '../api.js';
import { icon } from '../icons.js';
import { h, dialog } from '../ui.js';

const STEPS = ['source', 'info', 'dest', 'ready'];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon' };

export default {
    id: 'installer',
    title: 'Інсталятор програм',
    icon: 'package',
    singleton: true,

    launch(ctx, proc, args = {}) {
        const { disk, wm, kernel, shell } = ctx;
        const state = { step: 'source', pkg: null, plan: null, upload: null, uploaded: false, scope: 'user', shortcut: true, replace: true, error: null, result: null };
        let phase = 'wizard'; // wizard → copy → done
        let abort = null;
        let finishRun = null;
        const urls = [];

        // ---------- каркас (той самий стиль, що й у майстра встановлення з дискет) ----------
        const page = h('div', { class: 'i95-page' });
        const btnBack = h('button', { type: 'button', class: 'b95' }, '< Назад');
        const btnNext = h('button', { type: 'button', class: 'b95 b95-default' }, 'Далі >');
        const btnCancel = h('button', { type: 'button', class: 'b95' }, 'Скасувати');
        const artBox = h('span', { class: 'i95-art-box', html: icon('package', 64) });
        const art = h('div', { class: 'i95-art', 'aria-hidden': 'true' }, artBox, h('span', { class: 'i95-art-disk', html: icon('webapp', 32) }));
        const caption = h('div', { class: 'i95-caption' }, h('span', { html: icon('package', 16) }), h('span', {}, 'Інсталятор програм Vikno'));
        const fileInput = h('input', { type: 'file', accept: '.zip,.html,.htm,application/zip,text/html', multiple: true, hidden: true });
        const dirInput = h('input', { type: 'file', webkitdirectory: true, hidden: true });
        const panel = h('section', { class: 'i95-dialog', role: 'group', 'aria-label': 'Інсталятор програм' },
            caption, h('div', { class: 'i95-content' }, art, page),
            h('div', { class: 'i95-buttons' }, btnBack, btnNext, h('span', { class: 'i95-gap' }), btnCancel));
        const title = h('h1', { class: 'i95-title' }, 'Інсталятор програм');
        const subtitle = h('p', { class: 'i95-subtitle' }, 'Встановлення веб-програми з вашого комп’ютера');
        const body = h('div', { class: 'w95 i95 inst95' }, h('div', { class: 'i95-backdrop' }, title, subtitle, h('p', { class: 'i95-vendor' }, 'Vikno OS · пісочниця для сторонніх програм')), panel, fileInput, dirInput);

        const p = (text, cls = '') => h('p', { class: cls }, text);
        const show = ({ content, back = false, next = true, nextLabel = 'Далі >', cancel = true }) => {
            page.replaceChildren(...[content].flat().filter(Boolean));
            btnBack.disabled = !back;
            btnNext.disabled = !next;
            btnNext.textContent = nextLabel;
            btnCancel.disabled = !cancel;
            btnBack.hidden = nextLabel !== 'Далі >' && !back;
            setTimeout(() => (btnNext.disabled ? btnCancel : btnNext).focus({ preventScroll: true }), 20);
        };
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
        const iconUrl = (pkg) => {
            const file = pkg?.app.icon ? pkg.files.find((f) => f.path === pkg.app.icon) : null;
            if (!file) return null;
            const ext = file.path.split('.').pop().toLowerCase();
            const url = URL.createObjectURL(new Blob([file.binary ? file.bytes : file.text], { type: MIME[ext] ?? 'image/png' }));
            urls.push(url);
            return url;
        };
        const scopeLabel = (scope) => (scope === 'all' ? 'для всіх користувачів' : 'лише для мене');

        // ---------- крок 1: вибір пакета ----------
        const status = h('p', { class: 'i95-muted', 'aria-live': 'polite' });
        const drop = h('div', { class: 'inst95-drop', tabindex: 0 },
            h('span', { html: icon('package', 32) }),
            h('span', {}, h('b', {}, 'Перетягніть сюди'), ' ZIP-архів, HTML-сторінку або папку програми'));
        const samples = h('div', { class: 'inst95-samples' });

        const load = async (reader, label) => {
            state.error = null;
            status.className = 'i95-muted';
            status.textContent = `Читання пакета ${label ?? ''}…`;
            btnNext.disabled = true;
            try {
                const { raw, source } = await kernel.io(proc, reader());
                const pkg = buildPackage(raw, { source });
                status.textContent = 'Перевірка пакета сервером…';
                await cancelUpload();
                const begun = await ctx.api('POST', '/api/software/uploads', {
                    app: { ...pkg.app }, files: pkg.files.map((f) => ({ path: f.path, size: f.size })), source,
                });
                if (!kernel.alive(proc)) return;
                state.pkg = pkg;
                state.plan = begun.plan;
                state.limits = begun.limits;
                state.upload = begun.upload;
                state.uploaded = false;
                state.scope = begun.plan.canAll ? 'all' : 'user';
                state.replace = true;
                state.step = 'info';
                render();
            } catch (e) {
                if (!kernel.alive(proc)) return;
                status.className = 'i95-warn';
                status.textContent = e instanceof PackageError || e?.name === 'ApiError' ? e.message : `Не вдалося прочитати пакет: ${e?.message ?? e}`;
                btnNext.disabled = !state.plan; // «Далі» — лише до вже прочитаного раніше пакета
            }
        };
        const loadSample = async (sample) => load(async () => {
            const res = await fetch(sample.url, { credentials: 'same-origin' });
            if (!res.ok) throw new PackageError(`Приклад «${sample.title}» не знайдено на сервері (HTTP ${res.status}).`);
            const name = sample.url.split('/').pop();
            if (/\.zip$/i.test(name)) return { raw: await unzip(await res.arrayBuffer()), source: name };
            return { raw: [{ path: name, bytes: new Uint8Array(await res.arrayBuffer()) }], source: name };
        }, `«${sample.title}»`);
        fileInput.addEventListener('change', () => { if (fileInput.files.length) load(() => readFileList(fileInput.files), fileInput.files[0].name); fileInput.value = ''; });
        dirInput.addEventListener('change', () => { if (dirInput.files.length) load(() => readFileList(dirInput.files), ''); dirInput.value = ''; });
        const acceptDrop = (e) => {
            if (!e.dataTransfer?.types?.includes('Files') || state.step !== 'source') return;
            e.preventDefault();
            e.stopPropagation();
            drop.classList.add('over');
        };
        body.addEventListener('dragover', acceptDrop);
        body.addEventListener('dragleave', () => drop.classList.remove('over'));
        body.addEventListener('drop', (e) => {
            if (!e.dataTransfer?.types?.includes('Files')) return;
            e.preventDefault();
            e.stopPropagation();
            drop.classList.remove('over');
            if (state.step !== 'source' || phase !== 'wizard') return;
            const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
            load(() => readDropped(entries));
        });

        const renderSamples = async () => {
            try {
                const res = await fetch('/samples/apps/index.json', { credentials: 'same-origin' });
                const list = res.ok ? await res.json() : [];
                if (!Array.isArray(list) || !list.length || !kernel.alive(proc)) return;
                samples.replaceChildren(h('span', { class: 'i95-muted' }, 'Приклади пакетів на сервері:'),
                    ...list.map((s) => {
                        const b = h('button', { type: 'button', class: 'b95 inst95-sample', title: s.description ?? '' }, s.title);
                        b.addEventListener('click', kernel.track(proc, () => loadSample(s)));
                        return b;
                    }));
            } catch { /* приклади необов’язкові */ }
        };

        // ---------- відмальовування кроків ----------
        const render = () => {
            const s = state.step;
            const pkg = state.pkg;
            const plan = state.plan;
            if (s === 'denied') {
                return show({ content: [h('h2', {}, 'Недостатньо прав'),
                    p('Поточна роль не має привілею software.install («Встановлення програм»). Гість може запускати вже встановлені програми, але не може встановлювати нові.'),
                    p('Увійдіть як користувач або адміністратор і запустіть інсталятор ще раз.', 'i95-muted')], nextLabel: 'Вийти', cancel: false });
            }
            if (s === 'source') {
                const pickFile = h('button', { type: 'button', class: 'b95' }, 'Файл (.zip, .html)…');
                const pickDir = h('button', { type: 'button', class: 'b95' }, 'Папку…');
                pickFile.addEventListener('click', () => fileInput.click());
                pickDir.addEventListener('click', () => dirInput.click());
                drop.onclick = () => fileInput.click();
                drop.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } };
                show({ content: [h('h2', {}, 'Виберіть програму для встановлення'),
                    p('Підійде будь-яка статична веб-програма: ZIP-архів або папка з index.html (а також CSS, JavaScript, зображеннями, шрифтами) чи одна HTML-сторінка.'),
                    h('div', { class: 'i95-row inst95-pick' }, pickFile, pickDir), drop, samples, status,
                    p('Необов’язковий файл vikno.json у корені пакета задає назву, версію, автора, значок, розмір вікна й дозволи.', 'i95-fine')], next: Boolean(state.plan) });
                status.textContent ||= 'Пакет ще не вибрано.';
                return null;
            }
            if (s === 'info') {
                const src = iconUrl(pkg);
                if (src) artBox.replaceChildren(h('img', { src, alt: '', width: 64, height: 64 }));
                const skipped = pkg.skipped.length
                    ? h('details', { class: 'inst95-skipped' }, h('summary', {}, `Пропущено файлів: ${pkg.skipped.length}`),
                        h('div', { class: 'i95-path' }, pkg.skipped.slice(0, 30).map((x) => `${x.path} — ${x.reason}`).join('\n')))
                    : null;
                const perms = plan.permissions.length ? plan.permissions : ['Немає: лише власне сховище даних (localStorage) у ~\\Дані програм'];
                return show({ content: [h('h2', {}, `${plan.app.name} ${plan.app.version}`),
                    plan.app.description ? p(plan.app.description) : null,
                    h('dl', { class: 'i95-space' },
                        h('dt', {}, 'Автор:'), h('dd', {}, plan.app.author),
                        h('dt', {}, 'Ідентифікатор:'), h('dd', {}, h('code', { class: 'i95-path' }, plan.app.id)),
                        h('dt', {}, 'Джерело:'), h('dd', {}, pkg.source || '—'),
                        h('dt', {}, 'Файлів:'), h('dd', {}, `${plan.files} (${formatBytes(plan.size)} на диску)`),
                        h('dt', {}, 'Стартова сторінка:'), h('dd', {}, h('code', { class: 'i95-path' }, plan.app.entry)),
                        h('dt', {}, 'Вікно:'), h('dd', {}, `${plan.app.width} × ${plan.app.height}${plan.app.singleton ? ', один екземпляр' : ''}`)),
                    h('fieldset', { class: 'i95-field' }, h('legend', {}, 'Програма запитує дозволи'), ...perms.map((t) => h('div', {}, '• ' + t))),
                    p(pkg.manifest ? 'Відомості взято з vikno.json.' : 'vikno.json у пакеті немає — назву й значок визначено автоматично (manifest.json, <title>, favicon).', 'i95-muted'),
                    ...pkg.warnings.slice(0, 4).map((w) => p(w, 'i95-warn')), skipped], back: true });
            }
            if (s === 'dest') {
                const option = (value, heading, target, hint, disabled) => {
                    const input = h('input', { type: 'radio', name: `inst-${proc.pid}`, value, checked: state.scope === value, disabled });
                    input.addEventListener('change', kernel.track(proc, () => { state.scope = value; state.error = null; render(); }));
                    return h('label', { class: 'i95-radio i95-option' + (disabled ? ' disabled' : '') }, input,
                        h('span', {}, h('b', {}, heading), h('small', {}, target.path), hint ? h('small', { class: disabled ? 'i95-warn' : '' }, hint) : null));
                };
                const target = plan.targets[state.scope];
                const free = Math.max(0, plan.quota.limit - plan.quota.used);
                // Під час заміни власної установки місце старої версії звільниться — остаточно квоту перевіряє сервер
                const fits = state.scope === 'all' || plan.size <= free || Boolean(target.existing);
                const replace = h('input', { type: 'checkbox', checked: state.replace });
                replace.addEventListener('change', () => { state.replace = replace.checked; btnNext.disabled = !canGo(); });
                const shortcut = h('input', { type: 'checkbox', checked: state.shortcut });
                shortcut.addEventListener('change', () => { state.shortcut = shortcut.checked; });
                const canGo = () => (!target.existing || state.replace) && fits;
                show({ content: [h('h2', {}, 'Куди встановити програму'),
                    option('all', 'Для всіх користувачів', plan.targets.all,
                        plan.canAll ? 'Власник — root: файли не займають вашої квоти, програму бачать усі (і гості).' : 'Недоступно: C:\\Програми належить root (drwxr-xr-x) — лише адміністратор.', !plan.canAll),
                    option('user', 'Лише для мене', plan.targets.user, 'У домашню папку (rwx------): програму бачите лише ви, файли займають місце у вашій квоті.', false),
                    target.existing ? h('label', { class: 'i95-radio i95-warn' }, replace, `Уже встановлено версію ${target.existing.version} — замінити її на ${plan.app.version}`) : null,
                    h('label', { class: 'i95-radio' }, shortcut, 'Створити ярлик на робочому столі'),
                    state.scope === 'user' ? h('dl', { class: 'i95-space' }, h('dt', {}, 'Потрібно місця:'), h('dd', {}, formatBytes(plan.size)),
                        h('dt', {}, 'Вільно у квоті:'), h('dd', {}, `${formatBytes(free)} з ${formatBytes(plan.quota.limit)}`)) : null,
                    !fits ? p('Недостатньо місця у вашій квоті. Видаліть непотрібні файли або попросіть адміністратора встановити програму для всіх.', 'i95-warn') : null,
                    state.error ? p(state.error, 'i95-warn') : null], back: true, next: canGo() });
                return null;
            }
            if (s === 'ready') {
                const target = plan.targets[state.scope];
                return show({ content: [h('h2', {}, 'Готово до встановлення'),
                    p('Перевірте параметри. Щоб змінити їх, натисніть «Назад»; щоб почати — «Встановити».'),
                    h('pre', { class: 'i95-summary' },
                        `Програма:          ${plan.app.name} ${plan.app.version} (${plan.app.author})\n`
                        + `Тип встановлення:  ${scopeLabel(state.scope)}${target.existing ? `, заміна версії ${target.existing.version}` : ''}\n`
                        + `Папка призначення: ${target.path}\n`
                        + `Реєстрація:        ${target.path}\\${plan.app.id}.app\n`
                        + `Файлів:            ${plan.files}${state.shortcut ? ' + ярлик на робочому столі' : ''}\n`
                        + `Обсяг:             ${formatBytes(plan.size)}\n`
                        + `Виконання:         пісочниця (iframe sandbox), дані — ~\\Дані програм\\${plan.app.id}`)], back: true, nextLabel: 'Встановити' });
            }
            if (s === 'finish') {
                const run = h('input', { type: 'checkbox', checked: true });
                finishRun = run;
                const r = state.result;
                return show({ content: [h('h2', {}, 'Встановлення завершено'),
                    p(`Програму «${r.title}» ${r.version} ${r.replaced ? 'оновлено' : 'встановлено'} в ${r.path}. Вона з’явилася в меню «Пуск»${r.shortcut ? ', а ярлик — на робочому столі' : ''}.`),
                    p(`Маніфест ${plan.app.id}.app — «запис у реєстрі»: за ним система знаходить програму, а «Встановлення програм» — що видаляти.`, 'i95-muted'),
                    h('label', { class: 'i95-radio' }, run, `Запустити «${r.title}»`)], nextLabel: 'Готово', cancel: false });
            }
            if (s === 'aborted') {
                return show({ content: [h('h2', {}, state.error ? 'Помилка встановлення' : 'Встановлення перервано'),
                    state.error ? p(state.error, 'i95-warn') : p('Програму не встановлено.'),
                    p('На диск C: нічого не записано: файли передавалися в тимчасову папку сервера, а програма записується однією транзакцією бази даних — або вся, або ніяк.', 'i95-muted')],
                nextLabel: 'Вийти', cancel: false });
            }
            return null;
        };

        // ---------- копіювання: частини файлів → фіксація ----------
        const cancelUpload = async () => {
            if (!state.upload) return;
            const token = state.upload;
            state.upload = null;
            await api('DELETE', `/api/software/uploads/${token}`).catch(() => {});
        };

        const install = async () => {
            phase = 'copy';
            const pkg = state.pkg;
            const bar = progressBar();
            const current = h('code', { class: 'i95-path' }, '');
            const percent = h('span', { class: 'i95-percent' }, '0 %');
            const log = h('div', { class: 'i95-log', 'aria-live': 'polite' });
            const note = (text, cls = '') => { log.append(h('div', { class: cls }, text)); log.scrollTop = log.scrollHeight; };
            show({ content: [h('h2', {}, 'Копіювання файлів'), p(`Інсталятор передає файли «${state.plan.app.name}» на сервер. Зачекайте…`),
                h('div', { class: 'i95-row' }, h('span', {}, 'Поточна операція:'), percent), current, bar, log], next: false });
            const controller = new AbortController();
            abort = controller;
            try {
                if (!state.uploaded) {
                    const requests = planChunks(pkg.files, state.limits?.chunk ?? 256 * 1024);
                    const total = requests.reduce((s, r) => s + r.bytes, 0) || 1;
                    let sent = 0;
                    for (const req of requests) {
                        if (controller.signal.aborted) throw new DOMException('Скасовано', 'AbortError');
                        current.textContent = `→ ${pkg.files[req.parts[0].index].path}${req.parts.length > 1 ? ` і ще ${new Set(req.parts.map((x) => x.index)).size - 1}` : ''}`;
                        await kernel.io(proc, api('POST', `/api/software/uploads/${state.upload}`, { parts: req.parts }, { signal: controller.signal }));
                        sent += req.bytes;
                        bar.set((sent / total) * 0.85);
                        percent.textContent = `${Math.floor((sent / total) * 85)} %`;
                        for (const i of req.files) note(`✓ ${pkg.files[i].path} — ${formatBytes(pkg.files[i].size)}`);
                    }
                    state.uploaded = true;
                }
                current.textContent = `Запис на диск C: і реєстрація (${state.plan.app.id}.app)…`;
                note('Фіксація: одна транзакція — папка, файли, маніфест, ярлик');
                const res = await kernel.io(proc, api('POST', `/api/software/uploads/${state.upload}/commit`,
                    { scope: state.scope, shortcut: state.shortcut, replace: state.replace }, { signal: controller.signal }));
                disk.apply(res.fs);
                state.upload = null;
                state.result = res.result;
                bar.set(1);
                percent.textContent = '100 %';
                note(`✓ ${res.result.path} — ${res.result.files} файл(ів), ${formatBytes(res.result.size)}`);
                kernel.log(`Встановлено веб-програму «${res.result.title}» ${res.result.version} → ${res.result.path}`);
                await sleep(300);
                phase = 'done';
                state.step = 'finish';
                render();
            } catch (e) {
                if (!kernel.alive(proc)) return;
                phase = 'wizard';
                if (e?.name === 'AbortError') {
                    await cancelUpload();
                    phase = 'done';
                    state.error = null;
                    state.step = 'aborted';
                    return render();
                }
                // Помилки фіксації (вже встановлено, квота, права) — повертаємося до вибору місця
                if ([403, 409, 422].includes(e?.status) && state.uploaded) {
                    state.error = e.message;
                    state.step = 'dest';
                    return render();
                }
                await cancelUpload();
                phase = 'done';
                state.error = e?.message ?? String(e);
                state.step = 'aborted';
                render();
            } finally {
                abort = null;
            }
        };

        // ---------- кнопки ----------
        const go = (delta) => {
            state.step = STEPS[Math.max(0, Math.min(STEPS.length - 1, STEPS.indexOf(state.step) + delta))];
            if (state.step === 'source') artBox.innerHTML = icon('package', 64);
            render();
        };
        btnBack.addEventListener('click', kernel.track(proc, () => go(-1)));
        btnNext.addEventListener('click', kernel.track(proc, () => {
            if (state.step === 'ready') { install(); return; }
            if (state.step === 'finish') {
                const r = state.result;
                const run = finishRun?.checked;
                win.close(true);
                if (run) shell.launch('webapp', { app: r.slug, manifest: r.manifest });
                return;
            }
            if (['aborted', 'denied'].includes(state.step)) { win.close(true); return; }
            go(1);
        }));
        btnCancel.addEventListener('click', kernel.track(proc, () => {
            if (phase === 'copy') return abort?.abort();
            return win.close();
        }));

        const win = wm.open({
            proc, title: 'Інсталятор програм', icon: 'package', width: 720, height: 560, content: body,
            onClose: async () => {
                if (phase === 'copy') {
                    const ok = await dialog({ parent: proc, title: 'Інсталятор програм', type: 'question',
                        message: 'Встановлення ще не завершено. Перервати його?\nНа диск C: нічого не буде записано.',
                        buttons: [{ label: 'Так', value: true }, { label: 'Ні', value: false, primary: true }] });
                    if (!ok) return false;
                    abort?.abort();
                }
                return true;
            },
        });
        kernel.onExit(proc, () => {
            urls.forEach((u) => URL.revokeObjectURL(u));
            if (state.upload) api('DELETE', `/api/software/uploads/${state.upload}`).catch(() => {});
        });

        if (!kernel.can('software.install')) {
            state.step = 'denied';
            phase = 'done';
            render();
        } else {
            render();
            renderSamples();
            // Перетягнуто на робочий стіл чи відкрито з іншої програми — одразу читаємо пакет
            if (args.entries?.length) load(() => readDropped(args.entries));
            else if (args.files?.length) load(() => readFileList(args.files));
        }
        proc.onArgs = (a) => {
            if (state.step !== 'source' || phase !== 'wizard') return;
            if (a.entries?.length) load(() => readDropped(a.entries));
            else if (a.files?.length) load(() => readFileList(a.files));
        };
        return win;
    },
};
