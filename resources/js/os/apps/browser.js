// Браузер Vikno: сайт Vikno Academy (каталог практикумів, кабінет, адмін-панель) у вікні віртуальної ОС.
// Той самий origin і та сама сесія — запис на практикум у браузері одразу видно в кабінеті й журналі подій.
import { h } from '../ui.js';
import { icon } from '../icons.js';

const HOME = '/';

export default {
    id: 'browser',
    title: 'Браузер',
    icon: 'browser',

    launch(ctx, proc, args = {}) {
        const { kernel, wm } = ctx;
        const frame = h('iframe', { class: 'browser-frame', src: args.url ?? HOME, title: 'Vikno Academy', referrerpolicy: 'same-origin' });
        const address = h('input', { class: 'input browser-address', readonly: true, 'aria-label': 'Адреса сторінки' });
        const tool = (label, ic, action) => {
            const b = h('button', { type: 'button', class: 'tool', title: label, 'aria-label': label }, h('span', { html: icon(ic, 16) }));
            b.addEventListener('click', kernel.track(proc, action));
            return b;
        };
        const go = (path) => { frame.src = path; };
        const toolbar = h('div', { class: 'toolbar browser-toolbar' },
            tool('Назад', 'back', () => frame.contentWindow?.history.back()),
            tool('Оновити', 'reboot', () => frame.contentWindow?.location.reload()),
            tool('Vikno Academy — головна', 'lab', () => go(HOME)),
            address,
            h('button', { type: 'button', class: 'btn btn-small', onclick: kernel.track(proc, () => go('/items')) }, 'Каталог'),
            h('button', { type: 'button', class: 'btn btn-small', onclick: kernel.track(proc, () => go('/cabinet')) }, 'Кабінет'),
            h('button', { type: 'button', class: 'btn btn-small', onclick: () => window.open(frame.contentWindow?.location.href ?? HOME, '_blank', 'noopener') }, 'У новій вкладці'));
        const body = h('div', { class: 'browser' }, toolbar, frame);

        const win = wm.open({ proc, title: 'Vikno Academy — Браузер', icon: 'browser', width: 980, height: 620, content: body });
        kernel.listen(proc, frame, 'load', () => {
            try {
                const { pathname, search } = frame.contentWindow.location;
                address.value = pathname + search;
                win.setTitle(`${frame.contentDocument.title || 'Vikno Academy'} — Браузер`);
            } catch {
                address.value = '(стороння сторінка)';
            }
        });
        proc.onArgs = (a) => { if (a.url) go(a.url); };
        return win;
    },
};
