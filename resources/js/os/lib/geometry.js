// Геометрія вікон: зміна розміру за будь-яким краєм чи кутом (як у Windows 95) і переміщення
// з обмеженнями. Чисті функції — їх використовують миша, клавіатура (системне меню) і тести.

export const EDGES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];
export const MIN_SIZE = { width: 260, height: 120 };

/**
 * Новий прямокутник після перетягування краю edge на (dx, dy). Протилежний край не рухається;
 * вікно не стає меншим за мінімум і не виходить за межі шару (bounds), якщо їх задано.
 * @param {{left:number, top:number, width:number, height:number}} rect
 */
export function resizeRect(rect, edge, dx, dy, { min = MIN_SIZE, bounds = null } = {}) {
    let { left, top, width, height } = rect;
    const right = rect.left + rect.width;
    const bottom = rect.top + rect.height;

    if (edge.includes('e')) {
        width = rect.width + dx;
        if (bounds) width = Math.min(width, bounds.width - left);
        width = Math.max(min.width, width);
    }
    if (edge.includes('w')) {
        left = Math.min(rect.left + dx, right - min.width);
        if (bounds) left = Math.max(0, left);
        width = right - left;
    }
    if (edge.includes('s')) {
        height = rect.height + dy;
        if (bounds) height = Math.min(height, bounds.height - top);
        height = Math.max(min.height, height);
    }
    if (edge.includes('n')) {
        top = Math.max(0, Math.min(rect.top + dy, bottom - min.height));
        height = bottom - top;
    }
    return { left, top, width, height };
}

/** Переміщення: заголовок лишається досяжним (щонайменше 60 пкс вікна видно по горизонталі). */
export function moveRect(rect, dx, dy, bounds) {
    const left = Math.min(bounds.width - 60, Math.max(60 - rect.width, rect.left + dx));
    const top = Math.min(bounds.height - 28, Math.max(0, rect.top + dy));
    return { ...rect, left, top };
}

/**
 * Позиція нового вікна «каскадом» (крок 28 пкс, 8 позицій). Вікно не виходить за правий і нижній край
 * робочого столу: інакше на невисокому екрані (ноутбук із масштабом 125 %) його низ ховався під панеллю задач.
 * @param {{width:number, height:number}} bounds розмір робочого столу
 */
export function cascadePosition(index, width, height, bounds, offsetX = 0) {
    const step = (index % 8) * 28;
    return {
        left: Math.max(4, Math.min(48 + step + offsetX, bounds.width - width - 4)),
        top: Math.max(4, Math.min(24 + step, bounds.height - height - 4)),
    };
}

/** Курсор для краю: n/s — ns-resize, e/w — ew-resize, кути — діагональні. */
export function edgeCursor(edge) {
    if (edge === 'n' || edge === 's') return 'ns-resize';
    if (edge === 'e' || edge === 'w') return 'ew-resize';
    return edge === 'ne' || edge === 'sw' ? 'nesw-resize' : 'nwse-resize';
}
