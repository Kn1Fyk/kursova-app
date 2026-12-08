// Журнал подій (лише адміністратор): записи таблиці system_events з фільтром, пошуком і сторінками.
import { h, errorBox } from '../ui.js';

const WARN = /denied|failed|crashed|panic/;

export default {
    id: 'eventlog',
    title: 'Журнал подій',
    icon: 'eventlog',
    singleton: true,
    permission: 'events.view',

    launch(ctx, proc) {
        const { kernel, wm, api } = ctx;
        let page = 1;
        const group = h('select', { class: 'input', 'aria-label': 'Група подій' }, h('option', { value: '' }, 'Усі події'));
        const q = h('input', { class: 'input', placeholder: 'Пошук у повідомленні чи користувачі', 'aria-label': 'Пошук' });
        const chips = h('div', { class: 'chips' });
        const table = h('table', { class: 'grid-table' },
            h('thead', {}, h('tr', {}, ...['Час', 'Користувач', 'Тип', 'Повідомлення', 'IP'].map((x) => h('th', {}, x)))), h('tbody'));
        const prev = h('button', { type: 'button', class: 'btn btn-small' }, '‹ Новіші');
        const next = h('button', { type: 'button', class: 'btn btn-small' }, 'Старіші ›');
        const info = h('span');
        const body = h('div', { class: 'eventlog' },
            h('div', { class: 'toolbar' }, group, q, h('button', { type: 'button', class: 'btn btn-small', onclick: () => { page = 1; load(); } }, 'Оновити')),
            chips, h('div', { class: 'list-wrap' }, table), h('div', { class: 'statusbar pager' }, prev, info, next));

        let groupsFilled = false;
        const load = kernel.track(proc, async () => {
            const params = new URLSearchParams({ page });
            if (group.value) params.set('group', group.value);
            if (q.value.trim()) params.set('q', q.value.trim());
            let res;
            try { res = await api('GET', '/api/events?' + params); } catch (e) { return e.name === 'AbortError' ? null : errorBox('Журнал подій', e); }
            if (!groupsFilled) {
                for (const [k, label] of Object.entries(res.groups)) group.append(h('option', { value: k }, label));
                groupsFilled = true;
            }
            chips.replaceChildren(h('span', {}, 'За добу:'), ...Object.entries(res.stats24h).map(([k, n]) => h('span', { class: 'chip' }, `${res.groups[k] ?? k}: ${n}`)));
            const tbody = table.tBodies[0];
            tbody.replaceChildren(...res.data.map((e) => h('tr', { class: 'ev-' + e.type.split('.')[0] + (WARN.test(e.type) ? ' ev-warn' : '') },
                h('td', {}, e.time), h('td', {}, e.actor), h('td', {}, h('code', {}, e.type)), h('td', {}, e.message), h('td', {}, e.ip ?? ''))));
            if (!res.data.length) tbody.append(h('tr', {}, h('td', { colspan: 5, class: 'empty' }, 'Подій не знайдено')));
            info.textContent = `Сторінка ${res.meta.page} з ${res.meta.pages} · записів: ${res.meta.total}`;
            prev.disabled = res.meta.page <= 1;
            next.disabled = res.meta.page >= res.meta.pages;
        });
        prev.addEventListener('click', () => { page--; load(); });
        next.addEventListener('click', () => { page++; load(); });
        group.addEventListener('change', () => { page = 1; load(); });
        let t;
        q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { page = 1; load(); }, 350); });

        const win = wm.open({ proc, title: 'Журнал подій', icon: 'eventlog', width: 760, height: 440, content: body });
        load();
        return win;
    },
};
