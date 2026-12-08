// Лабораторія «Тест продуктивності: потоки». Одне завдання (підрахунок простих чисел) у трьох режимах:
//  1) головний потік без поступок — уся ОС «зависає», як у системах без витіснення (Windows 3.x, класична Mac OS);
//  2) кооперативно — завдання ділиться на шматки й поступається процесором планувальнику Vikno (yield);
//  3) Web Worker — справжні потоки на інших ядрах: паралельно й без зависань.
// «Пульс» анімується через requestAnimationFrame: він зупиняється, щойно головний потік зайнятий.
import { countPrimes, countPrimesSteps, stripedRanges } from '../lib/primes.js';
import { h } from '../ui.js';
import primesWorkerUrl from '../workers/primes.worker.js?worker&url';

/**
 * Worker можна створити лише зі скрипта того самого origin. У збірці так і є; у режимі розробки скрипти віддає
 * сервер Vite з іншого порту, тому модуль воркера підвантажується через same-origin blob.
 */
function createWorker() {
    const url = new URL(primesWorkerUrl, location.href);
    if (url.origin === location.origin) return new Worker(url, { type: 'module' });
    const source = `import ${JSON.stringify(url.href)};\nURL.revokeObjectURL(import.meta.url);`;
    return new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })), { type: 'module' });
}

const SIZES = [1_000_000, 3_000_000, 6_000_000];
const MODES = { main: 'Головний потік', coop: 'Кооперативно (планувальник)', worker: 'Web Worker' };
const fmt = (n) => n.toLocaleString('uk-UA');
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

export default {
    id: 'bench',
    title: 'Тест продуктивності',
    icon: 'bench',

    launch(ctx, proc) {
        const { kernel, wm } = ctx;
        const cores = navigator.hardwareConcurrency || 4;
        let running = null;
        let job = null;

        const sizeSelect = h('select', { class: 'input', 'aria-label': 'Верхня межа N' }, ...SIZES.map((n, i) => h('option', { value: n, selected: i === 1 }, `до ${fmt(n)}`)));
        const threadsInput = h('input', { class: 'input num-input', type: 'number', min: 1, max: Math.min(16, cores), value: Math.min(4, cores), 'aria-label': 'Кількість потоків' });
        const buttons = Object.fromEntries(Object.entries(MODES).map(([mode, label]) => [mode, h('button', { type: 'button', class: 'btn' + (mode === 'worker' ? ' btn-primary' : '') }, label)]));
        const cancelBtn = h('button', { type: 'button', class: 'btn', disabled: true }, 'Скасувати');
        const pulse = h('div', { class: 'pulse', 'aria-hidden': 'true' }, h('i'));
        const progress = h('div', { class: 'usage bench-progress' }, h('span'));
        const status = h('div', { class: 'note', 'aria-live': 'polite' }, 'Оберіть режим. Під час роботи стежте за «пульсом», годинником на панелі задач і Диспетчером завдань.');
        const results = h('table', { class: 'grid-table' }, h('thead', {}, h('tr', {}, ...['Режим', 'N', 'Потоків', 'Час, мс', 'Простих чисел', 'Найдовша пауза інтерфейсу, мс', 'Прискорення'].map((t, i) => h('th', { class: i ? 'num' : '' }, t)))), h('tbody'));

        // Пульс і вимірювання найдовшої паузи між кадрами (головний потік зайнятий → кадрів немає)
        let last = performance.now();
        let maxGap = 0;
        let phase = 0;
        const frame = (t) => {
            if (!kernel.alive(proc)) return;
            maxGap = Math.max(maxGap, t - last);
            last = t;
            phase = (phase + 2) % 200;
            pulse.firstChild.style.transform = `translateX(${phase < 100 ? phase : 200 - phase}%)`;
            requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);

        // Прискорення — відносно останнього заміру на головному потоці з тим самим N (перераховується для всіх рядків)
        const baselines = new Map();
        const history = [];
        const refreshSpeedup = () => {
            for (const row of history) {
                const base = baselines.get(row.n);
                row.cell.textContent = base ? (base / row.ms).toFixed(2).replace('.', ',') + '×' : '—';
            }
        };
        const record = (mode, n, threads, ms, count) => {
            if (mode === 'main') baselines.set(n, ms);
            const cell = h('td', { class: 'num' });
            history.push({ n, ms, cell });
            results.tBodies[0].prepend(h('tr', { class: 'mode-' + mode },
                h('td', {}, MODES[mode]), h('td', { class: 'num' }, fmt(n)), h('td', { class: 'num' }, threads),
                h('td', { class: 'num' }, Math.round(ms)), h('td', { class: 'num' }, fmt(count)),
                h('td', { class: 'num' + (maxGap > 200 ? ' bad' : '') }, Math.round(maxGap)), cell));
            refreshSpeedup();
        };
        const setBusy = (mode) => {
            running = mode;
            for (const b of Object.values(buttons)) b.disabled = Boolean(mode);
            cancelBtn.disabled = !mode || mode === 'main';
            progress.firstChild.style.width = '0%';
        };
        const begin = async (mode, text) => {
            setBusy(mode);
            status.textContent = text;
            await nextFrame();
            await nextFrame();
            maxGap = 0;
            last = performance.now();
        };

        const runMain = async (n) => {
            await begin('main', `Головний потік: рахую до ${fmt(n)} без поступок… Інтерфейс не відповідатиме.`);
            const t0 = performance.now();
            const count = kernel.track(proc, () => countPrimes(0, n))();
            const ms = performance.now() - t0;
            await nextFrame();
            progress.firstChild.style.width = '100%';
            record('main', n, 1, ms, count);
            status.textContent = `Готово за ${Math.round(ms)} мс, але весь цей час ОС «стояла»: не рухались вікна, годинник, пульс. `
                + 'Без витіснення одна програма може захопити процесор — тому сучасні ОС використовують витісняльну багатозадачність.';
        };

        const runCoop = async (n) => {
            await begin('coop', `Кооперативно: шматки по 1500 чисел, після кожного — yield планувальнику (пріоритет: ${proc.priority}).`);
            const t0 = performance.now();
            let shown = 0;
            function* withProgress(gen) {
                let r = gen.next();
                while (!r.done) {
                    const now = performance.now();
                    if (now - shown > 60) { shown = now; progress.firstChild.style.width = `${(r.value.done / r.value.total) * 100}%`; }
                    yield;
                    r = gen.next();
                }
                return r.value;
            }
            job = kernel.run(proc, withProgress(countPrimesSteps(0, n)), { name: 'Прості числа' });
            try {
                const count = await job.promise;
                const ms = performance.now() - t0;
                progress.firstChild.style.width = '100%';
                record('coop', n, 1, ms, count);
                status.textContent = `Готово за ${Math.round(ms)} мс. Інтерфейс працював: завдання саме поступалося процесором. `
                    + 'Змініть пріоритет процесу в Диспетчері завдань (Високий / Низький) або призупиніть його (SIGSTOP) і запустіть знову.';
            } catch (e) {
                status.textContent = `Зупинено: ${e.message}.`;
            }
        };

        const runWorkers = async (n, count) => {
            await begin('worker', `Web Worker: ${count} потоки рахують паралельно на різних ядрах (${cores} доступно).`);
            const t0 = performance.now();
            let finished = 0;
            const plan = stripedRanges(n, count);
            const threads = plan.map((ranges, i) => new Promise((resolve, reject) => {
                const thread = kernel.spawn({ appId: 'thread', name: `Потік ${i + 1}: ${ranges.length} смуг по 50 000 чисел`, icon: 'thread', kind: 'thread', parent: proc });
                thread.external = true;
                const worker = createWorker();
                kernel.onExit(thread, () => { worker.terminate(); resolve(null); });
                worker.onmessage = ({ data }) => {
                    thread.cpuTotal = data.ms;
                    resolve(data);
                    finished++;
                    progress.firstChild.style.width = `${(finished / plan.length) * 100}%`;
                    kernel.exit(thread.pid);
                };
                worker.onerror = (e) => { reject(new Error(e.message || 'Помилка потоку')); kernel.exit(thread.pid); };
                worker.postMessage({ ranges });
            }));
            try {
                const parts = await Promise.all(threads);
                const ms = performance.now() - t0;
                if (parts.some((p) => p === null)) {
                    status.textContent = 'Потік знищено (SIGKILL) — результат неповний, обчислення скасовано.';
                    return;
                }
                const total = parts.reduce((s, p) => s + p.count, 0);
                const slowest = Math.max(...parts.map((p) => p.ms));
                const fastest = Math.min(...parts.map((p) => p.ms));
                record('worker', n, plan.length, ms, total);
                status.textContent = `Готово за ${Math.round(ms)} мс у ${plan.length} потоках. Інтерфейс не зупинявся. `
                    + `Потоки працювали від ${Math.round(fastest)} до ${Math.round(slowest)} мс: числа роздано смугами по черзі, щоб вирівняти навантаження. `
                    + 'Прискорення менше за кількість потоків через запуск воркерів і обмін повідомленнями — це закон Амдала.';
            } catch (e) {
                status.textContent = `Помилка потоку: ${e.message}`;
            }
        };

        const guard = (fn) => kernel.track(proc, async () => {
            if (running) return;
            const n = Number(sizeSelect.value);
            try { await fn(n); } finally { job = null; setBusy(null); }
        });
        buttons.main.addEventListener('click', guard(runMain));
        buttons.coop.addEventListener('click', guard(runCoop));
        buttons.worker.addEventListener('click', guard((n) => runWorkers(n, Math.max(1, Math.min(16, Number(threadsInput.value) || 1)))));
        cancelBtn.addEventListener('click', kernel.track(proc, () => {
            job?.cancel();
            for (const child of kernel.children(proc.pid)) if (child.kind === 'thread') kernel.exit(child.pid);
        }));

        const body = h('div', { class: 'lab bench' },
            h('div', { class: 'toolbar' },
                h('label', { class: 'inline' }, 'Прості числа ', sizeSelect),
                h('label', { class: 'inline' }, 'Потоків Worker ', threadsInput),
                h('span', { class: 'small' }, `Логічних ядер: ${cores}`)),
            h('div', { class: 'toolbar' }, buttons.main, buttons.coop, buttons.worker, cancelBtn),
            h('div', { class: 'bench-live' }, h('span', { class: 'small' }, 'Пульс інтерфейсу'), pulse, progress),
            status,
            h('div', { class: 'list-wrap' }, results),
            h('div', { class: 'bench-notes' },
                h('p', {}, h('b', {}, 'Головний потік. '), 'Браузер виконує JavaScript сторінки в одному потоці. Поки обчислення не завершиться, не обробляються ні кліки, ні таймери, ні відмальовування.'),
                h('p', {}, h('b', {}, 'Кооперативно. '), 'Так працює планувальник Vikno: кожне завдання — генератор, що регулярно віддає керування (yield). Квант залежить від пріоритету процесу.'),
                h('p', {}, h('b', {}, 'Web Worker. '), 'Окремий потік ОС на іншому ядрі з власною пам’яттю; обмін даними — повідомленнями (postMessage), як IPC між процесами.')));

        const win = wm.open({ proc, title: 'Тест продуктивності — Лабораторія ОС', icon: 'bench', width: 780, height: 560, content: body,
            memory: () => results.rows.length * 512 });
        return win;
    },
};
