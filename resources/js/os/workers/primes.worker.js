// Web Worker — окремий потік ОС браузера на іншому ядрі процесора: обчислення не блокує інтерфейс.
// Отримує свої смуги чисел повідомленням (IPC) і повертає кількість простих чисел та власний час роботи.
import { countPrimes } from '../lib/primes.js';

self.onmessage = ({ data }) => {
    const t0 = performance.now();
    const count = data.ranges.reduce((sum, [from, to]) => sum + countPrimes(from, to), 0);
    self.postMessage({ count, ms: performance.now() - t0 });
};
