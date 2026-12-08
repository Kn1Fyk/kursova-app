// Растрові операції для Vikno Paint, що працюють із масивом RGBA (ImageData.data) — без DOM, тому їх легко тестувати.

/** Заливка замкненої області кольором [r, g, b, a] (рядковий алгоритм зі стеком). Повертає кількість змінених пікселів. */
export function floodFill(data, width, height, x, y, color) {
    if (x < 0 || y < 0 || x >= width || y >= height) return 0;
    const start = (y * width + x) * 4;
    const target = [data[start], data[start + 1], data[start + 2], data[start + 3]];
    if (target.every((v, i) => v === color[i])) return 0;
    const matches = (i) => data[i] === target[0] && data[i + 1] === target[1] && data[i + 2] === target[2] && data[i + 3] === target[3];
    const paint = (i) => { data[i] = color[0]; data[i + 1] = color[1]; data[i + 2] = color[2]; data[i + 3] = color[3]; };

    let filled = 0;
    const stack = [[x, y]];
    while (stack.length) {
        const [px, py] = stack.pop();
        let left = px;
        while (left > 0 && matches((py * width + left - 1) * 4)) left--;
        let up = false;
        let down = false;
        for (let cx = left; cx < width && matches((py * width + cx) * 4); cx++) {
            paint((py * width + cx) * 4);
            filled++;
            if (py > 0) {
                const above = matches(((py - 1) * width + cx) * 4);
                if (above && !up) stack.push([cx, py - 1]);
                up = above;
            }
            if (py < height - 1) {
                const below = matches(((py + 1) * width + cx) * 4);
                if (below && !down) stack.push([cx, py + 1]);
                down = below;
            }
        }
    }
    return filled;
}

/** Точки відрізка між двома пікселями (алгоритм Брезенгема) — олівець малює без розмиття й без пропусків. */
export function linePoints(x0, y0, x1, y1) {
    const points = [];
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0;
    let y = y0;
    for (;;) {
        points.push([x, y]);
        if (x === x1 && y === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x += sx; }
        if (e2 <= dx) { err += dx; y += sy; }
    }
    return points;
}

/** Формат файла .vpaint: JSON з розмірами й PNG у data URL (текст — бо диск C: зберігає вміст як рядок). */
export function encodePicture(width, height, dataUrl) {
    return JSON.stringify({ format: 'vpaint', version: 1, width, height, image: dataUrl });
}

export function decodePicture(text) {
    let data = null;
    try { data = JSON.parse(text); } catch { /* не JSON */ }
    const valid = data?.format === 'vpaint' && Number.isInteger(data.width) && Number.isInteger(data.height)
        && data.width > 0 && data.height > 0 && data.width <= 2000 && data.height <= 2000
        && /^data:image\/(png|webp);base64,[A-Za-z0-9+/=]+$/.test(data.image ?? '');
    if (!valid) throw new Error('Файл пошкоджено або це не малюнок Vikno Paint.');
    return data;
}

/** «#rrggbb» → [r, g, b, 255]. */
export function hexToRgba(hex) {
    const n = Number.parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
}

export const rgbaToHex = ([r, g, b]) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
