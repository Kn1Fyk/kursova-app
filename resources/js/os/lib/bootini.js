// Розбір C:\Система\boot.ini у форматі завантажувача NTLDR: секції [boot loader] і [operating systems].
// Помилки не зупиняють завантаження — як і справжній завантажувач, беремо типові значення й показуємо попередження.

export const DEFAULT_ENTRY = { id: 'vikno', label: 'Vikno OS', flags: ['normal'] };
export const KNOWN_FLAGS = ['normal', 'verbose', 'safemode'];

export function parseBootIni(text) {
    const config = { timeout: 3, default: null, ram: 4096, entries: [], errors: [] };
    let section = null;

    String(text ?? '').split(/\r?\n/).forEach((raw, index) => {
        const line = raw.trim();
        const where = `рядок ${index + 1}`;
        if (!line || line.startsWith(';') || line.startsWith('#')) return;

        const header = line.match(/^\[(.+)]$/);
        if (header) {
            section = header[1].trim().toLowerCase();
            if (!['boot loader', 'operating systems'].includes(section)) config.errors.push(`${where}: невідома секція [${header[1]}]`);
            return;
        }

        if (section === 'boot loader') {
            const pair = line.match(/^([\w-]+)\s*=\s*(.*)$/);
            if (!pair) return config.errors.push(`${where}: очікується «параметр=значення»`);
            const key = pair[1].toLowerCase();
            const value = pair[2].trim();
            if (key === 'timeout' || key === 'ram') {
                const number = Number.parseInt(value, 10);
                if (!/^\d+$/.test(value) || Number.isNaN(number)) return config.errors.push(`${where}: ${key} має бути цілим невід’ємним числом`);
                config[key] = key === 'timeout' ? Math.min(number, 30) : Math.min(Math.max(number, 1024), 65536);
            } else if (key === 'default') {
                config.default = value.toLowerCase();
            } else {
                config.errors.push(`${where}: невідомий параметр «${pair[1]}»`);
            }
            return;
        }

        if (section === 'operating systems') {
            const entry = line.match(/^([\w-]+)\s*=\s*"([^"]+)"\s*(.*)$/);
            if (!entry) return config.errors.push(`${where}: очікується id="Назва" /прапорці`);
            const flags = (entry[3].match(/\/[a-z]+/gi) ?? []).map((flag) => flag.slice(1).toLowerCase());
            const unknown = flags.filter((flag) => !KNOWN_FLAGS.includes(flag));
            if (unknown.length) config.errors.push(`${where}: невідомі прапорці ${unknown.map((f) => '/' + f).join(' ')}`);
            config.entries.push({ id: entry[1].toLowerCase(), label: entry[2], flags: flags.filter((f) => KNOWN_FLAGS.includes(f)) });
            return;
        }

        config.errors.push(`${where}: рядок поза секцією`);
    });

    if (!config.entries.length) {
        config.errors.push('немає жодного запису в [operating systems] — використано типовий');
        config.entries.push({ ...DEFAULT_ENTRY });
    }
    for (const entry of config.entries) if (!entry.flags.length) entry.flags.push('normal');
    if (!config.entries.some((entry) => entry.id === config.default)) {
        if (config.default) config.errors.push(`default=${config.default}: такого запису немає`);
        config.default = config.entries[0].id;
    }
    return config;
}
