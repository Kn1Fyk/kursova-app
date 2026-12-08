/*
 * Vikno SDK — сервер вбудовує цей сценарій першим у кожну HTML-сторінку встановленої веб-програми.
 *
 * Програма працює в пісочниці (iframe sandbox без allow-same-origin): у неї непрозорий origin, тож браузер
 * не дає їй localStorage, sessionStorage і cookie. SDK підміняє їх сховищами, які веде Vikno OS
 * (дані зберігаються у файлі ~\Дані програм\<id>\localStorage.json), і зв’язує програму з системою:
 *  • Диспетчер завдань отримує навантаження ЦП і пам’ять програми;
 *  • SIGSTOP / SIGCONT призупиняють таймери, анімації й медіа (SIGKILL просто знищує iframe);
 *  • window.Vikno — API для програм, які хочуть інтегруватися з ОС (заголовок, повідомлення,
 *    діалоги «Відкрити» / «Зберегти» на диску C:, тема оформлення, дозвіл на закриття вікна).
 * Звичайна веб-програма про SDK нічого не знає — і не мусить: вона просто працює.
 */
(function () {
    'use strict';
    if (window.Vikno) return;

    var PREFIX = 'vikno:';
    var state = {};
    try {
        if (typeof window.name === 'string' && window.name.indexOf(PREFIX) === 0) state = JSON.parse(window.name.slice(PREFIX.length)) || {};
    } catch (e) {
        state = {};
    }
    var host = window.parent !== window ? window.parent : null;
    var nativeSetTimeout = window.setTimeout;
    var nativeSetInterval = window.setInterval;
    var nativeRaf = window.requestAnimationFrame;

    // Стан переходить між сторінками програми (посилання index.html → about.html) через window.name
    var nameTimer = null;
    function persistState() {
        nameTimer = null;
        try {
            window.name = PREFIX + JSON.stringify({
                v: 1, app: state.app, user: state.user, theme: window.Vikno ? window.Vikno.theme : state.theme,
                local: Object.fromEntries(local.map), session: Object.fromEntries(session.map), cookies: Object.fromEntries(cookies.map),
            });
        } catch (e) { /* нічого */ }
    }
    function scheduleState() {
        if (nameTimer === null) nameTimer = nativeSetTimeout.call(window, persistState, 50);
    }

    function post(message) {
        if (!host) return;
        message.vikno = 1;
        try { host.postMessage(message, '*'); } catch (e) { /* нічого */ }
    }

    // ------------------------------------------------------------ сховища (localStorage, sessionStorage, cookie)
    function createStorage(area, initial) {
        var map = new Map();
        Object.keys(initial || {}).forEach(function (k) { map.set(k, String(initial[k])); });
        var api = {
            key: function (i) {
                var keys = Array.from(map.keys());
                i = Number(i);
                return i >= 0 && i < keys.length ? keys[i] : null;
            },
            getItem: function (k) {
                k = String(k);
                return map.has(k) ? map.get(k) : null;
            },
            setItem: function (k, v) {
                k = String(k);
                v = String(v);
                if (map.get(k) === v) return;
                map.set(k, v);
                scheduleState();
                post({ type: 'storage', area: area, op: 'set', key: k, value: v });
            },
            removeItem: function (k) {
                k = String(k);
                if (!map.has(k)) return;
                map.delete(k);
                scheduleState();
                post({ type: 'storage', area: area, op: 'remove', key: k, value: null });
            },
            clear: function () {
                if (!map.size) return;
                map.clear();
                scheduleState();
                post({ type: 'storage', area: area, op: 'clear', key: null, value: null });
            },
        };
        Object.defineProperty(api, 'length', { get: function () { return map.size; } });
        try { api[Symbol.toStringTag] = 'Storage'; } catch (e) { /* нічого */ }
        // Proxy: доступ як до властивостей (localStorage.x, localStorage['x'], Object.keys, JSON.stringify)
        var proxy = new Proxy(Object.create(api), {
            get: function (t, p) { return typeof p === 'symbol' || p in api ? api[p] : (map.has(p) ? map.get(p) : undefined); },
            set: function (t, p, v) { if (typeof p !== 'symbol' && !(p in api)) api.setItem(p, v); return true; },
            deleteProperty: function (t, p) { api.removeItem(p); return true; },
            has: function (t, p) { return p in api || map.has(p); },
            ownKeys: function () { return Array.from(map.keys()); },
            getOwnPropertyDescriptor: function (t, p) {
                return map.has(p) ? { value: map.get(p), writable: true, enumerable: true, configurable: true } : undefined;
            },
            defineProperty: function (t, p, d) { api.setItem(p, d.value); return true; },
        });
        return { api: api, proxy: proxy, map: map };
    }

    var local = createStorage('local', state.local);
    var session = createStorage('session', state.session);
    var cookies = createStorage('cookie', state.cookies);
    var stores = { local: local, session: session, cookie: cookies };

    function install(target, name, descriptor) {
        try {
            Object.defineProperty(target, name, Object.assign({ configurable: true, enumerable: true }, descriptor));
        } catch (e) { /* властивість не можна перевизначити — лишаємо як є */ }
    }
    install(window, 'localStorage', { get: function () { return local.proxy; }, set: function () {} });
    install(window, 'sessionStorage', { get: function () { return session.proxy; }, set: function () {} });
    install(document, 'cookie', {
        get: function () {
            return Array.from(cookies.map.entries()).map(function (e) { return e[0] + '=' + e[1]; }).join('; ');
        },
        set: function (text) {
            var parts = String(text).split(';');
            var first = parts.shift();
            var eq = first.indexOf('=');
            var name = (eq < 0 ? '' : first.slice(0, eq)).trim();
            var value = (eq < 0 ? first : first.slice(eq + 1)).trim();
            var expired = parts.some(function (attr) {
                var a = attr.trim();
                var lower = a.toLowerCase();
                if (lower.indexOf('max-age=') === 0) return Number(a.slice(8)) <= 0;
                if (lower.indexOf('expires=') === 0) { var t = Date.parse(a.slice(8)); return !isNaN(t) && t <= Date.now(); }
                return false;
            });
            if (expired) cookies.api.removeItem(name); else cookies.api.setItem(name, value);
        },
    });

    // ------------------------------------------------------------ SIGSTOP / SIGCONT: призупинення таймерів, анімацій і медіа
    var paused = false;
    var deferred = [];
    var frozen = [];
    window.setTimeout = function (fn, ms) {
        var args = Array.prototype.slice.call(arguments, 2);
        if (typeof fn !== 'function') return nativeSetTimeout.apply(window, arguments);
        return nativeSetTimeout.call(window, function () {
            if (paused) deferred.push(function () { fn.apply(window, args); });
            else fn.apply(window, args);
        }, ms);
    };
    window.setInterval = function (fn, ms) {
        var args = Array.prototype.slice.call(arguments, 2);
        if (typeof fn !== 'function') return nativeSetInterval.apply(window, arguments);
        return nativeSetInterval.call(window, function () { if (!paused) fn.apply(window, args); }, ms);
    };
    if (nativeRaf) {
        window.requestAnimationFrame = function (callback) {
            return nativeRaf.call(window, function (time) {
                if (paused) deferred.push(function () { nativeRaf.call(window, callback); });
                else callback(time);
            });
        };
    }
    function setPaused(on) {
        if (on === paused) return;
        paused = on;
        if (on) {
            frozen = [];
            try {
                (document.getAnimations ? document.getAnimations() : []).forEach(function (a) {
                    if (a.playState === 'running') { a.pause(); frozen.push(function () { a.play(); }); }
                });
            } catch (e) { /* нічого */ }
            Array.prototype.forEach.call(document.querySelectorAll('audio, video'), function (m) {
                if (!m.paused) { m.pause(); frozen.push(function () { m.play().catch(function () {}); }); }
            });
            document.documentElement.setAttribute('data-vikno-stopped', '');
        } else {
            document.documentElement.removeAttribute('data-vikno-stopped');
            frozen.splice(0).forEach(function (f) { f(); });
            deferred.splice(0).forEach(function (f) { try { f(); } catch (e) { report(e); } });
        }
    }

    // ------------------------------------------------------------ навантаження для Диспетчера завдань
    // Затримка «будильника» на 100 мс ≈ час, коли головний потік програми був зайнятий
    var busy = 0;
    (function probe() {
        var t0 = performance.now();
        nativeSetTimeout.call(window, function () {
            var lag = performance.now() - t0 - 100;
            if (lag > 2 && lag < 2000) busy += lag;
            probe();
        }, 100);
    })();
    nativeSetInterval.call(window, function () {
        var memory = performance.memory ? performance.memory.usedJSHeapSize : 0;
        post({ type: 'stats', busy: Math.round(busy), heap: memory, nodes: document.getElementsByTagName('*').length });
        busy = 0;
    }, 1000);

    // ------------------------------------------------------------ події сторінки
    function report(error) {
        post({ type: 'error', message: String((error && error.message) || error || 'Помилка') });
    }
    window.addEventListener('error', function (e) {
        var file = e.filename ? String(e.filename).split('/').pop() : '';
        post({ type: 'error', message: String(e.message || 'Помилка'), source: file, line: e.lineno || 0 });
    });
    window.addEventListener('unhandledrejection', function (e) {
        report('Необроблене відхилення Promise: ' + ((e.reason && e.reason.message) || e.reason));
    });
    window.addEventListener('pointerdown', function () { post({ type: 'focus' }); }, true);
    window.addEventListener('pagehide', persistState);
    function sendTitle() { post({ type: 'title', title: document.title }); }
    document.addEventListener('DOMContentLoaded', function () {
        sendTitle();
        var title = document.querySelector('title');
        if (title && window.MutationObserver) new MutationObserver(sendTitle).observe(title, { childList: true, characterData: true, subtree: true });
    });

    // ------------------------------------------------------------ зв’язок із системою
    var seq = 0;
    var pending = {};
    var closeHandlers = [];
    function call(method, params) {
        return new Promise(function (resolve, reject) {
            if (!host) { reject(new Error('Програма запущена поза Vikno OS.')); return; }
            var id = ++seq;
            pending[id] = { resolve: resolve, reject: reject };
            post({ type: 'rpc', id: id, method: method, params: params || {} });
        });
    }
    function applyTheme(theme) {
        Vikno.theme = theme || null;
        if (theme && theme.name) document.documentElement.setAttribute('data-vikno-theme', theme.name);
        try { window.dispatchEvent(new CustomEvent('vikno:theme', { detail: Vikno.theme })); } catch (e) { /* нічого */ }
    }

    window.addEventListener('message', function (e) {
        if (!host || e.source !== host || !e.data || e.data.vikno !== 1) return;
        var m = e.data;
        if (m.type === 'storage-sync' && stores[m.area]) {
            var store = stores[m.area];
            var old = m.key === null ? null : (store.map.has(m.key) ? store.map.get(m.key) : null);
            if (m.op === 'clear') store.map.clear();
            else if (m.op === 'remove') store.map.delete(m.key);
            else store.map.set(m.key, m.value);
            scheduleState();
            if (m.area === 'local') {
                try { window.dispatchEvent(new StorageEvent('storage', { key: m.key, oldValue: old, newValue: m.value, url: location.href })); } catch (err) { /* нічого */ }
            }
        } else if (m.type === 'signal') {
            setPaused(m.name === 'SIGSTOP');
        } else if (m.type === 'theme') {
            applyTheme(m.theme);
        } else if (m.type === 'reply' && pending[m.id]) {
            var p = pending[m.id];
            delete pending[m.id];
            if (m.ok) p.resolve(m.result); else p.reject(new Error(m.error || 'Помилка'));
        } else if (m.type === 'close-request') {
            Promise.all(closeHandlers.map(function (fn) {
                try { return Promise.resolve(fn()).catch(function () { return true; }); } catch (err) { return true; }
            })).then(function (results) {
                post({ type: 'close-reply', id: m.id, allow: results.every(function (r) { return r !== false; }) });
            });
        }
    });

    var Vikno = {
        version: '1.0',
        inVikno: Boolean(host),
        app: state.app || null,
        user: state.user || null,
        theme: null,
        /** Заголовок вікна програми. */
        setTitle: function (title) { return call('setTitle', { title: String(title) }); },
        /** Повідомлення у вікні Vikno OS (type: info, warning, error, question); Promise — коли користувач його закрив. */
        notify: function (message, options) {
            options = options || {};
            return call('notify', { message: String(message), title: options.title ? String(options.title) : '', type: options.type || 'info' });
        },
        /** Закрити вікно програми. */
        close: function () { return call('close'); },
        /** Обробник закриття: поверніть false (або Promise<false>), щоб скасувати закриття, — як «Зберегти зміни?». */
        onClose: function (handler) { if (typeof handler === 'function') closeHandlers.push(handler); },
        /** Файли на диску C: лише через діалоги (потрібен дозвіл "files" у vikno.json). */
        files: {
            open: function (options) { return call('files.open', options || {}); },
            save: function (content, options) {
                options = options || {};
                return call('files.save', { content: String(content), name: options.name ? String(options.name) : '' });
            },
        },
    };
    window.Vikno = Vikno;
    applyTheme(state.theme);
})();
