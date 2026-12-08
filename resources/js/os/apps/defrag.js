// Лабораторія «Дефрагментація диска». Карта кластерів диска C: (розміри — з реальних файлів, розміщення — модель
// FAT з виділенням next-fit). Дефрагментація — завдання кооперативного планувальника: кожне переміщення кластера —
// крок генератора, пауза між кроками — системний виклик sleep (процес у стані «Очікує»). Пріоритет і SIGSTOP діють.
import { defragSteps, analyze, CLUSTER } from '../lib/blocks.js';
import { h } from '../ui.js';

const COLS = 32;
const CELL = 14;
const GAP = 2;

export default {
    id: 'defrag',
    title: 'Дефрагментація диска',
    icon: 'defrag',
    singleton: true,

    launch(ctx, proc) {
        const { kernel, wm, disk, blocks } = ctx;
        let job = null;
        let moving = null;
        let moves = 0;
        let before = null;

        const canvas = h('canvas', { class: 'defrag-map', role: 'img', tabindex: 0 });
        const tip = h('div', { class: 'chart-tip', hidden: true });
        const stats = h('dl', { class: 'tm-stats' });
        const status = h('div', { class: 'note', 'aria-live': 'polite' });
        const speed = h('input', { type: 'range', min: 0, max: 120, step: 10, value: 40, 'aria-label': 'Пауза між переміщеннями, мс' });
        const startBtn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Дефрагментувати');
        const stopBtn = h('button', { type: 'button', class: 'btn', disabled: true }, 'Зупинити');
        const rebuildBtn = h('button', { type: 'button', class: 'btn', title: 'Знову розмістити файли так, ніби їх записували частинами по черзі' }, 'Відновити фрагментацію');

        const palette = () => {
            const style = getComputedStyle(body);
            const v = (name, fallback) => style.getPropertyValue(name).trim() || fallback;
            return { free: v('--cluster-free', '#d9d9d9'), file: v('--series-1', '#257de0'), frag: v('--series-2', '#f47230'), dir: v('--series-3', '#00b894'), ring: v('--text', '#000') };
        };

        /** Об’єкти, кластери яких ідуть не підряд (за позицією на диску). */
        const fragmentedIds = (layout) => {
            const frag = new Set();
            const lastIndex = new Map();
            layout.cells.forEach((cell, i) => {
                if (!cell) return;
                const [id] = cell;
                if (lastIndex.has(id) && lastIndex.get(id) !== i - 1) frag.add(id);
                lastIndex.set(id, i);
            });
            return frag;
        };

        const draw = () => {
            const layout = blocks?.layout;
            if (!layout) return;
            const rows = Math.ceil(layout.capacity / COLS);
            const dpr = devicePixelRatio || 1;
            const W = COLS * (CELL + GAP);
            const H = rows * (CELL + GAP);
            if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
                canvas.width = W * dpr;
                canvas.height = H * dpr;
                canvas.style.width = `${W}px`;
                canvas.style.height = `${H}px`;
            }
            const c = canvas.getContext('2d');
            c.setTransform(dpr, 0, 0, dpr, 0, 0);
            c.clearRect(0, 0, W, H);
            const colors = palette();
            const frag = fragmentedIds(layout);
            layout.cells.forEach((cell, i) => {
                const x = (i % COLS) * (CELL + GAP);
                const y = Math.floor(i / COLS) * (CELL + GAP);
                const node = cell ? disk.get(cell[0]) : null;
                c.fillStyle = !cell ? colors.free : node?.type === 'dir' ? colors.dir : frag.has(cell[0]) ? colors.frag : colors.file;
                c.beginPath();
                c.roundRect(x, y, CELL, CELL, 3);
                c.fill();
                if (moving && (moving.to === i || moving.from === i)) {
                    c.strokeStyle = colors.ring;
                    c.lineWidth = 2;
                    c.strokeRect(x + 1, y + 1, CELL - 2, CELL - 2);
                }
            });
            const s = analyze(layout);
            canvas.setAttribute('aria-label', `Карта диска: ${s.capacity} кластерів, зайнято ${s.used}, фрагментовано ${s.fragmented} з ${s.files} об’єктів`);
            const rowsOut = [
                ['Кластер', `${CLUSTER} байт`], ['Усього кластерів', s.capacity], ['Зайнято / вільно', `${s.used} / ${s.free}`],
                ['Об’єктів', s.files], ['Фрагментовано', `${s.fragmented} (${String(s.percent).replace('.', ',')} %)`], ['Фрагментів усього', s.fragments],
                ['Найбільша вільна ділянка', `${s.largestFree} кластерів`], ['Переміщень', moves],
            ];
            stats.replaceChildren(...rowsOut.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
        };

        const idle = () => {
            const s = blocks?.stats();
            status.textContent = s?.fragmented
                ? `Аналіз: ${s.fragmented} з ${s.files} об’єктів фрагментовані (${String(s.percent).replace('.', ',')} %). Читання фрагментованого файла на HDD — це переміщення головки між ділянками.`
                : 'Фрагментованих файлів немає. Відредагуйте кілька файлів по черзі (Блокнот) — нові кластери виділяються за принципом next-fit, і фрагментація повернеться.';
        };

        const finish = () => {
            job = null;
            moving = null;
            startBtn.disabled = rebuildBtn.disabled = false;
            stopBtn.disabled = true;
            blocks.save();
            draw();
        };

        startBtn.addEventListener('click', kernel.track(proc, async () => {
            if (job || !blocks?.layout) return;
            before = analyze(blocks.layout);
            moves = 0;
            startBtn.disabled = rebuildBtn.disabled = true;
            stopBtn.disabled = false;
            status.textContent = `Дефрагментація… Процес PID ${proc.pid} — у Диспетчері завдань: стан «Очікує» під час пауз, «Готовий» між кроками. Спробуйте змінити пріоритет або SIGSTOP.`;
            const t0 = performance.now();
            function* run() {
                for (const move of defragSteps(blocks.layout)) {
                    moving = move;
                    moves++;
                    draw();
                    const pause = Number(speed.value);
                    if (pause) yield { sleep: pause }; else yield;
                }
            }
            job = kernel.run(proc, run(), { name: 'Дефрагментація' });
            try {
                await job.promise;
                const after = analyze(blocks.layout);
                status.textContent = `Готово за ${((performance.now() - t0) / 1000).toFixed(1).replace('.', ',')} с: ${moves} переміщень кластерів. `
                    + `Фрагментовано було ${before.fragmented}, стало ${after.fragmented}; найбільша вільна ділянка ${before.largestFree} → ${after.largestFree} кластерів.`;
            } catch (e) {
                status.textContent = `Зупинено після ${moves} переміщень: ${e.message}. Частково дефрагментований диск лишається узгодженим — кожне переміщення атомарне.`;
            } finally {
                finish();
            }
        }));
        stopBtn.addEventListener('click', kernel.track(proc, () => job?.cancel()));
        rebuildBtn.addEventListener('click', kernel.track(proc, () => { blocks.rebuild(); moves = 0; idle(); }));

        // Підказка над кластером: якому файлу він належить
        canvas.addEventListener('pointermove', (e) => {
            const layout = blocks?.layout;
            const r = canvas.getBoundingClientRect();
            const col = Math.floor((e.clientX - r.left) / (CELL + GAP));
            const row = Math.floor((e.clientY - r.top) / (CELL + GAP));
            const i = row * COLS + col;
            const cell = layout?.cells[i];
            if (col < 0 || col >= COLS || !layout || i >= layout.capacity) { tip.hidden = true; return; }
            const node = cell ? disk.get(cell[0]) : null;
            tip.hidden = false;
            tip.textContent = cell ? `Кластер ${i}: ${node ? disk.path(node.id) : `об’єкт #${cell[0]}`}, частина ${cell[1] + 1}` : `Кластер ${i}: вільний`;
            tip.style.left = `${e.clientX - r.left + canvas.offsetLeft}px`;
            tip.style.top = `${e.clientY - r.top + canvas.offsetTop - 30}px`;
        });
        canvas.addEventListener('pointerleave', () => { tip.hidden = true; });

        const legend = h('div', { class: 'legend' },
            ...[['--series-1', 'файл суцільний'], ['--series-2', 'файл фрагментований'], ['--series-3', 'папка'], ['--cluster-free', 'вільний кластер']]
                .map(([v, label]) => h('span', { class: 'legend-item' }, h('i', { style: `background:var(${v})` }), label)),
            h('span', { class: 'legend-item' }, h('i', { class: 'ring' }), 'переміщується'));
        const body = h('div', { class: 'lab defrag' },
            h('div', { class: 'toolbar' }, startBtn, stopBtn, rebuildBtn, h('label', { class: 'inline' }, 'Пауза між кроками ', speed)),
            status,
            h('div', { class: 'defrag-main' }, h('div', { class: 'defrag-wrap' }, canvas, tip), h('div', {}, stats, legend,
                h('p', { class: 'small' }, 'Розміри — з реальних файлів вашого диска C:. Розміщення кластерів веде «драйвер» у браузері (як FAT): '
                    + 'новим і дописаним файлам дістається перший вільний кластер після останнього виділеного.'))));

        const win = wm.open({ proc, title: 'Дефрагментація диска — Лабораторія ОС', icon: 'defrag', width: 860, height: 560, content: body });
        if (blocks) kernel.onExit(proc, blocks.subscribe(() => { draw(); if (!job) idle(); }));
        kernel.onExit(proc, () => blocks?.save());
        draw();
        idle();
        return win;
    },
};
