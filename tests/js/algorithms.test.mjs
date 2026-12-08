// Тести алгоритмів «Лабораторії ОС» (запуск: npm run test:js). Еталонні значення — з підручника Silberschatz «Operating System Concepts».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../../resources/js/os/lib/scheduling.js';
import { simulatePaging, parseRefs, faultCurve, beladyPoints, CLASSIC_REFS, BELADY_REFS } from '../../resources/js/os/lib/paging.js';
import { createTable, step, forceHunger, findDeadlock, incrementer, createShared } from '../../resources/js/os/lib/sync.js';
import { buildInitialLayout, syncLayout, analyze, defragSteps, runsOf } from '../../resources/js/os/lib/blocks.js';
import { parseBootIni } from '../../resources/js/os/lib/bootini.js';
import { countPrimes, countPrimesSteps, splitRange, stripedRanges } from '../../resources/js/os/lib/primes.js';

const four = [
    { id: 'P1', arrival: 0, burst: 8 }, { id: 'P2', arrival: 1, burst: 4 },
    { id: 'P3', arrival: 2, burst: 9 }, { id: 'P4', arrival: 3, burst: 5 },
];

test('планування: FCFS, SJF і SRTF на класичному прикладі', () => {
    const fcfs = simulate('fcfs', four);
    assert.equal(fcfs.avg.waiting, 8.75);
    assert.deepEqual(fcfs.slices.map((s) => s.id), ['P1', 'P2', 'P3', 'P4']);
    assert.equal(fcfs.switches, 3);

    assert.equal(simulate('sjf', four).avg.waiting, 7.75);

    const srtf = simulate('srtf', four);
    assert.equal(srtf.avg.waiting, 6.5);
    assert.deepEqual(srtf.slices.map((s) => [s.id, s.start, s.end]), [['P1', 0, 1], ['P2', 1, 5], ['P4', 5, 10], ['P1', 10, 17], ['P3', 17, 26]]);
});

test('планування: Round Robin і пріоритетне', () => {
    const rr = simulate('rr', [{ id: 'P1', arrival: 0, burst: 24 }, { id: 'P2', arrival: 0, burst: 3 }, { id: 'P3', arrival: 0, burst: 3 }], { quantum: 4 });
    assert.equal(rr.avg.waiting.toFixed(2), '5.67');
    assert.deepEqual(rr.slices.slice(0, 4).map((s) => [s.id, s.end]), [['P1', 4], ['P2', 7], ['P3', 10], ['P1', 30]]);

    const prio = simulate('prio', [
        { id: 'P1', arrival: 0, burst: 10, priority: 3 }, { id: 'P2', arrival: 0, burst: 1, priority: 1 },
        { id: 'P3', arrival: 0, burst: 2, priority: 4 }, { id: 'P4', arrival: 0, burst: 1, priority: 5 },
        { id: 'P5', arrival: 0, burst: 5, priority: 2 },
    ]);
    assert.equal(prio.avg.waiting, 8.2);
});

test('планування: простій процесора між прибуттями', () => {
    const result = simulate('fcfs', [{ id: 'A', arrival: 2, burst: 2 }, { id: 'B', arrival: 6, burst: 1 }]);
    assert.deepEqual(result.slices.map((s) => [s.id, s.start, s.end]), [[null, 0, 2], ['A', 2, 4], [null, 4, 6], ['B', 6, 7]]);
    assert.equal(result.utilization, 3 / 7);
});

test('заміщення сторінок: FIFO 15, LRU 12, OPT 9 збоїв на класичному рядку', () => {
    const refs = parseRefs(CLASSIC_REFS);
    assert.equal(simulatePaging('fifo', refs, 3).faults, 15);
    assert.equal(simulatePaging('lru', refs, 3).faults, 12);
    assert.equal(simulatePaging('opt', refs, 3).faults, 9);
    const clock = simulatePaging('clock', refs, 3).faults;
    assert.ok(clock >= 9 && clock <= 15);
});

test('аномалія Белади: FIFO з 4 кадрами дає більше збоїв, ніж з 3', () => {
    const refs = parseRefs(BELADY_REFS);
    const curve = faultCurve('fifo', refs, 5);
    assert.equal(curve[2], 9);
    assert.equal(curve[3], 10);
    assert.deepEqual(beladyPoints(curve), [4]);
    assert.deepEqual(beladyPoints(faultCurve('lru', refs, 5)), [], 'LRU — стековий алгоритм, аномалії немає');
});

test('філософи: наївна стратегія блокується, впорядкування і офіціант — ні', () => {
    const naive = forceHunger(createTable(5, 'naive'));
    step(naive, () => 0.5);
    step(naive, () => 0.5);
    const deadlock = findDeadlock(naive);
    assert.ok(deadlock);
    assert.equal(deadlock.cycle.length, 5);

    for (const strategy of ['ordered', 'waiter']) {
        let seed = 7;
        const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        const table = forceHunger(createTable(5, strategy));
        for (let i = 0; i < 500; i++) {
            step(table, rand, { think: [0, 1], eat: [1, 2] });
            assert.equal(findDeadlock(table), null, `${strategy}: такт ${i}`);
        }
        assert.ok(table.phils.every((p) => p.meals > 0), `${strategy}: усі поїли`);
    }
});

test('гонка даних: без м’ютекса оновлення губляться, з м’ютексом — ні', () => {
    const race = (mutex) => {
        const shared = createShared();
        const threads = [incrementer(shared, 100, { mutex }), incrementer(shared, 100, { mutex })];
        let alive = threads.length;
        while (alive) {
            alive = 0;
            for (const t of threads) if (!t.next().done) alive++;
        }
        return shared.counter;
    };
    assert.ok(race(false) < 200);
    assert.equal(race(true), 200);
});

test('кластери: початкова розкладка фрагментована, дефрагментація робить файли суцільними', () => {
    const nodes = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, type: 'file', size: 64 * (2 + (i % 4)) }));
    const layout = buildInitialLayout(nodes);
    assert.ok(analyze(layout).fragmented > 0);

    for (const _ of defragSteps(layout)) { /* кожен крок — одне переміщення кластера */ }
    const after = analyze(layout);
    assert.equal(after.fragmented, 0);
    assert.equal(after.used, nodes.reduce((s, n) => s + n.size / 64, 0));
    assert.equal(layout.cells.slice(0, after.used).every(Boolean), true, 'файли щільно від початку диска');

    syncLayout(layout, [...nodes.slice(1), { id: 1, type: 'file', size: 64 * 6 }]);
    assert.equal(runsOf(layout, 1).reduce((s, [a, b]) => s + b - a + 1, 0), 6);
    syncLayout(layout, nodes.slice(2));
    assert.deepEqual(runsOf(layout, 1), []);
});

test('boot.ini: записи, прапорці, ram і попередження замість падіння', () => {
    const ok = parseBootIni('[boot loader]\ntimeout=5\ndefault=safe\nram=2048\n\n[operating systems]\nvikno="Vikno" /normal\nsafe="Безпечний" /safemode /verbose\n');
    assert.equal(ok.timeout, 5);
    assert.equal(ok.ram, 2048);
    assert.equal(ok.default, 'safe');
    assert.deepEqual(ok.entries[1].flags, ['safemode', 'verbose']);
    assert.deepEqual(ok.errors, []);

    const broken = parseBootIni('[boot loader]\ntimeout=abc\ndefault=missing\n');
    assert.equal(broken.timeout, 3);
    assert.equal(broken.entries.length, 1);
    assert.equal(broken.default, 'vikno');
    assert.equal(broken.errors.length, 3);
});

test('прості числа: генератор дає той самий результат, діапазони не перетинаються', () => {
    assert.equal(countPrimes(0, 100), 25);
    const gen = countPrimesSteps(0, 10000, 777);
    let r = gen.next();
    while (!r.done) r = gen.next();
    assert.equal(r.value, countPrimes(0, 10000));
    const ranges = splitRange(10000, 3);
    assert.equal(ranges.reduce((s, [a, b]) => s + countPrimes(a, b), 0), 1229);

    const striped = stripedRanges(10000, 3, 1000);
    assert.equal(striped.length, 3);
    assert.deepEqual(striped[0].map(([a]) => a), [0, 3000, 6000, 9000]);
    assert.equal(striped.flat().reduce((s, [a, b]) => s + countPrimes(a, b), 0), 1229);
});
