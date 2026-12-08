// Термінал: команди для файлової системи (права, власники), процесів (сигнали, дерево, пріоритети),
// пам’яті та ядра. Поки команда виконується, процес термінала — у стані «Виконується» (видно в ps).
import { TRASH, formatBytes, octal } from '../fs.js';
import { SIG, SIG_NAMES, STATES, PRIORITIES, KernelError } from '../kernel.js';
import { logEvent } from '../api.js';
import { isInstalled, webPrograms } from '../software.js';
import { findWebApp } from './webapp.js';
import { h } from '../ui.js';

const HELP = [
    ['help', 'список команд'],
    ['dir, ls [-l] [шлях]', 'вміст папки (-l: права й власник)'],
    ['cd <шлях> | ~ | ..', 'перейти в папку'], ['pwd', 'поточна папка'],
    ['type, cat <файл>', 'показати файл'], ['echo <текст> > <файл>', 'записати у файл (>> — дописати)'],
    ['mkdir, touch <ім’я>', 'створити папку / порожній файл'], ['del, rm <шлях>', 'у кошик (з кошика — назавжди)'],
    ['ren <старе> <нове>', 'перейменувати'], ['mv <що> <куди>', 'перемістити або перейменувати'], ['cp <файл> <куди>', 'копіювати файл'],
    ['stat <шлях>', 'власник, права, кластери на диску'], ['chmod <режим> <шлях>', 'права, напр. 600, 644, 1777'],
    ['chown <користувач> <шлях> [-R]', 'змінити власника (лише root)'],
    ['ps, tasklist', 'процеси: PID, PPID, стан, пріоритет'], ['pstree', 'дерево процесів'],
    ['kill [-сигнал] <PID>', '-15 TERM (типово), -9 KILL, -STOP, -CONT, -SEGV; kill -l — список'],
    ['nice <high|normal|low> <PID>', 'пріоритет процесу в планувальнику'],
    ['free', 'пам’ять і файл підкачки'], ['dmesg', 'журнал ядра'], ['uptime', 'час роботи й навантаження'],
    ['open <програма|шлях>', 'запустити програму або відкрити файл/папку (setup.exe — встановлення)'], ['apps', 'список програм (і встановлених веб-програм)'],
    ['whoami, id', 'користувач, роль, клас доступу'], ['df', 'квота диска'],
    ['ver, uname', 'версія системи'], ['date', 'дата й час'], ['history', 'історія команд'], ['cls, clear', 'очистити екран'],
    ['reboot', 'перезавантаження'], ['panic', 'аварійна зупинка ядра («синій екран»)'], ['exit', 'закрити термінал'],
];

const SIGNAL_ALIASES = { TERM: SIG.SIGTERM, KILL: SIG.SIGKILL, STOP: SIG.SIGSTOP, CONT: SIG.SIGCONT, SEGV: SIG.SIGSEGV, INT: SIG.SIGINT };

export default {
    id: 'terminal',
    title: 'Термінал',
    icon: 'terminal',

    launch(ctx, proc) {
        const { disk, kernel, wm, shell, apps } = ctx;
        let cwd = disk.canEnter(disk.docs) ? disk.docs : disk.home ?? disk.root;
        const history = [];
        let hIndex = 0;
        const out = h('div', { class: 'term-out', 'aria-live': 'polite' });
        const promptEl = h('span', { class: 'term-prompt' });
        const input = h('input', { class: 'term-input', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Команда' });
        const body = h('div', { class: 'terminal' }, out, h('div', { class: 'term-line' }, promptEl, input));

        const prompt = () => `${disk.path(cwd)}> `;
        const print = (text, cls = '') => { out.append(h('div', { class: 'term-row ' + cls }, text)); out.scrollTop = out.scrollHeight; };
        const err = (e) => print(e.message ?? String(e), e.status === 403 || e.code === 'EPERM' ? 'denied' : 'error');
        const find = (path) => {
            const id = disk.resolve(path ?? '', cwd);
            return id === null ? null : disk.get(id);
        };
        const need = (path, what = 'Шлях') => {
            const n = find(path);
            if (!path || !n) throw new KernelError(`${what} не знайдено: ${path ?? ''}`, 'ENOENT');
            return n;
        };
        const split = (path) => {
            const i = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'));
            return i === -1 ? [null, path] : [path.slice(0, i) || '\\', path.slice(i + 1)];
        };
        /** Куди переміщувати/копіювати: наявна папка → у неї з тим самим ім’ям, інакше — папка шляху + нове ім’я. */
        const destination = (path) => {
            const target = find(path);
            if (target?.type === 'dir') return { dir: target.id, name: null };
            const [dirPart, base] = split(path);
            const dir = dirPart === null ? cwd : disk.resolve(dirPart, cwd);
            if (dir === null || !base) throw new KernelError(`Папку не знайдено: ${dirPart}`, 'ENOENT');
            return { dir, name: base };
        };
        /** Новий об’єкт: папка шляху (або поточна) + ім’я з останнього сегмента. */
        const creation = (path) => {
            if (!path) throw new KernelError('Вкажіть ім’я.', 'EINVAL');
            const [dirPart, base] = split(path);
            const dir = dirPart === null ? cwd : disk.resolve(dirPart, cwd);
            if (dir === null) throw new KernelError(`Папку не знайдено: ${dirPart}`, 'ENOENT');
            return { dir, name: base };
        };
        const args = (line) => (line.match(/"[^"]*"|\S+/g) ?? []).map((a) => a.replace(/^"|"$/g, ''));
        const pad = (s, n) => String(s).padEnd(n);
        const lpad = (s, n) => String(s).padStart(n);
        const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

        const listing = (id, long) => {
            if (!disk.canEnter(id)) throw new KernelError(`Доступ заборонено: ${disk.path(id)} (немає прав r/x).`, 'EPERM');
            const items = disk.children(id);
            print(` Вміст ${disk.path(id)}`);
            for (const n of items) {
                if (long) print(`${n.modeText}  ${pad(n.owner, 14)} ${lpad(n.type === 'dir' ? '' : formatBytes(n.size), 9)}  ${fmtTime(n.modified)}  ${n.name}${n.type === 'dir' ? '\\' : ''}`);
                else print(`${pad(fmtTime(n.modified), 18)} ${lpad(n.type === 'dir' ? '<DIR>' : formatBytes(n.size), 10)}  ${n.name}`);
            }
            print(`${items.filter((n) => n.type === 'file').length} файл(ів), ${items.filter((n) => n.type === 'dir').length} папок`);
        };

        const procRow = (p) => `${lpad(p.pid, 5)} ${lpad(p.ppid, 5)}  ${STATES[kernel.state(p)].short}  ${pad(PRIORITIES[p.priority]?.label ?? '', 9)} ${lpad(p.cpu.toFixed(1), 5)} ${lpad(p.system ? '—' : formatBytes(p.memory()), 9)}  ${p.window ? p.title : p.name}`;

        const cmds = {
            help: () => HELP.forEach(([c, d]) => print(`${pad(c, 30)} ${d}`)),
            dir: (a) => {
                const long = a.includes('-l');
                const path = a.find((x) => !x.startsWith('-'));
                const n = path ? need(path) : disk.get(cwd);
                if (n.type === 'file') return print(`${n.modeText}  ${n.owner}  ${formatBytes(n.size)}  ${n.name}`);
                listing(n.id, long);
            },
            cd: ([p]) => {
                if (!p) return print(disk.path(cwd));
                const n = find(p);
                if (!n || n.type !== 'dir' || disk.inTrash(n.id)) return print(`Системі не вдається знайти шлях: ${p}`, 'error');
                if (!disk.canEnter(n.id)) return print(`Доступ заборонено: ${disk.path(n.id)} (${n.modeText}).`, 'denied');
                cwd = n.id;
            },
            pwd: () => print(disk.path(cwd)),
            type: async ([p]) => {
                const n = need(p, 'Файл');
                if (n.type !== 'file') return print(`${p} — це папка.`, 'error');
                (await disk.read(n.id)).split('\n').forEach((l) => print(l));
            },
            echo: async (a, raw) => {
                const m = raw.match(/^echo\s+(.*?)\s*(>>?)\s*(.+)$/i);
                if (!m) return print(a.join(' '));
                const [, text, op, file] = m;
                const path = file.replace(/^"|"$/g, '');
                const existing = find(path);
                if (existing) await disk.write(existing.id, (op === '>>' ? (await disk.read(existing.id)) + '\n' : '') + text);
                else { const { dir, name } = creation(path); await disk.create(dir, name, 'file', text); }
            },
            mkdir: async ([n]) => { const { dir, name } = creation(n); await disk.create(dir, name, 'dir'); },
            touch: async ([n]) => { const { dir, name } = creation(n); await disk.create(dir, name, 'file', ''); },
            del: async ([p]) => {
                const n = need(p);
                const permanent = disk.inTrash(n.id);
                const res = await disk.remove(n.id);
                print(permanent ? `«${n.name}» видалено назавжди (${res.purged} об’єкт(ів)).` : `«${n.name}» переміщено в кошик.`);
            },
            ren: async ([a, b]) => { await disk.rename(need(a).id, b ?? ''); },
            mv: async ([a, b]) => {
                const n = need(a);
                if (!b) throw new KernelError('Використання: mv <що> <куди>', 'EINVAL');
                const { dir, name } = destination(b);
                await disk.move(n.id, dir, name);
                print(`${a} → ${disk.path(n.id)}`);
            },
            cp: async ([a, b]) => {
                const n = need(a, 'Файл');
                if (!b) throw new KernelError('Використання: cp <файл> <куди>', 'EINVAL');
                const { dir, name } = destination(b);
                const copy = await disk.copy(n.id, dir, name);
                print(`Скопійовано: ${disk.path(copy.id)}`);
            },
            stat: ([p]) => {
                const n = need(p);
                const runs = ctx.blocks?.runs(n.id) ?? [];
                print(`  Файл: ${disk.path(n.id)}`);
                print(`  Тип: ${n.type === 'dir' ? 'папка' : 'файл'}${n.system ? ', системний' : ''}${n.home ? ', домашня папка' : ''}   Розмір: ${formatBytes(disk.size(n))}`);
                print(`  Права: (${octal(n.mode)}/${n.modeText})   Власник: ${n.owner}   Ваш клас: ${disk.subject.root ? 'root' : n.class}`);
                print(`  Доступ для вас: r=${n.perms.r ? 'так' : 'ні'} w=${n.perms.w ? 'так' : 'ні'} x=${n.perms.x ? 'так' : 'ні'}`);
                print(`  Кластери: ${runs.length ? runs.map(([s, e]) => (s === e ? s : `${s}–${e}`)).join(', ') + ` (фрагментів: ${runs.length})` : '—'}`);
                print(`  Змінено: ${fmtTime(n.modified)}   Створено: ${fmtTime(n.created)}`);
            },
            chmod: async ([mode, p]) => {
                if (!/^[01]?[0-7]{3}$/.test(mode ?? '')) throw new KernelError('Використання: chmod <вісімковий режим> <шлях>, напр. chmod 640 звіт.txt', 'EINVAL');
                const n = need(p);
                await disk.chmod(n.id, mode);
                print(`${disk.get(n.id).modeText}  ${n.name}`);
            },
            chown: async (a) => {
                const recursive = a.includes('-R');
                const [who, p] = a.filter((x) => x !== '-R');
                const n = need(p);
                if (!kernel.can('files.chown')) throw new KernelError('chown: Доступ заборонено — змінювати власника може лише адміністратор (root).', 'EPERM');
                const users = (await ctx.api('GET', '/api/users')).data;
                const user = users.find((u) => String(u.id) === who || u.email.toLowerCase() === String(who).toLowerCase() || u.name.toLowerCase() === String(who).toLowerCase());
                if (!user) throw new KernelError(`chown: користувача «${who}» не знайдено`, 'ENOENT');
                const res = await disk.chown(n.id, user.id, recursive);
                print(`Власник: ${user.name} (${res.changed} об’єкт(ів))`);
            },
            ps: () => {
                print('  PID  PPID СТ  ПРІОРИТЕТ   ЦП%  ПАМ’ЯТЬ  ІМ’Я');
                for (const p of kernel.processes.values()) print(procRow(p));
                print('СТ: R — виконується/готовий, S — очікує подію, D — очікує I/O, T — призупинено');
            },
            pstree: () => {
                const walk = (p, prefix, last, root) => {
                    print(`${root ? '' : prefix + (last ? '└─ ' : '├─ ')}${p.window ? p.title : p.name} (${p.pid}) ${STATES[kernel.state(p)].short}`);
                    const kids = kernel.children(p.pid);
                    kids.forEach((c, i) => walk(c, root ? '' : prefix + (last ? '   ' : '│  '), i === kids.length - 1, false));
                };
                walk(kernel.system.init, '', true, true);
            },
            kill: async (a) => {
                if (a[0] === '-l') return print(Object.entries(SIG).map(([name, n]) => `${n}) ${name}`).join('   '));
                let sig = SIG.SIGTERM;
                const flag = a.find((x) => x.startsWith('-'));
                if (flag) {
                    const raw = flag.slice(1).toUpperCase().replace(/^SIG/, '');
                    sig = /^\d+$/.test(raw) ? Number(raw) : SIGNAL_ALIASES[raw];
                    if (!SIG_NAMES[sig]) throw new KernelError(`kill: невідомий сигнал ${flag}`, 'EINVAL');
                }
                const pid = Number(a.find((x) => !x.startsWith('-')));
                const p = kernel.processes.get(pid);
                if (!p) throw new KernelError(`kill: процес ${pid || ''} не знайдено`, 'ESRCH');
                if (p.pid === proc.pid && (sig === SIG.SIGKILL || sig === SIG.SIGTERM || sig === SIG.SIGSTOP)) throw new KernelError('Термінал не надсилатиме цей сигнал сам собі — використайте exit.', 'EINVAL');
                const delivered = await kernel.signal(pid, sig);
                if (sig === SIG.SIGKILL || sig === SIG.SIGTERM) logEvent('app.killed', `Термінал: kill -${SIG_NAMES[sig]} ${pid} (${p.name})`);
                print(delivered === false ? `PID ${pid} відхилив ${SIG_NAMES[sig]} (користувач скасував закриття).` : `${SIG_NAMES[sig]} → PID ${pid} «${p.title}»: доставлено.`);
            },
            nice: ([level, pid]) => {
                kernel.setPriority(Number(pid), level);
                print(`PID ${pid}: пріоритет ${PRIORITIES[level].label} (квант ${PRIORITIES[level].quantum} мс)`);
            },
            free: () => {
                const used = kernel.memoryUsed();
                const kb = (b) => lpad(Math.round(b / 1024) + ' КБ', 10);
                print('              всього      зайнято      вільно');
                print(`RAM (модель) ${kb(kernel.ramLimit)}  ${kb(used)}  ${kb(Math.max(0, kernel.ramLimit - used))}`);
                print(`Підкачка                 ${kb(kernel.swapUsed())}   вивантажень ${kernel.stats.swapOuts}, сторінкових збоїв ${kernel.stats.swapIns}`);
                const heap = kernel.heap();
                if (heap) print(`Купа JS      ${kb(heap.limit)}  ${kb(heap.used)}`);
                print('RAM задається параметром ram= у C:\\Система\\boot.ini');
            },
            dmesg: () => kernel.dmesg.slice(-60).forEach((l) => print(l)),
            uptime: () => {
                const s = kernel.uptime();
                const avg = kernel.history.length ? kernel.history.reduce((x, y) => x + y, 0) / kernel.history.length : 0;
                print(`працює ${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}, процесів ${kernel.processes.size}, середнє ЦП за хвилину ${avg.toFixed(1)} %, перемикань контексту/с ${kernel.stats.switchesPerSec}`);
            },
            open: ([what]) => {
                if (apps[what] && !apps[what].hidden) return shell.launch(what, {}, proc);
                const web = findWebApp(disk, { app: String(what ?? '').toLowerCase() });
                if (web) return shell.launch('webapp', { app: web.slug, manifest: web.id }, proc);
                const n = find(what ?? '');
                if (n) return shell.open(n, proc); // асоціації: setup.exe → майстер, .vpaint → Vikno Paint, текст → Блокнот
                print(`Невідома програма або шлях: ${what ?? ''}. Список програм: apps`, 'error');
            },
            apps: () => {
                Object.entries(apps).filter(([, app]) => !app.hidden).forEach(([id, app]) => print(`${pad(id, 10)} ${app.title}${app.package && !isInstalled(disk, app.package) ? ' (не встановлено)' : ''}`));
                for (const { web, scope } of webPrograms(disk)) print(`${pad(web.slug, 10)} ${web.title} ${web.version} — веб-програма, ${scope === 'all' ? 'для всіх' : 'для себе'} (${web.path})`);
            },
            whoami: () => {
                const s = kernel.session;
                print(`${s.name} · ${s.roleLabel}${s.restricted ? ' (гостьовий режим)' : ''} · домашня папка ${disk.subject.home}`);
                print(`Клас доступу до чужих файлів: ${disk.subject.root ? 'root (права rwx не обмежують)' : s.role === 'guest' ? 'гості (others)' : 'користувачі (group)'}`);
                print('Права ролі: ' + Object.entries(s.permissions).filter(([, v]) => v).map(([k]) => k).join(', '));
            },
            df: () => { const u = disk.usage(); print(`C: (сервер, fs_nodes)  ${formatBytes(u.used)} з ${formatBytes(u.quota)} · файлів ${u.files}, папок ${u.dirs}, у кошику ${u.trash}`); },
            ver: () => print(`Vikno OS ${kernel.boot.version} (Laravel ${kernel.boot.laravel}, PHP ${kernel.boot.php}) · завантаження: ${shell.bootEntry?.label ?? '—'}`),
            date: () => print(new Date().toLocaleString('uk-UA', { dateStyle: 'full', timeStyle: 'medium' })),
            history: () => history.forEach((l, i) => print(`${lpad(i + 1, 4)}  ${l}`)),
            cls: () => out.replaceChildren(),
            reboot: () => shell.reboot(),
            panic: () => kernel.panic(new KernelError('Аварійну зупинку ініційовано командою panic у терміналі.', 'MANUALLY_INITIATED_CRASH'), kernel.system.init),
            exit: () => win.close(),
        };
        Object.assign(cmds, {
            ls: cmds.dir, cat: cmds.type, rm: cmds.del, rmdir: cmds.del, move: cmds.mv, copy: cmds.cp, tasklist: cmds.ps,
            taskkill: cmds.kill, renice: cmds.nice, uname: cmds.ver, clear: cmds.cls, id: cmds.whoami, top: cmds.ps,
        });

        const run = kernel.track(proc, async (line) => {
            print(prompt() + line, 'echo');
            const [cmd, ...rest] = args(line.trim());
            if (!cmd) return;
            const fn = cmds[cmd.toLowerCase()];
            if (!fn) return print(`«${cmd}» не є внутрішньою командою. Введіть help.`, 'error');
            try { await fn(rest, line.trim()); } catch (e) { err(e); }
        });

        // Доповнення імен файлів клавішею Tab
        const complete = () => {
            const parts = input.value.split(' ');
            const last = parts.pop();
            const [dirPart, base] = split(last);
            const dir = dirPart === null ? cwd : disk.resolve(dirPart, cwd);
            if (dir === null) return;
            const matches = disk.children(dir).filter((n) => n.name.toLowerCase().startsWith(base.toLowerCase()));
            if (matches.length === 1) {
                const name = matches[0].name.includes(' ') ? `"${(dirPart ? dirPart + '\\' : '') + matches[0].name}"` : (dirPart ? dirPart + '\\' : '') + matches[0].name;
                input.value = [...parts, name].join(' ');
            } else if (matches.length > 1) {
                print(matches.map((n) => n.name).join('   '));
            }
        };

        // Команди виконуються строго по черзі (як у справжньому терміналі): введене під час роботи попередньої
        // команди чекає її завершення, інакше chmod міг би випередити echo, що ще створює файл на сервері.
        let queue = Promise.resolve();
        kernel.listen(proc, input, 'keydown', (e) => {
            if (e.key === 'Enter') {
                const line = input.value;
                input.value = '';
                if (line.trim()) { history.push(line); hIndex = history.length; }
                queue = queue.then(() => run(line)).then(() => {
                    if (!disk.canEnter(cwd) || disk.inTrash(cwd)) cwd = disk.home ?? disk.root;
                    promptEl.textContent = prompt();
                });
            } else if (e.key === 'ArrowUp' && hIndex > 0) { input.value = history[--hIndex]; e.preventDefault(); }
            else if (e.key === 'ArrowDown') { hIndex = Math.min(history.length, hIndex + 1); input.value = history[hIndex] ?? ''; e.preventDefault(); }
            else if (e.key === 'Tab') { e.preventDefault(); complete(); }
            else if (e.key.toLowerCase() === 'l' && e.ctrlKey) { e.preventDefault(); out.replaceChildren(); }
        });
        body.addEventListener('click', () => { if (!getSelection()?.toString()) input.focus(); });

        const win = wm.open({ proc, title: 'Термінал', icon: 'terminal', width: 680, height: 380, content: body, memory: () => out.textContent.length * 2 });
        // Робоча папка могла зникнути (видалили в Провіднику) — перевіряємо до першого запрошення
        if (!disk.canEnter(cwd)) cwd = disk.home ?? disk.root;
        print(`Vikno OS ${kernel.boot.version} — термінал. Введіть help для списку команд.`);
        promptEl.textContent = prompt();
        setTimeout(() => input.focus(), 30);
        kernel.onExit(proc, disk.subscribe(() => { if (!disk.canEnter(cwd) || disk.inTrash(cwd)) { cwd = disk.home ?? disk.root; promptEl.textContent = prompt(); } }));
        return win;
    },
};
