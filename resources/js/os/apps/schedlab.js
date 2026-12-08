// Лабораторія «Планувальник ЦП»: FCFS, SJF, SRTF, пріоритетне (з витісненням і без), Round Robin.
// Діаграма Ганта, час очікування / обороту / відгуку, порівняння всіх алгоритмів на тому самому наборі.
import { ALGORITHMS, simulate, compareAll } from '../lib/scheduling.js';
import { PRIORITIES } from '../kernel.js';
import { h } from '../ui.js';

const MAX_PROCS = 8; // вісім категоріальних кольорів у фіксованому порядку — більше процесів не розрізнити
const TEXTBOOK = [
    { id: 'P1', arrival: 0, burst: 8, priority: 3 }, { id: 'P2', arrival: 1, burst: 4, priority: 1 },
    { id: 'P3', arrival: 2, burst: 9, priority: 4 }, { id: 'P4', arrival: 3, burst: 5, priority: 2 },
];
const num = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(2).replace('.', ','));

export default {
    id: 'schedlab',
    title: 'Планувальник ЦП',
    icon: 'sched',

    launch(ctx, proc) {
        const { kernel, wm } = ctx;
        let rows = TEXTBOOK.map((p) => ({ ...p }));
        let algorithm = 'rr';
        let quantum = 2;

        const algoSelect = h('select', { class: 'input', 'aria-label': 'Алгоритм' },
            ...Object.entries(ALGORITHMS).map(([k, a]) => h('option', { value: k, selected: k === algorithm }, `${a.label} — ${a.title}`)));
        const quantumInput = h('input', { class: 'input num-input', type: 'number', min: 1, max: 20, value: quantum, 'aria-label': 'Квант часу q' });
        const table = h('table', { class: 'grid-table sched-input' });
        const gantt = h('div', { class: 'gantt', role: 'img' });
        const legend = h('div', { class: 'legend' });
        const statsTable = h('table', { class: 'grid-table' });
        const compare = h('table', { class: 'grid-table' });
        const summary = h('p', { class: 'note' });
        const tooltip = h('div', { class: 'chart-tip', hidden: true });

        const color = (i) => `var(--series-${(i % MAX_PROCS) + 1})`;
        const indexOf = new Map();

        const renderInput = () => {
            table.replaceChildren(
                h('thead', {}, h('tr', {}, ...['Процес', 'Прибуття', 'Тривалість', 'Пріоритет', ''].map((t) => h('th', {}, t)))),
                h('tbody', {}, ...rows.map((p, i) => {
                    const field = (key, min) => {
                        const input = h('input', { class: 'input num-input', type: 'number', min, max: 99, value: p[key], 'aria-label': `${p.id}: ${key}` });
                        input.addEventListener('change', kernel.track(proc, () => { p[key] = Math.max(min, Math.min(99, Math.floor(Number(input.value) || min))); input.value = p[key]; calc(); }));
                        return h('td', {}, input);
                    };
                    const del = h('button', { type: 'button', class: 'btn btn-small', disabled: rows.length <= 1, 'aria-label': `Видалити ${p.id}` }, '✕');
                    del.addEventListener('click', kernel.track(proc, () => { rows.splice(i, 1); renderInput(); calc(); }));
                    return h('tr', {}, h('td', {}, h('span', { class: 'swatch-dot', style: `background:${color(i)}` }), ' ', p.id), field('arrival', 0), field('burst', 1), field('priority', 0), h('td', {}, del));
                })));
        };

        const renderGantt = (result) => {
            const total = Math.max(1, result.makespan);
            gantt.setAttribute('aria-label', `Діаграма Ганта: ${result.slices.map((s) => `${s.id ?? 'простій'} ${s.start}–${s.end}`).join(', ')}`);
            const bars = h('div', { class: 'gantt-bars' }, ...result.slices.map((s, k) => {
                const seg = h('div', {
                    class: 'gantt-seg' + (s.id === null ? ' idle' : ''),
                    style: `left:${(s.start / total) * 100}%;width:${((s.end - s.start) / total) * 100}%;${s.id === null ? '' : `--seg:${color(indexOf.get(s.id))};`}animation-delay:${k * 40}ms`,
                    tabindex: 0,
                }, (s.end - s.start) / total > 0.04 ? h('span', {}, s.id ?? '') : null);
                const show = (e) => {
                    tooltip.hidden = false;
                    tooltip.textContent = s.id === null ? `Простій ЦП: ${s.start}–${s.end}` : `${s.id}: виконується ${s.start}–${s.end} (${s.end - s.start} од.)`;
                    const r = gantt.getBoundingClientRect();
                    const t = e.currentTarget.getBoundingClientRect();
                    tooltip.style.left = `${t.left - r.left + t.width / 2}px`;
                };
                seg.addEventListener('pointerenter', show);
                seg.addEventListener('focus', show);
                seg.addEventListener('pointerleave', () => { tooltip.hidden = true; });
                seg.addEventListener('blur', () => { tooltip.hidden = true; });
                return seg;
            }));
            const step = total > 40 ? 5 : total > 20 ? 2 : 1;
            const ticks = h('div', { class: 'gantt-ticks', 'aria-hidden': 'true' });
            for (let t = 0; t <= total; t += step) ticks.append(h('span', { style: `left:${(t / total) * 100}%` }, t));
            if (total % step) ticks.append(h('span', { style: 'left:100%' }, total));
            gantt.replaceChildren(bars, ticks, tooltip);
            legend.replaceChildren(...rows.map((p, i) => h('span', { class: 'legend-item' }, h('i', { style: `background:${color(i)}` }), p.id)), h('span', { class: 'legend-item' }, h('i', { class: 'idle' }), 'простій'));
        };

        const calc = kernel.track(proc, () => {
            algorithm = algoSelect.value;
            quantum = Math.max(1, Math.min(20, Math.floor(Number(quantumInput.value) || 2)));
            quantumInput.disabled = algorithm !== 'rr';
            rows.forEach((p, i) => indexOf.set(p.id, i));
            const result = simulate(algorithm, rows, { quantum });
            renderGantt(result);

            statsTable.replaceChildren(
                h('thead', {}, h('tr', {}, ...['Процес', 'Прибуття', 'Тривалість', 'Пріоритет', 'Початок', 'Завершення', 'Оборот', 'Очікування', 'Відгук'].map((t, i) => h('th', { class: i ? 'num' : '' }, t)))),
                h('tbody', {}, ...result.stats.map((s) => h('tr', {}, h('td', {}, s.id),
                    ...[s.arrival, s.burst, s.priority, s.start, s.finish, s.turnaround, s.waiting, s.response].map((v) => h('td', { class: 'num' }, v))))),
                h('tfoot', {}, h('tr', {}, h('td', { colspan: 6 }, 'Середнє'),
                    ...['turnaround', 'waiting', 'response'].map((k) => h('td', { class: 'num' }, num(result.avg[k]))))));

            const all = compareAll(rows, { quantum });
            const best = Math.min(...all.map((r) => r.avg.waiting));
            compare.replaceChildren(
                h('thead', {}, h('tr', {}, ...['Алгоритм', 'Сер. очікування', 'Сер. оборот', 'Сер. відгук', 'Перемикань'].map((t, i) => h('th', { class: i ? 'num' : '' }, t)))),
                h('tbody', {}, ...all.map((r) => h('tr', { class: (r.algorithm === algorithm ? 'current ' : '') + (r.avg.waiting === best ? 'best' : '') },
                    h('td', {}, `${ALGORITHMS[r.algorithm].label}${r.algorithm === 'rr' ? ` (q=${quantum})` : ''}${r.avg.waiting === best ? ' ★' : ''}`),
                    h('td', { class: 'num' }, num(r.avg.waiting)), h('td', { class: 'num' }, num(r.avg.turnaround)),
                    h('td', { class: 'num' }, num(r.avg.response)), h('td', { class: 'num' }, r.switches)))));

            summary.textContent = `${ALGORITHMS[algorithm].title}: середнє очікування ${num(result.avg.waiting)}, оборот ${num(result.avg.turnaround)}, `
                + `відгук ${num(result.avg.response)}; перемикань контексту ${result.switches}; завантаження ЦП ${Math.round(result.utilization * 100)} %. `
                + '★ — найменше середнє очікування (SJF/SRTF оптимальні за цим критерієм, але потребують знати тривалість наперед).';
        });

        const preset = (list) => kernel.track(proc, () => { rows = list().slice(0, MAX_PROCS); renderInput(); calc(); });
        const random = () => Array.from({ length: 5 }, (_, i) => ({
            id: `P${i + 1}`, arrival: Math.floor(Math.random() * 8), burst: 1 + Math.floor(Math.random() * 9), priority: Math.floor(Math.random() * 5),
        }));
        // Реальні процеси Vikno: тривалість — витрачений ними час ЦП (одиниця = 50 мс), пріоритет — з планувальника
        const fromKernel = () => [...kernel.processes.values()].filter((p) => !p.system).slice(0, MAX_PROCS).map((p, i) => ({
            id: `${p.pid}`, name: p.title, arrival: i, burst: Math.max(1, Math.round(p.cpuTotal / 50)),
            priority: { high: 1, normal: 2, low: 3 }[p.priority] ?? 2,
        }));
        const add = kernel.track(proc, () => {
            if (rows.length >= MAX_PROCS) return;
            const n = Math.max(0, ...rows.map((p) => Number(p.id.replace(/\D/g, '')) || 0)) + 1;
            rows.push({ id: `P${n}`, arrival: 0, burst: 3, priority: 2 });
            renderInput();
            calc();
        });
        algoSelect.addEventListener('change', calc);
        quantumInput.addEventListener('change', calc);

        const body = h('div', { class: 'lab schedlab' },
            h('div', { class: 'toolbar' },
                h('label', { class: 'inline' }, 'Алгоритм ', algoSelect),
                h('label', { class: 'inline' }, 'Квант q ', quantumInput),
                h('button', { type: 'button', class: 'btn btn-small', onclick: add }, '+ процес'),
                h('button', { type: 'button', class: 'btn btn-small', onclick: preset(() => TEXTBOOK.map((p) => ({ ...p }))) }, 'Приклад з підручника'),
                h('button', { type: 'button', class: 'btn btn-small', onclick: preset(random) }, 'Випадковий набір'),
                h('button', { type: 'button', class: 'btn btn-small', onclick: preset(fromKernel), title: `Тривалість = час ЦП процесу / 50 мс; пріоритет: ${Object.values(PRIORITIES).map((p) => p.label).join(' / ')} → 1 / 2 / 3` }, 'Процеси Vikno')),
            h('div', { class: 'lab-scroll' },
                h('div', { class: 'lab-grid' }, h('div', { class: 'list-wrap' }, table), h('div', {}, h('h3', {}, 'Діаграма Ганта'), gantt, legend, summary)),
                h('h3', {}, 'Показники процесів'), h('div', { class: 'list-wrap' }, statsTable),
                h('h3', {}, 'Порівняння алгоритмів на цьому наборі'), h('div', { class: 'list-wrap' }, compare),
                h('p', { class: 'small' }, 'Оборот = завершення − прибуття; очікування = оборот − тривалість; відгук = перший запуск − прибуття. '
                    + 'Менше число пріоритету — вищий пріоритет. У RR нові процеси стають у чергу раніше за витіснений.')));

        const win = wm.open({ proc, title: 'Планувальник ЦП — Лабораторія ОС', icon: 'sched', width: 860, height: 560, content: body });
        renderInput();
        calc();
        return win;
    },
};
