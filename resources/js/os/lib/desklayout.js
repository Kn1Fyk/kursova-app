// Розташування значків робочого столу на сітці, як у Windows 95 із «вирівнюванням за сіткою».
// Клітинка — [стовпчик, рядок]; збережене розташування — { ідентифікатор значка: [стовпчик, рядок] }
// (поле desktop_icons налаштувань). Чисті функції — їх використовують робочий стіл і тести.

const cellKey = ([col, row]) => `${col},${row}`;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const isCell = (cell) => Array.isArray(cell) && cell.length === 2 && cell.every((n) => Number.isInteger(n) && n >= 0);

/**
 * Скільки клітинок уміщається в область значків. track — розмір клітинки, gap — проміжок між ними
 * (як у CSS grid: n клітинок займають n·track + (n−1)·gap). pitch — крок сітки.
 */
export function gridSize({ width, height, track: [trackX, trackY], gap: [gapX, gapY] }) {
    const pitchX = trackX + gapX;
    const pitchY = trackY + gapY;
    return {
        cols: Math.max(1, Math.floor((width + gapX) / pitchX)),
        rows: Math.max(1, Math.floor((height + gapY) / pitchY)),
        pitchX,
        pitchY,
    };
}

/** Перша вільна клітинка «стовпчиками»: згори вниз, потім наступний стовпчик (як після встановлення системи). */
export function firstFree(taken, { rows }) {
    for (let i = 0; ; i++) {
        const cell = [Math.floor(i / rows), i % rows];
        if (!taken.has(cellKey(cell))) return cell;
    }
}

/**
 * Найближча до target вільна клітинка сітки (за прямою відстанню; за рівної — та, що раніше «стовпчиками»).
 * Якщо сітка заповнена, значок стає в перший вільний стовпчик праворуч.
 */
export function nearestFree(target, taken, grid) {
    let best = null;
    let bestDistance = Infinity;
    for (let col = 0; col < grid.cols; col++) {
        for (let row = 0; row < grid.rows; row++) {
            const distance = (col - target[0]) ** 2 + (row - target[1]) ** 2;
            if (distance < bestDistance && !taken.has(cellKey([col, row]))) {
                best = [col, row];
                bestDistance = distance;
            }
        }
    }
    return best ?? firstFree(taken, grid);
}

/**
 * Клітинки для значків ids (у тому ж порядку). Збережені позиції в межах сітки лишаються на місці;
 * позиції за межами (вікно браузера стало меншим, значки — більшими) і зайняті — до найближчої вільної;
 * значки без позиції (новий ярлик) — у перші вільні клітинки «стовпчиками».
 * @param {string[]} ids
 * @param {Object<string, [number, number]>|null} saved
 * @returns {Map<string, [number, number]>}
 */
export function arrange(ids, saved, grid) {
    const cells = new Map();
    const taken = new Set();
    const place = (id, cell) => {
        cells.set(id, cell);
        taken.add(cellKey(cell));
    };
    const savedCell = (id) => (saved && Object.hasOwn(saved, id) && isCell(saved[id]) ? saved[id] : null);

    const displaced = [];
    for (const id of ids) {
        const cell = savedCell(id);
        if (!cell) continue;
        if (cell[0] < grid.cols && cell[1] < grid.rows && !taken.has(cellKey(cell))) place(id, [...cell]);
        else displaced.push(id);
    }
    for (const id of displaced) {
        const [col, row] = savedCell(id);
        place(id, nearestFree([clamp(col, 0, grid.cols - 1), clamp(row, 0, grid.rows - 1)], taken, grid));
    }
    for (const id of ids) {
        if (!cells.has(id)) place(id, firstFree(taken, grid));
    }
    return new Map(ids.map((id) => [id, cells.get(id)]));
}

/** Клітинка, на яку лягає значок, лівий верхній кут якого в точці (x, y) відносно початку сітки. */
export function cellAt(x, y, grid) {
    return [clamp(Math.round(x / grid.pitchX), 0, grid.cols - 1), clamp(Math.round(y / grid.pitchY), 0, grid.rows - 1)];
}

/**
 * Перетягування: значки moved зсуваються на [dc, dr] і зберігають взаємне розташування. Першим ставиться
 * значок, за який тягнули (moved[0]), — точно туди, де його відпустили, якщо клітинка вільна. Значок, що
 * виходить за межі сітки чи потрапляє на зайняту клітинку, стає в найближчу вільну. Інші значки не рухаються.
 * @param {Map<string, [number, number]>} cells
 * @returns {Map<string, [number, number]>}
 */
export function moveIcons(cells, moved, [dc, dr], grid) {
    const movedSet = new Set(moved);
    const result = new Map(cells);
    const taken = new Set([...cells].filter(([id]) => !movedSet.has(id)).map(([, cell]) => cellKey(cell)));
    for (const id of moved) {
        const [col, row] = cells.get(id);
        const target = [clamp(col + dc, 0, grid.cols - 1), clamp(row + dr, 0, grid.rows - 1)];
        const cell = taken.has(cellKey(target)) ? nearestFree(target, taken, grid) : target;
        result.set(id, cell);
        taken.add(cellKey(cell));
    }
    return result;
}

/** «Упорядкувати значки»: підряд «стовпчиками» в заданому порядку. */
export function sequentialLayout(ids, { rows }) {
    return new Map(ids.map((id, i) => [id, [Math.floor(i / rows), i % rows]]));
}

/**
 * Найближчий значок у напрямку [dx, dy] (стрілки клавіатури): спершу в тому самому рядку чи стовпчику,
 * далі — у сусідніх. null — далі значків немає.
 */
export function neighbour(cells, id, [dx, dy]) {
    const [col, row] = cells.get(id);
    let best = null;
    let bestScore = Infinity;
    for (const [other, [c, r]] of cells) {
        const along = (c - col) * dx + (r - row) * dy;
        if (other === id || along <= 0) continue;
        const across = Math.abs((c - col) * dy) + Math.abs((r - row) * dx);
        const score = across * 1000 + along;
        if (score < bestScore) {
            best = other;
            bestScore = score;
        }
    }
    return best;
}

/**
 * Що зберегти: клітинки всіх значків, які зараз на робочому столі, і збережені позиції тих, що тимчасово
 * сховані (у безпечному режимі немає «Лабораторії ОС»), — крім видалених ярликів (lnk-…). Не більше limit.
 * @param {Map<string, [number, number]>} cells
 * @returns {Object<string, [number, number]>}
 */
export function layoutToSave(cells, saved, limit = 100) {
    const hidden = Object.entries(saved ?? {}).filter(([id, cell]) => !cells.has(id) && !id.startsWith('lnk-') && isCell(cell));
    return Object.fromEntries([...cells, ...hidden].slice(0, limit));
}
