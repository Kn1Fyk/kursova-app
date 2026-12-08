// Kernel panic — «синій екран»: збій системного процесу зупиняє систему. Показуємо код зупинки,
// процес, стек, таблицю процесів і журнал ядра на момент збою, «збираємо дамп» і перезавантажуємося.
import { kernel, STATES } from './kernel.js';
import { logEvent } from './api.js';

const CODES = {
    KERNEL_PANIC: 0x7e,
    INACCESSIBLE_BOOT_DEVICE: 0x7b,
    MANUALLY_INITIATED_CRASH: 0xe2,
    SYSTEM_PROCESS_TERMINATED: 0xef,
};

export function showPanic({ error, proc, code, onReboot }) {
    const stop = `0x${(CODES[code] ?? CODES.KERNEL_PANIC).toString(16).toUpperCase().padStart(8, '0')}`;
    const message = `${error?.name ?? 'Error'}: ${error?.message ?? error}`;
    logEvent('system.panic', `${code} (${stop}): ${message}`);

    const stack = String(error?.stack ?? '').split('\n').slice(1, 6).map((s) => '    ' + s.trim()).join('\n') || '    (стек недоступний)';
    const table = [...kernel.processes.values()].map((p) =>
        `    ${String(p.pid).padStart(4)} ${String(p.ppid).padStart(4)}  ${STATES[kernel.state(p)].short}  ${p.window ? p.title : p.name}`).join('\n');
    const dump = document.createTextNode('0');

    const screen = document.createElement('div');
    screen.className = 'bsod-screen';
    screen.setAttribute('role', 'alert');
    const pre = document.createElement('pre');
    pre.append(
        'Vikno OS\n\n',
        'Виникла критична помилка, і систему зупинено, щоб запобігти пошкодженню даних.\n\n',
        `*** STOP: ${stop} (${code})\n`,
        proc ? `*** Процес: PID ${proc.pid} «${proc.name}»\n` : '',
        `*** ${message}\n\n`,
        'Стек викликів:\n', stack, '\n\n',
        '     PID PPID СТ  ІМ’Я\n', table, '\n\n',
        'Останні повідомлення ядра:\n', kernel.dmesg.slice(-4).map((l) => '    ' + l).join('\n'), '\n\n',
        'Збирання дампу пам’яті: ', dump, ' %\n',
        'Натисніть будь-яку клавішу або клацніть, щоб перезавантажити комп’ютер.',
    );
    screen.append(pre);
    document.body.append(screen);

    let percent = 0;
    const timer = setInterval(() => {
        percent = Math.min(100, percent + 7);
        dump.data = String(percent);
        if (percent === 100) clearInterval(timer);
    }, 120);
    const reboot = () => {
        clearInterval(timer);
        removeEventListener('keydown', reboot);
        onReboot();
    };
    setTimeout(() => {
        addEventListener('keydown', reboot);
        screen.addEventListener('click', reboot);
    }, 600);
}
