// Синхронізація: «обідаючі філософи» (взаємоблокування) і гонка даних (м’ютекс).

export const STRATEGIES = {
    naive: 'Наївна: ліва виделка, потім права',
    ordered: 'Впорядкування ресурсів: спершу виделка з меншим номером',
    waiter: 'Офіціант: семафор на N−1 місць за столом',
};

/** Виделка i лежить між філософами i та i+1: ліва для i, права для i+1. */
const forksOf = (i, n) => [i, (i + 1) % n];

export function createTable(n = 5, strategy = 'naive') {
    return {
        n, strategy, tick: 0, seats: n - 1, seated: 0,
        forks: Array(n).fill(null),
        phils: Array.from({ length: n }, (_, id) => ({ id, state: 'thinking', timer: 1 + id, meals: 0, holding: [], seated: false, waited: 0 })),
    };
}

/** Наступна виделка, яку хоче взяти голодний філософ (за стратегією). */
export function wantedFork(state, phil) {
    const [left, right] = forksOf(phil.id, state.n);
    const order = state.strategy === 'ordered' ? [Math.min(left, right), Math.max(left, right)] : [left, right];
    return order.find((fork) => !phil.holding.includes(fork)) ?? null;
}

const randInt = (rand, [a, b]) => a + Math.floor(rand() * (b - a + 1));

/** Один такт: кожен філософ (у випадковому порядку) думає, їсть або намагається взяти одну виделку. */
export function step(state, rand = Math.random, { think = [2, 6], eat = [2, 4] } = {}) {
    state.tick++;
    const order = state.phils.map((p) => p.id).sort(() => rand() - 0.5);
    for (const id of order) {
        const phil = state.phils[id];
        if (phil.state === 'thinking') {
            if (--phil.timer <= 0) phil.state = 'hungry';
            continue;
        }
        if (phil.state === 'eating') {
            if (--phil.timer <= 0) {
                for (const fork of phil.holding) state.forks[fork] = null;
                phil.holding = [];
                if (phil.seated) { phil.seated = false; state.seated--; }
                phil.meals++;
                phil.state = 'thinking';
                phil.timer = randInt(rand, think);
            }
            continue;
        }
        phil.waited++;
        if (state.strategy === 'waiter' && !phil.seated) {
            if (state.seated < state.seats) { phil.seated = true; state.seated++; }
            continue;
        }
        const fork = wantedFork(state, phil);
        if (fork !== null && state.forks[fork] === null) {
            state.forks[fork] = phil.id;
            phil.holding.push(fork);
        }
        if (phil.holding.length === 2) {
            phil.state = 'eating';
            phil.timer = randInt(rand, eat);
            phil.waited = 0;
        }
    }
    return state;
}

/** Усі філософи зголодніли одночасно — найгірший випадок для наївної стратегії. */
export function forceHunger(state) {
    state.forks.fill(null);
    state.seated = 0;
    for (const phil of state.phils) Object.assign(phil, { state: 'hungry', holding: [], seated: false, timer: 0 });
    return state;
}

/** Граф очікування: голодний філософ → власник виделки, на яку він чекає. */
export function waitForGraph(state) {
    const edges = [];
    for (const phil of state.phils) {
        if (phil.state !== 'hungry' || (state.strategy === 'waiter' && !phil.seated)) continue;
        const fork = wantedFork(state, phil);
        const holder = fork === null ? null : state.forks[fork];
        if (holder !== null && holder !== phil.id) edges.push({ from: phil.id, to: holder, fork });
    }
    return edges;
}

/** Цикл у графі очікування = взаємоблокування (deadlock). */
export function findDeadlock(state) {
    const edges = waitForGraph(state);
    const next = new Map(edges.map((e) => [e.from, e]));
    for (const start of next.keys()) {
        const path = [];
        let node = start;
        while (next.has(node) && !path.includes(node)) {
            path.push(node);
            node = next.get(node).to;
        }
        if (path.includes(node)) {
            const cycle = path.slice(path.indexOf(node));
            return { cycle, edges: cycle.map((id) => next.get(id)) };
        }
    }
    return null;
}

/**
 * «Потік», що N разів збільшує спільний лічильник. Між читанням і записом — точка поступки (yield),
 * де планувальник може перемкнутися на інший потік. Без м’ютекса оновлення губляться.
 */
export function* incrementer(shared, times, { mutex = false, work = 0 } = {}) {
    for (let i = 0; i < times; i++) {
        if (mutex) {
            while (shared.locked) { shared.spins++; yield 'spin'; }
            shared.locked = true; // перевірка і захоплення атомарні: між ними немає yield
        }
        const value = shared.counter;
        // «Обчислення нового значення» всередині критичної секції: саме тут найчастіше закінчується квант
        for (let k = 0; k < work; k++) shared.noise = (shared.noise + k) | 0;
        yield 'read';
        shared.counter = value + 1;
        if (mutex) shared.locked = false;
        yield 'write';
    }
}

export function createShared() {
    return { counter: 0, locked: false, spins: 0, noise: 0 };
}
