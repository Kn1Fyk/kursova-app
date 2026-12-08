// Тести клієнта диска C: (запуск: npm run test:js). Сервер замінено фейковим API зі знімками дерева.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VirtualDisk, TRASH, modeString, octal, formatBytes } from '../../resources/js/os/fs.js';

const node = (id, parent, name, type = 'dir', extra = {}) => ({
    id, parent, name, type, size: 0, mode: type === 'dir' ? 0o755 : 0o644, modified: 't0',
    trashed: false, trashTop: false, perms: { r: true, w: true, x: true }, ...extra,
});

const snapshot = (extra = []) => ({
    root: 1, home: 3, docs: 4, shared: 5, quota: { used: 100, limit: 2048 }, subject: { uid: 7 },
    nodes: [
        node(1, null, 'C:'), node(2, 1, 'Користувачі'), node(3, 2, 'Олена', 'dir', { mode: 0o700 }),
        node(4, 3, 'Документи'), node(5, 1, 'Спільні', 'dir', { mode: 0o1777 }),
        node(6, 4, 'план.txt', 'file', { size: 12 }), node(8, 2, 'Чужа', 'dir', { perms: { r: false, w: false, x: false } }),
        ...extra,
    ],
});

const fakeApi = (responses = {}) => {
    const calls = [];
    const fn = async (method, url, body) => {
        calls.push({ method, url, body });
        const reply = responses[`${method} ${url}`];
        if (reply instanceof Error) throw reply;
        return typeof reply === 'function' ? reply(body) : reply;
    };
    fn.calls = calls;
    return fn;
};

test('знімок дерева: шляхи, вміст папок і права на вхід', async () => {
    const disk = new VirtualDisk({ api: fakeApi({ 'GET /api/fs': snapshot() }) });
    await disk.load();
    assert.equal(disk.path(6), 'C:\\Користувачі\\Олена\\Документи\\план.txt');
    assert.equal(disk.path(1), 'C:\\');
    assert.deepEqual(disk.children(2).map((n) => n.name), ['Олена', 'Чужа']);
    assert.equal(disk.canEnter(3), true);
    assert.equal(disk.canEnter(8), false);
    assert.equal(disk.usage().files, 1);
});

test('resolve: абсолютні, відносні шляхи, ~ і ..', async () => {
    const disk = new VirtualDisk({ api: fakeApi({ 'GET /api/fs': snapshot() }) });
    await disk.load();
    assert.equal(disk.resolve('C:\\Користувачі\\олена\\документи\\ПЛАН.txt'), 6);
    assert.equal(disk.resolve('~\\Документи'), 4);
    assert.equal(disk.resolve('..\\..', 4), 2);
    assert.equal(disk.resolve('..', 1), 1);
    assert.equal(disk.resolve('немає', 4), null);
});

test('кошик: верхні об’єкти — у віртуальній папці, вкладені лишаються в своїй', async () => {
    const trashed = [
        node(20, 3, 'Старе', 'dir', { trashed: true, trashTop: true, trashedFrom: 'C:\\Користувачі\\Олена\\Документи' }),
        node(21, 20, 'a.txt', 'file', { trashed: true }),
    ];
    const disk = new VirtualDisk({ api: fakeApi({ 'GET /api/fs': snapshot(trashed) }) });
    await disk.load();
    assert.deepEqual(disk.children(TRASH).map((n) => n.id), [20]);
    assert.deepEqual(disk.children(3).map((n) => n.id), [4], 'видалене не показується в домашній папці');
    assert.deepEqual(disk.children(20).map((n) => n.id), [21]);
    assert.equal(disk.inTrash(21), true);
    assert.equal(disk.path(21), 'Кошик\\Старе\\a.txt');
});

test('зміни йдуть на сервер і застосовують новий знімок; вміст кешується за часом зміни', async () => {
    const created = node(30, 4, 'новий.txt', 'file', { size: 5, modified: 't1' });
    const api = fakeApi({
        'GET /api/fs': snapshot(),
        'POST /api/fs': { result: { id: 30 }, fs: snapshot([created]) },
        'GET /api/fs/6': { id: 6, content: 'з сервера' },
    });
    const disk = new VirtualDisk({ api });
    await disk.load();
    let notified = 0;
    disk.subscribe(() => notified++);

    const file = await disk.create(4, 'новий.txt', 'file', 'текст');
    assert.equal(file.id, 30);
    assert.equal(notified, 1);
    assert.equal(await disk.read(30), 'текст', 'щойно записаний вміст не перечитується');
    assert.equal(await disk.read(6), 'з сервера');
    await disk.read(6);
    assert.equal(api.calls.filter((c) => c.url === '/api/fs/6').length, 1);
    assert.deepEqual(api.calls[1], { method: 'POST', url: '/api/fs', body: { parent: 4, name: 'новий.txt', type: 'file', content: 'текст' } });
});

test('відмова сервера не змінює локальний знімок', async () => {
    const denied = Object.assign(new Error('Доступ заборонено'), { status: 403 });
    const disk = new VirtualDisk({ api: fakeApi({ 'GET /api/fs': snapshot(), 'DELETE /api/fs/6': denied }) });
    await disk.load();
    await assert.rejects(disk.remove(6), /Доступ заборонено/);
    assert.equal(disk.get(6).parent, 4);
});

test('рядок прав і формат розміру', () => {
    assert.equal(modeString(0o755, 'dir'), 'drwxr-xr-x');
    assert.equal(modeString(0o1777, 'dir'), 'drwxrwxrwt');
    assert.equal(modeString(0o1640, 'file'), '-rw-r----T');
    assert.equal(octal(0o1777), '1777');
    assert.equal(octal(0o44), '044');
    assert.equal(formatBytes(1536), '1,5 КБ');
});
