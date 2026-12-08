// Тести встановлюваних програм Vikno OS (запуск: npm run test:js): план встановлення, маніфести, калькулятор, заливка.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PACKAGES, planInstall, fakeBinary, makeManifest, parseManifest, parseLauncher, packageByExe, SAMPLE_ESTIMATE } from '../../resources/js/os/lib/packages.js';
import { createCalc, press, shown, ERROR_DIV_ZERO } from '../../resources/js/os/lib/calc.js';
import { floodFill, linePoints, encodePicture, decodePicture } from '../../resources/js/os/lib/raster.js';

test('план встановлення: обов’язкові компоненти завжди, розмір і розкладка по дискетах', () => {
    const paint = PACKAGES.paint;
    const minimal = planInstall(paint, []);
    assert.deepEqual(minimal.components, ['core']);
    assert.deepEqual(minimal.files.map((f) => f.name), ['vpaint.exe', 'palette.dat', 'readme.txt']);
    assert.equal(minimal.shortcut, false);

    const full = planInstall(paint, ['help', 'samples', 'shortcut']);
    assert.equal(full.files.length, 5);
    assert.equal(full.shortcut, true);
    assert.equal(full.total, full.files.reduce((s, f) => s + f.size, 0));
    assert.ok(full.files.some((f) => f.kind === 'sample' && f.size === SAMPLE_ESTIMATE));
    assert.deepEqual([...new Set(full.files.map((f) => f.disk))], [1, 2, 3], 'файли йдуть з трьох дискет по черзі');
    assert.equal(full.disks, 3);
    assert.ok(full.files.every((f, i, all) => i === 0 || f.disk >= all[i - 1].disk));

    assert.equal(planInstall(PACKAGES.calc, ['help']).disks, 1);

    // Розкладка по дискетах не залежить від вибору: файл лежить на тій самій дискеті, і дискети не «перестрибуються»
    const noSample = planInstall(paint, ['help', 'shortcut']);
    for (const f of noSample.files) assert.equal(f.disk, full.files.find((x) => x.name === f.name).disk, f.name);
    assert.deepEqual([...new Set(noSample.files.map((f) => f.disk))], [1, 2]);
    assert.equal(noSample.disks, 2);
});

test('«двійковий» вміст має точний розмір і детермінований', () => {
    const a = fakeBinary(24576, 7);
    assert.equal(a.length, 24576);
    assert.ok(a.startsWith('MZ'));
    assert.equal(a, fakeBinary(24576, 7));
    assert.notEqual(a, fakeBinary(24576, 8));
    assert.equal(new TextEncoder().encode(a).length, 24576, 'лише ASCII — байтів стільки ж, скільки символів');
});

test('маніфест і файли-запускачі', () => {
    const plan = planInstall(PACKAGES.calc, ['shortcut']);
    const manifest = parseManifest(makeManifest(PACKAGES.calc, plan, { scope: 'user', folder: 'C:\\Користувачі\\Олена\\Програми\\Калькулятор' }));
    assert.equal(manifest.package, 'calc');
    assert.deepEqual(manifest.files, ['calc.exe', 'readme.txt']);
    assert.equal(parseManifest('{"package":"virus"}'), null);
    assert.equal(parseManifest('не json'), null);

    assert.deepEqual(parseLauncher('{"setup":"paint","title":"Vikno Paint"}'), { id: 'paint', setup: true });
    assert.deepEqual(parseLauncher('{"target":"calc"}'), { id: 'calc', setup: false });
    assert.equal(parseLauncher('MZ VIKNO-PE …'), null);
    assert.equal(packageByExe('VPAINT.EXE').id, 'paint');
});

const run = (keys) => keys.reduce((s, k) => press(s, k), createCalc());

test('калькулятор: дії зліва направо, повторне «=», відсотки, корінь, пам’ять', () => {
    assert.equal(shown(run(['2', '+', '3', '*', '4', '='])), '20');
    assert.equal(shown(run(['2', '+', '3', '=', '='])), '8');
    assert.equal(shown(run(['5', '+', '='])), '10');
    assert.equal(shown(run(['5', '0', '+', '1', '0', '%', '='])), '55');
    assert.equal(shown(run(['1', '6', 'sqrt'])), '4');
    assert.equal(shown(run(['4', 'inv'])), '0,25');
    assert.equal(shown(run(['0', '.', '1', '+', '0', '.', '2', '='])), '0,3', 'без похибки 0,30000000000000004');
    assert.equal(shown(run(['1', '2', '3', 'BS', 'neg'])), '-12');
    assert.equal(shown(run(['7', 'MS', 'C', '3', '+', 'MR', '='])), '10');
});

test('калькулятор: ділення на нуль і відновлення після помилки', () => {
    const s = run(['7', '/', '0', '=']);
    assert.equal(s.display, ERROR_DIV_ZERO);
    assert.equal(shown(press(press(s, '2'), '=')), '2', 'нова цифра після помилки починає обчислення заново');
});

test('заливка: зафарбовує лише замкнену область', () => {
    // 5×5: біла рамка з чорною стінкою посередині (стовпець 2)
    const w = 5;
    const h = 5;
    const data = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let y = 0; y < h; y++) data.set([0, 0, 0, 255], (y * w + 2) * 4);
    const red = [255, 0, 0, 255];
    assert.equal(floodFill(data, w, h, 0, 0, red), 10, 'ліва половина: 2 стовпці × 5 рядків');
    assert.deepEqual([...data.slice(0, 4)], red);
    assert.deepEqual([...data.slice((0 * w + 3) * 4, (0 * w + 3) * 4 + 4)], [255, 255, 255, 255], 'права половина не зачеплена');
    assert.equal(floodFill(data, w, h, 0, 0, red), 0, 'повторна заливка тим самим кольором нічого не змінює');
});

test('формат .vpaint: збереження й перевірка під час відкриття', () => {
    const text = encodePicture(480, 300, 'data:image/png;base64,iVBORw0KGgo=');
    assert.deepEqual(decodePicture(text), { format: 'vpaint', version: 1, width: 480, height: 300, image: 'data:image/png;base64,iVBORw0KGgo=' });
    assert.throws(() => decodePicture('Привіт'), /не малюнок/);
    assert.throws(() => decodePicture(encodePicture(480, 300, 'javascript:alert(1)')), /не малюнок/, 'у src картинки потрапляє лише data URL');
    assert.throws(() => decodePicture(encodePicture(99999, 300, 'data:image/png;base64,AA==')), /не малюнок/);
});

test('відрізок Брезенгема: суцільний, від початку до кінця', () => {
    assert.deepEqual(linePoints(0, 0, 3, 0), [[0, 0], [1, 0], [2, 0], [3, 0]]);
    assert.deepEqual(linePoints(2, 2, 0, 0), [[2, 2], [1, 1], [0, 0]]);
    const steep = linePoints(0, 0, 2, 7);
    assert.equal(steep.length, 8, 'по одній точці на кожен рядок');
    assert.ok(steep.every(([x, y], i) => i === 0 || (Math.abs(x - steep[i - 1][0]) <= 1 && y - steep[i - 1][1] === 1)));
});
