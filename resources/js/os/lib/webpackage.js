// Пакет сторонньої веб-програми для інсталятора Vikno OS: читання ZIP-архіву (без бібліотек — центральний
// каталог ZIP + DecompressionStream('deflate-raw')), окремої HTML-сторінки чи папки, відбір файлів,
// пошук маніфесту (vikno.json → manifest.json → package.json → <title>) і розбиття вмісту на частини
// для передачі на сервер. Сервер усе одно перевіряє пакет сам (App\Support\WebPackage).

export const TEXT_EXT = ['html', 'htm', 'css', 'js', 'mjs', 'cjs', 'json', 'map', 'webmanifest', 'txt', 'md', 'csv', 'xml', 'svg'];
export const BINARY_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico', 'woff', 'woff2', 'ttf', 'otf',
    'mp3', 'wav', 'ogg', 'oga', 'm4a', 'mp4', 'webm', 'wasm', 'pdf'];
export const PERMISSIONS = { files: 'Відкривати й зберігати файли на диску C: через діалоги «Відкрити» / «Зберегти»' };
const RESERVED = ['paint', 'calc'];
const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico'];
const MAX_RAW = 64 * 1024 * 1024; // захист від «zip-бомби»: розпакований архів не більший за 64 МБ
const FORBIDDEN = /[\\/:*?"<>|\x00-\x1F]/;
const JUNK = /(^|\/)(__MACOSX|node_modules|\.git|\.svn|\.idea|\.vscode)(\/|$)|(^|\/)(Thumbs\.db|desktop\.ini|\.DS_Store)$/i;

export class PackageError extends Error {
    constructor(message) {
        super(message);
        this.name = 'PackageError';
    }
}

export const extension = (path) => {
    const name = String(path).split('/').pop();
    return name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
};
export const isHtml = (path) => ['html', 'htm'].includes(extension(path));
export const isBinary = (path) => BINARY_EXT.includes(extension(path));
const isSupported = (path) => TEXT_EXT.includes(extension(path)) || BINARY_EXT.includes(extension(path));

// ---------------------------------------------------------------- ZIP

/**
 * Розпакування ZIP: центральний каталог у кінці архіву перелічує файли, методи стиснення 0 (без стиснення)
 * і 8 (Deflate). ZIP64, шифрування й інші методи не підтримуються — про це буде зрозуміла помилка.
 * @param {ArrayBuffer} buffer
 * @returns {Promise<{path: string, bytes: Uint8Array}[]>}
 */
export async function unzip(buffer) {
    const bytes = new Uint8Array(buffer);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
        if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new PackageError('Файл не є ZIP-архівом або архів пошкоджено.');
    const count = view.getUint16(eocd + 10, true);
    let ptr = view.getUint32(eocd + 16, true);
    if (count === 0xffff || ptr === 0xffffffff) throw new PackageError('Архіви ZIP64 (понад 4 ГБ або 65 535 файлів) не підтримуються.');

    const entries = [];
    let declared = 0;
    for (let n = 0; n < count; n++) {
        if (ptr + 46 > bytes.length || view.getUint32(ptr, true) !== 0x02014b50) throw new PackageError('Центральний каталог ZIP пошкоджено.');
        const flags = view.getUint16(ptr + 8, true);
        const method = view.getUint16(ptr + 10, true);
        const compressed = view.getUint32(ptr + 20, true);
        const size = view.getUint32(ptr + 24, true);
        const nameLength = view.getUint16(ptr + 28, true);
        const extraLength = view.getUint16(ptr + 30, true);
        const commentLength = view.getUint16(ptr + 32, true);
        const external = view.getUint32(ptr + 38, true);
        const local = view.getUint32(ptr + 42, true);
        const path = decodeName(bytes.subarray(ptr + 46, ptr + 46 + nameLength), flags & 0x800);
        ptr += 46 + nameLength + extraLength + commentLength;
        if (path.endsWith('/') || path.endsWith('\\')) continue; // запис папки
        if (((external >>> 16) & 0o170000) === 0o120000) continue; // символьне посилання — пропускаємо
        if (flags & 1) throw new PackageError(`Файл «${path}» в архіві зашифровано паролем. Створіть архів без пароля.`);
        if (method !== 0 && method !== 8) throw new PackageError(`Файл «${path}» стиснуто методом ${method}. Підтримуються лише «без стиснення» і Deflate (звичайний ZIP).`);
        declared += size;
        if (declared > MAX_RAW) throw new PackageError('Архів завеликий після розпакування (понад 64 МБ).');
        if (view.getUint32(local, true) !== 0x04034b50) throw new PackageError(`Локальний заголовок «${path}» пошкоджено.`);
        const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
        entries.push({ path: path.replace(/\\/g, '/'), method, size, data: bytes.subarray(start, start + compressed) });
    }

    const out = [];
    for (const e of entries) {
        const data = e.method === 0 ? e.data.slice() : await inflateRaw(e.data, e.path);
        if (data.length !== e.size) throw new PackageError(`Файл «${e.path}» в архіві пошкоджено (розмір не збігається).`);
        out.push({ path: e.path, bytes: data });
    }
    return out;
}

async function inflateRaw(data, path) {
    try {
        const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Uint8Array(await new Response(stream).arrayBuffer());
    } catch {
        throw new PackageError(`Не вдалося розпакувати «${path}»: архів пошкоджено.`);
    }
}

/** Імена в ZIP: UTF-8 (прапорець 11) або кодова сторінка DOS — для кирилиці у Windows це CP866. */
function decodeName(raw, utf8Flag) {
    if (utf8Flag || raw.every((b) => b < 0x80)) return new TextDecoder('utf-8').decode(raw);
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(raw);
    } catch {
        return new TextDecoder('ibm866').decode(raw);
    }
}

// ---------------------------------------------------------------- відбір файлів і маніфест

/**
 * Збирає пакет із сирих файлів: прибирає службові й непідтримувані файли, спільну кореневу папку,
 * знаходить маніфест і стартову сторінку, декодує тексти (UTF-8, інакше Windows-1251).
 * @param {{path: string, bytes: Uint8Array}[]} raw
 * @param {{source?: string}} options
 */
export function buildPackage(raw, { source = '' } = {}) {
    const skipped = [];
    const warnings = [];
    let entries = [];
    for (const e of raw) {
        const path = String(e.path).replace(/\\/g, '/').replace(/^\.?\/+/, '');
        if (!path || JUNK.test(path) || path.split('/').some((s) => s.startsWith('.'))) {
            if (path && !/__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini/i.test(path)) skipped.push({ path, reason: 'службовий або прихований файл' });
            continue;
        }
        entries.push({ path, bytes: e.bytes });
    }

    // Архів папки «my-app/…» — прибираємо спільну кореневу папку (можливо, кілька рівнів, наприклад my-app/dist/)
    for (;;) {
        const first = entries.map((e) => e.path.split('/'));
        if (!first.length || first.some((p) => p.length < 2)) break;
        const top = first[0][0];
        if (!first.every((p) => p[0] === top)) break;
        if (entries.some((e) => /^index\.html?$/i.test(e.path))) break;
        entries = entries.map((e) => ({ ...e, path: e.path.slice(top.length + 1) }));
    }

    const files = [];
    const foreign = []; // виконувані файли інших ОС (.exe, ELF, Mach-O) — пояснимо, чому вони не запустяться
    for (const e of entries) {
        const exe = describeExecutable(e.bytes, e.path);
        if (exe) { foreign.push({ path: e.path, exe }); skipped.push({ path: e.path, reason: `виконуваний файл ${exe.os}` }); continue; }
        if (!isSupported(e.path)) { skipped.push({ path: e.path, reason: 'непідтримуваний тип файла' }); continue; }
        const bad = e.path.split('/').find((s) => s.length > 64 || FORBIDDEN.test(s) || s.trim() !== s || s === '..');
        if (bad !== undefined) { skipped.push({ path: e.path, reason: 'неприпустиме ім’я' }); continue; }
        files.push({ path: e.path, bytes: e.bytes, binary: isBinary(e.path) });
    }
    const electron = entries.some((e) => /(^|\/)resources\/app\.asar$/i.test(e.path));
    const noWebApp = (reason) => {
        if (electron) {
            return new PackageError('Це програма Electron для Windows: її веб-частина запакована в resources\\app.asar, а запускає її .exe з вбудованим Chromium. '
                + 'Попросіть в автора вихідну папку програми (з index.html) — її можна встановити у Vikno OS.');
        }
        return foreign.length ? new PackageError(executableMessage(foreign[0].path, foreign[0].exe)) : new PackageError(reason);
    };
    if (!files.length) throw noWebApp('У пакеті немає жодного файла веб-програми (HTML, CSS, JavaScript, зображень…).');

    const byLower = new Map(files.map((f) => [f.path.toLowerCase(), f]));
    for (const f of files) {
        if (f.binary) continue;
        const { text, converted } = decodeText(f.bytes);
        f.text = text;
        if (converted) warnings.push(`«${f.path}» перекодовано з Windows-1251 в UTF-8.`);
    }

    const readJson = (name) => {
        const f = byLower.get(name);
        if (!f) return null;
        try {
            return JSON.parse(f.text);
        } catch (e) {
            if (name === 'vikno.json') throw new PackageError(`vikno.json містить помилку: ${e.message}`);
            warnings.push(`${name} не вдалося прочитати — його пропущено під час пошуку назви.`);
            return null;
        }
    };
    const vikno = readJson('vikno.json') ?? {};
    const pwa = readJson('manifest.json') ?? {};
    const npm = readJson('package.json') ?? {};

    const html = files.filter((f) => isHtml(f.path));
    if (!html.length) throw noWebApp('У пакеті немає HTML-сторінки. Веб-програма має містити index.html (або інший .html-файл).');
    const clean = (p) => String(p ?? '').replace(/[?#].*$/, '').replace(/^\.?\/+/, '');
    const pick = (p) => (p ? byLower.get(clean(p).toLowerCase())?.path ?? null : null);
    const entry = pick(vikno.entry) ?? pick(pwa.start_url) ?? pick('index.html') ?? pick('index.htm')
        ?? html.slice().sort((a, b) => a.path.split('/').length - b.path.split('/').length || a.path.localeCompare(b.path))[0].path;
    if (vikno.entry && pick(vikno.entry) === null) warnings.push(`Сторінку «${vikno.entry}» з vikno.json не знайдено — стартовою буде «${entry}».`);
    const entryText = byLower.get(entry.toLowerCase()).text;
    const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(entryText)?.[1] ?? '').replace(/\s+/g, ' ').trim();
    const linkIcon = /<link\b[^>]*rel=["'][^"']*icon[^"']*["'][^>]*>/i.exec(entryText)?.[0]?.match(/href=["']([^"']+)["']/i)?.[1];
    const relative = (p) => (p ? resolveRelative(entry, clean(p)) : null);

    const sourceName = String(source).replace(/\.(zip|html?)$/i, '').trim();
    const name = String(vikno.name ?? vikno.title ?? pwa.name ?? pwa.short_name ?? (title || null) ?? npm.productName ?? (npm.name || null) ?? sourceName ?? '')
        .replace(/[\\/:*?"<>|\x00-\x1F]/g, '').replace(/\s+/g, ' ').trim().slice(0, 48) || 'Програма';
    const iconPath = [pick(vikno.icon), pick(pwa.icons?.find?.((i) => IMAGE_EXT.includes(extension(i?.src ?? '')))?.src), pick(relative(linkIcon)),
        pick('icon.png'), pick('icon.svg'), pick('favicon.png'), pick('favicon.svg'), pick('favicon.ico')]
        .find((p) => p && IMAGE_EXT.includes(extension(p))) ?? null;
    const author = typeof npm.author === 'object' ? npm.author?.name : npm.author;
    const win = vikno.window ?? {};
    const permissions = Array.isArray(vikno.permissions) ? vikno.permissions.filter((p) => PERMISSIONS[p]) : [];
    let id = String(vikno.id ?? '').toLowerCase().trim();
    if (!/^[a-z0-9](?:[a-z0-9._-]{0,46}[a-z0-9])?$/.test(id)) {
        if (vikno.id) warnings.push(`id «${vikno.id}» у vikno.json неприпустимий — використано «${slugify(name)}».`);
        id = slugify(name);
    }
    if (RESERVED.includes(id)) id = `app.${id}`;

    const app = {
        id, name,
        version: String(vikno.version ?? npm.version ?? '1.0').slice(0, 20),
        author: String(vikno.author ?? author ?? '').slice(0, 64),
        description: String(vikno.description ?? pwa.description ?? npm.description ?? '').slice(0, 300),
        entry, icon: iconPath,
        width: Number(win.width ?? vikno.width) || null,
        height: Number(win.height ?? vikno.height) || null,
        resizable: win.resizable ?? vikno.resizable ?? true,
        singleton: Boolean(vikno.singleton),
        permissions,
    };
    const list = files.map((f) => {
        const size = f.binary ? f.bytes.length : new TextEncoder().encode(f.text).length;
        return { path: f.path, binary: f.binary, size, bytes: f.binary ? f.bytes : null, text: f.binary ? null : f.text };
    });
    return { app, files: list, skipped, warnings, source: String(source), size: list.reduce((s, f) => s + f.size, 0), manifest: Boolean(byLower.get('vikno.json')) };
}

// ---------------------------------------------------------------- «чужі» виконувані файли

const MACHINES = { 0x014c: 'x86 (32-біт)', 0x8664: 'x64 (64-біт)', 0xaa64: 'ARM64', 0x01c4: 'ARM' };
const ELF_MACHINES = { 0x03: 'x86 (32-біт)', 0x3e: 'x64 (64-біт)', 0xb7: 'ARM64', 0x28: 'ARM', 0xf3: 'RISC-V' };
const ascii = (bytes, text, limit = 4 * 1024 * 1024) => {
    const needle = [...text].map((c) => c.charCodeAt(0));
    const end = Math.min(bytes.length, limit) - needle.length;
    for (let i = 0; i <= end; i++) {
        if (bytes[i] === needle[0] && needle.every((b, k) => bytes[i + k] === b)) return true;
    }
    return false;
};

/**
 * Розпізнає виконуваний файл за заголовком (а не лише за розширенням): PE (Windows .exe / .dll), MZ (MS-DOS),
 * ELF (Linux), Mach-O (macOS), пакет Windows Installer (.msi). Повертає опис формату або null.
 */
export function describeExecutable(bytes, path = '') {
    const ext = extension(path);
    const b = bytes ?? new Uint8Array(0);
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (b.length >= 64 && b[0] === 0x4d && b[1] === 0x5a) { // «MZ» — заголовок DOS, з якого починається кожен .exe
        const pe = view.getUint32(0x3c, true);
        if (pe > 0 && pe + 0x5c <= b.length && view.getUint32(pe, true) === 0x00004550) { // «PE\0\0»
            const machine = view.getUint16(pe + 4, true);
            const flags = view.getUint16(pe + 22, true);
            const opt = pe + 24;
            const plus = view.getUint16(opt, true) === 0x20b; // PE32+ (64-біт)
            const subsystem = view.getUint16(opt + 68, true);
            const clrDir = opt + (plus ? 112 : 96) + 14 * 8;
            const dotnet = clrDir + 4 <= b.length && view.getUint32(clrDir, true) !== 0;
            const installer = ascii(b, 'Nullsoft') ? 'NSIS' : ascii(b, 'Inno Setup') ? 'Inno Setup' : ascii(b, 'InstallShield') ? 'InstallShield' : null;
            return {
                format: plus ? 'PE32+' : 'PE32', os: 'Windows', arch: MACHINES[machine] ?? `машина 0x${machine.toString(16)}`,
                kind: flags & 0x2000 ? 'бібліотека DLL' : subsystem === 2 ? 'віконна програма' : subsystem === 3 ? 'консольна програма' : 'програма',
                dotnet, installer,
            };
        }
        return { format: 'MZ', os: 'MS-DOS', arch: 'x86 (16-біт)', kind: 'програма DOS', dotnet: false, installer: null };
    }
    if (b.length >= 20 && b[0] === 0x7f && b[1] === 0x45 && b[2] === 0x4c && b[3] === 0x46) { // «\x7fELF»
        const machine = view.getUint16(18, b[5] !== 2);
        return { format: b[4] === 2 ? 'ELF64' : 'ELF32', os: 'Linux', arch: ELF_MACHINES[machine] ?? `машина 0x${machine.toString(16)}`, kind: 'програма', dotnet: false, installer: null };
    }
    if (b.length >= 4 && [0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xcafebabe].includes(view.getUint32(0, false))) {
        return { format: 'Mach-O', os: 'macOS', arch: '', kind: 'програма', dotnet: false, installer: null };
    }
    if (ext === 'msi') return { format: 'MSI', os: 'Windows', arch: '', kind: 'пакет Windows Installer', dotnet: false, installer: 'Windows Installer' };
    return null;
}

/** Пояснення, чому виконуваний файл іншої ОС не запуститься у Vikno OS, і що попросити в автора. */
export function executableMessage(path, exe) {
    const name = String(path).split('/').pop();
    const details = [exe.format, exe.arch, exe.kind, exe.dotnet ? '.NET' : null, exe.installer ? `інсталятор ${exe.installer}` : null].filter(Boolean).join(', ');
    return `«${name}» — виконуваний файл для ${exe.os} (${details}). Vikno OS його не запустить: такий файл містить машинний код `
        + `під конкретну ОС і процесор, а програми Vikno OS виконуються в браузері (HTML + JavaScript). Так само Linux не запускає .exe без Wine, `
        + 'а Windows — програми Linux. Попросіть в автора веб-версію: ZIP-архів або папку з index.html (чи одну HTML-сторінку).';
}

/** Текст файла: UTF-8 (BOM прибирається), а якщо байти не UTF-8 — Windows-1251 (типово для старих файлів з Windows). */
export function decodeText(bytes) {
    try {
        return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), converted: false };
    } catch {
        return { text: new TextDecoder('windows-1251').decode(bytes), converted: true };
    }
}

function resolveRelative(from, path) {
    if (/^[a-z]+:|^\/\//i.test(path)) return null;
    const base = from.split('/').slice(0, -1);
    for (const part of path.split('/')) {
        if (part === '..') base.pop(); else if (part && part !== '.') base.push(part);
    }
    return base.join('/');
}

const TRANSLIT = { а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia', ы: 'y', э: 'e', ё: 'io', ъ: '', "'": '', '’': '' };

/** Ідентифікатор програми з назви: «Список задач» → spysok-zadach. */
export function slugify(text) {
    const latin = [...String(text).toLowerCase()].map((c) => TRANSLIT[c] ?? c).join('');
    const slug = latin.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
    return slug || `app-${Math.abs([...String(text)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)).toString(36)}`;
}

// ---------------------------------------------------------------- передача на сервер частинами

/** base64 без бібліотек (для двійкових файлів). */
export function toBase64(bytes) {
    let out = '';
    for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(out);
}

/**
 * Розбиття вмісту на запити не більші за budget байтів JSON: кілька дрібних файлів в одному запиті,
 * великий файл — у кількох (текст ріжеться не посеред сурогатної пари UTF-16).
 * @returns {{parts: {index: number, data: string}[], bytes: number, files: number[]}[]}
 */
export function planChunks(files, budget) {
    const charsPerPiece = Math.max(1024, Math.floor(budget / 3));
    const requests = [];
    let current = { parts: [], bytes: 0, files: [] };
    const flush = () => { if (current.parts.length) requests.push(current); current = { parts: [], bytes: 0, files: [] }; };
    files.forEach((f, index) => {
        const data = f.binary ? toBase64(f.bytes) : f.text;
        let offset = 0;
        do {
            let end = Math.min(data.length, offset + charsPerPiece);
            const code = data.charCodeAt(end - 1);
            if (end < data.length && code >= 0xd800 && code <= 0xdbff) end--;
            const piece = data.slice(offset, end);
            const weight = (f.binary ? piece.length : piece.length * 3) + 32;
            if (current.parts.length && current.bytes + weight > budget) flush();
            current.parts.push({ index, data: piece });
            current.bytes += weight;
            offset = end;
            if (offset >= data.length) current.files.push(index);
        } while (offset < data.length);
    });
    flush();
    return requests;
}

// ---------------------------------------------------------------- джерела: файли, папки, перетягування

/** Файли з <input type="file"> (zip, html або кілька файлів) чи вибраної папки (webkitRelativePath). */
export async function readFileList(list) {
    const files = [...list];
    if (!files.length) throw new PackageError('Файли не вибрано.');
    if (files.length === 1 && /\.zip$/i.test(files[0].name)) {
        return { raw: await unzip(await files[0].arrayBuffer()), source: files[0].name };
    }
    const raw = [];
    for (const f of files) raw.push({ path: f.webkitRelativePath || f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
    const folder = files[0].webkitRelativePath?.split('/')[0];
    return { raw, source: folder || files[0].name };
}

/** Перетягнуті з провідника комп’ютера файли й папки (DataTransfer → FileSystemEntry). */
export async function readDropped(entries) {
    const files = [];
    const walk = async (entry, prefix) => {
        if (entry.isFile) {
            const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
            files.push({ file, path: prefix + entry.name });
        } else if (entry.isDirectory) {
            const reader = entry.createReader();
            for (;;) {
                const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
                if (!batch.length) break;
                for (const child of batch) await walk(child, `${prefix}${entry.name}/`);
            }
        }
    };
    for (const entry of entries.filter(Boolean)) await walk(entry, '');
    if (!files.length) throw new PackageError('Перетягніть ZIP-архів, HTML-сторінку або папку програми.');
    if (files.length === 1 && /\.zip$/i.test(files[0].path)) return { raw: await unzip(await files[0].file.arrayBuffer()), source: files[0].file.name };
    const raw = [];
    for (const { file, path } of files) raw.push({ path, bytes: new Uint8Array(await file.arrayBuffer()) });
    return { raw, source: entries.length === 1 ? entries[0].name : files[0].file.name };
}
