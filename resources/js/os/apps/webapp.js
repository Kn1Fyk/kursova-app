// Хост сторонньої веб-програми, встановленої інсталятором: вікно Vikno OS з пісочницею (iframe sandbox
// без allow-same-origin). Програма — окремий процес: у Диспетчері завдань видно її ЦП і пам’ять, сигнали
// SIGSTOP / SIGCONT призупиняють її таймери, SIGTERM питає дозволу на закриття, SIGKILL знищує пісочницю.
// localStorage, sessionStorage й cookie програми веде система (Vikno SDK у сторінці ↔ postMessage ↔ цей хост),
// а зберігає на диску C: у ~\Дані програм\<id>\localStorage.json — як %APPDATA% у Windows.
import { h, dialog, errorBox, filePicker, confirmBox } from '../ui.js';
import { icon } from '../icons.js';
import { formatBytes } from '../fs.js';

export const APPDATA_DIR = 'Дані програм';
export const STORAGE_FILE = 'localStorage.json';
export const SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads allow-pointer-lock';
const SAVE_DELAY = 800;
const CLOSE_TIMEOUT = 2500;

/** Встановлена веб-програма за id маніфесту або за ідентифікатором (власна установка має перевагу). */
export function findWebApp(disk, ref = {}) {
    const apps = disk.apps ?? [];
    return apps.find((a) => ref.manifest !== undefined && a.id === Number(ref.manifest))
        ?? apps.find((a) => a.slug === ref.app && a.scope === 'user')
        ?? apps.find((a) => a.slug === ref.app)
        ?? null;
}

// Сховище програми спільне для всіх її вікон (як localStorage одного origin у різних вкладках)
const stores = new Map();

function openStore(ctx, app) {
    const { disk, kernel } = ctx;
    let store = stores.get(app.slug);
    if (store) return store;
    store = {
        slug: app.slug, local: new Map(), cookies: new Map(), instances: new Set(),
        dirty: false, timer: null, saving: null, failed: false, path: `~\\${APPDATA_DIR}\\${app.slug}\\${STORAGE_FILE}`,
    };
    store.ready = (async () => {
        const id = disk.resolve(store.path, disk.home);
        if (id === null || disk.get(id)?.type !== 'file') return;
        try {
            const data = JSON.parse(await disk.read(id));
            for (const [k, v] of Object.entries(data.local ?? {})) store.local.set(k, String(v));
            for (const [k, v] of Object.entries(data.cookies ?? {})) store.cookies.set(k, String(v));
        } catch (e) {
            kernel.log(`«${app.title}»: не вдалося прочитати ${store.path} (${e.message}) — сховище почнеться порожнім`);
        }
    })();
    store.bytes = () => [...store.local, ...store.cookies].reduce((s, [k, v]) => s + k.length + v.length, 0) * 2;
    store.schedule = () => {
        store.dirty = true;
        clearTimeout(store.timer);
        store.timer = setTimeout(() => store.flush(), SAVE_DELAY);
    };
    // Запис «брудних сторінок» на диск: системний виклик від імені першого живого процесу програми
    store.flush = async () => {
        clearTimeout(store.timer);
        if (!store.dirty) return store.saving;
        await store.saving;
        if (!store.dirty) return null;
        store.dirty = false;
        const text = JSON.stringify({ local: Object.fromEntries(store.local), cookies: Object.fromEntries(store.cookies), updated: new Date().toISOString() }, null, 1);
        const owner = [...store.instances][0]?.proc ?? kernel.system.shell;
        const previous = kernel.current;
        kernel.current = owner;
        store.saving = (async () => {
            const ensure = async (parent, name) => disk.children(parent).find((n) => n.type === 'dir' && n.name.toLowerCase() === name.toLowerCase())?.id
                ?? (await disk.create(parent, name, 'dir')).id;
            const base = await ensure(disk.home, APPDATA_DIR);
            const dir = await ensure(base, app.slug);
            const file = disk.children(dir).find((n) => n.type === 'file' && n.name.toLowerCase() === STORAGE_FILE.toLowerCase());
            if (file) await disk.write(file.id, text); else await disk.create(dir, STORAGE_FILE, 'file', text);
            store.failed = false;
        })().catch((e) => {
            if (!store.failed) {
                store.failed = true;
                errorBox(app.title, { message: `Дані програми не збережено на диск (${store.path}):\n${e.message ?? e}` }, owner);
            }
        }).finally(() => { store.saving = null; });
        kernel.current = previous;
        return store.saving;
    };
    stores.set(app.slug, store);
    return store;
}

const themeOf = (kernel) => {
    const s = kernel.session?.settings ?? {};
    return { name: s.theme ?? 'retro', accent: s.accent ?? '#000080', dark: s.theme === 'minimal-dark' };
};

export default {
    id: 'webapp',
    title: 'Веб-програма',
    icon: 'webapp',
    hidden: true,

    /** Назва й значок процесу — з маніфесту програми (для таблиці процесів і панелі задач). */
    describe(args, { disk }) {
        const app = findWebApp(disk, args);
        return app ? { title: app.title, icon: app.icon ?? 'webapp' } : null;
    },

    launch(ctx, proc, args = {}) {
        const { disk, wm, kernel } = ctx;
        const app = findWebApp(disk, args);
        if (!app) {
            kernel.exit(proc.pid);
            errorBox('Запуск програми', { message: 'Програму не знайдено: можливо, її видалено або вона встановлена для іншого користувача.' });
            return null;
        }
        if (app.singleton) {
            const existing = [...wm.windows.values()].find((w) => w.proc.webApp === app.slug && w.proc !== proc);
            if (existing) {
                kernel.exit(proc.pid);
                wm.restore(existing);
                wm.focus(existing);
                return existing;
            }
        }
        proc.webApp = app.slug;
        proc.sandbox = true;

        const store = openStore(ctx, app);
        const instance = { proc, frame: null, session: new Map(), stats: { heap: 0, nodes: 0 }, closing: null };
        store.instances.add(instance);
        const label = app.icon ?? 'webapp';
        // iframe створюється лише після отримання дескриптора: ім’я фрейма (window.name зі станом для SDK)
        // браузер бере в момент вставлення в документ — пізніші зміни атрибута name вже не діють
        const frame = h('iframe', {
            class: 'webapp-frame', title: app.title, sandbox: SANDBOX, allow: 'clipboard-write; fullscreen; autoplay', referrerpolicy: 'no-referrer',
        });
        instance.frame = frame;
        const status = h('small', {}, 'Отримання дескриптора й даних програми…');
        const splash = h('div', { class: 'webapp-splash' }, h('span', { html: icon(label, 48) }), h('b', {}, app.title), status);
        const body = h('div', { class: 'webapp' }, splash);
        const post = (message) => { try { frame.contentWindow?.postMessage({ vikno: 1, ...message }, '*'); } catch { /* пісочницю вже знищено */ } };

        // Стан для SDK: читається синхронно з window.name, тож localStorage готовий ще до коду програми.
        // Далі SDK сам оновлює window.name — і наступна сторінка програми (перехід за посиланням) бачить свіжі дані.
        const encode = () => 'vikno:' + JSON.stringify({
            v: 1,
            app: { id: app.slug, title: app.title, version: app.version, permissions: app.permissions },
            user: { name: kernel.session.name, role: kernel.session.role, roleLabel: kernel.session.roleLabel },
            theme: themeOf(kernel),
            local: Object.fromEntries(store.local), session: Object.fromEntries(instance.session), cookies: Object.fromEntries(store.cookies),
        });

        let docTitle = '';
        const updateTitle = (custom) => {
            const t = custom ?? (!docTitle ? app.title : docTitle.includes(app.title) ? docTitle : `${docTitle} — ${app.title}`);
            win.setTitle(t);
        };

        const win = wm.open({
            proc, title: app.title, icon: label, width: app.width, height: app.height + 30, resizable: app.resizable,
            content: body, noSwap: true,
            memory: () => instance.stats.heap + store.bytes() + instance.stats.nodes * 400,
            onClose: async () => {
                // Як SIGTERM: програма може попросити не закривати вікно (Vikno.onClose → false)
                if (frame.contentWindow && !splash.isConnected) {
                    const id = Math.random().toString(36).slice(2);
                    const allow = await new Promise((resolve) => {
                        instance.closing = { id, resolve };
                        post({ type: 'close-request', id });
                        setTimeout(() => resolve(true), CLOSE_TIMEOUT);
                    });
                    instance.closing = null;
                    if (!allow) return false;
                }
                await store.flush();
                return true;
            },
        });

        // ---------- повідомлення від програми ----------
        const apply = (m) => {
            const map = m.area === 'local' ? store.local : m.area === 'cookie' ? store.cookies : instance.session;
            if (m.op === 'clear') map.clear();
            else if (m.op === 'remove') map.delete(String(m.key));
            else if (m.op === 'set') map.set(String(m.key), String(m.value));
            else return;
            if (m.area === 'session') return undefined;
            store.schedule();
            for (const other of store.instances) {
                if (other !== instance) {
                    try { other.frame.contentWindow?.postMessage({ vikno: 1, type: 'storage-sync', area: m.area, op: m.op, key: m.key ?? null, value: m.value ?? null }, '*'); } catch { /* нічого */ }
                }
            }
        };

        const needFiles = () => {
            if (!app.permissions?.includes('files')) throw new Error('Програма не запитувала дозволу «files» (permissions у vikno.json) — доступ до диска C: заборонено.');
        };
        const rpc = {
            setTitle: ({ title }) => { updateTitle(String(title ?? '').slice(0, 120) || app.title); return true; },
            notify: ({ message, title, type }) => dialog({
                parent: proc, title: title || app.title, message: String(message ?? '').slice(0, 2000),
                type: ['info', 'warning', 'error', 'question'].includes(type) ? type : 'info',
            }).then(() => true),
            close: async () => { await store.flush(); win.close(true); return true; },
            'files.open': async () => {
                needFiles();
                const picked = await filePicker(disk, { title: `Відкрити — ${app.title}`, mode: 'open', dir: disk.docs });
                if (!picked?.id) return null;
                return { name: picked.name, path: disk.path(picked.id), content: await disk.read(picked.id) };
            },
            'files.save': async ({ content, name }) => {
                needFiles();
                const text = String(content ?? '');
                const picked = await filePicker(disk, { title: `Зберегти — ${app.title}`, mode: 'save', dir: disk.docs, name: String(name || 'Документ.txt') });
                if (!picked) return null;
                if (picked.id) {
                    if (!(await confirmBox('Збереження', `Файл «${picked.name}» уже існує. Замінити його?`, 'warning'))) return null;
                    await disk.write(picked.id, text);
                    return { name: picked.name, path: disk.path(picked.id) };
                }
                const node = await disk.create(picked.dir, picked.name, 'file', text);
                return { name: node.name, path: disk.path(node.id) };
            },
        };

        const onMessage = (e) => {
            if (e.source !== frame.contentWindow || e.data?.vikno !== 1 || !kernel.alive(proc)) return;
            const m = e.data;
            if (m.type === 'stats') {
                // Навантаження, виміряне всередині пісочниці, — процесорний час цього процесу
                if (!proc.stopped && !win.minimized) proc.cpuAcc += Math.max(0, Math.min(1000, Number(m.busy) || 0));
                instance.stats.heap = Math.max(0, Number(m.heap) || 0);
                instance.stats.nodes = Math.max(0, Number(m.nodes) || 0);
                return;
            }
            if (m.type === 'close-reply') {
                if (instance.closing?.id === m.id) instance.closing.resolve(m.allow !== false);
                return;
            }
            kernel.track(proc, () => {
                switch (m.type) {
                    case 'storage': return apply(m);
                    case 'focus': return wm.focus(win);
                    case 'title':
                        docTitle = String(m.title ?? '').trim().slice(0, 100);
                        return updateTitle();
                    case 'error':
                        instance.errors = (instance.errors ?? 0) + 1;
                        if (instance.errors <= 20) kernel.log(`PID ${proc.pid} «${app.title}»: помилка JavaScript — ${String(m.message).slice(0, 200)}${m.source ? ` (${m.source}:${m.line})` : ''}`);
                        return undefined;
                    case 'rpc': {
                        const handler = rpc[m.method];
                        Promise.resolve()
                            .then(() => { if (!handler) throw new Error(`Невідомий виклик Vikno.${m.method}`); return handler(m.params ?? {}); })
                            .then((result) => post({ type: 'reply', id: m.id, ok: true, result: result ?? null }),
                                (err) => post({ type: 'reply', id: m.id, ok: false, error: String(err?.message ?? err) }));
                        return undefined;
                    }
                    default: return undefined;
                }
            })();
        };
        window.addEventListener('message', onMessage);
        // Клацання всередині iframe не доходять до сторінки Vikno — фокус вікна за подією blur головного вікна
        const onBlur = () => setTimeout(() => { if (document.activeElement === frame && kernel.alive(proc)) wm.focus(win); }, 0);
        window.addEventListener('blur', onBlur);
        // Сигнали SIGSTOP / SIGCONT (стан процесу змінює ядро) і зміна теми оформлення
        let stopped = false;
        const offProc = kernel.on('proc', ({ type, proc: p }) => {
            if (p !== proc || type !== 'state' || proc.stopped === stopped) return;
            stopped = proc.stopped;
            post({ type: 'signal', name: stopped ? 'SIGSTOP' : 'SIGCONT' });
            kernel.log(`PID ${proc.pid} «${app.title}»: ${stopped ? 'таймери, анімації й медіа пісочниці призупинено' : 'виконання відновлено'}`);
        });
        const offTheme = kernel.on('settings', () => post({ type: 'theme', theme: themeOf(kernel) }));

        kernel.onExit(proc, () => {
            window.removeEventListener('message', onMessage);
            window.removeEventListener('blur', onBlur);
            offProc();
            offTheme();
            instance.closing?.resolve(true);
            store.instances.delete(instance);
            // Ядро записує «брудні сторінки» навіть після SIGKILL — дані, які програма вже передала, не губляться
            store.flush().finally(() => { if (!store.instances.size && !store.dirty) stores.delete(app.slug); });
            frame.src = 'about:blank';
            kernel.log(`Пісочницю PID ${proc.pid} «${app.title}» знищено`);
        });

        // ---------- запуск ----------
        (async () => {
            try {
                await store.ready;
                const launch = await ctx.api('POST', `/api/software/apps/${app.id}/launch`);
                if (!kernel.alive(proc)) return;
                frame.setAttribute('name', encode());
                frame.src = launch.url;
                kernel.listen(proc, frame, 'load', () => splash.remove());
                body.prepend(frame);
                kernel.log(`PID ${proc.pid} «${app.title}» ${app.version}: пісочниця ${app.path}, дескриптор дійсний до ${new Date(launch.expires).toLocaleTimeString('uk-UA')}, сховище ${formatBytes(store.bytes())}`);
            } catch (e) {
                if (!kernel.alive(proc)) return;
                status.textContent = 'Не вдалося запустити програму.';
                errorBox(app.title, e, proc);
                win.close(true);
            }
        })();
        return win;
    },
};
