// Дата і час (Панель керування → Дата і час): часові пояси, 12/24-годинний формат, календар місяця,
// кути стрілок годинника. Чисті функції — тестуються в node.

/** Складники дати в часовому поясі timeZone (числа). Невідомий пояс → локальний час браузера. */
export function zonedParts(date, timeZone) {
    let format;
    try {
        format = new Intl.DateTimeFormat('en-GB', {
            timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23',
        });
    } catch {
        return zonedParts(date, undefined);
    }
    const parts = Object.fromEntries(format.formatToParts(date).filter((p) => p.type !== 'literal').map((p) => [p.type, Number(p.value)]));
    return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour % 24, minute: parts.minute, second: parts.second };
}

/** Текст годинника на панелі задач. */
export function formatClock(date, { timeZone, hour12 = false, seconds = false } = {}) {
    const options = { hour: '2-digit', minute: '2-digit', second: seconds ? '2-digit' : undefined, hour12 };
    try {
        return date.toLocaleTimeString('uk-UA', { ...options, timeZone });
    } catch {
        return date.toLocaleTimeString('uk-UA', options);
    }
}

/** Повна дата для підказки годинника. */
export function formatDate(date, timeZone) {
    const options = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
    try {
        return date.toLocaleDateString('uk-UA', { ...options, timeZone });
    } catch {
        return date.toLocaleDateString('uk-UA', options);
    }
}

/** Зсув часового поясу від UTC на дату date: «UTC+2», «UTC−5», «UTC». */
export function utcOffset(timeZone, date = new Date()) {
    const local = zonedParts(date, timeZone);
    const asUtc = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second);
    const minutes = Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
    if (!minutes) return 'UTC';
    const abs = Math.abs(minutes);
    const tail = abs % 60 ? `:${String(abs % 60).padStart(2, '0')}` : '';
    return `UTC${minutes > 0 ? '+' : '−'}${Math.floor(abs / 60)}${tail}`;
}

/** Календар місяця (month 1…12): тижні з понеділка, порожні клітинки — null. */
export function monthGrid(year, month) {
    const offset = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const cells = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
    while (cells.length % 7) cells.push(null);
    return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

/** Кути стрілок аналогового годинника в градусах (0° — вгору, за годинниковою стрілкою). */
export function handAngles({ hour, minute, second }) {
    return { hour: (hour % 12) * 30 + minute * 0.5, minute: minute * 6 + second * 0.1, second: second * 6 };
}
