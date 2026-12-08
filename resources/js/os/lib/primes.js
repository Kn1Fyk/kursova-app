// Обчислювально важке завдання для «Тесту продуктивності»: підрахунок простих чисел перебором дільників.
// Одна й та сама функція виконується на головному потоці, у кооперативному планувальнику і у Web Worker.

export function isPrime(n) {
    if (n < 2) return false;
    if (n % 2 === 0) return n === 2;
    for (let d = 3; d * d <= n; d += 2) {
        if (n % d === 0) return false;
    }
    return true;
}

/** Кількість простих чисел у напівінтервалі [from, to). */
export function countPrimes(from, to) {
    let count = 0;
    for (let n = Math.max(2, from); n < to; n++) if (isPrime(n)) count++;
    return count;
}

/**
 * Те саме обчислення як генератор: після кожного шматка поступається процесором (yield).
 * Так працює кооперативна багатозадачність — завдання саме віддає керування планувальнику.
 */
export function* countPrimesSteps(from, to, chunk = 1500) {
    let count = 0;
    for (let start = Math.max(2, from); start < to; start += chunk) {
        const end = Math.min(to, start + chunk);
        for (let n = start; n < end; n++) if (isPrime(n)) count++;
        yield { done: end - from, total: to - from };
    }
    return count;
}

/**
 * Смуги по chunk чисел, роздані потокам по черзі (0, T, 2T… — потоку 0 і т. д.). Великі числа перевіряти довше,
 * тож суцільні діапазони дають нерівне навантаження; смуги вирівнюють його (статичне балансування).
 */
export function stripedRanges(n, parts, chunk = 50000) {
    const out = Array.from({ length: parts }, () => []);
    for (let start = 0, k = 0; start < n; start += chunk, k++) out[k % parts].push([start, Math.min(n, start + chunk)]);
    return out.filter((ranges) => ranges.length);
}

/** Ділить [0, n) на рівні суцільні частини для кількох потоків. */
export function splitRange(n, parts) {
    const size = Math.ceil(n / parts);
    return Array.from({ length: parts }, (_, i) => [i * size, Math.min(n, (i + 1) * size)]).filter(([a, b]) => b > a);
}
