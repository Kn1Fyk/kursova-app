// Лабораторія «Синхронізація».
//  • Обідаючі філософи: наївна стратегія → взаємоблокування (цикл у графі очікування), впорядкування ресурсів і
//    «офіціант» (семафор на N−1 місць) його усувають.
//  • Гонка даних: потоки — справжні завдання планувальника Vikno; перемикання контексту між читанням і записом
//    губить оновлення спільного лічильника, м’ютекс це виправляє.
import { STRATEGIES, createTable, step, forceHunger, findDeadlock, waitForGraph, incrementer, createShared } from '../lib/sync.js';
import { h } from '../ui.js';

const SVG = 'http://www.w3.org/2000/svg';
const STATE_LABEL = { thinking: 'думає', hungry: 'голодний', eating: 'їсть' };
const svg = (tag, attrs = {}, text) => {
    const el = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (text !== undefined) el.textContent = text;
    return el;
};

export default {
    id: 'synclab',
    title: 'Синхронізація',
    icon: 'sync',

    launch(ctx, proc) {
        const { kernel, wm } = ctx;
        let tab = 'phil';

        // ---------------- Обідаючі філософи ----------------
        let table = createTable(5, 'naive');
        let timer = null;
        let deadlock = null;
        const strategySelect = h('select', { class: 'input', 'aria-label': 'Стратегія' }, ...Object.entries(STRATEGIES).map(([k, label]) => h('option', { value: k }, label)));
        const speed = h('input', { type: 'range', min: 80, max: 800, step: 40, value: 320, 'aria-label': 'Тривалість такту, мс' });
        const runBtn = h('button', { type: 'button', class: 'btn btn-small btn-primary' }, 'Старт');
        const stage = svg('svg', { viewBox: '0 0 360 300', class: 'phil-table', role: 'img' });
        const banner = h('div', { class: 'note', 'aria-live': 'polite' });
        const philStats = h('table', { class: 'grid-table' });

        const pos = (i, n, radius) => {
            const a = (i / n) * Math.PI * 2 - Math.PI / 2;
            return [180 + Math.cos(a) * radius, 150 + Math.sin(a) * radius];
        };
        const renderPhil = () => {
            const n = table.n;
            const cycle = new Set(deadlock?.cycle ?? []);
            const parts = [svg('circle', { cx: 180, cy: 150, r: 78, class: 'table-top' })];
            table.forks.forEach((holder, f) => {
                // Виделка f лежить між філософами f і f+1; узята — зсувається до власника
                const angle = ((f + 0.5) / n) * Math.PI * 2 - Math.PI / 2;
                const a = angle + (holder === null ? 0 : holder === f ? -0.22 : 0.22);
                const [x1, y1] = [180 + Math.cos(a) * 50, 150 + Math.sin(a) * 50];
                const [x2, y2] = [180 + Math.cos(a) * 74, 150 + Math.sin(a) * 74];
                parts.push(svg('line', { x1, y1, x2, y2, class: 'fork' + (holder === null ? '' : ' held') }));
                const [tx, ty] = [180 + Math.cos(angle) * 40, 150 + Math.sin(angle) * 40];
                parts.push(svg('text', { x: tx, y: ty + 4, 'text-anchor': 'middle', class: 'fork-label' }, `в${f + 1}`));
            });
            if (deadlock) {
                for (const edge of deadlock.edges) {
                    const [x1, y1] = pos(edge.from, n, 110);
                    const [x2, y2] = pos(edge.to, n, 110);
                    parts.push(svg('line', { x1, y1, x2, y2, class: 'wait-edge', 'marker-end': 'url(#sync-arrow)' }));
                }
            } else {
                for (const edge of waitForGraph(table)) {
                    const [x1, y1] = pos(edge.from, n, 110);
                    const [x2, y2] = pos(edge.to, n, 110);
                    parts.push(svg('line', { x1, y1, x2, y2, class: 'wait-edge soft', 'marker-end': 'url(#sync-arrow)' }));
                }
            }
            table.phils.forEach((p, i) => {
                const [x, y] = pos(i, n, 118);
                const g = svg('g', { class: `phil st-${cycle.has(i) ? 'deadlocked' : p.state}` });
                g.append(svg('circle', { cx: x, cy: y, r: 24 }), svg('text', { x, y: y - 2, 'text-anchor': 'middle', class: 'phil-name' }, `Ф${i + 1}`),
                    svg('text', { x, y: y + 11, 'text-anchor': 'middle', class: 'phil-state' }, cycle.has(i) ? 'блок' : STATE_LABEL[p.state]),
                    svg('title', {}, `Філософ ${i + 1}: ${STATE_LABEL[p.state]}, тримає ${p.holding.map((f) => 'в' + (f + 1)).join(', ') || 'нічого'}, поїв ${p.meals} раз(и)`));
                parts.push(g);
            });
            const defs = svg('defs');
            const marker = svg('marker', { id: 'sync-arrow', viewBox: '0 0 10 10', refX: 30, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto' });
            marker.append(svg('path', { d: 'M0,0 L10,5 L0,10 z', class: 'wait-head' }));
            defs.append(marker);
            stage.replaceChildren(defs, ...parts);
            stage.setAttribute('aria-label', `Стіл філософів, такт ${table.tick}: ${table.phils.map((p) => `Ф${p.id + 1} ${STATE_LABEL[p.state]}`).join(', ')}${deadlock ? '. Взаємоблокування.' : ''}`);

            philStats.replaceChildren(
                h('thead', {}, h('tr', {}, ...['Філософ', 'Стан', 'Тримає', 'Чекає тактів', 'Поїв'].map((t, i) => h('th', { class: i > 2 ? 'num' : '' }, t)))),
                h('tbody', {}, ...table.phils.map((p) => h('tr', { class: cycle.has(p.id) ? 'deadlocked' : '' },
                    h('td', {}, `Ф${p.id + 1}`), h('td', {}, STATE_LABEL[p.state] + (p.seated ? ' (за столом)' : '')),
                    h('td', {}, p.holding.map((f) => 'в' + (f + 1)).join(', ') || '—'),
                    h('td', { class: 'num' }, p.state === 'hungry' ? p.waited : 0), h('td', { class: 'num' }, p.meals)))));

            if (deadlock) {
                banner.className = 'note danger';
                banner.textContent = `✱ ВЗАЄМОБЛОКУВАННЯ на такті ${table.tick}: цикл очікування ${deadlock.cycle.map((i) => 'Ф' + (i + 1)).join(' → ')} → Ф${deadlock.cycle[0] + 1}. `
                    + 'Кожен тримає ліву виделку й чекає праву — виконано всі чотири умови Коффмана (взаємовиключення, утримання й очікування, без витіснення, циклічне очікування).';
            } else {
                banner.className = 'note';
                banner.textContent = `Такт ${table.tick}. ${STRATEGIES[table.strategy]}. `
                    + (table.strategy === 'naive' ? 'Натисніть «Усі зголодніли одночасно», щоб отримати взаємоблокування.'
                        : table.strategy === 'ordered' ? 'Глобальний порядок захоплення ресурсів розриває циклічне очікування.'
                            : `Офіціант пускає за стіл не більше ${table.seats} філософів — хоча б один завжди отримає обидві виделки.`);
            }
        };

        const stopPhil = () => { if (timer) { clearInterval(timer); timer = null; } runBtn.textContent = 'Старт'; };
        const tickPhil = () => {
            if (deadlock) return stopPhil();
            step(table);
            deadlock = findDeadlock(table);
            renderPhil();
        };
        const startPhil = () => {
            stopPhil();
            timer = kernel.interval(proc, tickPhil, Number(speed.value));
            runBtn.textContent = 'Пауза';
        };
        runBtn.addEventListener('click', kernel.track(proc, () => (timer ? stopPhil() : (deadlock ? null : startPhil()))));
        speed.addEventListener('change', kernel.track(proc, () => { if (timer) startPhil(); }));
        const resetPhil = kernel.track(proc, () => { stopPhil(); table = createTable(5, strategySelect.value); deadlock = null; renderPhil(); });
        strategySelect.addEventListener('change', resetPhil);
        kernel.onExit(proc, stopPhil);

        const philPane = h('div', { class: 'sync-pane' },
            h('div', { class: 'toolbar' }, strategySelect, runBtn,
                h('button', { type: 'button', class: 'btn btn-small', onclick: kernel.track(proc, () => { stopPhil(); tickPhil(); }) }, 'Крок'),
                h('button', { type: 'button', class: 'btn btn-small', onclick: kernel.track(proc, () => { forceHunger(table); deadlock = null; renderPhil(); }) }, 'Усі зголодніли одночасно'),
                h('button', { type: 'button', class: 'btn btn-small', onclick: resetPhil }, 'Скинути'),
                h('label', { class: 'inline' }, 'Такт ', speed)),
            banner,
            h('div', { class: 'lab-grid' }, stage, h('div', {}, h('div', { class: 'list-wrap' }, philStats),
                h('div', { class: 'legend' }, ...[['thinking', 'думає'], ['hungry', 'голодний (чекає)'], ['eating', 'їсть'], ['deadlocked', 'заблокований']]
                    .map(([k, label]) => h('span', { class: 'legend-item' }, h('i', { class: 'st-' + k }), label))),
                h('p', { class: 'small' }, 'Стрілки — граф очікування: філософ → власник виделки, на яку він чекає. Цикл у графі = взаємоблокування.'))));

        // ---------------- Гонка даних ----------------
        const iterations = h('input', { class: 'input num-input', type: 'number', min: 1000, max: 200000, step: 1000, value: 20000, 'aria-label': 'Збільшень на потік' });
        const threadsInput = h('input', { class: 'input num-input', type: 'number', min: 2, max: 4, value: 2, 'aria-label': 'Кількість потоків' });
        const mutex = h('input', { type: 'checkbox' });
        const raceBtn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Запустити потоки');
        const raceStatus = h('div', { class: 'note', 'aria-live': 'polite' }, 'Кожен потік виконує counter = counter + 1 як три кроки: прочитати, поступитися процесором (yield), записати.');
        const raceTable = h('table', { class: 'grid-table' }, h('thead', {}, h('tr', {}, ...['М’ютекс', 'Потоків', 'Очікувалось', 'Отримано', 'Втрачено', 'Перемикань', 'Очікувань м’ютекса', 'Час, мс'].map((t, i) => h('th', { class: i ? 'num' : '' }, t)))), h('tbody'));

        const runRace = kernel.track(proc, async () => {
            const n = Math.max(1000, Math.min(200000, Number(iterations.value) || 20000));
            const count = Math.max(2, Math.min(4, Number(threadsInput.value) || 2));
            const withMutex = mutex.checked;
            const shared = createShared();
            raceBtn.disabled = true;
            raceStatus.textContent = `Виконується: ${count} потоки × ${n} збільшень${withMutex ? ' з м’ютексом' : ' без синхронізації'}… Подивіться на них у Диспетчері завдань (можна змінити пріоритет).`;
            const switches = kernel.stats.switches;
            const t0 = performance.now();
            const threads = Array.from({ length: count }, (_, i) => kernel.spawn({ appId: 'thread', name: `Потік ${i + 1}: counter++`, icon: 'thread', kind: 'thread', parent: proc }));
            try {
                await Promise.all(threads.map((t) => kernel.run(t, incrementer(shared, n, { mutex: withMutex, work: 400 })).promise));
            } catch (e) {
                raceStatus.textContent = `Перервано: ${e.message}`;
                return;
            } finally {
                threads.forEach((t) => kernel.exit(t.pid));
                raceBtn.disabled = false;
            }
            const expected = n * count;
            const lost = expected - shared.counter;
            raceTable.tBodies[0].prepend(h('tr', { class: lost ? 'lost' : 'ok' },
                h('td', {}, withMutex ? 'так' : 'ні'), h('td', { class: 'num' }, count), h('td', { class: 'num' }, expected),
                h('td', { class: 'num' }, shared.counter), h('td', { class: 'num' }, lost ? `✱ ${lost}` : '✓ 0'),
                h('td', { class: 'num' }, kernel.stats.switches - switches), h('td', { class: 'num' }, shared.spins),
                h('td', { class: 'num' }, Math.round(performance.now() - t0))));
            raceStatus.textContent = lost
                ? `Гонка даних: втрачено ${lost} з ${expected} оновлень. Планувальник перемикав потоки між читанням і записом, і потік записував застаріле значення поверх чужих збільшень.`
                : `Результат правильний (${shared.counter}). ${withMutex ? `М’ютекс робить «прочитати → записати» критичною секцією; ціна — ${shared.spins} холостих очікувань.` : 'Цього разу перемикань усередині критичної секції не було — запустіть ще раз або збільште кількість ітерацій.'}`;
        });
        raceBtn.addEventListener('click', runRace);

        const racePane = h('div', { class: 'sync-pane' },
            h('div', { class: 'toolbar' },
                h('label', { class: 'inline' }, 'Збільшень на потік ', iterations),
                h('label', { class: 'inline' }, 'Потоків ', threadsInput),
                h('label', { class: 'check' }, mutex, ' М’ютекс (критична секція)'), raceBtn),
            raceStatus,
            h('div', { class: 'list-wrap' }, raceTable),
            h('pre', { class: 'code-sample' }, 'while (locked) yield;   // очікування м’ютекса\nlocked = true;          // захоплення (атомарне: між перевіркою і записом немає yield)\nconst v = counter;      // читання\nyield;                  // ← тут планувальник може перемкнути потік\ncounter = v + 1;        // запис\nlocked = false;         // звільнення'));

        // ---------------- вкладки ----------------
        const tabs = h('div', { class: 'tabs', role: 'tablist' });
        const pane = h('div', { class: 'tab-pane' });
        for (const [id, label] of [['phil', 'Обідаючі філософи'], ['race', 'Гонка даних і м’ютекс']]) {
            const b = h('button', { type: 'button', role: 'tab', class: 'tab', dataset: { tab: id } }, label);
            b.addEventListener('click', kernel.track(proc, () => { tab = id; renderTabs(); }));
            tabs.append(b);
        }
        const renderTabs = () => {
            tabs.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
            pane.replaceChildren(tab === 'phil' ? philPane : racePane);
        };

        const win = wm.open({ proc, title: 'Синхронізація — Лабораторія ОС', icon: 'sync', width: 820, height: 600, content: h('div', { class: 'lab synclab' }, tabs, pane) });
        renderPhil();
        renderTabs();
        return win;
    },
};
