// Алгоритми заміщення сторінок для лабораторії «Менеджер пам’яті».

export const PAGING = {
    fifo: 'FIFO — найстаріша сторінка',
    lru: 'LRU — найдовше не використовувана',
    opt: 'OPT — оптимальний (знає майбутнє)',
    clock: 'Clock — «другий шанс»',
};

export const CLASSIC_REFS = '7 0 1 2 0 3 0 4 2 3 0 3 2 1 2 0 1 7 0 1';
export const BELADY_REFS = '1 2 3 4 1 2 5 1 2 3 4 5';

export function parseRefs(text) {
    return String(text ?? '')
        .split(/[\s,;]+/)
        .filter(Boolean)
        .map(Number)
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 99)
        .slice(0, 60);
}

/**
 * Покрокова симуляція. Кожен крок: звернення до сторінки, вміст кадрів після нього,
 * влучання / сторінковий збій, витіснена сторінка; для Clock — біти звертання і стрілка.
 */
export function simulatePaging(algorithm, refs, frameCount) {
    const size = Math.max(1, Math.floor(frameCount));
    const frames = Array(size).fill(null);
    const fifo = [];
    const lastUse = new Map();
    const refBits = Array(size).fill(0);
    let hand = 0;
    let faults = 0;
    const steps = [];

    refs.forEach((page, i) => {
        let slot = frames.indexOf(page);
        const hit = slot !== -1;
        let evicted = null;

        if (hit) {
            if (algorithm === 'clock') refBits[slot] = 1;
        } else {
            faults++;
            slot = frames.indexOf(null);
            if (slot === -1) {
                if (algorithm === 'lru') {
                    slot = frames.reduce((best, p, s) => (lastUse.get(p) < lastUse.get(frames[best]) ? s : best), 0);
                } else if (algorithm === 'opt') {
                    let farthest = -1;
                    frames.forEach((p, s) => {
                        const next = refs.indexOf(p, i + 1);
                        const distance = next === -1 ? Infinity : next;
                        if (distance > farthest) { farthest = distance; slot = s; }
                    });
                } else if (algorithm === 'clock') {
                    while (refBits[hand]) { refBits[hand] = 0; hand = (hand + 1) % size; }
                    slot = hand;
                    hand = (hand + 1) % size;
                } else {
                    slot = fifo.shift();
                }
                evicted = frames[slot];
            } else if (algorithm === 'clock') {
                hand = (slot + 1) % size;
            }
            frames[slot] = page;
            if (algorithm === 'fifo') fifo.push(slot);
            if (algorithm === 'clock') refBits[slot] = 1;
        }
        lastUse.set(page, i);
        steps.push({
            page, hit, slot, evicted, frames: frames.slice(),
            bits: algorithm === 'clock' ? refBits.slice() : null,
            hand: algorithm === 'clock' ? hand : null,
        });
    });

    return { steps, faults, hits: refs.length - faults };
}

/** Кількість сторінкових збоїв для 1..maxFrames кадрів — видно аномалію Белади у FIFO. */
export function faultCurve(algorithm, refs, maxFrames = 7) {
    return Array.from({ length: maxFrames }, (_, k) => simulatePaging(algorithm, refs, k + 1).faults);
}

/** Кадри, на яких більше пам’яті дає більше збоїв (аномалія Белади). */
export function beladyPoints(curve) {
    return curve.map((f, i) => (i > 0 && f > curve[i - 1] ? i + 1 : null)).filter(Boolean);
}
