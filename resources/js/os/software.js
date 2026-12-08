// Реєстр програм Vikno OS. Програма встановлена, якщо в C:\Програми\<папка> (для всіх користувачів) або
// ~\Програми\<папка> (лише для себе) лежить її маніфест <id>.app — аналог запису в реєстрі Windows.
// Ярлики — файли .lnk у ~\Робочий стіл; тут же асоціації типів файлів (яка програма відкриває .vpaint, .exe, .lnk).
import { PACKAGES, packageByExe, packageByTitle } from './lib/packages.js';

export const PROGRAMS_DIR = 'Програми';
export const DESKTOP_DIR = 'Робочий стіл';

/** Папки, у яких шукаємо встановлені програми: спільна (C:\Програми) і власна (~\Програми). */
export function programRoots(disk) {
    const roots = [];
    const shared = disk.resolve(`C:\\${PROGRAMS_DIR}`);
    if (shared !== null) roots.push({ scope: 'all', id: shared });
    const own = disk.home ? disk.resolve(PROGRAMS_DIR, disk.home) : null;
    if (own !== null && own !== shared) roots.push({ scope: 'user', id: own });
    return roots;
}

/** Опис веб-програми з інсталятора у форматі пакета (для меню «Пуск», ярликів і «Встановлення програм»). */
export const webPackage = (a) => ({
    id: `web:${a.slug}`, app: 'webapp', args: { app: a.slug, manifest: a.id }, web: true,
    title: a.title, version: a.version, publisher: a.publisher || 'Невідомий автор', icon: a.icon ?? 'webapp', folder: a.path.split('\\').pop(),
});

/** Сторонні веб-програми: сервер знаходить їхні маніфести <id>.app (type = "web") і передає в знімку диска. */
export function webPrograms(disk) {
    return (disk.apps ?? [])
        .map((a) => ({ pkg: webPackage(a), scope: a.scope, folder: disk.get(a.folder), manifest: disk.get(a.id), web: a }))
        .filter((p) => p.folder && p.manifest);
}

/** Встановлені програми (видимі поточному сеансу): [{ pkg, scope, folder, manifest }]. */
export function installedPrograms(disk) {
    const list = [];
    for (const root of programRoots(disk)) {
        for (const folder of disk.children(root.id)) {
            if (folder.type !== 'dir') continue;
            for (const file of disk.children(folder.id)) {
                const id = file.type === 'file' ? file.name.toLowerCase().match(/^([a-z]+)\.app$/)?.[1] : null;
                if (id && PACKAGES[id]) list.push({ pkg: PACKAGES[id], scope: root.scope, folder, manifest: file });
            }
        }
    }
    return [...list, ...webPrograms(disk)];
}

export const isInstalled = (disk, packageId) => installedPrograms(disk).find((p) => p.pkg.id === packageId) ?? null;

/** Ярлики на робочому столі поточного користувача. */
export function desktopShortcuts(disk) {
    const dir = disk.home ? disk.resolve(DESKTOP_DIR, disk.home) : null;
    if (dir === null) return [];
    return disk.children(dir)
        .filter((n) => n.type === 'file' && n.name.toLowerCase().endsWith('.lnk'))
        .map((node) => {
            const title = node.name.slice(0, -4);
            return { node, title, icon: packageByTitle(title)?.icon ?? (disk.apps ?? []).find((a) => a.title === title)?.icon ?? 'exe' };
        });
}

/** Тип і значок файла за розширенням (асоціації файлів). */
export function fileKind(node) {
    const name = node.name.toLowerCase();
    const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '';
    if (name.endsWith('setup.exe')) return { icon: 'setup', label: 'Програма встановлення' };
    switch (ext) {
        case '.exe': return { icon: packageByExe(name)?.icon ?? 'exe', label: 'Програма' };
        case '.lnk': return { icon: packageByTitle(node.name.slice(0, -4))?.icon ?? 'exe', label: 'Ярлик', link: true };
        case '.vpaint': return { icon: 'picture', label: 'Малюнок Vikno Paint' };
        case '.html': case '.htm': return { icon: 'browser', label: 'Веб-сторінка' };
        case '.js': case '.mjs': return { icon: 'file-sys', label: 'Сценарій JavaScript' };
        case '.css': return { icon: 'file', label: 'Таблиця стилів CSS' };
        case '.json': return { icon: 'file-sys', label: 'Дані JSON' };
        case '.png': case '.jpg': case '.jpeg': case '.gif': case '.webp': case '.svg': case '.ico': return { icon: 'picture', label: 'Зображення' };
        case '.app': return { icon: 'file-sys', label: 'Маніфест програми' };
        case '.hlp': return { icon: 'help', label: 'Файл довідки' };
        case '.dat': return { icon: 'file-sys', label: 'Файл даних' };
        case '.txt': return { icon: 'file', label: 'Текстовий документ' };
        case '.ini': return { icon: 'file-sys', label: 'Параметри' };
        default: return { icon: 'file', label: 'Файл' };
    }
}

/** Підпис для сигнатури робочого столу: змінюється, коли встановлюють/видаляють програму або ярлик. */
export function softwareSignature(disk) {
    return installedPrograms(disk).map((p) => `${p.pkg.id}:${p.scope}`).join(',')
        + '|' + desktopShortcuts(disk).map((s) => s.node.id).join(',');
}
