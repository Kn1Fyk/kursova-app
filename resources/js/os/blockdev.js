// «Драйвер» блочного пристрою: стежить за файлами диска C: і веде карту кластерів (lib/blocks.js).
// Карта зберігається в localStorage окремо для кожного користувача — як фізичне розміщення на диску.
import { buildInitialLayout, syncLayout, analyze, runsOf } from './lib/blocks.js';

const SAVE_DELAY = 2000; // мс: кілька змін поспіль — один запис у localStorage

/** Відбиток розмірів файлів: перейменування, переміщення й зміна прав його не змінюють — кластери ті самі. */
const signatureOf = (files) => files.map((f) => `${f.id}:${f.type === 'dir' ? 'd' : f.size}`).sort().join(',');

export class BlockDevice {
    constructor({ disk, key, storage = localStorage }) {
        this.disk = disk;
        this.key = `vikno.blocks.${key}`;
        this.storage = storage;
        this.listeners = new Set();
        this.layout = this.restore();
        this.signature = null;
        this.saveTimer = null;
        this.unsubscribe = disk.subscribe(() => this.sync());
        // Відкладений запис не має загубитися, коли вкладку ховають або закривають
        if (typeof document !== 'undefined') {
            window.addEventListener('pagehide', () => this.flush());
            document.addEventListener('visibilitychange', () => { if (document.hidden) this.flush(); });
        }
    }

    restore() {
        try {
            const data = JSON.parse(this.storage.getItem(this.key) ?? 'null');
            return data && Array.isArray(data.cells) ? data : null;
        } catch {
            return null;
        }
    }

    /** Негайний запис карти (Дефрагментатор після роботи, «Перебудувати»). */
    save() {
        clearTimeout(this.saveTimer);
        this.saveTimer = null;
        try { this.storage.setItem(this.key, JSON.stringify(this.layout)); } catch { /* квота localStorage */ }
    }

    /**
     * Відкладений запис: карта займає сотні кілобайтів (кластер — 64 Б), а setItem блокує сторінку,
     * тож після кожного збереження файла писати її цілком — зайве.
     */
    scheduleSave() {
        clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(() => this.save(), SAVE_DELAY);
    }

    flush() {
        if (this.saveTimer) this.save();
    }

    files() {
        return [...this.disk.nodes.values()].filter((n) => n.parent !== null).map((n) => ({ id: n.id, type: n.type, size: n.size }));
    }

    sync() {
        const files = this.files();
        if (!files.length) return;
        const signature = signatureOf(files);
        if (this.layout && signature === this.signature) return; // розміри не змінилися — карта та сама
        this.signature = signature;
        if (this.layout) syncLayout(this.layout, files); else this.layout = buildInitialLayout(files);
        this.scheduleSave();
        this.emit();
    }

    rebuild() {
        const files = this.files();
        this.layout = buildInitialLayout(files);
        this.signature = signatureOf(files);
        this.save();
        this.emit();
    }

    stats() { return this.layout ? analyze(this.layout) : null; }

    runs(id) { return this.layout ? runsOf(this.layout, id) : []; }

    subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

    emit() { for (const fn of this.listeners) fn(); }
}
