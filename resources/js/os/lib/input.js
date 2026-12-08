// Введення: подвійне клацання з налаштовуваною швидкістю (Панель керування → Миша).
// Браузерна подія dblclick бере інтервал з ОС комп’ютера, тому Vikno OS рахує подвійне клацання сама.

/** Чи є друге клацання продовженням першого: вчасно і майже в тій самій точці. */
export function isDoubleClick(prev, next, limitMs, slop = 6) {
    if (!prev) return false;
    return next.time - prev.time <= limitMs && Math.abs(next.x - prev.x) <= slop && Math.abs(next.y - prev.y) <= slop;
}

/**
 * Лічильник клацань: повертає true на другому клацанні серії; третє клацання починає нову серію
 * (як у класичному інтерфейсі — потрійне клацання не відкриває об’єкт двічі).
 */
export function createClickTracker(limit) {
    let prev = null;
    return (click) => {
        const ms = typeof limit === 'function' ? limit() : limit;
        if (isDoubleClick(prev, click, ms)) {
            prev = null;
            return true;
        }
        prev = click;
        return false;
    };
}
