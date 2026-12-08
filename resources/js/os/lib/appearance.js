// Оформлення в дусі «Властивостей екрана» Windows 95: колірні схеми теми «Ретро 95» і візерунки 8×8
// поверх робочого столу. Чисті функції без DOM — тестуються в node.

/** Колірні схеми: колір поверхонь, тексту, заголовка активного вікна й робочого столу. */
export const SCHEMES = {
    standard: { face: '#c0c0c0', text: '#000000', accent: '#000080', desktop: '#008080' },
    brick: { face: '#c2bfa5', text: '#000000', accent: '#800000', desktop: '#400000' },
    desert: { face: '#d5ccbb', text: '#000000', accent: '#008080', desktop: '#a28d68' },
    eggplant: { face: '#90b0a8', text: '#000000', accent: '#400040', desktop: '#588078' },
    contrast: { face: '#000000', text: '#ffffff', accent: '#800080', desktop: '#000000', contrast: true },
    lilac: { face: '#aea8d9', text: '#000000', accent: '#5a4eb1', desktop: '#4f4380' },
    rainy: { face: '#8099b3', text: '#000000', accent: '#4f657d', desktop: '#000000' },
    rose: { face: '#cfafb7', text: '#000000', accent: '#9f6070', desktop: '#7c4a57' },
    slate: { face: '#a7b7c7', text: '#000000', accent: '#2f4f6f', desktop: '#365d82' },
    spruce: { face: '#a2c8a9', text: '#000000', accent: '#4a6b55', desktop: '#3b5b48' },
    storm: { face: '#c0c0c0', text: '#000000', accent: '#800080', desktop: '#000000' },
    wheat: { face: '#d8d0a8', text: '#000000', accent: '#808000', desktop: '#808040' },
};

const toRgb = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
const toHex = (rgb) => '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

/** Змішування двох кольорів: amount = 0 → a, 1 → b. */
export const mix = (a, b, amount) => toHex(toRgb(a).map((v, i) => v + (toRgb(b)[i] - v) * amount));

/** Відносна яскравість (0 — чорний, 1 — білий) за формулою WCAG. */
export function luminance(hex) {
    const [r, g, b] = toRgb(hex).map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Колір пікселів візерунка: чорний, а на темному тлі — сірий, щоб візерунок було видно. */
export const patternInk = (desktop) => (luminance(desktop) < 0.05 ? '#808080' : '#000000');

/** 16 кольорів стандартної VGA-палітри — вибір кольору робочого столу. */
export const VGA_COLORS = [
    '#000000', '#800000', '#008000', '#808000', '#000080', '#800080', '#008080', '#c0c0c0',
    '#808080', '#ff0000', '#00ff00', '#ffff00', '#0000ff', '#ff00ff', '#00ffff', '#ffffff',
];

/**
 * CSS-змінні схеми: об’ємні рамки рахуються з кольору поверхні, як у класичному інтерфейсі
 * (світлий край — білий, внутрішній світлий — половина до білого, тінь — третина до чорного).
 */
export function schemeVars(id) {
    const s = SCHEMES[id] ?? SCHEMES.standard;
    if (s.contrast) {
        return { '--face': s.face, '--text': s.text, '--muted': '#c0c0c0', '--field': '#000000', '--hi': '#ffffff', '--lt': '#000000', '--lo': '#ffffff', '--dk': '#ffffff', '--select-text': '#ffffff' };
    }
    return {
        '--face': s.face, '--text': s.text, '--muted': mix(s.face, '#000000', 0.65), '--field': '#ffffff',
        '--hi': '#ffffff', '--lt': mix(s.face, '#ffffff', 0.5), '--lo': mix(s.face, '#000000', 1 / 3), '--dk': '#0a0a0a', '--select-text': '#ffffff',
    };
}

/** Візерунки: 8 рядків по 8 біт (старший біт — лівий піксель), чорні пікселі поверх кольору робочого столу. */
export const PATTERNS = {
    none: null,
    checker: [0xaa, 0x55, 0xaa, 0x55, 0xaa, 0x55, 0xaa, 0x55],
    bricks: [0xff, 0x80, 0x80, 0x80, 0xff, 0x08, 0x08, 0x08],
    diagonal: [0x80, 0x40, 0x20, 0x10, 0x08, 0x04, 0x02, 0x01],
    grid: [0xff, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80],
    dots: [0x00, 0x22, 0x00, 0x00, 0x00, 0x88, 0x00, 0x00],
    weave: [0xf0, 0x11, 0x11, 0x1f, 0x0f, 0x88, 0x88, 0xf8],
    waves: [0x00, 0x18, 0x24, 0xc3, 0x00, 0x18, 0x24, 0xc3],
    zigzag: [0x18, 0x24, 0x42, 0x81, 0x00, 0x00, 0x00, 0x00],
    windows: [0xfe, 0x92, 0x92, 0xfe, 0x92, 0x92, 0xfe, 0x00],
};

/** Візерунок → SVG 8×8 (кожен піксель — квадрат 1×1). */
export function patternSvg(bits, color = '#000') {
    if (!bits) return null;
    const rects = [];
    bits.forEach((row, y) => {
        for (let x = 0; x < 8; x++) if (row & (0x80 >> x)) rects.push(`<rect x="${x}" y="${y}" width="1" height="1"/>`);
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8" shape-rendering="crispEdges" fill="${color}">${rects.join('')}</svg>`;
}

/** Значення CSS background-image для візерунка (none — без візерунка). */
export function patternUrl(id, color = '#000') {
    const svg = patternSvg(PATTERNS[id] ?? null, color);
    return svg ? `url("data:image/svg+xml,${encodeURIComponent(svg)}")` : 'none';
}

/** Таблиці квантування кольору для режимів «16» і «256 кольорів» (feComponentTransfer type="discrete"). */
export const COLOR_TABLES = {
    16: '0 0 0.5 0.75 1',
    256: '0 0.2 0.4 0.6 0.8 1',
};

/** Що поверне discrete-таблиця для значення каналу 0…1 — для тестів і підказки в налаштуваннях. */
export function quantize(value, table) {
    const steps = table.split(' ').map(Number);
    const index = Math.min(steps.length - 1, Math.floor(value * steps.length));
    return steps[index];
}
