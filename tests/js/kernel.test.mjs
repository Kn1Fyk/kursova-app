// Тести ядра Vikno OS без браузера (запуск: npm run test:js): сигнали, звільнення ресурсів, дочірні процеси,
// кооперативний планувальник із пріоритетами, стани процесів, збої та kernel panic.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 0);
const { kernel, SIG, KernelError } = await import('../../resources/js/os/kernel.js');

const init = kernel.spawn({ appId: 'init', name: 'init', system: true, parent: { pid: 0 } });
kernel.system = { init, shell: kernel.spawn({ appId: 'shell', name: 'shell', system: true, parent: init }) };

const app = (name, parent, kind) => kernel.spawn({ appId: name, name, parent, kind });
const busy = function* (counter) { for (;;) { counter.n++; yield; } };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('SIGKILL звільняє ресурси, закриває діалоги й потоки, а дочірні програми переходять до init', async () => {
    const parent = app('Блокнот');
    const dialog = app('Зберегти?', parent, 'dialog');
    const thread = app('Потік', parent, 'thread');
    const child = app('Термінал', parent);
    let cleaned = 0;
    kernel.onExit(parent, () => cleaned++);
    const job = kernel.run(parent, busy({ n: 0 }));

    assert.equal(await kernel.signal(parent.pid, SIG.SIGKILL), true);
    assert.equal(cleaned, 1);
    assert.equal(parent.controller.signal.aborted, true, 'мережеві запити процесу скасовано');
    assert.equal(parent.exitCode, 128 + SIG.SIGKILL);
    assert.equal(kernel.alive(dialog), false);
    assert.equal(kernel.alive(thread), false);
    assert.equal(kernel.alive(child), true);
    assert.equal(child.ppid, init.pid);
    await assert.rejects(job.promise, { code: 'ECANCELED' });
    kernel.exit(child.pid);
});

test('системні процеси не приймають SIGKILL, а невідомий PID — помилка', async () => {
    await assert.rejects(kernel.signal(init.pid, SIG.SIGKILL), { code: 'EPERM' });
    await assert.rejects(kernel.signal(99999, SIG.SIGTERM), { code: 'ESRCH' });
    assert.equal(kernel.alive(init), true);
});

test('SIGSTOP зупиняє завдання планувальника, SIGCONT продовжує', async () => {
    const proc = app('Дефрагментація');
    const counter = { n: 0 };
    kernel.run(proc, busy(counter));
    await sleep(40);
    await kernel.signal(proc.pid, SIG.SIGSTOP);
    assert.equal(kernel.state(proc), 'stopped');
    const frozen = counter.n;
    const t0 = performance.now();
    await sleep(60);
    assert.ok(performance.now() - t0 < 300, 'таймери не голодують, поки працює планувальник');
    assert.equal(counter.n, frozen, 'призупинений процес не отримує процесор');
    await kernel.signal(proc.pid, SIG.SIGCONT);
    await sleep(40);
    assert.ok(counter.n > frozen);
    kernel.exit(proc.pid);
});

test('пріоритет визначає частку процесора (зважений Round Robin)', async () => {
    const high = app('high');
    const low = app('low');
    kernel.setPriority(high.pid, 'high');
    kernel.setPriority(low.pid, 'low');
    const a = { n: 0 };
    const b = { n: 0 };
    kernel.run(high, busy(a));
    kernel.run(low, busy(b));
    const started = performance.now();
    await sleep(300);
    kernel.exit(high.pid);
    kernel.exit(low.pid);
    assert.ok(performance.now() - started < 600, 'планувальник не витісняє таймери');
    // Квант 8 мс проти 1 мс: високий пріоритет отримує в рази більше процесорного часу
    assert.ok(high.cpuAcc > 3 * low.cpuAcc, `high ${high.cpuAcc.toFixed(0)} мс, low ${low.cpuAcc.toFixed(0)} мс`);
    assert.ok(a.n > 3 * b.n);
});

test('sleep у генераторі переводить процес в очікування, результат повертається через Promise', async () => {
    const proc = app('Таймер');
    const job = kernel.run(proc, (function* () { yield { sleep: 50 }; return 42; })());
    await sleep(15);
    assert.equal(kernel.state(proc), 'waiting');
    assert.equal(await job.promise, 42);
    kernel.exit(proc.pid);
});

test('стан «Очікує I/O», поки запит процесу в дорозі', async () => {
    const proc = app('Журнал');
    let release;
    const pending = kernel.io(proc, new Promise((resolve) => { release = resolve; }));
    assert.equal(kernel.state(proc), 'blocked');
    release();
    await pending;
    assert.equal(kernel.state(proc), 'waiting');
    kernel.exit(proc.pid);
});

test('виняток у програмі закриває лише її; помилка API — не фатальна; збій системного процесу — kernel panic', () => {
    const faults = [];
    const off = kernel.on('fault', (f) => faults.push(f));
    const crashy = app('Збійна');
    kernel.track(crashy, () => { throw new TypeError('x is undefined'); })();
    assert.equal(kernel.alive(crashy), false);
    assert.equal(crashy.signal, SIG.SIGSEGV);

    const net = app('Мережа');
    kernel.track(net, () => { throw Object.assign(new Error('403'), { name: 'ApiError', status: 403 }); })();
    assert.equal(kernel.alive(net), true);
    assert.deepEqual(faults.map((f) => f.fatal), [true, false]);
    off();
    kernel.exit(net.pid);

    let panic = null;
    kernel.on('panic', (p) => { panic = p; });
    kernel.track(init, () => { throw new KernelError('boom', 'TEST'); })();
    assert.equal(panic.proc, init);
    assert.equal(kernel.panicked, true);
    kernel.panicked = false;
});
