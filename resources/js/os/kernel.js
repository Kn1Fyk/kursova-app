// «Ядро» Vikno OS.
//  • Таблиця процесів (PCB): PID, PPID, стан, пріоритет, процесорний час, пам’ять, ресурси.
//  • Сигнали: SIGTERM (м’яке завершення — програма може попросити зберегти файл), SIGKILL (примусове),
//    SIGSTOP / SIGCONT (призупинення), SIGSEGV (збій). Ресурси процесу звільняються за будь-якого завершення.
//  • Кооперативний планувальник: завдання — генератори, що самі поступаються процесором (yield);
//    зважений Round Robin, квант залежить від пріоритету процесу.
//  • Облік ЦП — реальний час головного потоку, витрачений обробниками кожної програми та відмальовуванням.
//  • Модель фізичної пам’яті (ram з boot.ini) і файл підкачки для згорнутих вікон.
//  • Kernel panic — збій системного процесу зупиняє систему («синій екран»).

const TICK_MS = 1000;
const HISTORY = 60;
const KERNEL_RESERVE = 512 * 1024;

export const SIG = { SIGINT: 2, SIGKILL: 9, SIGSEGV: 11, SIGTERM: 15, SIGCONT: 18, SIGSTOP: 19 };
export const SIG_NAMES = Object.fromEntries(Object.entries(SIG).map(([name, n]) => [n, name]));
export const STATES = {
    running: { label: 'Виконується', short: 'R' },
    ready: { label: 'Готовий', short: 'R' },
    waiting: { label: 'Очікує подію', short: 'S' },
    blocked: { label: 'Очікує I/O', short: 'D' },
    stopped: { label: 'Призупинено', short: 'T' },
};
export const PRIORITIES = {
    high: { label: 'Високий', quantum: 8, nice: -10 },
    normal: { label: 'Звичайний', quantum: 4, nice: 0 },
    low: { label: 'Низький', quantum: 1, nice: 10 },
};

export class KernelError extends Error {
    constructor(message, code) {
        super(message);
        this.name = 'KernelError';
        this.code = code;
    }
}

class Kernel extends EventTarget {
    constructor() {
        super();
        this.processes = new Map();
        this.nextPid = 1;
        this.history = [];
        this.memHistory = [];
        this.fps = null; // null — ще не виміряно або ніхто не дивиться (див. watchFps)
        this.fpsWatchers = 0;
        this.fpsRunning = false;
        this.bootTime = performance.now();
        this.current = null;
        this.jobs = [];
        this.rr = 0;
        this.loopScheduled = false;
        this.panicked = false;
        this.wm = null;
        this.ramLimit = 4096 * 1024;
        this.dmesg = [];
        this.stats = { switches: 0, switchesPerSec: 0, slices: 0, swapOuts: 0, swapIns: 0, lastSwitches: 0 };
        this.accounted = 0; // увесь час ЦП, уже зарахований процесам (щоб не рахувати його вдруге як відмальовування)
    }

    // ---------- журнал ядра (dmesg) і події ----------
    log(message) {
        const line = `[${((performance.now() - this.bootTime) / 1000).toFixed(3).padStart(8)}] ${message}`;
        this.dmesg.push(line);
        if (this.dmesg.length > 400) this.dmesg.shift();
        this.emit('dmesg', line);
        return line;
    }

    on(type, fn) {
        const handler = (e) => fn(e.detail);
        this.addEventListener(type, handler);
        return () => this.removeEventListener(type, handler);
    }

    emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

    /** Підписка, що автоматично знімається, коли процес завершується (без витоку обробників). */
    watch(proc, type, fn) { this.onExit(proc, this.on(type, this.track(proc, fn))); }

    // ---------- ініціалізація ----------
    init(boot) {
        this.boot = boot;
        this.session = boot;
        const init = this.spawn({ appId: 'init', name: 'Ядро Vikno (init)', icon: 'computer', system: true, parent: { pid: 0 } });
        this.system = { init };
        this.system.wm = this.spawn({ appId: 'dwm', name: 'Віконний менеджер', icon: 'computer', system: true, parent: init });
        this.system.shell = this.spawn({ appId: 'shell', name: 'Оболонка (робочий стіл)', icon: 'computer', system: true, parent: init });
        this.lastTick = performance.now();
        setInterval(() => this.tick(), TICK_MS);
        this.log(`Ядро Vikno ${boot.version}: таблиця процесів готова, PID 1 init, PID 2 dwm, PID 3 shell`);
    }

    can(permission) { return Boolean(this.session?.permissions?.[permission]); }

    setSession(data) {
        this.session = { ...this.session, ...data };
        this.emit('session', this.session);
    }

    // ---------- процеси ----------
    spawn({ appId, name, icon, system = false, parent = null, kind = system ? 'system' : 'app' }) {
        const proc = {
            pid: this.nextPid++, ppid: parent?.pid ?? this.system?.shell?.pid ?? 0,
            appId, name, icon, system, kind, title: name,
            started: Date.now(), stopped: false, priority: 'normal', io: 0, external: false,
            cpuAcc: 0, cpu: 0, cpuTotal: 0, window: null, memory: () => 0, swapped: 0,
            cleanups: [], controller: new AbortController(), exitCode: null,
        };
        this.processes.set(proc.pid, proc);
        this.emit('proc', { type: 'spawn', proc });
        return proc;
    }

    alive(proc) { return Boolean(proc) && this.processes.get(proc.pid) === proc; }

    children(pid) { return [...this.processes.values()].filter((p) => p.ppid === pid); }

    onExit(proc, fn) { proc.cleanups.push(fn); return fn; }

    listen(proc, target, type, fn, options) {
        const handler = this.track(proc, fn);
        target.addEventListener(type, handler, options);
        this.onExit(proc, () => target.removeEventListener(type, handler, options));
    }

    interval(proc, fn, ms) {
        const id = setInterval(this.track(proc, fn), ms);
        this.onExit(proc, () => clearInterval(id));
        return id;
    }

    /** Очікування вводу-виводу (мережа, диск): поки запит у дорозі, процес у стані «Очікує I/O». */
    io(proc, promise) {
        if (!proc) return promise;
        proc.io++;
        return Promise.resolve(promise).finally(() => { proc.io = Math.max(0, proc.io - 1); });
    }

    /** Завершення: звільнення ресурсів, знищення вікна, скасування завдань, дочірні процеси. */
    exit(pid, { signal = null, code = 0 } = {}) {
        const proc = this.processes.get(pid);
        if (!proc || proc.system) return false;
        this.processes.delete(pid);
        proc.exitCode = signal ? 128 + signal : code;
        proc.signal = signal;
        if (proc.window) this.wm?.destroy(proc.window);
        proc.controller.abort();
        for (const job of this.jobs.filter((j) => j.proc === proc)) this.cancelJob(job, 'Процес завершено');
        for (const fn of proc.cleanups.splice(0)) {
            try { fn(); } catch (e) { console.error(e); }
        }
        for (const child of this.children(pid)) {
            if (child.kind === 'dialog' || child.kind === 'thread') {
                this.exit(child.pid, { signal: SIG.SIGKILL });
            } else {
                child.ppid = this.system.init.pid; // осиротілий процес переходить до init, як в Unix
                this.log(`PID ${child.pid} «${child.name}» осиротів — новий батько PID ${child.ppid} (init)`);
            }
        }
        this.log(`PID ${pid} «${proc.title}» завершено${signal ? ` сигналом ${SIG_NAMES[signal] ?? signal}` : ''} (код ${proc.exitCode})`);
        this.emit('proc', { type: 'exit', proc });
        return true;
    }

    /** Надсилання сигналу. Повертає false, якщо програма відмовилась завершитися (SIGTERM → «Скасувати»). */
    async signal(pid, sig) {
        const proc = this.processes.get(pid);
        const name = SIG_NAMES[sig] ?? `SIG${sig}`;
        if (!proc) throw new KernelError(`Процес ${pid} не знайдено.`, 'ESRCH');
        if (proc.system) {
            if (sig === SIG.SIGSEGV) {
                this.panic(new KernelError(`Критичний процес «${proc.name}» (PID ${pid}) отримав ${name}`, 'SYSTEM_PROCESS_TERMINATED'), proc);
                return true;
            }
            throw new KernelError(`Доступ заборонено: «${proc.name}» — системний процес, ${name} не доставлено.`, 'EPERM');
        }
        if (proc.external && (sig === SIG.SIGSTOP || sig === SIG.SIGCONT)) {
            throw new KernelError('Потік Web Worker виконується на іншому ядрі: браузер не вміє його призупиняти.', 'EOPNOTSUPP');
        }
        this.log(`${name} → PID ${pid} «${proc.title}»`);
        switch (sig) {
            case SIG.SIGTERM:
            case SIG.SIGINT:
                if (proc.stopped) this.resume(proc);
                if (proc.window) return this.wm.close(proc.window);
                this.exit(pid, { signal: sig });
                return true;
            case SIG.SIGKILL:
                this.exit(pid, { signal: sig });
                return true;
            case SIG.SIGSTOP:
                this.suspend(proc);
                return true;
            case SIG.SIGCONT:
                this.resume(proc);
                return true;
            case SIG.SIGSEGV:
                this.fault(proc, new KernelError('Segmentation fault: звернення до недоступної пам’яті (SIGSEGV).', 'SIGSEGV'), { fatal: true });
                return true;
            default:
                throw new KernelError(`Невідомий сигнал ${sig}.`, 'EINVAL');
        }
    }

    suspend(proc) {
        if (proc.stopped) return;
        proc.stopped = true;
        if (proc.window) this.wm?.setSuspended(proc.window, true);
        this.emit('proc', { type: 'state', proc });
    }

    resume(proc) {
        if (!proc.stopped) return;
        proc.stopped = false;
        if (proc.window) this.wm?.setSuspended(proc.window, false);
        this.emit('proc', { type: 'state', proc });
        this.kick();
    }

    setPriority(pid, level) {
        const proc = this.processes.get(pid);
        if (!proc) throw new KernelError(`Процес ${pid} не знайдено.`, 'ESRCH');
        if (!PRIORITIES[level]) throw new KernelError(`Пріоритет: ${Object.keys(PRIORITIES).join(', ')}.`, 'EINVAL');
        if (proc.system) throw new KernelError('Пріоритет системних процесів змінювати не можна.', 'EPERM');
        proc.priority = level;
        this.log(`renice PID ${pid}: ${PRIORITIES[level].label} (квант ${PRIORITIES[level].quantum} мс)`);
        this.emit('proc', { type: 'state', proc });
    }

    state(proc) {
        if (proc.stopped) return 'stopped';
        if (this.current === proc || proc.external) return 'running';
        if (proc.io > 0) return 'blocked';
        const now = performance.now();
        if (this.jobs.some((j) => j.proc === proc && j.wakeAt <= now)) return 'ready';
        return 'waiting';
    }

    // ---------- облік процесорного часу ----------
    /** Обгортка обробника: час виконання зараховується процесу, виняток = збій процесу. */
    track(proc, fn) {
        return (...args) => {
            if (this.panicked || !this.alive(proc) || proc.stopped) return undefined;
            // Вкладений виклик того самого процесу: час і винятки враховує зовнішня обгортка
            if (this.current === proc) return fn(...args);
            const previous = this.current;
            this.current = proc;
            const t0 = performance.now();
            try {
                const result = fn(...args);
                return result && typeof result.then === 'function' ? result.catch((e) => this.fault(proc, e)) : result;
            } catch (e) {
                this.fault(proc, e);
                return undefined;
            } finally {
                const spent = performance.now() - t0;
                proc.cpuAcc += spent;
                this.accounted += spent;
                this.current = previous;
                this.markRender(proc);
            }
        };
    }

    /** Вартість відмальовування кадру, спричиненого процесом (від rAF до моменту після відмальовування). */
    markRender(proc) {
        this.dirty ??= new Set();
        this.dirty.add(proc);
        if (this.renderPending) return;
        this.renderPending = true;
        requestAnimationFrame(() => {
            const start = performance.now();
            const before = this.accounted;
            const channel = new MessageChannel();
            channel.port1.onmessage = () => {
                // Між кадром і цим повідомленням могли виконатися завдання планувальника — їхній час уже враховано
                const cost = Math.max(0, performance.now() - start - (this.accounted - before));
                const procs = [...this.dirty];
                for (const p of procs) p.cpuAcc += cost / procs.length;
                this.dirty.clear();
                this.renderPending = false;
                channel.port1.close();
            };
            channel.port2.postMessage(0);
        });
    }

    tick() {
        if (this.panicked) return;
        const now = performance.now();
        const span = now - this.lastTick;
        this.lastTick = now;
        let total = 0;
        for (const proc of this.processes.values()) {
            proc.cpu = Math.min(100, (proc.cpuAcc / span) * 100);
            proc.cpuTotal += proc.cpuAcc;
            proc.cpuAcc = 0;
            total += proc.cpu;
        }
        this.history.push(Math.min(100, total));
        if (this.history.length > HISTORY) this.history.shift();
        this.stats.switchesPerSec = this.stats.switches - this.stats.lastSwitches;
        this.stats.lastSwitches = this.stats.switches;
        this.balanceMemory();
        this.memHistory.push(this.memoryUsed());
        if (this.memHistory.length > HISTORY) this.memHistory.shift();
        this.emit('tick', { total: Math.min(100, total), span });
    }

    /**
     * Лічильник кадрів/с для процесу proc (Диспетчер завдань). Цикл requestAnimationFrame працює, лише поки
     * лічильник комусь потрібен: безперервний цикл будив би браузер 60 разів на секунду й на порожньому
     * робочому столі (ЦП, відеокарта, батарея ноутбука). Після завершення останнього процесу-глядача цикл зупиняється.
     */
    watchFps(proc) {
        this.fpsWatchers++;
        this.onExit(proc, () => { this.fpsWatchers--; });
        if (this.fpsRunning) return;
        this.fpsRunning = true;
        let frames = 0;
        let start = performance.now();
        const loop = (t) => {
            if (this.fpsWatchers <= 0) {
                this.fpsRunning = false;
                this.fps = null;
                return;
            }
            frames++;
            if (t - start >= 1000) { this.fps = Math.round((frames * 1000) / (t - start)); frames = 0; start = t; }
            requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
    }

    heap() {
        const m = performance.memory;
        return m ? { used: m.usedJSHeapSize, limit: m.jsHeapSizeLimit } : null;
    }

    uptime() { return Math.floor((performance.now() - this.bootTime) / 1000); }

    // ---------- кооперативний планувальник ----------
    /**
     * Запускає генератор як завдання процесу. Генератор поступається процесором через yield;
     * `yield { sleep: мс }` переводить завдання в очікування (як системний виклик sleep).
     */
    run(proc, iterator, { name = proc.name } = {}) {
        let resolve;
        let reject;
        const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
        promise.catch(() => {});
        const job = { proc, it: iterator, name, resolve, reject, wakeAt: 0, cpu: 0 };
        this.jobs.push(job);
        this.kick();
        return { promise, cancel: () => this.cancelJob(job, 'Завдання скасовано') };
    }

    cancelJob(job, reason) {
        if (!this.jobs.includes(job)) return;
        this.jobs = this.jobs.filter((j) => j !== job);
        job.reject(new KernelError(reason, 'ECANCELED'));
    }

    /** Наступний раунд — окремою макрозадачею: між раундами браузер малює кадри, а таймери не голодують. */
    kick() {
        if (this.loopScheduled || this.panicked || !this.jobs.length) return;
        this.loopScheduled = true;
        setTimeout(() => this.schedule(), 0);
    }

    schedule() {
        this.loopScheduled = false;
        if (this.panicked) return;
        const now = performance.now();
        const runnable = this.jobs.filter((j) => !j.proc.stopped && j.wakeAt <= now);
        if (!runnable.length) {
            const sleeping = this.jobs.filter((j) => !j.proc.stopped && j.wakeAt > now);
            if (sleeping.length) {
                clearTimeout(this.wakeTimer);
                this.wakeTimer = setTimeout(() => this.kick(), Math.min(...sleeping.map((j) => j.wakeAt)) - now);
            }
            return;
        }
        // Зважений Round Robin; разом не більше ~12 мс, щоб браузер встиг намалювати кадр
        const budgetEnd = now + 12;
        for (let k = 0; k < runnable.length && performance.now() < budgetEnd; k++) {
            this.runSlice(runnable[(this.rr + k) % runnable.length]);
        }
        this.rr = (this.rr + 1) % runnable.length;
        this.kick();
    }

    runSlice(job) {
        if (!this.jobs.includes(job)) return;
        const quantum = PRIORITIES[job.proc.priority]?.quantum ?? 4;
        if (this.lastJob !== job) { this.stats.switches++; this.lastJob = job; }
        this.stats.slices++;
        const previous = this.current;
        this.current = job.proc;
        const t0 = performance.now();
        try {
            while (performance.now() - t0 < quantum) {
                const { value, done } = job.it.next();
                if (done) { this.jobs = this.jobs.filter((j) => j !== job); job.resolve(value); break; }
                if (value && value.sleep > 0) { job.wakeAt = performance.now() + value.sleep; break; }
            }
        } catch (e) {
            this.jobs = this.jobs.filter((j) => j !== job);
            job.reject(e);
        } finally {
            const spent = performance.now() - t0;
            job.proc.cpuAcc += spent;
            job.cpu += spent;
            this.accounted += spent;
            this.current = previous;
            this.markRender(job.proc);
        }
    }

    // ---------- пам’ять і підкачка ----------
    memoryUsed() {
        let used = KERNEL_RESERVE;
        for (const p of this.processes.values()) used += p.system ? 0 : p.memory();
        return used;
    }

    swapUsed() {
        let total = 0;
        for (const p of this.processes.values()) total += p.swapped;
        return total;
    }

    /** Коли модель RAM переповнена — вивантажуємо найдавніше згорнуті вікна (LRU) у файл підкачки. */
    balanceMemory() {
        if (!this.wm) return;
        let used = this.memoryUsed();
        if (used <= this.ramLimit) return;
        const candidates = [...this.wm.windows.values()]
            .filter((w) => w.minimized && !w.swapped && !w.modal && !w.noSwap)
            .sort((a, b) => a.lastFocus - b.lastFocus);
        for (const w of candidates) {
            if (used <= this.ramLimit) break;
            const freed = this.wm.swapOut(w);
            used -= freed;
            this.stats.swapOuts++;
            this.log(`Підкачка: PID ${w.proc.pid} «${w.proc.title}» вивантажено (${Math.round(freed / 1024)} КБ), RAM ${Math.round(used / 1024)} з ${Math.round(this.ramLimit / 1024)} КБ`);
            this.emit('swap', { type: 'out', w, bytes: freed });
        }
    }

    /** Сторінковий збій (major page fault): вікно знову потрібне — повертаємо його з підкачки. */
    pageIn(proc, bytes, ms) {
        this.stats.swapIns++;
        this.log(`Сторінковий збій: PID ${proc.pid} «${proc.title}» завантажено з підкачки (${Math.round(bytes / 1024)} КБ, ${ms.toFixed(1)} мс)`);
        this.emit('swap', { type: 'in', proc, bytes });
    }

    // ---------- збої ----------
    /** Необроблений виняток у процесі. Системний процес → kernel panic; програма → закривається (або лише повідомлення для помилок API). */
    fault(proc, error, { fatal = error?.name !== 'ApiError' } = {}) {
        // Скасоване завдання чи перерваний запит завершеного процесу — не збій
        if (error?.name === 'AbortError' || error?.code === 'ECANCELED' || !this.alive(proc)) return;
        if (proc.system) return this.panic(error, proc);
        if (fatal) {
            console.error(`[PID ${proc.pid} ${proc.name}]`, error);
            this.log(`Збій PID ${proc.pid} «${proc.title}»: ${error?.message ?? error}`);
            this.exit(proc.pid, { signal: SIG.SIGSEGV });
        }
        this.emit('fault', { proc, error, fatal });
    }

    panic(error, proc = null, code = error?.code && /^[A-Z_]+$/.test(error.code) ? error.code : 'KERNEL_PANIC') {
        if (this.panicked) return;
        this.panicked = true;
        this.log(`KERNEL PANIC (${code}): ${error?.message ?? error}`);
        this.jobs = [];
        this.emit('panic', { error, proc, code });
    }
}

export const kernel = new Kernel();
