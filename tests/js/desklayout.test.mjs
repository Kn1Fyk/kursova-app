// Тести розташування значків робочого столу (запуск: npm run test:js): збережені позиції,
// перетягування одного й кількох значків, зайняті клітинки, зміна розміру екрана, клавіатура.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gridSize, arrange, nearestFree, cellAt, moveIcons, sequentialLayout, neighbour, layoutToSave } from '../../resources/js/os/lib/desklayout.js';

const grid = { cols: 5, rows: 4, pitchX: 104, pitchY: 92 };
const ids = ['pc', 'docs', 'shared', 'notepad', 'trash'];
const plain = (cells) => Object.fromEntries(cells);

test('розмір сітки: n клітинок і n−1 проміжків', () => {
    // 3·86 + 2·6 = 270 — рівно три рядки; 4·98 + 3·6 = 410 — чотири стовпчики, 409 — уже три
    assert.deepEqual(gridSize({ width: 410, height: 270, track: [98, 86], gap: [6, 6] }), { cols: 4, rows: 3, pitchX: 104, pitchY: 92 });
    assert.equal(gridSize({ width: 409, height: 269, track: [98, 86], gap: [6, 6] }).cols, 3);
    assert.deepEqual(gridSize({ width: 10, height: 10, track: [98, 86], gap: [6, 6] }), { cols: 1, rows: 1, pitchX: 104, pitchY: 92 }, 'хоча б одна клітинка');
});

test('без збереженого розташування значки йдуть «стовпчиками»', () => {
    assert.deepEqual(plain(arrange(ids, null, grid)), {
        pc: [0, 0], docs: [0, 1], shared: [0, 2], notepad: [0, 3], trash: [1, 0],
    });
});

test('збережені позиції лишаються, решта — у перші вільні клітинки', () => {
    const cells = arrange(ids, { trash: [4, 3], pc: [0, 1], removed: [0, 0] }, grid);
    assert.deepEqual(plain(cells), { pc: [0, 1], docs: [0, 0], shared: [0, 2], notepad: [0, 3], trash: [4, 3] });
    assert.deepEqual([...cells.keys()], ids, 'порядок значків не змінюється');
});

test('позиція за межами меншого екрана — у найближчу вільну клітинку', () => {
    const cells = arrange(['pc', 'trash', 'docs'], { pc: [3, 3], trash: [9, 9], docs: [3, 2] }, grid);
    assert.deepEqual(plain(cells), { pc: [3, 3], trash: [4, 3], docs: [3, 2] });

    const small = arrange(['pc', 'trash'], { pc: [2, 1], trash: [7, 1] }, { ...grid, cols: 3 });
    assert.deepEqual(small.get('trash'), [1, 1], 'клітинка [2, 1] зайнята — найближча вільна (рівновіддалені — «стовпчиками»)');
});

test('зіпсоване збережене розташування ігнорується', () => {
    const cells = arrange(['pc', 'docs', 'trash'], { pc: [-1, 0], docs: [1.5, 0], trash: 'x', constructor: [3, 3] }, grid);
    assert.deepEqual(plain(cells), { pc: [0, 0], docs: [0, 1], trash: [0, 2] });
});

test('повна сітка: зайві значки — у наступний стовпчик', () => {
    const tiny = { cols: 1, rows: 2, pitchX: 104, pitchY: 92 };
    assert.deepEqual(plain(arrange(['a', 'b', 'c'], { c: [0, 0] }, tiny)), { a: [0, 1], b: [1, 0], c: [0, 0] });
    assert.deepEqual(nearestFree([0, 0], new Set(['0,0', '0,1']), tiny), [1, 0]);
});

test('точка відпускання → клітинка (до найближчої, у межах сітки)', () => {
    assert.deepEqual(cellAt(0, 0, grid), [0, 0]);
    assert.deepEqual(cellAt(51, 47, grid), [0, 1]);
    assert.deepEqual(cellAt(53, 45, grid), [1, 0]);
    assert.deepEqual(cellAt(-300, 5000, grid), [0, 3]);
});

test('перетягування одного значка на вільне й на зайняте місце', () => {
    const cells = arrange(ids, null, grid);
    assert.deepEqual(moveIcons(cells, ['notepad'], [3, -1], grid).get('notepad'), [3, 2]);

    // На місці «Документів» уже є значок — «Блокнот» стає поруч, «Документи» не рухаються
    const moved = moveIcons(cells, ['notepad'], [0, -2], grid);
    assert.deepEqual(moved.get('docs'), [0, 1]);
    assert.deepEqual(moved.get('notepad'), [1, 1]);
    assert.deepEqual(cells.get('notepad'), [0, 3], 'вихідна карта не змінюється');
});

test('кілька значків зберігають взаємне розташування; біля краю — не виходять за сітку', () => {
    const cells = arrange(ids, null, grid);
    const moved = moveIcons(cells, ['pc', 'docs'], [2, 1], grid);
    assert.deepEqual([moved.get('pc'), moved.get('docs')], [[2, 1], [2, 2]]);

    const edge = moveIcons(cells, ['pc', 'docs'], [9, 2], grid);
    assert.deepEqual(edge.get('pc'), [4, 2]);
    assert.deepEqual(edge.get('docs'), [4, 3]);
    // Обидва впираються в нижній правий кут: той, за який тягнули, — точно туди, другий — поруч
    const atBottom = moveIcons(cells, ['shared', 'notepad'], [4, 1], grid);
    assert.deepEqual(atBottom.get('shared'), [4, 3]);
    assert.deepEqual(atBottom.get('notepad'), [3, 3]);

    // Можна стати на клітинку, яку звільнив інший перетягнутий значок
    assert.deepEqual(moveIcons(cells, ['pc', 'docs'], [0, 1], grid).get('pc'), [0, 1]);
});

test('упорядкування та стрілки клавіатури', () => {
    assert.deepEqual(plain(sequentialLayout(['b', 'a', 'c'], { rows: 2 })), { b: [0, 0], a: [0, 1], c: [1, 0] });

    const cells = new Map([['pc', [0, 0]], ['docs', [0, 1]], ['trash', [3, 0]], ['far', [1, 3]]]);
    assert.equal(neighbour(cells, 'pc', [0, 1]), 'docs');
    assert.equal(neighbour(cells, 'pc', [1, 0]), 'trash', 'спершу той самий рядок, хоч і далі');
    assert.equal(neighbour(cells, 'docs', [0, 1]), 'far', 'у стовпчику нижче нікого — найближчий нижче поруч');
    assert.equal(neighbour(cells, 'pc', [-1, 0]), null);
});

test('збереження: поточні значки + сховані, без видалених ярликів', () => {
    const cells = new Map([['pc', [1, 0]], ['lnk-7', [0, 0]]]);
    assert.deepEqual(layoutToSave(cells, { pc: [5, 5], oslab: [2, 2], 'lnk-3': [3, 3], eventlog: 'x' }), {
        pc: [1, 0], 'lnk-7': [0, 0], oslab: [2, 2],
    });
    assert.equal(Object.keys(layoutToSave(new Map(Array.from({ length: 120 }, (_, i) => [`lnk-${i}`, [0, i]])), null)).length, 100);
});
