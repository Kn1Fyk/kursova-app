// Тести інсталятора сторонніх веб-програм (запуск: npm run test:js): ZIP без бібліотек, відбір файлів,
// пошук маніфесту й стартової сторінки, кодування, передача частинами, ярлики веб-програм.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { deflateRawSync } from 'node:zlib';
import { unzip, buildPackage, planChunks, slugify, decodeText, toBase64, PackageError } from '../../resources/js/os/lib/webpackage.js';
import { parseLauncher, parseManifest } from '../../resources/js/os/lib/packages.js';

const enc = (text) => new TextEncoder().encode(text);
const file = (path, text) => ({ path, bytes: enc(text) });

/** Мінімальний ZIP-архів: записи «без стиснення» (0) і Deflate (8), імена UTF-8 або CP866. */
function makeZip(entries) {
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const { name, data, method = 8, utf8 = true, nameBytes } of entries) {
        const raw = nameBytes ?? enc(name);
        const body = method === 8 ? new Uint8Array(deflateRawSync(data)) : data;
        const local = new Uint8Array(30 + raw.length + body.length);
        const lv = new DataView(local.buffer);
        lv.setUint32(0, 0x04034b50, true);
        lv.setUint16(6, utf8 ? 0x800 : 0, true);
        lv.setUint16(8, method, true);
        lv.setUint32(18, body.length, true);
        lv.setUint32(22, data.length, true);
        lv.setUint16(26, raw.length, true);
        local.set(raw, 30);
        local.set(body, 30 + raw.length);
        const central = new Uint8Array(46 + raw.length);
        const cv = new DataView(central.buffer);
        cv.setUint32(0, 0x02014b50, true);
        cv.setUint16(8, utf8 ? 0x800 : 0, true);
        cv.setUint16(10, method, true);
        cv.setUint32(20, body.length, true);
        cv.setUint32(24, data.length, true);
        cv.setUint16(28, raw.length, true);
        cv.setUint32(42, offset, true);
        central.set(raw, 46);
        locals.push(local);
        centrals.push(central);
        offset += local.length;
    }
    const size = centrals.reduce((s, c) => s + c.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, size, true);
    ev.setUint32(16, offset, true);
    const out = new Uint8Array(offset + size + 22);
    let at = 0;
    for (const part of [...locals, ...centrals, end]) { out.set(part, at); at += part.length; }
    return out.buffer;
}

test('ZIP: Deflate і «без стиснення», імена UTF-8 і CP866, записи папок пропускаються', async () => {
    const cp866 = new Uint8Array([0x8f, 0xe0, 0xa8, 0xaa, 0xab, 0xa0, 0xa4, 0x2e, 0x6a, 0x73]); // «Приклад.js» у CP866
    const files = await unzip(makeZip([
        { name: 'app/', data: new Uint8Array(0), method: 0 },
        { name: 'app/index.html', data: enc('<title>Т</title>'.repeat(50)) },
        { name: 'app/дані.json', data: enc('{"a":1}'), method: 0 },
        { name: '', nameBytes: cp866, utf8: false, data: enc('let x;') },
    ]));
    assert.deepEqual(files.map((f) => f.path), ['app/index.html', 'app/дані.json', 'Приклад.js']);
    assert.equal(new TextDecoder().decode(files[0].bytes), '<title>Т</title>'.repeat(50));
    await assert.rejects(unzip(new ArrayBuffer(10)), PackageError);
});

test('пакет-приклад «Список задач»: vikno.json, спільна коренева папка, значок, дозволи', async () => {
    const zip = await readFile(new URL('../../public/samples/apps/zadachi.zip', import.meta.url));
    const pkg = buildPackage(await unzip(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength)), { source: 'zadachi.zip' });
    assert.equal(pkg.app.id, 'teacher.todo');
    assert.equal(pkg.app.name, 'Список задач');
    assert.equal(pkg.app.entry, 'index.html', 'коренева папка zadachi/ прибрана');
    assert.equal(pkg.app.icon, 'icon.svg');
    assert.deepEqual(pkg.app.permissions, ['files']);
    assert.equal(pkg.manifest, true);
    assert.ok(pkg.files.some((f) => f.path === 'js/storage.js'));
});

test('без vikno.json: назва з <title>, значок з <link rel=icon>, службові й непідтримувані файли пропущено', () => {
    const pkg = buildPackage([
        file('Гра/index.html', '<html><head><title> Морський  бій </title><link rel="icon" href="img/logo.png"></head></html>'),
        file('Гра/img/logo.png', 'PNG'),
        file('Гра/server.php', '<?php'),
        file('Гра/.git/config', '[core]'),
        file('__MACOSX/Гра/._index.html', ''),
    ], { source: 'game.zip' });
    assert.equal(pkg.app.name, 'Морський бій');
    assert.equal(pkg.app.id, 'morskyi-bii');
    assert.equal(pkg.app.icon, 'img/logo.png');
    assert.deepEqual(pkg.files.map((f) => f.path), ['index.html', 'img/logo.png']);
    assert.deepEqual(pkg.skipped.map((s) => s.reason), ['службовий або прихований файл', 'непідтримуваний тип файла']);
    assert.equal(pkg.files[1].binary, true);
});

test('стартова сторінка: entry з vikno.json, інакше index.html, інакше єдина HTML-сторінка; без HTML — помилка', () => {
    assert.equal(buildPackage([file('vikno.json', '{"entry":"./app/main.html"}'), file('app/main.html', 'x'), file('index.html', 'y')]).app.entry, 'app/main.html');
    assert.equal(buildPackage([file('kredyt.html', '<title>Кредит</title>')], { source: 'kredyt.html' }).app.entry, 'kredyt.html');
    assert.equal(buildPackage([file('b.html', ''), file('a/b/c.html', '')]).app.entry, 'b.html');
    assert.throws(() => buildPackage([file('app.js', '1')]), /немає HTML-сторінки/);
    assert.throws(() => buildPackage([file('vikno.json', '{oops'), file('index.html', '')]), /vikno.json містить помилку/);
});

test('кодування: UTF-8 як є, файли Windows-1251 перекодовуються з попередженням', () => {
    assert.deepEqual(decodeText(enc('\uFEFFПривіт')), { text: 'Привіт', converted: false });
    const cp1251 = new Uint8Array([0xcf, 0xf0, 0xe8, 0xe2, 0xb3, 0xf2]); // «Привіт»
    const pkg = buildPackage([{ path: 'index.html', bytes: cp1251 }]);
    assert.equal(pkg.files[0].text, 'Привіт');
    assert.equal(pkg.files[0].size, enc('Привіт').length);
    assert.match(pkg.warnings[0], /Windows-1251/);
});

test('ідентифікатор: транслітерація назви, зарезервовані id вбудованих програм обходяться', () => {
    assert.equal(slugify('Список задач'), 'spysok-zadach');
    assert.equal(slugify('Їжак & Ґава 2'), 'izhak-gava-2');
    assert.match(slugify('!!!'), /^app-[a-z0-9]+$/);
    assert.equal(buildPackage([file('vikno.json', '{"id":"paint"}'), file('index.html', '')]).app.id, 'app.paint');
});

test('передача частинами: запити не перевищують бюджет, файли збираються назад без втрат (і без розрізаних емодзі)', () => {
    const big = '😀ab'.repeat(6000);
    const bytes = new Uint8Array(5000).map((_, i) => i % 251);
    const files = [{ path: 'a.txt', text: 'малий', binary: false }, { path: 'b.js', text: big, binary: false }, { path: 'c.png', bytes, binary: true }];
    const requests = planChunks(files, 9000);
    assert.ok(requests.length > 3);
    const joined = ['', '', ''];
    for (const r of requests) {
        assert.ok(r.bytes <= 9000 || r.parts.length === 1, 'запит у межах бюджету');
        for (const p of r.parts) {
            const code = p.data.charCodeAt(p.data.length - 1);
            assert.ok(!(code >= 0xd800 && code <= 0xdbff), 'частина не закінчується половиною сурогатної пари');
            joined[p.index] += p.data;
        }
    }
    assert.equal(joined[0], 'малий');
    assert.equal(joined[1], big);
    assert.equal(joined[2], toBase64(bytes));
    assert.deepEqual(requests.flatMap((r) => r.files).sort(), [0, 1, 2]);
});

test('ярлик і маніфест веб-програми розпізнаються реєстром програм', () => {
    assert.deepEqual(parseLauncher('{"target":"web:teacher.todo","path":"C:\\\\Програми\\\\X\\\\index.html"}'), { id: 'web:teacher.todo', setup: false, web: 'teacher.todo' });
    assert.equal(parseLauncher('{"target":"web:"}'), null);
    assert.equal(parseManifest('{"type":"web","package":"teacher.todo","entry":"index.html"}').package, 'teacher.todo');
    assert.equal(parseManifest('{"type":"web"}'), null);
});

/** Мінімальний заголовок PE: «MZ», e_lfanew, «PE\0\0», машина, прапорці, Magic і Subsystem опційного заголовка. */
function makePe({ machine = 0x8664, plus = true, subsystem = 2, dll = false, dotnet = false, marker = '' } = {}) {
    const b = new Uint8Array(1024);
    const v = new DataView(b.buffer);
    b[0] = 0x4d; b[1] = 0x5a;
    v.setUint32(0x3c, 0x80, true);
    v.setUint32(0x80, 0x00004550, true);
    v.setUint16(0x84, machine, true);
    v.setUint16(0x80 + 22, dll ? 0x2000 : 0x0102, true);
    const opt = 0x80 + 24;
    v.setUint16(opt, plus ? 0x20b : 0x10b, true);
    v.setUint16(opt + 68, subsystem, true);
    if (dotnet) v.setUint32(opt + (plus ? 112 : 96) + 14 * 8, 0x2008, true);
    b.set(enc(marker), 0x300);
    return b;
}

test('виконувані файли інших ОС розпізнаються за заголовком і пояснюються замість «пакет порожній»', async () => {
    const { describeExecutable } = await import('../../resources/js/os/lib/webpackage.js');
    assert.deepEqual(describeExecutable(makePe(), 'app.exe'),
        { format: 'PE32+', os: 'Windows', arch: 'x64 (64-біт)', kind: 'віконна програма', dotnet: false, installer: null });
    const setup = describeExecutable(makePe({ machine: 0x14c, plus: false, subsystem: 3, dotnet: true, marker: 'Nullsoft Install System' }), 'setup.exe');
    assert.equal(setup.arch, 'x86 (32-біт)');
    assert.equal(setup.kind, 'консольна програма');
    assert.equal(setup.dotnet, true);
    assert.equal(setup.installer, 'NSIS');
    assert.equal(describeExecutable(makePe({ dll: true }), 'x.dll').kind, 'бібліотека DLL');
    assert.equal(describeExecutable(new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0x3e, 0]), 'app').os, 'Linux');
    assert.equal(describeExecutable(enc('<!doctype html>'), 'index.html'), null);

    assert.throws(() => buildPackage([{ path: 'Лаба.exe', bytes: makePe() }]),
        /«Лаба\.exe» — виконуваний файл для Windows \(PE32\+, x64 \(64-біт\), віконна програма\)\. Vikno OS його не запустить/);
    assert.throws(() => buildPackage([file('MyApp/resources/app.asar', 'asar'), { path: 'MyApp/MyApp.exe', bytes: makePe() }]), /програма Electron/);
    // .exe поруч зі справжньою веб-програмою просто пропускається
    const pkg = buildPackage([file('index.html', '<title>Т</title>'), { path: 'tools/helper.exe', bytes: makePe() }]);
    assert.deepEqual(pkg.files.map((f) => f.path), ['index.html']);
    assert.equal(pkg.skipped[0].reason, 'виконуваний файл Windows');
});
