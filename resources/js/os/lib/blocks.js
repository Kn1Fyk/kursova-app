// Модель блочного пристрою для «Дефрагментатора»: диск із кластерів, які займають файли (як у FAT).
// Розміри беруться з реальних файлів диска C:, а розташування кластерів відстежує «драйвер» у браузері.

export const CLUSTER = 64; // байтів у кластері
const ROW = 32;

export const clustersFor = (node) => (node.type === 'dir' ? 1 : Math.max(1, Math.ceil((node.size || 0) / CLUSTER)));
const roundUp = (n) => Math.max(ROW * 8, Math.ceil(n / ROW) * ROW);

export function createLayout(capacity = ROW * 8) {
    return { capacity, cells: Array(capacity).fill(null), cursor: 0 };
}

function grow(layout, capacity) {
    const target = roundUp(capacity);
    if (target <= layout.capacity) return;
    layout.cells.push(...Array(target - layout.capacity).fill(null));
    layout.capacity = target;
}

function freeIndex(layout) {
    for (let k = 0; k < layout.capacity; k++) {
        const i = (layout.cursor + k) % layout.capacity;
        if (!layout.cells[i]) return i;
    }
    return -1;
}

/** Виділення next-fit: шукаємо вільний кластер від останньої позиції — так файли й фрагментуються. */
function allocate(layout, id, firstPart, count) {
    for (let k = 0; k < count; k++) {
        let i = freeIndex(layout);
        if (i === -1) {
            grow(layout, layout.capacity + ROW * 4);
            i = freeIndex(layout);
        }
        layout.cells[i] = [id, firstPart + k];
        layout.cursor = (i + 1) % layout.capacity;
    }
}

function extents(layout) {
    const map = new Map();
    layout.cells.forEach((cell, i) => {
        if (!cell) return;
        if (!map.has(cell[0])) map.set(cell[0], []);
        map.get(cell[0]).push({ index: i, part: cell[1] });
    });
    for (const list of map.values()) list.sort((a, b) => a.part - b.part);
    return map;
}

/**
 * Початкова розкладка: імітація історії встановлення — файли записувалися частинами по черзі,
 * а тимчасові файли інсталятора потім видалили, тож кластери перемежовуються і є «дірки».
 */
export function buildInitialLayout(nodes) {
    const total = nodes.reduce((sum, n) => sum + clustersFor(n), 0);
    const layout = createLayout(roundUp(total * 1.6));
    const queue = [...nodes].sort((a, b) => a.id - b.id).map((n) => ({ id: n.id, left: clustersFor(n), part: 0 }));
    let temp = 0;
    while (queue.some((q) => q.left > 0)) {
        for (const q of queue) {
            if (!q.left) continue;
            const chunk = Math.min(q.left, 1 + (q.id % 3));
            allocate(layout, q.id, q.part, chunk);
            q.part += chunk;
            q.left -= chunk;
            if (q.id % 4 === 0) allocate(layout, `tmp${temp++}`, 0, 1);
        }
    }
    layout.cells = layout.cells.map((cell) => (cell && String(cell[0]).startsWith('tmp') ? null : cell));
    layout.cursor = 0;
    return layout;
}

/** Синхронізація з поточним станом диска: нові файли й дописування виділяють кластери, видалення звільняють. */
export function syncLayout(layout, nodes) {
    const want = new Map(nodes.map((n) => [n.id, clustersFor(n)]));
    const have = extents(layout);
    for (const [id, list] of have) {
        const need = want.get(id) ?? 0;
        for (const { index, part } of list) if (part >= need) layout.cells[index] = null;
    }
    const used = nodes.reduce((sum, n) => sum + clustersFor(n), 0);
    if (used > layout.capacity * 0.85) grow(layout, used * 1.4);
    for (const [id, need] of want) {
        const current = Math.min(need, have.get(id)?.length ?? 0);
        if (need > current) allocate(layout, id, current, need - current);
    }
    return layout;
}

/** Статистика: фрагментовані файли, кількість фрагментів, вільне місце. */
export function analyze(layout) {
    const map = extents(layout);
    let fragmented = 0;
    let fragments = 0;
    for (const list of map.values()) {
        let pieces = 1;
        for (let k = 1; k < list.length; k++) if (list[k].index !== list[k - 1].index + 1) pieces++;
        fragments += pieces;
        if (pieces > 1) fragmented++;
    }
    const used = layout.cells.filter(Boolean).length;
    let largestFree = 0;
    let run = 0;
    for (const cell of layout.cells) { run = cell ? 0 : run + 1; largestFree = Math.max(largestFree, run); }
    return {
        files: map.size, fragmented, fragments, used, free: layout.capacity - used, capacity: layout.capacity, largestFree,
        percent: map.size ? Math.round((fragmented / map.size) * 1000) / 10 : 0,
    };
}

/** Фрагменти (суцільні ділянки) одного файла: [[початок, кінець], …]. */
export function runsOf(layout, id) {
    const list = extents(layout).get(id) ?? [];
    const runs = [];
    for (const { index } of list) {
        const last = runs.at(-1);
        if (last && last[1] === index - 1) last[1] = index;
        else runs.push([index, index]);
    }
    return runs;
}

/** Дефрагментація як послідовність переміщень: кожен файл стає суцільним, файли щільно від початку диска. */
export function* defragSteps(layout) {
    const map = extents(layout);
    const order = [...map.entries()].sort((a, b) => a[1][0].index - b[1][0].index);
    const target = order.flatMap(([id, list]) => list.map(({ part }) => [id, part]));
    for (let p = 0; p < target.length; p++) {
        const [id, part] = target[p];
        const current = layout.cells[p];
        if (current && current[0] === id && current[1] === part) continue;
        const from = layout.cells.findIndex((cell, i) => i > p && cell && cell[0] === id && cell[1] === part);
        if (from === -1) continue;
        layout.cells[from] = current;
        layout.cells[p] = [id, part];
        yield { from, to: p, id, displaced: current ? current[0] : null };
    }
    layout.cursor = target.length % layout.capacity;
}
