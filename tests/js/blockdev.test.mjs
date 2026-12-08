// Тести «драйвера» блочного пристрою (запуск: npm run test:js). Диск і localStorage замінено фейками.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BlockDevice } from '../../resources/js/os/blockdev.js';

const fakeDisk = (files) => {
    const disk = {
        nodes: new Map([[1, { id: 1, parent: null, type: 'dir', size: 0 }]]),
        listeners: new Set(),
        subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
        change() { for (const fn of this.listeners) fn(); },
    };
    for (const f of files) disk.nodes.set(f.id, { parent: 1, type: 'file', ...f });
    return disk;
};

const fakeStorage = () => {
    const data = new Map();
    return {
        writes: 0,
        getItem: (key) => data.get(key) ?? null,
        setItem(key, value) { this.writes++; data.set(key, value); },
    };
};

test('перейменування чи зміна прав не чіпає карту кластерів, зміна розміру — так', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const disk = fakeDisk([{ id: 2, name: 'a.txt', size: 100 }, { id: 3, name: 'b.txt', size: 640 }]);
    const device = new BlockDevice({ disk, key: 'test', storage: fakeStorage() });
    let emitted = 0;
    device.subscribe(() => emitted++);

    disk.change();
    assert.equal(emitted, 1);
    const before = device.runs(3);

    disk.nodes.get(2).name = 'нове ім’я.txt';
    disk.nodes.get(3).mode = 0o600;
    disk.change();
    assert.equal(emitted, 1);

    disk.nodes.get(3).size = 6400;
    disk.change();
    assert.equal(emitted, 2);
    const clusters = (runs) => runs.reduce((sum, [start, end]) => sum + end - start + 1, 0);
    assert.ok(clusters(device.runs(3)) > clusters(before));
});

test('кілька змін поспіль — один запис у localStorage; save() пише негайно', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const storage = fakeStorage();
    const disk = fakeDisk([{ id: 2, size: 100 }]);
    const device = new BlockDevice({ disk, key: 'test', storage });

    for (let size = 200; size <= 1000; size += 200) {
        disk.nodes.get(2).size = size;
        disk.change();
    }
    assert.equal(storage.writes, 0);
    t.mock.timers.tick(5000);
    assert.equal(storage.writes, 1);

    device.save();
    assert.equal(storage.writes, 2);
    assert.ok(JSON.parse(storage.getItem('vikno.blocks.test')).cells.length > 0);
});
