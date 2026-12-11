// Тести «Панелі керування» Vikno OS (запуск: npm run test:js): зміна розміру вікон за краї й кути,
// подвійне клацання з налаштовуваною швидкістю, колірні схеми й візерунки, дата і час.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resizeRect, moveRect, edgeCursor, cascadePosition, MIN_SIZE } from '../../resources/js/os/lib/geometry.js';
import { isDoubleClick, createClickTracker } from '../../resources/js/os/lib/input.js';
import { SCHEMES, schemeVars, mix, PATTERNS, patternSvg, patternUrl, patternInk, quantize, COLOR_TABLES } from '../../resources/js/os/lib/appearance.js';
import { zonedParts, formatClock, monthGrid, handAngles, utcOffset } from '../../resources/js/os/lib/clock.js';

const rect = { left: 100, top: 100, width: 400, height: 300 };
const bounds = { width: 1000, height: 700 };

test('зміна розміру: протилежний край не рухається', () => {
    assert.deepEqual(resizeRect(rect, 'e', 50, 999), { left: 100, top: 100, width: 450, height: 300 });
    assert.deepEqual(resizeRect(rect, 'w', -40, 0), { left: 60, top: 100, width: 440, height: 300 });
    assert.deepEqual(resizeRect(rect, 'n', 0, 30), { left: 100, top: 130, width: 400, height: 270 });
    assert.deepEqual(resizeRect(rect, 'sw', 20, 20), { left: 120, top: 100, width: 380, height: 320 });
    const ne = resizeRect(rect, 'ne', 10, -10);
    assert.deepEqual(ne, { left: 100, top: 90, width: 410, height: 310 });
    assert.equal(ne.top + ne.height, rect.top + rect.height, 'нижній край на місці');
});

test('зміна розміру: мінімум і межі робочого столу', () => {
    // Лівий край не «проштовхує» вікно праворуч: правий край лишається на 500
    const narrow = resizeRect(rect, 'w', 390, 0);
    assert.equal(narrow.width, MIN_SIZE.width);
    assert.equal(narrow.left + narrow.width, 500);
    const short = resizeRect(rect, 'n', 0, 500);
    assert.equal(short.height, MIN_SIZE.height);
    assert.equal(short.top + short.height, 400);
    // За межі шару вікон розтягнути не можна
    assert.equal(resizeRect(rect, 'se', 5000, 5000, { bounds }).width, 900);
    assert.equal(resizeRect(rect, 'se', 5000, 5000, { bounds }).height, 600);
    assert.equal(resizeRect(rect, 'nw', -5000, -5000, { bounds }).left, 0);
    assert.equal(resizeRect(rect, 'nw', -5000, -5000, { bounds }).top, 0);
    assert.equal(resizeRect(rect, 'nw', -5000, -5000, { bounds }).width, 500);
});

test('переміщення лишає заголовок досяжним', () => {
    assert.deepEqual(moveRect(rect, 10, 20, bounds), { ...rect, left: 110, top: 120 });
    assert.equal(moveRect(rect, -5000, 0, bounds).left, 60 - rect.width);
    assert.equal(moveRect(rect, 5000, 0, bounds).left, bounds.width - 60);
    assert.equal(moveRect(rect, 0, -5000, bounds).top, 0);
    assert.equal(moveRect(rect, 0, 5000, bounds).top, bounds.height - 28);
    assert.equal(edgeCursor('n'), 'ns-resize');
    assert.equal(edgeCursor('w'), 'ew-resize');
    assert.equal(edgeCursor('ne'), 'nesw-resize');
    assert.equal(edgeCursor('se'), 'nwse-resize');
});

test('нове вікно каскадом не заходить під панель задач', () => {
    assert.deepEqual(cascadePosition(0, 400, 300, bounds), { left: 48, top: 24 });
    assert.deepEqual(cascadePosition(2, 400, 300, bounds), { left: 104, top: 80 });
    assert.deepEqual(cascadePosition(8, 400, 300, bounds), cascadePosition(0, 400, 300, bounds), 'після 8 вікон каскад починається знову');
    // Робочий стіл ноутбука з масштабом 125 %: 560 пкс вікна на 7-му кроці каскаду виходили б за нижній край
    const laptop = { width: 1536, height: 660 };
    const placed = cascadePosition(7, 820, 560, laptop);
    assert.equal(placed.top + 560, laptop.height - 4, 'нижній край вікна в межах робочого столу');
    assert.equal(cascadePosition(7, 980, 300, { width: 1000, height: 700 }).left, 16, 'правий край теж у межах');
});

test('подвійне клацання: інтервал із налаштувань і зсув вказівника', () => {
    const first = { time: 1000, x: 10, y: 10 };
    assert.equal(isDoubleClick(null, first, 500), false);
    assert.equal(isDoubleClick(first, { time: 1400, x: 12, y: 9 }, 500), true);
    assert.equal(isDoubleClick(first, { time: 1400, x: 12, y: 9 }, 300), false, 'швидка миша — 300 мс');
    assert.equal(isDoubleClick(first, { time: 1100, x: 30, y: 10 }, 500), false, 'вказівник зсунувся');

    let limit = 500;
    const isDouble = createClickTracker(() => limit);
    assert.equal(isDouble({ time: 0, x: 0, y: 0 }), false);
    assert.equal(isDouble({ time: 200, x: 0, y: 0 }), true);
    assert.equal(isDouble({ time: 300, x: 0, y: 0 }), false, 'третє клацання починає нову серію');
    limit = 50;
    assert.equal(isDouble({ time: 400, x: 0, y: 0 }), false, 'новий інтервал діє одразу');
});

test('колірні схеми: об’ємні рамки рахуються з кольору поверхні', () => {
    assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
    const standard = schemeVars('standard');
    assert.equal(standard['--face'], '#c0c0c0');
    assert.equal(standard['--lo'], '#808080');
    assert.equal(standard['--lt'], '#e0e0e0');
    assert.equal(schemeVars('contrast')['--text'], '#ffffff');
    assert.deepEqual(schemeVars('nonexistent'), standard);
    for (const scheme of Object.values(SCHEMES)) {
        for (const color of [scheme.face, scheme.accent, scheme.desktop]) assert.match(color, /^#[0-9a-f]{6}$/);
    }
});

test('візерунки 8×8: біти → пікселі SVG', () => {
    for (const bits of Object.values(PATTERNS).filter(Boolean)) assert.equal(bits.length, 8);
    const svg = patternSvg(PATTERNS.checker);
    assert.equal((svg.match(/<rect /g) ?? []).length, 32, 'шахівниця — половина з 64 пікселів');
    assert.match(patternSvg([0x80, 0, 0, 0, 0, 0, 0, 0]), /<rect x="0" y="0"/);
    assert.equal(patternUrl('none'), 'none');
    assert.match(patternUrl('bricks'), /^url\("data:image\/svg\+xml,/);
    assert.equal(patternInk('#008080'), '#000000');
    assert.equal(patternInk('#000000'), '#808080', 'на чорному тлі візерунок сірий');
});

test('кольоровість: дискретна таблиця квантує канал', () => {
    assert.equal(quantize(0, COLOR_TABLES[16]), 0);
    assert.equal(quantize(0.5, COLOR_TABLES[16]), 0.5);
    assert.equal(quantize(1, COLOR_TABLES[16]), 1);
    const levels = new Set(Array.from({ length: 256 }, (_, i) => quantize(i / 255, COLOR_TABLES[256])));
    assert.equal(levels.size, 6);
});

test('дата і час: часові пояси, формат годинника, календар, стрілки', () => {
    const instant = new Date('2026-07-01T12:34:56Z');
    assert.deepEqual(zonedParts(instant, 'Europe/Kyiv'), { year: 2026, month: 7, day: 1, hour: 15, minute: 34, second: 56 });
    assert.equal(zonedParts(instant, 'America/New_York').hour, 8);
    assert.equal(zonedParts(instant, 'Bad/Zone').year, 2026, 'невідомий пояс не ламає годинник');
    assert.equal(utcOffset('Europe/Kyiv', instant), 'UTC+3');
    assert.equal(utcOffset('UTC', instant), 'UTC');
    assert.equal(utcOffset('America/Los_Angeles', instant), 'UTC−7');
    assert.match(formatClock(instant, { timeZone: 'UTC' }), /^12:34$/);
    assert.match(formatClock(instant, { timeZone: 'UTC', seconds: true }), /^12:34:56$/);

    const december = monthGrid(2026, 12); // 1 грудня 2026 — вівторок
    assert.deepEqual(december[0], [null, 1, 2, 3, 4, 5, 6]);
    assert.equal(december.flat().filter(Boolean).length, 31);
    assert.equal(monthGrid(2028, 2).flat().filter(Boolean).length, 29, 'високосний рік');

    assert.deepEqual(handAngles({ hour: 15, minute: 30, second: 0 }), { hour: 105, minute: 180, second: 0 });
});
