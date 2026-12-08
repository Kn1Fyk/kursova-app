// Диск C: — клієнт файлової системи на сервері Laravel (таблиця fs_nodes).
// Дерево (без вмісту файлів) кешується в браузері для синхронного читання; кожна зміна — «системний виклик»
// до сервера, який сам перевіряє права rwx, власника, sticky-біт і квоту, а у відповідь надсилає новий знімок.

export const TRASH = 'trash';

export class DiskError extends Error {
    constructor(message) {
        super(message);
        this.name = 'DiskError';
    }
}

const collator = new Intl.Collator('uk');
const sortNodes = (a, b) => (a.type === b.type ? collator.compare(a.name, b.name) : a.type === 'dir' ? -1 : 1);

export class VirtualDisk {
    /**
     * @param {object} o
     * @param {(method:string,url:string,body?:object)=>Promise<any>} o.api  HTTP-клієнт
     * @param {(promise:Promise<any>)=>Promise<any>} [o.io]  облік очікування вводу-виводу процесом
     */
    constructor({ api, io = (promise) => promise }) {
        this.api = api;
        this.io = io;
        this.nodes = new Map();
        this.listeners = new Set();
        this.contents = new Map();
        this.root = null;
        this.home = null;
        this.docs = null;
        this.shared = null;
        this.quota = { used: 0, limit: 0 };
        this.subject = {};
        this.apps = [];
        this.version = 0;
    }

    // ---------- синхронізація з сервером ----------
    async load() {
        this.apply(await this.io(this.api('GET', '/api/fs')));
        return this.nodes.size;
    }

    apply(snapshot) {
        Object.assign(this, {
            root: snapshot.root, home: snapshot.home, docs: snapshot.docs, shared: snapshot.shared,
            quota: snapshot.quota, subject: snapshot.subject,
            apps: snapshot.apps ?? [], // встановлені веб-програми (маніфести <id>.app з type = "web")
        });
        this.nodes = new Map(snapshot.nodes.map((n) => [n.id, n]));
        for (const [id, cached] of this.contents) {
            if (this.nodes.get(id)?.modified !== cached.modified) this.contents.delete(id);
        }
        this.version++;
        this.emit();
    }

    async mutate(method, url, body) {
        const res = await this.io(this.api(method, url, body));
        this.apply(res.fs);
        return res.result;
    }

    subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
    emit() { for (const fn of this.listeners) fn(); }

    // ---------- читання дерева ----------
    get(id) {
        if (id === TRASH) return { id: TRASH, name: 'Кошик', type: 'dir', parent: null, system: true, trashView: true, perms: { r: true, w: false, x: true }, modeText: '', owner: '' };
        return this.nodes.get(id) ?? null;
    }

    children(id) {
        const list = [];
        for (const n of this.nodes.values()) {
            if (id === TRASH ? n.trashTop : n.parent === id && !n.trashTop) list.push(n);
        }
        return list.sort(sortNodes);
    }

    /** Чи можна відкрити папку: потрібні права r (перелік) і x (вхід). */
    canEnter(id) {
        const n = this.get(id);
        return Boolean(n && n.type === 'dir' && (n.trashView || (n.perms.r && n.perms.x)));
    }

    inTrash(id) { return id === TRASH || Boolean(this.get(id)?.trashed); }

    path(id) {
        if (id === TRASH) return 'Кошик';
        const parts = [];
        let node = this.get(id);
        while (node) {
            parts.unshift(node.name);
            if (node.trashTop) { parts.unshift('Кошик'); break; }
            node = node.parent === null ? null : this.get(node.parent);
        }
        return parts.length === 1 ? parts[0] + '\\' : parts.join('\\');
    }

    /** Шлях → id: C:\…, \… (від кореня), ~ (домашня папка), відносні шляхи з . та .. */
    resolve(path, from = this.root) {
        if (!path) return from;
        let cur = from;
        let rest = String(path).trim();
        if (/^[cC]:/.test(rest) || rest.startsWith('\\') || rest.startsWith('/')) { cur = this.root; rest = rest.replace(/^[cC]:/, ''); }
        if (rest === '~' || rest.startsWith('~\\') || rest.startsWith('~/')) { cur = this.home; rest = rest.slice(1); }
        for (const part of rest.split(/[\\/]+/).filter(Boolean)) {
            if (part === '.') continue;
            if (part === '..') { cur = this.get(cur)?.parent ?? this.root; continue; }
            const next = this.children(cur).find((n) => n.name.toLowerCase() === part.toLowerCase());
            if (!next) return null;
            cur = next.id;
        }
        return cur;
    }

    size(node) {
        if (!node) return 0;
        if (node.type === 'file') return node.size ?? 0;
        return this.children(node.id).reduce((sum, child) => sum + this.size(child), 0);
    }

    usage() {
        let files = 0;
        let dirs = 0;
        for (const n of this.nodes.values()) {
            if (n.trashed || n.parent === null) continue;
            if (n.type === 'file') files++; else dirs++;
        }
        return { used: this.quota.used, quota: this.quota.limit, files, dirs, trash: this.children(TRASH).length };
    }

    // ---------- системні виклики ----------
    async read(id) {
        const node = this.get(id);
        if (!node || node.type !== 'file') throw new DiskError('Файл не знайдено.');
        const cached = this.contents.get(id);
        if (cached && cached.modified === node.modified) return cached.content;
        const res = await this.io(this.api('GET', `/api/fs/${id}`));
        this.contents.set(id, { content: res.content, modified: this.get(id)?.modified });
        return res.content;
    }

    async create(parent, name, type = 'file', content = '') {
        const result = await this.mutate('POST', '/api/fs', { parent, name: String(name ?? ''), type, content: type === 'file' ? String(content) : null });
        if (type === 'file') this.contents.set(result.id, { content: String(content), modified: this.get(result.id)?.modified });
        return this.get(result.id);
    }

    async write(id, content) {
        await this.mutate('PUT', `/api/fs/${id}`, { content: String(content) });
        this.contents.set(id, { content: String(content), modified: this.get(id)?.modified });
        return this.get(id);
    }

    async rename(id, name) {
        await this.mutate('PATCH', `/api/fs/${id}`, { name: String(name ?? '') });
        return this.get(id);
    }

    async move(id, parent, name = null) {
        await this.mutate('PATCH', `/api/fs/${id}`, { parent, ...(name ? { name } : {}) });
        return this.get(id);
    }

    /** У кошик; якщо об’єкт уже в кошику — остаточне видалення. */
    async remove(id) { return this.mutate('DELETE', `/api/fs/${id}`); }

    async restore(id) { return this.mutate('POST', `/api/fs/${id}/restore`); }

    async emptyTrash() { return (await this.mutate('DELETE', '/api/fs/trash')).purged; }

    async chmod(id, mode) { return this.mutate('POST', `/api/fs/${id}/chmod`, { mode: String(mode) }); }

    async chown(id, owner, recursive = false) { return this.mutate('POST', `/api/fs/${id}/chown`, { owner, recursive }); }

    async copy(id, parent, name = null) {
        const node = this.get(id);
        if (!node || node.type !== 'file') throw new DiskError('Копіювати можна лише файли.');
        return this.create(parent, name ?? node.name, 'file', await this.read(id));
    }
}

/** Права у вигляді `ls -l`: rwxr-x--- (sticky — t/T в останній позиції). */
export function modeString(mode, type = 'file') {
    let out = type === 'dir' ? 'd' : '-';
    for (const shift of [6, 3, 0]) {
        const bits = (mode >> shift) & 7;
        out += (bits & 4 ? 'r' : '-') + (bits & 2 ? 'w' : '-') + (bits & 1 ? 'x' : '-');
    }
    if (mode & 0o1000) out = out.slice(0, 9) + (out[9] === 'x' ? 't' : 'T');
    return out;
}

export const octal = (mode) => (mode & 0o7777).toString(8).padStart(3, '0');

export function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} Б`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} КБ`;
    return `${(bytes / 1024 / 1024).toFixed(2).replace('.', ',')} МБ`;
}
