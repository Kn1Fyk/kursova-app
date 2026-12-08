// Каталог програм для майстра встановлення й план встановлення: які файли копіюються, скільки місця потрібно,
// з якої дискети береться кожен файл. Програма вважається встановленою, якщо на диску є її маніфест <id>.app.

export const PACKAGES = {
    paint: {
        id: 'paint', app: 'paint', title: 'Vikno Paint', version: '1.0', publisher: 'Vikno Labs', icon: 'paint',
        folder: 'Vikno Paint', exe: 'vpaint.exe', disks: 3,
        description: 'Растровий графічний редактор: олівець, пензель, лінії, фігури, заливка, палітра на 28 кольорів.',
        components: [
            { id: 'core', label: 'Програма Vikno Paint', required: true, files: [['vpaint.exe', 24576], ['palette.dat', 1536], ['readme.txt', 'readme']] },
            { id: 'help', label: 'Довідка', files: [['vpaint.hlp', 9216]] },
            { id: 'samples', label: 'Приклад малюнка', files: [['Приклад.vpaint', 'sample']] },
            { id: 'shortcut', label: 'Ярлик на робочому столі', shortcut: true },
        ],
    },
    calc: {
        id: 'calc', app: 'calc', title: 'Калькулятор', version: '2.1', publisher: 'Vikno Labs', icon: 'calc',
        folder: 'Калькулятор', exe: 'calc.exe', disks: 1,
        description: 'Калькулятор зі звичайними діями, відсотками, квадратним коренем і пам’яттю.',
        components: [
            { id: 'core', label: 'Програма «Калькулятор»', required: true, files: [['calc.exe', 16384], ['readme.txt', 'readme']] },
            { id: 'help', label: 'Довідка', files: [['calc.hlp', 5120]] },
            { id: 'shortcut', label: 'Ярлик на робочому столі', shortcut: true },
        ],
    },
};

/** Орієнтовний розмір прикладу малюнка до його створення (WebP із data URL). */
export const SAMPLE_ESTIMATE = 22000;

export const manifestName = (pkg) => `${pkg.id}.app`;
export const shortcutName = (pkg) => `${pkg.title}.lnk`;

/** Пакет за ім’ям виконуваного файла (vpaint.exe → paint). */
export function packageByExe(name) {
    const lower = String(name).toLowerCase();
    return Object.values(PACKAGES).find((p) => p.exe === lower) ?? null;
}

export function packageByTitle(title) {
    return Object.values(PACKAGES).find((p) => p.title === title) ?? null;
}

const fileSize = (pkg, spec) => (spec === 'readme' ? new TextEncoder().encode(readmeText(pkg)).length : spec === 'sample' ? SAMPLE_ESTIMATE : spec);

/**
 * План встановлення: файли вибраних компонентів (обов’язкові — завжди), загальний розмір і номер дискети
 * для кожного файла. Розкладка по дискетах фіксована (виробник записав на них усі компоненти послідовно),
 * тому без необов’язкових компонентів якась дискета може просто не знадобитися.
 */
export function planInstall(pkg, selected = []) {
    const all = pkg.components.flatMap((c) => (c.files ?? []).map(([name, spec]) => ({
        name, component: c.id, size: fileSize(pkg, spec),
        kind: spec === 'readme' ? 'readme' : spec === 'sample' ? 'sample' : 'binary',
    })));
    // Послідовне пакування: файл переходить на наступну дискету, якщо поточна вже заповнена
    const capacity = Math.ceil(all.reduce((sum, f) => sum + f.size, 0) / pkg.disks) || 1;
    let disk = 1;
    let used = 0;
    for (const file of all) {
        if (used > 0 && used + file.size > capacity && disk < pkg.disks) {
            disk++;
            used = 0;
        }
        file.disk = disk;
        used += file.size;
    }
    const chosen = pkg.components.filter((c) => c.required || selected.includes(c.id));
    const files = all.filter((f) => chosen.some((c) => c.id === f.component));
    const total = files.reduce((sum, f) => sum + f.size, 0);
    return { files, total, disks: Math.max(1, ...files.map((f) => f.disk)), shortcut: chosen.some((c) => c.shortcut), components: chosen.map((c) => c.id) };
}

/** Детермінований «двійковий» вміст рівно size байтів (ASCII) — щоб квота й дефрагментатор бачили реальний розмір. */
export function fakeBinary(size, seed = 1) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let state = (seed >>> 0) || 1;
    const head = 'MZ VIKNO-PE ';
    let out = head;
    while (out.length < size) {
        state = (state * 1103515245 + 12345) >>> 0;
        out += out.length % 77 === 76 ? '\n' : alphabet[state >>> 26];
    }
    return out.slice(0, size);
}

export function readmeText(pkg) {
    return `${pkg.title} ${pkg.version}\n${'='.repeat(pkg.title.length + pkg.version.length + 1)}\n\n${pkg.description}\n\n`
        + `Виробник: ${pkg.publisher}\nЗапуск: подвійний клік на ${pkg.exe} або на ярлику «${pkg.title}».\n`
        + 'Видалення: Пуск → «Встановлення програм» → «Видалити».\n\n'
        + 'Програму встановлено майстром встановлення Vikno: файли скопійовано на диск C:, а маніфест '
        + `${manifestName(pkg)} зберігає перелік файлів для деінсталятора.\n`;
}

export function licenseText(pkg) {
    return `ЛІЦЕНЗІЙНА УГОДА З КІНЦЕВИМ КОРИСТУВАЧЕМ\n${pkg.title} ${pkg.version}\n\n`
        + `ВАЖЛИВО: уважно прочитайте цю угоду. Встановлюючи ${pkg.title}, ви погоджуєтеся з її умовами.\n\n`
        + '1. НАДАННЯ ЛІЦЕНЗІЇ. Вам надається право використовувати програму на віртуальному комп’ютері Vikno OS '
        + 'з навчальною метою — для вивчення того, як операційна система встановлює програмне забезпечення.\n\n'
        + '2. ОБМЕЖЕННЯ. Не можна стверджувати, що програму встановлено, якщо ви натиснули «Скасувати». '
        + 'Не можна видаляти системні файли (ядро все одно не дозволить).\n\n'
        + '3. ПРАВА ДОСТУПУ. Встановлення «для всіх користувачів» у C:\\Програми потребує прав адміністратора. '
        + 'Звичайний користувач може встановити програму лише для себе — у власну домашню папку.\n\n'
        + '4. МІСЦЕ НА ДИСКУ. Файли програми займають місце у вашій дисковій квоті.\n\n'
        + '5. ВІДМОВА ВІД ГАРАНТІЙ. Програма надається «як є». Виробник не відповідає за втрачений час, '
        + 'витрачений на малювання котиків у Vikno Paint.\n';
}

/** Вміст маніфесту <id>.app: за ним програма «встановлена», а деінсталятор знає, що видаляти. */
export function makeManifest(pkg, plan, { scope, folder, shortcut = null, installedAt = new Date().toISOString() }) {
    return JSON.stringify({
        package: pkg.id, title: pkg.title, version: pkg.version, publisher: pkg.publisher, scope, folder,
        files: plan.files.map((f) => f.name), components: plan.components, shortcut, size: plan.total, installedAt,
    }, null, 2);
}

export function parseManifest(text) {
    try {
        const data = JSON.parse(text);
        // Вбудований пакет або стороння веб-програма, встановлена інсталятором (type = "web")
        return data && (PACKAGES[data.package] || (data.type === 'web' && typeof data.package === 'string')) ? data : null;
    } catch {
        return null;
    }
}

/** Вміст setup.exe — маніфест дистрибутива {"setup": "<id>"}; вміст .lnk — {"target": "<id>"}. */
export function parseLauncher(text) {
    try {
        const data = JSON.parse(text);
        const id = data?.setup ?? data?.target ?? data?.package;
        if (typeof id === 'string' && id.startsWith('web:') && id.length > 4) return { id, setup: false, web: id.slice(4) };
        return PACKAGES[id] ? { id, setup: Boolean(data.setup) } : null;
    } catch {
        return null;
    }
}
