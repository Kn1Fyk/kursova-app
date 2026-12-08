// Обчислювальне ядро «Калькулятора»: скінченний автомат зі звичайним (не науковим) режимом.
// Дії виконуються зліва направо (2 + 3 × 4 = 20), повторне «=» повторює останню дію, % рахується від першого числа.

export const ERROR_DIV_ZERO = 'Ділення на нуль неможливе';

export function createCalc() {
    return { display: '0', acc: null, op: null, fresh: true, memory: 0, error: null, last: null };
}

const apply = (a, op, b) => {
    switch (op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/': return b === 0 ? null : a / b;
        default: return b;
    }
};

/** Число → рядок дисплея: до 15 значущих цифр, без «хвостів» на кшталт 0.30000000000000004. */
export function formatNumber(n) {
    if (!Number.isFinite(n)) return 'Помилка';
    const rounded = Number(n.toPrecision(15));
    const text = Math.abs(rounded) >= 1e16 || (rounded !== 0 && Math.abs(rounded) < 1e-12) ? rounded.toExponential(10) : String(rounded);
    return text.replace(/(\.\d*?)0+e/, '$1e').replace(/\.e/, 'e');
}

const value = (s) => Number(s.display);
const withResult = (s, n, extra = {}) => (n === null
    ? { ...s, ...extra, error: ERROR_DIV_ZERO, display: ERROR_DIV_ZERO, acc: null, op: null, fresh: true }
    : { ...s, ...extra, display: formatNumber(n), fresh: true });

/** Натискання клавіші: цифра, «.», + - * /, =, %, sqrt, inv, neg, BS, CE, C, MC, MR, MS, M+. */
export function press(state, key) {
    let s = state;
    if (s.error && key !== 'C' && key !== 'CE') s = { ...createCalc(), memory: s.memory };

    if (/^\d$/.test(key)) {
        if (s.fresh) return { ...s, display: key, fresh: false };
        if (s.display.replace(/[-.]/g, '').length >= 16) return s;
        return { ...s, display: s.display === '0' ? key : s.display + key };
    }
    switch (key) {
        case '.':
            if (s.fresh) return { ...s, display: '0.', fresh: false };
            return s.display.includes('.') ? s : { ...s, display: s.display + '.' };
        case '+': case '-': case '*': case '/': {
            if (s.op && !s.fresh) {
                const result = apply(s.acc, s.op, value(s));
                if (result === null) return withResult(s, null);
                return { ...withResult(s, result), acc: result, op: key, last: null };
            }
            return { ...s, acc: value(s), op: key, fresh: true, last: null };
        }
        case '=': {
            if (s.op) {
                const operand = value(s);
                const result = apply(s.acc, s.op, operand);
                return withResult(s, result, { acc: null, op: null, last: { op: s.op, operand } });
            }
            if (s.last) return withResult(s, apply(value(s), s.last.op, s.last.operand));
            return { ...s, fresh: true };
        }
        case '%': {
            const percent = s.acc === null ? 0 : (s.acc * value(s)) / 100;
            return { ...withResult(s, percent), fresh: false };
        }
        case 'sqrt': return value(s) < 0 ? { ...withResult(s, null), display: 'Недопустиме значення', error: 'sqrt' } : withResult(s, Math.sqrt(value(s)));
        case 'inv': return withResult(s, value(s) === 0 ? null : 1 / value(s));
        case 'neg': return s.display === '0' ? s : { ...s, display: s.display.startsWith('-') ? s.display.slice(1) : '-' + s.display };
        case 'BS':
            if (s.fresh) return s;
            return { ...s, display: s.display.length > 1 && s.display !== '-0' ? s.display.slice(0, -1).replace(/^-$/, '0') : '0' };
        case 'CE': return { ...s, display: '0', fresh: true, error: null };
        case 'C': return { ...createCalc(), memory: s.memory };
        case 'MC': return { ...s, memory: 0 };
        case 'MR': return { ...s, display: formatNumber(s.memory), fresh: true };
        case 'MS': return { ...s, memory: value(s), fresh: true };
        case 'M+': return { ...s, memory: s.memory + value(s), fresh: true };
        default: return s;
    }
}

/** Рядок дисплея українською: десяткова кома. */
export const shown = (s) => s.display.replace('.', ',');
