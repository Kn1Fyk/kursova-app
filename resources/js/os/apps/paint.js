// Vikno Paint 1.0 — растровий редактор у стилі графічних програм середини 1990-х. Встановлюється майстром
// з дистрибутива (C:\Спільні\Дистрибутиви), без встановлення не запускається. Малюнки — файли .vpaint на диску C:.
import { h, dialog, errorBox, filePicker, contextMenu, alertBox, onDoubleClick } from '../ui.js';
import { floodFill, linePoints, hexToRgba, rgbaToHex, encodePicture, decodePicture } from '../lib/raster.js';

export const PALETTE = [
    '#000000', '#808080', '#800000', '#808000', '#008000', '#008080', '#000080', '#800080', '#808040', '#004040', '#0080ff', '#004080', '#8000ff', '#804000',
    '#ffffff', '#c0c0c0', '#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', '#ffff80', '#00ff80', '#80ffff', '#8080ff', '#ff0080', '#ff8040',
];
const WIDTH = 480;
const HEIGHT = 300;
const UNDO_LIMIT = 12;
const MAX_CONTENT = 190000; // сервер приймає до 200 000 символів вмісту файла

const glyph = (body) => `<svg viewBox="0 0 16 16" width="16" height="16" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
const TOOLS = {
    pencil: ['Олівець', glyph('<path d="M3 13l1-3 7-7 2 2-7 7z" fill="#ffd400" stroke="#000"/><path d="M3 13l1-3 2 2z" fill="#000"/>')],
    brush: ['Пензель', glyph('<path d="M10 2l4 4-5 3-2-2z" fill="#8b5a2b" stroke="#000"/><path d="M7 7l2 2-3 4c-1 1-4 1-4 1s0-3 1-4z" fill="#000080" stroke="#000"/>')],
    eraser: ['Гумка (фоновим кольором)', glyph('<path d="M2 11l6-6 5 5-4 4H5z" fill="#ff9ec4" stroke="#000"/><path d="M5 8l5 5" stroke="#000"/>')],
    fill: ['Заливка', glyph('<path d="M3 8l5-5 5 5-5 5z" fill="#c0c0c0" stroke="#000"/><path d="M13 9c1 2 2 3 1 4s-2 0-1-4z" fill="#000080"/>')],
    picker: ['Піпетка', glyph('<path d="M11 2l3 3-2 2-3-3z" fill="#000"/><path d="M9 5l2 2-6 6H3v-2z" fill="#fff" stroke="#000"/>')],
    line: ['Лінія (Shift — під кутом 45°)', glyph('<path d="M2 14L14 2" stroke="#000" stroke-width="2"/>')],
    rect: ['Прямокутник (Shift — квадрат)', glyph('<rect x="2" y="4" width="12" height="9" fill="none" stroke="#000" stroke-width="2"/>')],
    ellipse: ['Еліпс (Shift — коло)', glyph('<ellipse cx="8" cy="8.5" rx="6" ry="4.5" fill="none" stroke="#000" stroke-width="2"/>')],
};
const SHAPES = ['line', 'rect', 'ellipse'];
const SIZES = { brush: [1, 3, 5, 8], eraser: [4, 8, 12, 16], line: [1, 2, 3, 5] };
const FILL_MODES = [['outline', 'Контур'], ['both', 'Контур і заливка фоновим кольором'], ['fill', 'Лише заливка']];

/** Приклад малюнка, який майстер встановлення кладе в папку програми. */
export function samplePicture() {
    const c = document.createElement('canvas');
    c.width = WIDTH;
    c.height = HEIGHT;
    const g = c.getContext('2d');
    g.fillStyle = '#80ffff'; g.fillRect(0, 0, WIDTH, HEIGHT);
    g.fillStyle = '#008000'; g.fillRect(0, 214, WIDTH, HEIGHT - 214);
    g.fillStyle = '#ffff00'; g.beginPath(); g.arc(404, 62, 28, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#ff8040'; g.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        g.beginPath(); g.moveTo(404 + Math.cos(a) * 36, 62 + Math.sin(a) * 36); g.lineTo(404 + Math.cos(a) * 48, 62 + Math.sin(a) * 48); g.stroke();
    }
    g.fillStyle = '#ffff80'; g.fillRect(120, 140, 150, 92);
    g.fillStyle = '#800000'; g.beginPath(); g.moveTo(108, 142); g.lineTo(195, 84); g.lineTo(282, 142); g.closePath(); g.fill();
    g.fillStyle = '#804000'; g.fillRect(140, 180, 30, 52);
    g.fillStyle = '#0000ff'; g.fillRect(200, 160, 44, 34);
    g.fillStyle = '#ffffff'; g.fillRect(220, 160, 4, 34); g.fillRect(200, 175, 44, 4);
    g.fillStyle = '#804000'; g.fillRect(338, 160, 14, 60);
    g.fillStyle = '#004040'; g.beginPath(); g.arc(345, 146, 34, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#000080'; g.font = 'italic bold 22px Tahoma, Arial, sans-serif'; g.fillText('Привіт від Vikno Paint!', 16, 36);
    g.fillStyle = '#000000'; g.font = '12px Tahoma, Arial, sans-serif'; g.fillText('Приклад.vpaint — відкрийте, домалюйте й збережіть у «Документи»', 12, 288);
    return encodePicture(WIDTH, HEIGHT, c.toDataURL('image/png'));
}

export default {
    id: 'paint',
    title: 'Vikno Paint',
    icon: 'paint',
    package: 'paint',

    launch(ctx, proc, args = {}) {
        const { disk, wm, kernel } = ctx;
        let fileId = null;
        let dirty = false;
        let tool = 'pencil';
        let previousTool = 'pencil';
        const sizes = { brush: 3, eraser: 8, line: 1 };
        let fillMode = 'outline';
        const colors = ['#000000', '#ffffff']; // [основний — ліва кнопка миші, фоновий — права]
        const undo = [];
        let drag = null;
        let win = null;

        const canvas = h('canvas', { class: 'p95-canvas', width: WIDTH, height: HEIGHT, 'aria-label': 'Полотно' });
        const g2 = canvas.getContext('2d', { willReadFrequently: true });
        const blank = (w = canvas.width, hgt = canvas.height) => {
            canvas.width = w;
            canvas.height = hgt;
            g2.fillStyle = '#ffffff';
            g2.fillRect(0, 0, w, hgt);
        };
        blank();

        // ---------- інтерфейс ----------
        const menu = h('div', { class: 'm95-bar' });
        const toolbox = h('div', { class: 'p95-tools', role: 'toolbar', 'aria-label': 'Інструменти' });
        const options = h('div', { class: 'p95-options' });
        const scroll = h('div', { class: 'p95-scroll' }, canvas);
        const fgBox = h('span', { class: 'p95-fg', title: 'Основний колір (ліва кнопка миші)' });
        const bgBox = h('span', { class: 'p95-bg', title: 'Фоновий колір (права кнопка миші)' });
        const palette = h('div', { class: 'p95-palette', role: 'listbox', 'aria-label': 'Палітра' });
        const colorInput = h('input', { type: 'color', class: 'p95-color-input', tabindex: -1, 'aria-hidden': 'true' });
        const statusText = h('span', {}, 'Ліва кнопка — основний колір, права — фоновий. Подвійний клік на палітрі — змінити колір.');
        const statusPos = h('span', { class: 's95-cell' }, '');
        const body = h('div', { class: 'w95 p95', tabindex: 0 },
            menu,
            h('div', { class: 'p95-main' }, h('div', { class: 'p95-side' }, toolbox, options), scroll),
            h('div', { class: 'p95-bottom' }, h('div', { class: 'p95-current' }, bgBox, fgBox), palette, colorInput),
            h('div', { class: 's95-bar' }, statusText, statusPos));

        const name = () => (fileId ? disk.get(fileId)?.name ?? 'Без назви' : 'Без назви');
        const refreshTitle = () => {
            proc.dirty = dirty;
            win?.setTitle(`${dirty ? '*' : ''}${name()} — Vikno Paint`);
        };
        const touch = () => { dirty = true; refreshTitle(); };

        const renderColors = () => {
            fgBox.style.background = colors[0];
            bgBox.style.background = colors[1];
        };
        const setColor = (slot, hex) => { colors[slot] = hex; renderColors(); };

        PALETTE.forEach((hex, i) => {
            const sw = h('button', { type: 'button', class: 'p95-swatch', title: hex, 'aria-label': `Колір ${hex}`, style: `background:${hex}` });
            sw.addEventListener('click', () => setColor(0, PALETTE[i]));
            sw.addEventListener('contextmenu', (e) => { e.preventDefault(); setColor(1, PALETTE[i]); });
            onDoubleClick(sw, () => {
                colorInput.value = PALETTE[i];
                colorInput.onchange = () => { PALETTE[i] = colorInput.value; sw.style.background = colorInput.value; sw.title = colorInput.value; setColor(0, colorInput.value); };
                colorInput.click();
            });
            palette.append(sw);
        });

        const renderOptions = () => {
            options.replaceChildren();
            if (SIZES[tool]) {
                for (const s of SIZES[tool]) {
                    const b = h('button', { type: 'button', class: 'p95-opt' + (sizes[tool] === s ? ' active' : ''), title: `Товщина ${s} пкс`, 'aria-pressed': String(sizes[tool] === s) },
                        h('i', { style: `width:${Math.min(s, 14)}px;height:${Math.min(s, 14)}px` }));
                    b.addEventListener('click', () => { sizes[tool] = s; renderOptions(); });
                    options.append(b);
                }
            } else if (tool === 'rect' || tool === 'ellipse') {
                for (const [mode, label] of FILL_MODES) {
                    const b = h('button', { type: 'button', class: `p95-opt p95-fill-${mode}` + (fillMode === mode ? ' active' : ''), title: label, 'aria-pressed': String(fillMode === mode) }, h('i'));
                    b.addEventListener('click', () => { fillMode = mode; renderOptions(); });
                    options.append(b);
                }
            }
        };

        const selectTool = (id) => {
            if (id !== 'picker') previousTool = id;
            tool = id;
            toolbox.querySelectorAll('button').forEach((b) => {
                b.classList.toggle('active', b.dataset.tool === id);
                b.setAttribute('aria-pressed', String(b.dataset.tool === id));
            });
            canvas.dataset.tool = id;
            statusText.textContent = TOOLS[id][0];
            renderOptions();
        };
        for (const [id, [label, svg]] of Object.entries(TOOLS)) {
            const b = h('button', { type: 'button', class: 'p95-tool', title: label, 'aria-label': label, dataset: { tool: id }, html: svg });
            b.addEventListener('click', () => selectTool(id));
            toolbox.append(b);
        }

        // ---------- малювання ----------
        const pushUndo = () => {
            undo.push(g2.getImageData(0, 0, canvas.width, canvas.height));
            if (undo.length > UNDO_LIMIT) undo.shift();
        };
        const plot = (x, y, s, color) => {
            const o = Math.floor(s / 2);
            g2.fillStyle = color;
            g2.fillRect(x - o, y - o, s, s);
        };
        const strokeLine = ([x0, y0], [x1, y1], s, color) => { for (const [x, y] of linePoints(x0, y0, x1, y1)) plot(x, y, s, color); };
        const constrain = ([x0, y0], [x1, y1], shift) => {
            if (!shift) return [x1, y1];
            const dx = x1 - x0;
            const dy = y1 - y0;
            if (tool === 'line') {
                // Найближчий із напрямків 0°, 45°, 90°
                if (Math.abs(dx) > 2 * Math.abs(dy)) return [x1, y0];
                if (Math.abs(dy) > 2 * Math.abs(dx)) return [x0, y1];
            }
            const d = Math.max(Math.abs(dx), Math.abs(dy));
            return [x0 + Math.sign(dx || 1) * d, y0 + Math.sign(dy || 1) * d];
        };
        const drawShape = (a, b, color, other) => {
            if (tool === 'line') return strokeLine(a, b, sizes.line, color);
            const left = Math.min(a[0], b[0]);
            const top = Math.min(a[1], b[1]);
            const w = Math.abs(b[0] - a[0]) + 1;
            const hgt = Math.abs(b[1] - a[1]) + 1;
            const s = Math.max(1, Math.min(sizes.line, Math.floor(Math.min(w, hgt) / 2)));
            const fillColor = fillMode === 'fill' ? color : other;
            if (tool === 'rect') {
                if (fillMode !== 'outline') { g2.fillStyle = fillColor; g2.fillRect(left, top, w, hgt); }
                if (fillMode !== 'fill') {
                    g2.fillStyle = color;
                    g2.fillRect(left, top, w, s); g2.fillRect(left, top + hgt - s, w, s);
                    g2.fillRect(left, top, s, hgt); g2.fillRect(left + w - s, top, s, hgt);
                }
                return;
            }
            g2.beginPath();
            g2.ellipse(left + w / 2, top + hgt / 2, Math.max(0.5, (w - s) / 2), Math.max(0.5, (hgt - s) / 2), 0, 0, Math.PI * 2);
            if (fillMode !== 'outline') { g2.fillStyle = fillColor; g2.fill(); }
            if (fillMode !== 'fill') { g2.strokeStyle = color; g2.lineWidth = s; g2.stroke(); }
        };
        const freehand = (from, to) => {
            if (tool === 'pencil') strokeLine(from, to, 1, drag.color);
            if (tool === 'brush') strokeLine(from, to, sizes.brush, drag.color);
            if (tool === 'eraser') strokeLine(from, to, sizes.eraser, colors[1]);
        };

        const point = (e) => {
            const r = canvas.getBoundingClientRect();
            const x = Math.floor(((e.clientX - r.left) * canvas.width) / r.width);
            const y = Math.floor(((e.clientY - r.top) * canvas.height) / r.height);
            return [Math.max(0, Math.min(canvas.width - 1, x)), Math.max(0, Math.min(canvas.height - 1, y))];
        };

        kernel.listen(proc, canvas, 'contextmenu', (e) => e.preventDefault());
        kernel.listen(proc, canvas, 'pointerdown', (e) => {
            if (e.button !== 0 && e.button !== 2) return;
            e.preventDefault();
            body.focus({ preventScroll: true });
            const p = point(e);
            const slot = e.button === 2 ? 1 : 0;
            if (tool === 'picker') {
                setColor(slot, rgbaToHex(g2.getImageData(p[0], p[1], 1, 1).data));
                selectTool(previousTool);
                return;
            }
            pushUndo();
            if (tool === 'fill') {
                const img = g2.getImageData(0, 0, canvas.width, canvas.height);
                if (floodFill(img.data, canvas.width, canvas.height, p[0], p[1], hexToRgba(colors[slot]))) {
                    g2.putImageData(img, 0, 0);
                    touch();
                } else {
                    undo.pop();
                }
                return;
            }
            try { canvas.setPointerCapture(e.pointerId); } catch { /* вказівник уже неактивний */ }
            drag = { color: colors[slot], other: colors[1 - slot], start: p, last: p, snapshot: SHAPES.includes(tool) ? undo.at(-1) : null };
            if (!drag.snapshot) freehand(p, p);
        });
        kernel.listen(proc, canvas, 'pointermove', (e) => {
            const p = point(e);
            statusPos.textContent = `${p[0]}, ${p[1]}`;
            if (!drag) return;
            if (drag.snapshot) {
                g2.putImageData(drag.snapshot, 0, 0);
                drawShape(drag.start, constrain(drag.start, p, e.shiftKey), drag.color, drag.other);
            } else {
                freehand(drag.last, p);
            }
            drag.last = p;
        });
        const finish = () => {
            if (!drag) return;
            drag = null;
            touch();
        };
        kernel.listen(proc, canvas, 'pointerup', finish);
        kernel.listen(proc, canvas, 'pointercancel', finish);
        kernel.listen(proc, canvas, 'pointerleave', () => { statusPos.textContent = ''; });

        // ---------- файли ----------
        const serialize = () => {
            let url = canvas.toDataURL('image/png');
            // Фотореалістичний малюнок у PNG може не влізти в ліміт файла — тоді стискаємо з втратами (WebP)
            for (const quality of [0.92, 0.75, 0.5]) {
                if (url.length <= MAX_CONTENT) break;
                url = canvas.toDataURL('image/webp', quality);
            }
            return encodePicture(canvas.width, canvas.height, url);
        };

        const load = async (id) => {
            try {
                const picture = decodePicture(await disk.read(id));
                const img = new Image();
                await new Promise((resolve, reject) => {
                    img.onload = resolve;
                    img.onerror = () => reject(new Error('Не вдалося декодувати зображення.'));
                    img.src = picture.image;
                });
                blank(picture.width, picture.height);
                g2.drawImage(img, 0, 0);
                fileId = id;
                dirty = false;
                undo.length = 0;
                refreshTitle();
            } catch (e) {
                errorBox('Vikno Paint', e);
            }
        };

        const saveTo = async (asNew) => {
            try {
                const content = serialize();
                if (!asNew && fileId && disk.get(fileId)) {
                    await disk.write(fileId, content);
                } else {
                    const target = await filePicker(disk, { title: 'Зберегти як', mode: 'save', dir: fileId ? disk.get(fileId)?.parent : disk.docs, name: fileId ? name() : 'Без назви.vpaint' });
                    if (!target) return false;
                    const fileName = /\.vpaint$/i.test(target.name) ? target.name : `${target.name}.vpaint`;
                    const existing = disk.children(target.dir).find((n) => n.name.toLowerCase() === fileName.toLowerCase());
                    if (existing) {
                        const ok = await dialog({ parent: proc, title: 'Зберегти як', type: 'warning', message: `«${existing.name}» уже існує. Замінити?`,
                            buttons: [{ label: 'Так', value: true, primary: true }, { label: 'Ні', value: false }] });
                        if (!ok) return false;
                        await disk.write(existing.id, content);
                        fileId = existing.id;
                    } else {
                        fileId = (await disk.create(target.dir, fileName, 'file', content)).id;
                    }
                }
                dirty = false;
                refreshTitle();
                return true;
            } catch (e) {
                errorBox('Vikno Paint', e);
                return false;
            }
        };

        const confirmDiscard = async () => {
            if (!dirty) return true;
            const answer = await dialog({
                parent: proc, title: 'Vikno Paint', type: 'warning', message: `Зберегти зміни в «${name()}»?`,
                buttons: [{ label: 'Так', value: 'save', primary: true }, { label: 'Ні', value: 'discard' }, { label: 'Скасувати', value: null }],
            });
            if (answer === 'save') return saveTo(false);
            return answer === 'discard';
        };

        const transform = (fn) => {
            pushUndo();
            const src = g2.getImageData(0, 0, canvas.width, canvas.height);
            const out = g2.createImageData(src.width, src.height);
            fn(src, out);
            g2.putImageData(out, 0, 0);
            touch();
        };
        const actions = {
            new: async () => {
                if (!(await confirmDiscard())) return;
                blank(WIDTH, HEIGHT);
                fileId = null;
                dirty = false;
                undo.length = 0;
                refreshTitle();
            },
            open: async () => {
                if (!(await confirmDiscard())) return;
                const f = await filePicker(disk, { title: 'Відкрити малюнок', mode: 'open', dir: fileId ? disk.get(fileId)?.parent : disk.docs });
                if (f?.id) await load(f.id);
            },
            save: () => saveTo(false),
            saveAs: () => saveTo(true),
            undo: () => {
                const img = undo.pop();
                if (!img) return;
                if (img.width !== canvas.width || img.height !== canvas.height) blank(img.width, img.height);
                g2.putImageData(img, 0, 0);
                touch();
            },
            clear: () => { pushUndo(); g2.fillStyle = colors[1]; g2.fillRect(0, 0, canvas.width, canvas.height); touch(); },
            invert: () => transform((src, out) => {
                for (let i = 0; i < src.data.length; i += 4) {
                    out.data[i] = 255 - src.data[i]; out.data[i + 1] = 255 - src.data[i + 1]; out.data[i + 2] = 255 - src.data[i + 2]; out.data[i + 3] = 255;
                }
            }),
            flip: () => transform((src, out) => {
                const w = src.width;
                for (let y = 0; y < src.height; y++) {
                    for (let x = 0; x < w; x++) {
                        const from = (y * w + x) * 4;
                        out.data.set(src.data.subarray(from, from + 4), (y * w + (w - 1 - x)) * 4);
                    }
                }
            }),
            about: () => alertBox('Про Vikno Paint', 'Vikno Paint 1.0\n© Vikno Labs, 1995 (навчальна реконструкція)\n\nЛіва кнопка миші малює основним кольором, права — фоновим.\nФормат .vpaint: PNG у JSON, бо диск C: зберігає вміст як текст.', 'info', proc),
            close: () => win.close(),
        };
        const menus = {
            'Файл': [
                { label: 'Новий (Ctrl+N)', action: actions.new }, { label: 'Відкрити… (Ctrl+O)', action: actions.open },
                { label: 'Зберегти (Ctrl+S)', action: actions.save }, { label: 'Зберегти як…', action: actions.saveAs }, '-',
                { label: 'Вийти', action: actions.close },
            ],
            'Правка': [{ label: 'Скасувати (Ctrl+Z)', action: actions.undo }, '-', { label: 'Очистити малюнок', action: actions.clear }],
            'Малюнок': [{ label: 'Віддзеркалити по горизонталі', action: actions.flip }, { label: 'Інвертувати кольори', action: actions.invert }],
            'Довідка': [{ label: 'Про Vikno Paint', action: actions.about }],
        };
        for (const [label, items] of Object.entries(menus)) {
            const btn = h('button', { type: 'button' }, label);
            btn.addEventListener('click', () => {
                const r = btn.getBoundingClientRect();
                contextMenu(r.left, r.bottom, items.map((item) => (item === '-' ? item : { ...item, action: kernel.track(proc, item.action) })));
            });
            menu.append(btn);
        }
        kernel.listen(proc, body, 'keydown', (e) => {
            if (!(e.ctrlKey || e.metaKey)) return;
            const key = e.key.toLowerCase();
            const map = { z: actions.undo, s: actions.save, n: actions.new, o: actions.open };
            if (map[key]) { e.preventDefault(); map[key](); }
        });

        win = wm.open({
            proc, title: 'Без назви — Vikno Paint', icon: 'paint', width: 660, height: 480, content: body,
            memory: () => (undo.length + 1) * canvas.width * canvas.height * 4,
            onClose: confirmDiscard,
        });
        renderColors();
        selectTool('pencil');
        if (args.file) load(args.file); else refreshTitle();
        setTimeout(() => body.focus({ preventScroll: true }), 30);
        return win;
    },
};
