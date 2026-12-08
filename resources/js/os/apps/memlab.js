// Лабораторія «Менеджер пам’яті»: заміщення сторінок FIFO, LRU, OPT, Clock.
// Покрокова таблиця кадрів, кількість сторінкових збоїв, крива «збої / кількість кадрів» з аномалією Белади.
import { PAGING, CLASSIC_REFS, BELADY_REFS, parseRefs, simulatePaging, faultCurve, beladyPoints } from '../lib/paging.js';
import { h } from '../ui.js';

const SVG = 'http://www.w3.org/2000/svg';
const MAX_FRAMES = 7;
const ALGOS = Object.keys(PAGING);
const svg = (tag, attrs = {}, text) => {
    const el = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (text !== undefined) el.textContent = text;
    return el;
};

/** Рядок звернень з локальністю: програма здебільшого працює з кількома «гарячими» сторінками. */
const localityRefs = () => {
    const out = [];
    let base = 0;
    for (let i = 0; i < 20; i++) {
        if (Math.random() < 0.2) base = Math.floor(Math.random() * 6);
        out.push(base + Math.floor(Math.random() * 3));
    }
    return out.join(' ');
};

export default {
    id: 'memlab',
    title: 'Менеджер пам’яті',
    icon: 'memory',

    launch(ctx, proc) {
        const { kernel, wm } = ctx;
        let shown = Infinity;
        let player = null;

        const refsInput = h('input', { class: 'input refs-input', value: CLASSIC_REFS, 'aria-label': 'Рядок звернень до сторінок' });
        const framesInput = h('input', { class: 'input num-input', type: 'number', min: 1, max: MAX_FRAMES, value: 3, 'aria-label': 'Кількість кадрів' });
        const algoSelect = h('select', { class: 'input', 'aria-label': 'Алгоритм' }, ...Object.entries(PAGING).map(([k, label]) => h('option', { value: k }, label)));
        const steps = h('div', { class: 'list-wrap frames-wrap' });
        const summary = h('p', { class: 'note' });
        const compare = h('table', { class: 'grid-table' });
        const chart = svg('svg', { viewBox: '0 0 520 230', class: 'fault-chart', role: 'img' });
        const legend = h('div', { class: 'legend' });
        const stepBtn = h('button', { type: 'button', class: 'btn btn-small' }, 'Крок ▶');
        const playBtn = h('button', { type: 'button', class: 'btn btn-small' }, 'Відтворити');
        const resetBtn = h('button', { type: 'button', class: 'btn btn-small' }, 'Показати все');

        const refs = () => parseRefs(refsInput.value);
        const frames = () => Math.max(1, Math.min(MAX_FRAMES, Math.floor(Number(framesInput.value) || 3)));

        const renderSteps = (result, algorithm) => {
            const list = result.steps;
            const visible = Math.min(shown, list.length);
            const n = frames();
            const head = h('tr', {}, h('th', {}, 'Звернення'), ...list.map((s, i) => h('th', { class: 'num' + (i >= visible ? ' future' : i === visible - 1 ? ' now' : '') }, s.page)));
            const body = [];
            for (let f = 0; f < n; f++) {
                body.push(h('tr', {}, h('th', {}, `Кадр ${f + 1}`), ...list.map((s, i) => {
                    if (i >= visible) return h('td', { class: 'future' }, '');
                    const page = s.frames[f];
                    const loaded = !s.hit && s.slot === f;
                    const bit = s.bits ? h('sup', {}, s.bits[f]) : null;
                    const hand = s.hand === f ? h('span', { class: 'hand', title: 'стрілка Clock' }, '◀') : null;
                    return h('td', { class: 'num' + (loaded ? ' loaded' : '') + (s.hit && s.slot === f ? ' hitcell' : '') }, page ?? '', bit, hand);
                })));
            }
            body.push(h('tr', { class: 'result-row' }, h('th', {}, 'Результат'), ...list.map((s, i) => (i >= visible ? h('td', { class: 'future' }, '')
                : h('td', { class: s.hit ? 'hit' : 'fault', title: s.hit ? 'Влучання: сторінка вже в пам’яті' : `Сторінковий збій${s.evicted !== null ? `: витіснено ${s.evicted}` : ''}` }, s.hit ? '✓' : '✱')))));
            body.push(h('tr', {}, h('th', {}, 'Витіснено'), ...list.map((s, i) => h('td', { class: 'num small' + (i >= visible ? ' future' : '') }, i < visible && s.evicted !== null ? s.evicted : ''))));
            steps.replaceChildren(h('table', { class: 'grid-table frames-table', 'aria-label': `Кадри пам’яті, алгоритм ${algorithm}` }, h('thead', {}, head), h('tbody', {}, ...body)));
            const faults = list.slice(0, visible).filter((s) => !s.hit).length;
            summary.textContent = `${PAGING[algorithm]}: ${faults} сторінкових збоїв з ${visible} звернень `
                + `(влучань ${visible - faults}, ${visible ? Math.round(((visible - faults) / visible) * 100) : 0} %). `
                + '✱ — збій: сторінку довантажено з диска (виділено), ✓ — влучання.'
                + (algorithm === 'clock' ? ' Верхній індекс — біт звертання, ◀ — стрілка годинника.' : '');
            stepBtn.disabled = visible >= list.length;
        };

        const renderChart = (list) => {
            const curves = ALGOS.map((a) => faultCurve(a, list, MAX_FRAMES));
            const maxY = Math.max(1, list.length);
            const L = 44; const R = 470; const T = 14; const B = 196;
            const x = (k) => L + ((k - 1) / (MAX_FRAMES - 1)) * (R - L);
            const y = (v) => B - (v / maxY) * (B - T);
            const parts = [];
            for (let i = 0; i <= 4; i++) {
                const v = Math.round((maxY * i) / 4);
                parts.push(svg('line', { x1: L, x2: R, y1: y(v), y2: y(v), class: 'grid' }), svg('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'tick' }, v));
            }
            for (let k = 1; k <= MAX_FRAMES; k++) parts.push(svg('text', { x: x(k), y: B + 16, 'text-anchor': 'middle', class: 'tick' }, k));
            parts.push(svg('text', { x: (L + R) / 2, y: B + 32, 'text-anchor': 'middle', class: 'axis-title' }, 'кількість кадрів'));
            parts.push(svg('text', { x: 12, y: (T + B) / 2, 'text-anchor': 'middle', class: 'axis-title', transform: `rotate(-90 12 ${(T + B) / 2})` }, 'збої'));
            curves.forEach((curve, i) => {
                const color = `var(--series-${i + 1})`;
                parts.push(svg('polyline', { points: curve.map((v, k) => `${x(k + 1)},${y(v)}`).join(' '), fill: 'none', stroke: color, 'stroke-width': 2 }));
                curve.forEach((v, k) => {
                    const dot = svg('circle', { cx: x(k + 1), cy: y(v), r: 4, fill: color, class: 'dot' });
                    dot.append(svg('title', {}, `${ALGOS[i].toUpperCase()}: ${k + 1} кадр(и) → ${v} збоїв`));
                    parts.push(dot);
                });
                for (const k of beladyPoints(curve)) {
                    parts.push(svg('circle', { cx: x(k), cy: y(curve[k - 1]), r: 9, class: 'belady' }, ''));
                }
            });
            // Прямі підписи біля кінців ліній: якщо лінії сходяться, розсуваємо підписи щонайменше на 13 px
            const labels = curves.map((curve, i) => ({ i, y: y(curve.at(-1)) + 4 })).sort((a, b) => a.y - b.y);
            labels.forEach((label, k) => { if (k) label.y = Math.max(label.y, labels[k - 1].y + 13); });
            const overflow = Math.max(0, (labels.at(-1)?.y ?? 0) - (B + 4));
            for (const label of labels) {
                parts.push(svg('text', { x: R + 6, y: label.y - overflow, class: 'direct-label' }, ALGOS[label.i].toUpperCase()));
            }
            chart.replaceChildren(...parts);
            const anomalies = curves.map((c, i) => [ALGOS[i], beladyPoints(c)]).filter(([, p]) => p.length);
            chart.setAttribute('aria-label', `Сторінкові збої залежно від кількості кадрів. ${anomalies.length ? 'Аномалія Белади: ' + anomalies.map(([a, p]) => `${a} на ${p.join(', ')} кадрах`).join('; ') : 'Аномалії Белади немає'}.`);
            legend.replaceChildren(...ALGOS.map((a, i) => h('span', { class: 'legend-item' }, h('i', { style: `background:var(--series-${i + 1})` }), PAGING[a])),
                anomalies.length ? h('span', { class: 'legend-item belady-note' }, h('i', { class: 'ring' }), `аномалія Белади: ${anomalies.map(([a, p]) => `${a.toUpperCase()} (${p.join(', ')} кадр.)`).join(', ')} — більше пам’яті, а збоїв більше`) : null);
        };

        const render = kernel.track(proc, () => {
            const list = refs();
            const algorithm = algoSelect.value;
            renderSteps(simulatePaging(algorithm, list, frames()), algorithm);
            const results = ALGOS.map((a) => [a, simulatePaging(a, list, frames()).faults]);
            const best = Math.min(...results.map(([, f]) => f));
            compare.replaceChildren(
                h('thead', {}, h('tr', {}, h('th', {}, `Алгоритм (${frames()} кадр.)`), h('th', { class: 'num' }, 'Збоїв'), h('th', { class: 'num' }, 'Влучань'))),
                h('tbody', {}, ...results.map(([a, f]) => h('tr', { class: a === algorithm ? 'current' : '' },
                    h('td', {}, PAGING[a] + (f === best ? ' ★' : '')), h('td', { class: 'num' }, f), h('td', { class: 'num' }, list.length - f)))));
            renderChart(list);
        });

        const stop = () => { if (player) { clearInterval(player); player = null; playBtn.textContent = 'Відтворити'; } };
        const restart = () => { stop(); shown = Infinity; render(); };
        stepBtn.addEventListener('click', kernel.track(proc, () => { stop(); shown = shown === Infinity ? 1 : shown + 1; render(); }));
        playBtn.addEventListener('click', kernel.track(proc, () => {
            if (player) return stop();
            shown = 0;
            playBtn.textContent = 'Пауза';
            player = kernel.interval(proc, () => {
                shown++;
                render();
                if (shown >= refs().length) stop();
            }, 450);
        }));
        resetBtn.addEventListener('click', kernel.track(proc, restart));
        kernel.onExit(proc, stop);
        for (const el of [refsInput, framesInput, algoSelect]) el.addEventListener('change', kernel.track(proc, restart));
        const preset = (text, n) => kernel.track(proc, () => { refsInput.value = typeof text === 'function' ? text() : text; framesInput.value = n; restart(); });

        const body = h('div', { class: 'lab memlab' },
            h('div', { class: 'toolbar' },
                h('label', { class: 'inline grow' }, 'Звернення ', refsInput),
                h('label', { class: 'inline' }, 'Кадрів ', framesInput),
                algoSelect),
            h('div', { class: 'toolbar' },
                h('button', { type: 'button', class: 'btn btn-small', onclick: preset(CLASSIC_REFS, 3) }, 'Класичний рядок'),
                h('button', { type: 'button', class: 'btn btn-small', onclick: preset(BELADY_REFS, 4), title: 'FIFO: 3 кадри — 9 збоїв, 4 кадри — 10' }, 'Аномалія Белади'),
                h('button', { type: 'button', class: 'btn btn-small', onclick: preset(localityRefs, 3), title: 'Програми звертаються до кількох «гарячих» сторінок' }, 'Локальність звернень'),
                h('span', { class: 'grow' }), stepBtn, playBtn, resetBtn),
            h('div', { class: 'lab-scroll' },
                steps, summary,
                h('div', { class: 'lab-grid' },
                    h('div', {}, h('h3', {}, 'Порівняння'), h('div', { class: 'list-wrap' }, compare),
                        h('p', { class: 'small' }, 'OPT недосяжний на практиці (потрібно знати майбутні звернення), але є нижньою межею. '
                            + 'LRU — стековий алгоритм: більше кадрів ніколи не дає більше збоїв. Clock — дешеве наближення LRU з одним бітом звертання.')),
                    h('div', {}, h('h3', {}, 'Збої залежно від кількості кадрів'), chart, legend))));

        const win = wm.open({ proc, title: 'Менеджер пам’яті — Лабораторія ОС', icon: 'memory', width: 880, height: 580, content: body });
        render();
        return win;
    },
};
