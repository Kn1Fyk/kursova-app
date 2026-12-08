// Диспетчер завдань: процеси (дерево, PPID, стани, пріоритети, сигнали SIGTERM/SIGKILL/SIGSTOP/SIGCONT),
// продуктивність (ЦП, модель пам’яті й підкачка, діаграма станів процесів), активні сеанси (адміністратор).
import { formatBytes } from '../fs.js';
import { SIG, STATES, PRIORITIES } from '../kernel.js';
import { logEvent } from '../api.js';
import { icon } from '../icons.js';
import { h, errorBox, confirmBox } from '../ui.js';

const pct = (v) => `${v.toFixed(1).replace('.', ',')} %`;
const uptime = (s) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const SVG = 'http://www.w3.org/2000/svg';

export default {
    id: 'taskmgr',
    title: 'Диспетчер завдань',
    icon: 'taskmgr',
    singleton: true,

    launch(ctx, proc) {
        const { kernel, wm } = ctx;
        let tab = 'procs';
        let selected = null;
        let sessions = null;
        let treeMode = true;

        const tabs = h('div', { class: 'tabs', role: 'tablist' });
        const pane = h('div', { class: 'tab-pane' });
        const footer = h('div', { class: 'statusbar' });
        const body = h('div', { class: 'taskmgr' }, tabs, pane, footer);
        const tabDefs = [['procs', 'Процеси'], ['perf', 'Продуктивність']];
        if (kernel.can('sessions.view')) tabDefs.push(['users', 'Користувачі']);
        for (const [id, label] of tabDefs) {
            const b = h('button', { type: 'button', role: 'tab', class: 'tab', dataset: { tab: id } }, label);
            b.addEventListener('click', kernel.track(proc, () => { tab = id; if (id === 'users') loadSessions(); render(); }));
            tabs.append(b);
        }

        // ---------- Процеси ----------
        const procTable = h('table', { class: 'grid-table' },
            h('thead', {}, h('tr', {}, ...[['Ім’я'], ['PID', 'num'], ['PPID', 'num'], ['Стан'], ['Пріоритет'], ['ЦП', 'num'], ['Пам’ять*', 'num'], ['Час ЦП', 'num']]
                .map(([t, c]) => h('th', { class: c ?? '' }, t)))),
            h('tbody'));
        const termBtn = h('button', { type: 'button', class: 'btn', title: 'SIGTERM: програма може попросити зберегти зміни або відмовитися' }, 'Завершити (SIGTERM)');
        const killBtn = h('button', { type: 'button', class: 'btn', title: 'SIGKILL: негайно, без питань; ресурси звільняє ядро' }, 'Знищити (SIGKILL)');
        const stopBtn = h('button', { type: 'button', class: 'btn' }, 'Призупинити (SIGSTOP)');
        const prioSelect = h('select', { class: 'input', 'aria-label': 'Пріоритет процесу' },
            ...Object.entries(PRIORITIES).map(([k, p]) => h('option', { value: k }, `${p.label} (квант ${p.quantum} мс)`)));
        const treeToggle = h('input', { type: 'checkbox', checked: treeMode });
        const procPane = h('div', { class: 'tm-procs' },
            h('div', { class: 'list-wrap' }, procTable),
            h('div', { class: 'tm-actions' },
                h('label', { class: 'check' }, treeToggle, ' Деревом (PPID)'),
                h('span', { class: 'inline' }, 'Пріоритет:', prioSelect),
                h('span', { class: 'inline' }, stopBtn, termBtn, killBtn)),
            h('small', { class: 'small' }, '* оцінка: DOM-вузли вікна + дані програми. Стани: R — виконується/готовий, S — очікує подію, D — очікує I/O, T — призупинено.'));

        const target = () => kernel.processes.get(selected);
        const send = async (sig, ask) => {
            const p = target();
            if (!p) return;
            if (ask && !(await confirmBox('Диспетчер завдань', ask(p), 'warning'))) return;
            try {
                const delivered = await kernel.signal(p.pid, sig);
                if (sig === SIG.SIGKILL || (sig === SIG.SIGTERM && delivered !== false)) {
                    logEvent('app.killed', `Диспетчер завдань: ${sig === SIG.SIGKILL ? 'SIGKILL' : 'SIGTERM'} → PID ${p.pid} (${p.name})`);
                    selected = null;
                }
            } catch (e) {
                errorBox('Диспетчер завдань', e);
            }
            render();
        };
        termBtn.addEventListener('click', kernel.track(proc, () => send(SIG.SIGTERM)));
        killBtn.addEventListener('click', kernel.track(proc, () => send(SIG.SIGKILL, (p) => `Знищити «${p.title}» (PID ${p.pid})? Незбережені дані буде втрачено, програма не матиме змоги їх зберегти.`)));
        stopBtn.addEventListener('click', kernel.track(proc, () => send(target()?.stopped ? SIG.SIGCONT : SIG.SIGSTOP)));
        prioSelect.addEventListener('change', kernel.track(proc, () => {
            try { kernel.setPriority(selected, prioSelect.value); } catch (e) { errorBox('Диспетчер завдань', e); }
            render();
        }));
        treeToggle.addEventListener('change', kernel.track(proc, () => { treeMode = treeToggle.checked; render(); }));

        const ordered = () => {
            const all = [...kernel.processes.values()];
            if (!treeMode) return all.sort((a, b) => b.cpu - a.cpu || a.pid - b.pid).map((p) => [p, 0]);
            const out = [];
            const walk = (p, depth) => { out.push([p, depth]); kernel.children(p.pid).forEach((c) => walk(c, depth + 1)); };
            all.filter((p) => !kernel.processes.has(p.ppid)).forEach((p) => walk(p, 0));
            return out;
        };

        const renderProcs = () => {
            const tbody = procTable.tBodies[0];
            tbody.replaceChildren();
            for (const [p, depth] of ordered()) {
                const state = kernel.state(p);
                const tr = h('tr', { class: (p.pid === selected ? 'selected ' : '') + `st-${state}` },
                    h('td', {}, h('span', { class: 'cell-name', style: `padding-left:${depth * 14}px` },
                        h('span', { html: icon(p.icon ?? 'file', 16) }), (p.window ? p.title : p.name) + (p.kind === 'thread' ? ' [потік]' : '') + (p.swapped ? ' [у підкачці]' : ''))),
                    h('td', { class: 'num' }, p.pid),
                    h('td', { class: 'num' }, p.ppid),
                    h('td', {}, `${STATES[state].short} · ${p.system ? 'системний' : STATES[state].label}`),
                    h('td', {}, p.system ? '—' : PRIORITIES[p.priority].label),
                    h('td', { class: 'num cpu', style: `--load:${Math.min(100, p.cpu * 4)}%` }, p.external ? 'інше ядро' : pct(p.cpu)),
                    h('td', { class: 'num' }, p.system ? '—' : formatBytes(p.memory()) + (p.swapped ? ` (+${formatBytes(p.swapped)} у підкачці)` : '')),
                    h('td', { class: 'num' }, `${(p.cpuTotal / 1000).toFixed(2).replace('.', ',')} с`));
                tr.addEventListener('click', kernel.track(proc, () => { selected = p.pid; render(); }));
                tbody.append(tr);
            }
            const p = target();
            for (const b of [termBtn, killBtn, stopBtn]) b.disabled = !p || p.system;
            stopBtn.disabled ||= Boolean(p?.external);
            stopBtn.textContent = p?.stopped ? 'Продовжити (SIGCONT)' : 'Призупинити (SIGSTOP)';
            prioSelect.disabled = !p || p.system;
            if (p) prioSelect.value = p.priority;
            if (!pane.contains(procPane)) pane.replaceChildren(procPane);
        };

        // ---------- Продуктивність ----------
        const cpuCanvas = h('canvas', { class: 'tm-graph', width: 600, height: 120, 'aria-label': 'Графік навантаження ЦП за 60 секунд' });
        const memCanvas = h('canvas', { class: 'tm-graph', width: 600, height: 90, 'aria-label': 'Графік використання пам’яті за 60 секунд' });
        const diagram = document.createElementNS(SVG, 'svg');
        diagram.setAttribute('viewBox', '0 0 560 150');
        diagram.setAttribute('class', 'state-diagram');
        diagram.setAttribute('role', 'img');
        diagram.setAttribute('aria-label', 'Діаграма станів процесів');
        const stats = h('dl', { class: 'tm-stats' });
        const perfPane = h('div', { class: 'tm-perf' },
            h('p', { class: 'tm-caption' }, 'ЦП (головний потік), останні 60 с'), cpuCanvas,
            h('p', { class: 'tm-caption' }, 'Пам’ять (модель RAM з boot.ini; пунктир — межа, після якої згорнуті вікна вивантажуються)'), memCanvas,
            h('div', { class: 'tm-perf-row' }, h('div', {}, h('p', { class: 'tm-caption' }, 'Стани процесів зараз'), diagram), stats));

        const graph = (canvas, data, max, color, limit = null) => {
            const c = canvas.getContext('2d');
            const W = canvas.width;
            const H = canvas.height;
            c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
            c.strokeStyle = '#0a4d0a'; c.lineWidth = 1;
            for (let x = 0; x <= W; x += W / 12) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
            for (let y = 0; y <= H; y += H / 4) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
            if (limit !== null) {
                c.setLineDash([6, 4]); c.strokeStyle = '#ff5f56';
                const y = H - (limit / max) * H;
                c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); c.setLineDash([]);
            }
            c.strokeStyle = color; c.lineWidth = 2; c.beginPath();
            data.forEach((v, i) => { const x = W - (data.length - 1 - i) * (W / 59); const y = H - (v / max) * H; i ? c.lineTo(x, y) : c.moveTo(x, y); });
            c.stroke();
        };

        const renderDiagram = (counts) => {
            const nodes = {
                ready: [70, 40], running: [280, 40], waiting: [490, 40], blocked: [490, 115], stopped: [180, 115],
            };
            const arrows = [
                ['ready', 'running', 'диспетчер'], ['running', 'ready', 'квант / yield'], ['running', 'waiting', 'чекає подію'],
                ['waiting', 'ready', ''], ['running', 'blocked', 'I/O'], ['blocked', 'ready', 'I/O готово'],
                ['running', 'stopped', 'SIGSTOP'], ['stopped', 'ready', 'SIGCONT'],
            ];
            const el = (tag, attrs, text) => {
                const e = document.createElementNS(SVG, tag);
                for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
                if (text !== undefined) e.textContent = text;
                return e;
            };
            const defs = el('defs', {});
            const marker = el('marker', { id: 'tm-arrow', viewBox: '0 0 10 10', refX: '9', refY: '5', markerWidth: '6', markerHeight: '6', orient: 'auto-start-reverse' });
            marker.append(el('path', { d: 'M0,0 L10,5 L0,10 z', fill: 'currentColor' }));
            defs.append(marker);
            const parts = [defs];
            arrows.forEach(([from, to, label], i) => {
                const [x1, y1] = nodes[from];
                const [x2, y2] = nodes[to];
                const bend = from === 'running' && to === 'ready' ? -22 : from === 'ready' && to === 'running' ? 14 : 0;
                const mx = (x1 + x2) / 2;
                const my = (y1 + y2) / 2 + bend;
                parts.push(el('path', { d: `M${x1},${y1} Q${mx},${my + bend} ${x2},${y2}`, fill: 'none', stroke: 'currentColor', 'stroke-opacity': '.45', 'marker-end': 'url(#tm-arrow)', class: `arrow a${i}` }));
                if (label) parts.push(el('text', { x: mx, y: my + bend - 4, 'text-anchor': 'middle', class: 'arrow-label' }, label));
            });
            for (const [state, [x, y]] of Object.entries(nodes)) {
                const n = counts[state] ?? 0;
                const g = el('g', { class: 'state-node' + (n ? ' busy' : '') });
                g.append(el('rect', { x: x - 58, y: y - 16, width: 116, height: 32, rx: 6 }));
                g.append(el('text', { x, y: y + 4, 'text-anchor': 'middle' }, `${STATES[state].label}: ${n}`));
                parts.push(g);
            }
            diagram.replaceChildren(...parts);
        };

        const renderPerf = () => {
            const style = getComputedStyle(body);
            const accent = document.documentElement.dataset.theme === 'retro' ? '#27c93f' : (style.getPropertyValue('--accent').trim() || '#22d3ee');
            const hist = kernel.history;
            const cpuMax = Math.max(5, ...hist) * 1.2;
            graph(cpuCanvas, hist, cpuMax, accent);
            const mem = kernel.memHistory;
            graph(memCanvas, mem, Math.max(kernel.ramLimit, ...mem) * 1.15, '#7fdbff', kernel.ramLimit);

            const counts = {};
            for (const p of kernel.processes.values()) if (!p.system) counts[kernel.state(p)] = (counts[kernel.state(p)] ?? 0) + 1;
            renderDiagram(counts);

            const heap = kernel.heap();
            const u = ctx.disk.usage();
            const rows = [
                ['ЦП (зараз)', pct(hist.at(-1) ?? 0)], ['Процесів / вікон', `${kernel.processes.size} / ${wm.windows.size}`],
                ['Перемикань контексту/с', kernel.stats.switchesPerSec], ['Завдань у планувальнику', kernel.jobs.length],
                ['Кадрів/с', kernel.fps ?? 'вимірюється…'],
                ['RAM (модель)', `${formatBytes(kernel.memoryUsed())} з ${formatBytes(kernel.ramLimit)}`],
                ['Файл підкачки', `${formatBytes(kernel.swapUsed())} · вивантажень ${kernel.stats.swapOuts}, сторінкових збоїв ${kernel.stats.swapIns}`],
                ['Купа JS', heap ? `${formatBytes(heap.used)} з ${formatBytes(heap.limit)}` : 'недоступно в цьому браузері'],
                ['Диск C:', `${formatBytes(u.used)} з ${formatBytes(u.quota)} · файлів ${u.files}`],
                ['Час роботи', uptime(kernel.uptime())],
            ];
            stats.replaceChildren(...rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
            if (!pane.contains(perfPane)) pane.replaceChildren(perfPane);
        };

        // ---------- Користувачі (сеанси з таблиці sessions) ----------
        const loadSessions = async () => {
            try { sessions = await ctx.api('GET', '/api/sessions'); } catch (e) { sessions = { data: [], error: e.message }; }
            if (tab === 'users') render();
        };
        const renderUsers = () => {
            const t = h('table', { class: 'grid-table' }, h('thead', {}, h('tr', {}, ...['Користувач', 'Роль', 'IP', 'Активність', 'Браузер'].map((x) => h('th', {}, x)))), h('tbody'));
            for (const s of sessions?.data ?? []) {
                t.tBodies[0].append(h('tr', { class: s.current ? 'selected' : '' }, h('td', {}, s.user + (s.current ? ' (цей сеанс)' : '')), h('td', {}, s.role), h('td', {}, s.ip), h('td', {}, s.last), h('td', {}, s.agent)));
            }
            const note = sessions === null ? 'Завантаження…' : sessions.error ?? (sessions.driver !== 'database' ? `Сеанси зберігаються не в БД (драйвер ${sessions.driver}).` : `Активних сеансів: ${sessions.data.length}`);
            pane.replaceChildren(h('div', { class: 'tm-users' }, h('div', { class: 'list-wrap' }, t), h('div', { class: 'tm-actions' }, h('small', {}, note),
                h('button', { type: 'button', class: 'btn', onclick: kernel.track(proc, loadSessions) }, 'Оновити'))));
        };

        // Перемальовування теж зараховується цьому процесу — диспетчер бачить власне навантаження
        const render = kernel.track(proc, () => {
            tabs.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
            if (tab === 'procs') renderProcs(); else if (tab === 'perf') renderPerf(); else renderUsers();
            footer.textContent = `Процесів: ${kernel.processes.size} · ЦП: ${pct(kernel.history.at(-1) ?? 0)} · RAM: ${formatBytes(kernel.memoryUsed())} · перемикань/с: ${kernel.stats.switchesPerSec}`;
        });

        const win = wm.open({ proc, title: 'Диспетчер завдань', icon: 'taskmgr', width: 760, height: 520, content: body });
        kernel.watch(proc, 'tick', render);
        kernel.watch(proc, 'proc', (e) => { if (e.type !== 'io' && tab === 'procs') render(); });
        kernel.watchFps(proc); // лічильник кадрів працює, лише поки відкрито диспетчер
        render();
        return win;
    },
};
