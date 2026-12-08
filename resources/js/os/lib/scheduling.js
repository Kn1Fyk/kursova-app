// Алгоритми планування процесора для лабораторії «Планувальник ЦП».
// Час дискретний (цілі одиниці); менше число пріоритету = вищий пріоритет.

export const ALGORITHMS = {
    fcfs: { label: 'FCFS', title: 'Перший прийшов — перший обслужений', preemptive: false },
    sjf: { label: 'SJF', title: 'Найкоротше завдання першим (без витіснення)', preemptive: false },
    srtf: { label: 'SRTF', title: 'Найменший залишок часу (з витісненням)', preemptive: true },
    prio: { label: 'Пріоритет', title: 'За пріоритетом (без витіснення)', preemptive: false },
    prioP: { label: 'Пріоритет+', title: 'За пріоритетом з витісненням', preemptive: true },
    rr: { label: 'RR', title: 'Циклічний Round Robin з квантом q', preemptive: true },
};

const KEYS = {
    fcfs: (p) => [p.arrival, p.index],
    sjf: (p) => [p.burst, p.arrival, p.index],
    srtf: (p) => [p.remaining, p.arrival, p.index],
    prio: (p) => [p.priority, p.arrival, p.index],
    prioP: (p) => [p.priority, p.arrival, p.index],
};

const compare = (a, b) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
    return 0;
};

/**
 * @param {string} algorithm  ключ з ALGORITHMS
 * @param {{id:string,name?:string,arrival:number,burst:number,priority?:number}[]} input
 * @returns {{slices:{id:string|null,start:number,end:number}[], stats:object[], avg:object, switches:number, makespan:number, utilization:number}}
 */
export function simulate(algorithm, input, { quantum = 2 } = {}) {
    const procs = input.map((p, index) => {
        const burst = Math.max(1, Math.floor(Number(p.burst) || 1));
        return {
            ...p, index, burst, remaining: burst,
            arrival: Math.max(0, Math.floor(Number(p.arrival) || 0)),
            priority: Math.floor(Number(p.priority) || 0),
            start: null, finish: null,
        };
    });
    const slices = [];
    const run = (proc, from, to) => {
        if (proc && proc.start === null) proc.start = from;
        const id = proc ? proc.id : null;
        const last = slices.at(-1);
        if (last && last.id === id && last.end === from) last.end = to;
        else slices.push({ id, start: from, end: to });
    };
    const pending = () => procs.filter((p) => p.remaining > 0);
    const nextArrival = () => Math.min(...pending().map((p) => p.arrival));
    let t = 0;

    if (algorithm === 'rr') {
        const q = Math.max(1, Math.floor(quantum));
        const queue = [];
        const admitted = new Set();
        const admit = () => procs
            .filter((p) => !admitted.has(p) && p.arrival <= t)
            .sort((a, b) => a.arrival - b.arrival || a.index - b.index)
            .forEach((p) => { queue.push(p); admitted.add(p); });
        admit();
        while (pending().length) {
            if (!queue.length) {
                const next = nextArrival();
                run(null, t, next);
                t = next;
                admit();
                continue;
            }
            const proc = queue.shift();
            const slice = Math.min(q, proc.remaining);
            run(proc, t, t + slice);
            t += slice;
            proc.remaining -= slice;
            admit(); // нові процеси стають у чергу раніше за витіснений
            if (proc.remaining > 0) queue.push(proc);
            else proc.finish = t;
        }
    } else {
        const key = KEYS[algorithm] ?? KEYS.fcfs;
        const preemptive = ALGORITHMS[algorithm]?.preemptive ?? false;
        while (pending().length) {
            const ready = pending().filter((p) => p.arrival <= t);
            if (!ready.length) {
                const next = nextArrival();
                run(null, t, next);
                t = next;
                continue;
            }
            const proc = ready.sort((a, b) => compare(key(a), key(b)))[0];
            const span = preemptive ? 1 : proc.remaining;
            run(proc, t, t + span);
            t += span;
            proc.remaining -= span;
            if (proc.remaining === 0) proc.finish = t;
        }
    }

    const stats = procs.map((p) => ({
        id: p.id, name: p.name ?? p.id, arrival: p.arrival, burst: p.burst, priority: p.priority,
        start: p.start, finish: p.finish,
        turnaround: p.finish - p.arrival,
        waiting: p.finish - p.arrival - p.burst,
        response: p.start - p.arrival,
    }));
    const average = (k) => (stats.length ? stats.reduce((sum, s) => sum + s[k], 0) / stats.length : 0);
    const makespan = slices.at(-1)?.end ?? 0;
    const busy = slices.filter((s) => s.id !== null).reduce((sum, s) => sum + s.end - s.start, 0);
    let switches = 0;
    let previous = null;
    for (const s of slices) {
        if (s.id === null) continue;
        if (previous !== null && previous !== s.id) switches++;
        previous = s.id;
    }

    return {
        slices, stats, switches, makespan,
        avg: { turnaround: average('turnaround'), waiting: average('waiting'), response: average('response') },
        utilization: makespan ? busy / makespan : 0,
    };
}

/** Порівняння всіх алгоритмів на одному наборі процесів. */
export function compareAll(input, options) {
    return Object.keys(ALGORITHMS).map((algorithm) => ({ algorithm, ...simulate(algorithm, input, options) }));
}
