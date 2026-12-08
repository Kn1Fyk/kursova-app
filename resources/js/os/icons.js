// Власні піксельні значки 32×32 (SVG). Колір акценту теми — через var(--accent).
const svg = (body) =>
    `<svg viewBox="0 0 32 32" width="32" height="32" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;

export const icons = {
    computer: svg(`<rect x="3" y="4" width="26" height="18" fill="#c0c0c0" stroke="#000"/><rect x="6" y="7" width="20" height="12" fill="var(--accent,#000080)"/>
        <rect x="8" y="9" width="7" height="3" fill="#7fdbff"/><rect x="13" y="22" width="6" height="3" fill="#808080"/><rect x="8" y="25" width="16" height="3" fill="#c0c0c0" stroke="#000"/>`),
    folder: svg(`<path d="M2 8h10l2 3h16v15H2z" fill="#e8c15a" stroke="#6b4e00"/><rect x="2" y="12" width="28" height="14" fill="#f7d774" stroke="#6b4e00"/>`),
    'folder-open': svg(`<path d="M2 8h10l2 3h14v4H2z" fill="#e8c15a" stroke="#6b4e00"/><path d="M5 15h26l-4 11H2z" fill="#f7d774" stroke="#6b4e00"/>`),
    file: svg(`<path d="M7 3h13l6 6v20H7z" fill="#fff" stroke="#000"/><path d="M20 3v6h6" fill="#c0c0c0" stroke="#000"/>
        <rect x="10" y="13" width="12" height="1" fill="#000080"/><rect x="10" y="16" width="12" height="1" fill="#000080"/><rect x="10" y="19" width="9" height="1" fill="#000080"/><rect x="10" y="22" width="11" height="1" fill="#000080"/>`),
    'file-sys': svg(`<path d="M7 3h13l6 6v20H7z" fill="#e6e6e6" stroke="#000"/><path d="M20 3v6h6" fill="#c0c0c0" stroke="#000"/>
        <circle cx="16" cy="19" r="5" fill="#808080" stroke="#000"/><circle cx="16" cy="19" r="2" fill="#e6e6e6"/>`),
    notepad: svg(`<rect x="6" y="4" width="20" height="25" fill="#fffbe0" stroke="#000"/><rect x="6" y="4" width="20" height="4" fill="#3a7bd5" stroke="#000"/>
        <rect x="9" y="11" width="14" height="1" fill="#555"/><rect x="9" y="14" width="14" height="1" fill="#555"/><rect x="9" y="17" width="10" height="1" fill="#555"/>
        <rect x="9" y="20" width="13" height="1" fill="#555"/><path d="M22 17l6-6 2 2-6 6-3 1z" fill="#ffbd2e" stroke="#000"/>`),
    taskmgr: svg(`<rect x="3" y="4" width="26" height="22" fill="#000" stroke="#808080"/><path d="M5 20l5-6 4 3 5-9 4 5 4-4" fill="none" stroke="#27c93f" stroke-width="2"/>
        <rect x="5" y="22" width="22" height="1" fill="#1a6b1a"/><rect x="3" y="26" width="26" height="3" fill="#c0c0c0" stroke="#000"/>`),
    settings: svg(`<path d="M14 2h4l1 4 3 1 3-2 3 3-2 3 1 3 4 1v4l-4 1-1 3 2 3-3 3-3-2-3 1-1 4h-4l-1-4-3-1-3 2-3-3 2-3-1-3-4-1v-4l4-1 1-3-2-3 3-3 3 2 3-1z" fill="#a0a0a0" stroke="#000"/>
        <circle cx="16" cy="16" r="5" fill="var(--accent,#000080)" stroke="#000"/>`),
    terminal: svg(`<rect x="2" y="5" width="28" height="22" fill="#111" stroke="#808080"/><rect x="2" y="5" width="28" height="4" fill="#c0c0c0" stroke="#000"/>
        <path d="M6 13l5 4-5 4" fill="none" stroke="#27c93f" stroke-width="2"/><rect x="13" y="20" width="8" height="2" fill="#27c93f"/>`),
    trash: svg(`<rect x="8" y="9" width="16" height="20" fill="#d9d9d9" stroke="#000"/><rect x="6" y="6" width="20" height="3" fill="#bdbdbd" stroke="#000"/><rect x="13" y="3" width="6" height="3" fill="#bdbdbd" stroke="#000"/>
        <rect x="12" y="12" width="1" height="14" fill="#808080"/><rect x="16" y="12" width="1" height="14" fill="#808080"/><rect x="20" y="12" width="1" height="14" fill="#808080"/>`),
    'trash-full': svg(`<rect x="8" y="11" width="16" height="18" fill="#d9d9d9" stroke="#000"/><path d="M9 11l3-6 4 3 3-5 4 8z" fill="#fff" stroke="#000"/><rect x="6" y="9" width="20" height="3" fill="#bdbdbd" stroke="#000"/>
        <rect x="12" y="14" width="1" height="12" fill="#808080"/><rect x="16" y="14" width="1" height="12" fill="#808080"/><rect x="20" y="14" width="1" height="12" fill="#808080"/>`),
    eventlog: svg(`<rect x="5" y="3" width="22" height="26" fill="#fff" stroke="#000"/><rect x="5" y="3" width="22" height="5" fill="#b22222" stroke="#000"/>
        <circle cx="10" cy="13" r="2" fill="#27c93f"/><rect x="14" y="12" width="10" height="2" fill="#555"/>
        <circle cx="10" cy="19" r="2" fill="#ffbd2e"/><rect x="14" y="18" width="10" height="2" fill="#555"/>
        <circle cx="10" cy="25" r="2" fill="#ff5f56"/><rect x="14" y="24" width="10" height="2" fill="#555"/>`),
    info: svg(`<circle cx="16" cy="16" r="13" fill="#1e90ff" stroke="#000"/><rect x="14" y="13" width="4" height="11" fill="#fff"/><rect x="14" y="7" width="4" height="4" fill="#fff"/>`),
    warning: svg(`<path d="M16 3l14 26H2z" fill="#ffd400" stroke="#000"/><rect x="14" y="11" width="4" height="10" fill="#000"/><rect x="14" y="23" width="4" height="3" fill="#000"/>`),
    error: svg(`<circle cx="16" cy="16" r="13" fill="#e02424" stroke="#000"/><path d="M10 10l12 12M22 10L10 22" stroke="#fff" stroke-width="3"/>`),
    question: svg(`<circle cx="16" cy="16" r="13" fill="#1e90ff" stroke="#000"/><path d="M11 12c0-4 10-4 10 0 0 3-5 3-5 7" fill="none" stroke="#fff" stroke-width="3"/><rect x="14" y="22" width="4" height="4" fill="#fff"/>`),
    user: svg(`<circle cx="16" cy="11" r="6" fill="#f2c9a0" stroke="#000"/><path d="M5 29c0-7 5-11 11-11s11 4 11 11z" fill="var(--accent,#000080)" stroke="#000"/>`),
    guest: svg(`<circle cx="16" cy="11" r="6" fill="#d0d0d0" stroke="#000"/><path d="M5 29c0-7 5-11 11-11s11 4 11 11z" fill="#808080" stroke="#000"/><rect x="21" y="18" width="9" height="10" fill="#ffd400" stroke="#000"/><rect x="24" y="15" width="3" height="4" fill="none" stroke="#000"/>`),
    lock: svg(`<rect x="7" y="14" width="18" height="15" fill="#ffd400" stroke="#000"/><path d="M11 14v-4a5 5 0 0110 0v4" fill="none" stroke="#000" stroke-width="2"/><rect x="15" y="19" width="2" height="5" fill="#000"/>`),
    power: svg(`<circle cx="16" cy="17" r="11" fill="none" stroke="#e02424" stroke-width="3"/><rect x="14" y="3" width="4" height="13" fill="#e02424"/>`),
    start: svg(`<rect x="3" y="4" width="26" height="24" rx="3" fill="var(--accent,#000080)" stroke="#000"/><rect x="7" y="9" width="18" height="14" fill="#fff" stroke="#000"/>
        <rect x="7" y="9" width="18" height="3" fill="#ffbd2e" stroke="#000"/><path d="M10 15l3 5 3-5 3 5 3-5" fill="none" stroke="var(--accent,#000080)" stroke-width="2"/>`),
    'folder-shared': svg(`<path d="M2 8h10l2 3h16v15H2z" fill="#e8c15a" stroke="#6b4e00"/><rect x="2" y="12" width="28" height="14" fill="#f7d774" stroke="#6b4e00"/>
        <circle cx="12" cy="18" r="3" fill="#1e90ff" stroke="#000"/><circle cx="20" cy="18" r="3" fill="#27c93f" stroke="#000"/><path d="M7 26c0-3 2-5 5-5s5 2 5 5M15 26c0-3 2-5 5-5s5 2 5 5" fill="none" stroke="#000"/>`),
    'folder-locked': svg(`<path d="M2 8h10l2 3h16v15H2z" fill="#c9b27a" stroke="#6b4e00"/><rect x="2" y="12" width="28" height="14" fill="#ddc98f" stroke="#6b4e00"/>
        <rect x="11" y="17" width="10" height="8" fill="#ffd400" stroke="#000"/><path d="M13 17v-3a3 3 0 016 0v3" fill="none" stroke="#000" stroke-width="2"/>`),
    back: svg(`<path d="M4 16l10-9v6h14v6H14v6z" fill="#27c93f" stroke="#000"/>`),
    up: svg(`<path d="M2 8h10l2 3h16v15H2z" fill="#e8c15a" stroke="#6b4e00"/><path d="M16 12l7 7h-4v6h-6v-6H9z" fill="#27c93f" stroke="#000"/>`),
    cut: svg(`<circle cx="9" cy="24" r="4" fill="none" stroke="#000" stroke-width="2"/><circle cx="23" cy="24" r="4" fill="none" stroke="#000" stroke-width="2"/>
        <path d="M11 21L22 4M21 21L10 4" stroke="#555" stroke-width="2"/>`),
    paste: svg(`<rect x="6" y="5" width="20" height="24" fill="#c08a4a" stroke="#000"/><rect x="11" y="3" width="10" height="5" fill="#c0c0c0" stroke="#000"/>
        <rect x="10" y="11" width="13" height="15" fill="#fff" stroke="#000"/><rect x="12" y="15" width="9" height="1" fill="#000080"/><rect x="12" y="19" width="9" height="1" fill="#000080"/>`),
    reboot: svg(`<path d="M25 11a10 10 0 10 1 9" fill="none" stroke="#1e90ff" stroke-width="3"/><path d="M27 4v8h-8z" fill="#1e90ff" stroke="#000"/>`),
    lab: svg(`<path d="M12 3h8v2h-1v7l8 14c1 2 0 3-2 3H8c-2 0-3-1-2-3l8-14V5h-1z" fill="#e6f4ff" stroke="#000"/>
        <path d="M9 21h14l3 5c0 1-1 1-2 1H8c-1 0-2 0-2-1z" fill="var(--accent,#000080)"/><circle cx="14" cy="17" r="1.5" fill="#27c93f"/><circle cx="18" cy="14" r="1" fill="#27c93f"/>`),
    bench: svg(`<path d="M3 22a13 13 0 0126 0z" fill="#e6e6e6" stroke="#000"/><path d="M6 22a10 10 0 0120 0" fill="none" stroke="#27c93f" stroke-width="3" stroke-dasharray="4 2"/>
        <path d="M16 22l7-8" stroke="#e02424" stroke-width="3"/><circle cx="16" cy="22" r="2.5" fill="#000"/><rect x="3" y="24" width="26" height="4" fill="#c0c0c0" stroke="#000"/>`),
    sched: svg(`<rect x="3" y="4" width="26" height="24" fill="#fff" stroke="#000"/><rect x="5" y="8" width="9" height="4" fill="#257de0"/><rect x="14" y="14" width="6" height="4" fill="#f47230"/>
        <rect x="20" y="20" width="7" height="4" fill="#00b894"/><rect x="5" y="20" width="4" height="4" fill="#257de0"/><path d="M5 26h22" stroke="#000"/>`),
    memory: svg(`<rect x="3" y="9" width="26" height="14" fill="#1a6b1a" stroke="#000"/><rect x="6" y="12" width="5" height="8" fill="#111"/><rect x="13" y="12" width="5" height="8" fill="#111"/>
        <rect x="20" y="12" width="5" height="8" fill="#111"/><path d="M5 23v4M9 23v4M13 23v4M17 23v4M21 23v4M25 23v4" stroke="#ffbd2e" stroke-width="2"/>`),
    sync: svg(`<circle cx="16" cy="16" r="7" fill="#f7d774" stroke="#000"/><circle cx="16" cy="4" r="3" fill="#257de0" stroke="#000"/><circle cx="27" cy="12" r="3" fill="#257de0" stroke="#000"/>
        <circle cx="23" cy="26" r="3" fill="#257de0" stroke="#000"/><circle cx="9" cy="26" r="3" fill="#257de0" stroke="#000"/><circle cx="5" cy="12" r="3" fill="#257de0" stroke="#000"/>
        <path d="M21 8l-2 3M26 19l-3-1M16 26v-3M7 19l3-1M11 8l2 3" stroke="#555" stroke-width="2"/>`),
    defrag: svg(`<rect x="3" y="4" width="26" height="24" fill="#fff" stroke="#000"/><rect x="5" y="6" width="6" height="6" fill="#257de0"/><rect x="13" y="6" width="6" height="6" fill="#257de0"/>
        <rect x="21" y="6" width="6" height="6" fill="#f47230"/><rect x="5" y="14" width="6" height="6" fill="#f47230"/><rect x="13" y="14" width="6" height="6" fill="#d9d9d9"/>
        <rect x="21" y="14" width="6" height="6" fill="#257de0"/><rect x="5" y="22" width="6" height="4" fill="#d9d9d9"/><rect x="13" y="22" width="6" height="4" fill="#00b894"/>`),
    browser: svg(`<circle cx="16" cy="16" r="13" fill="#1e90ff" stroke="#000"/><path d="M3 16h26M16 3c-5 4-5 22 0 26M16 3c5 4 5 22 0 26" fill="none" stroke="#fff" stroke-width="1.5"/>
        <path d="M6 9h20M6 23h20" fill="none" stroke="#fff" stroke-width="1.2"/><rect x="18" y="18" width="12" height="11" fill="#ffbd2e" stroke="#000"/><rect x="18" y="18" width="12" height="3" fill="#000080"/>`),
    thread: svg(`<path d="M4 8c8 0 8 16 16 16h8M4 16h24M4 24c8 0 8-16 16-16h8" fill="none" stroke="var(--accent,#000080)" stroke-width="2.5"/>`),
    // Встановлювані програми й майстер встановлення
    floppy: svg(`<path d="M4 3h21l3 3v23H4z" fill="#202020" stroke="#000"/><rect x="9" y="3" width="13" height="9" fill="#c0c0c0" stroke="#000"/><rect x="17" y="4" width="3" height="7" fill="#202020"/>
        <rect x="7" y="16" width="18" height="13" fill="#fff" stroke="#000"/><rect x="9" y="19" width="14" height="1" fill="#000080"/><rect x="9" y="22" width="11" height="1" fill="#000080"/>`),
    setup: svg(`<path d="M3 12l13-6 13 6v14l-13 4-13-4z" fill="#c08a4a" stroke="#000"/><path d="M3 12l13 5 13-5M16 17v13" fill="none" stroke="#000"/>
        <path d="M16 6l13 6-13 5L3 12z" fill="#e0b070" stroke="#000"/><rect x="10" y="2" width="12" height="11" fill="#202020" stroke="#000"/><rect x="13" y="2" width="6" height="4" fill="#c0c0c0"/><rect x="12" y="8" width="8" height="5" fill="#fff"/>`),
    programs: svg(`<rect x="2" y="6" width="17" height="21" fill="#c0c0c0" stroke="#000"/><circle cx="10.5" cy="16.5" r="6" fill="#e6e6e6" stroke="#000"/><circle cx="10.5" cy="16.5" r="1.5" fill="#808080"/>
        <path d="M8 12a6 6 0 016 1" fill="none" stroke="#1e90ff" stroke-width="2"/><path d="M21 9h5v-5l5 7-5 7v-5h-5z" fill="#27c93f" stroke="#000"/><path d="M26 20h-5v-4l-5 6 5 6v-4h5z" fill="#e02424" stroke="#000"/>`),
    paint: svg(`<path d="M5 10c0-5 7-7 13-6s10 5 10 10-4 5-7 4-5 1-4 4-2 6-7 5S5 18 5 10z" fill="#f0d9a8" stroke="#000"/><circle cx="11" cy="10" r="2" fill="#e02424"/><circle cx="17" cy="8" r="2" fill="#ffd400"/>
        <circle cx="23" cy="11" r="2" fill="#27c93f"/><circle cx="10" cy="17" r="2" fill="#1e90ff"/><path d="M30 2l-9 15-3-2z" fill="#8b5a2b" stroke="#000"/><path d="M18 15l3 2-2 4c-1 2-4 2-5 1z" fill="#000080" stroke="#000"/>`),
    picture: svg(`<path d="M5 3h15l6 6v20H5z" fill="#fff" stroke="#000"/><path d="M20 3v6h6" fill="#c0c0c0" stroke="#000"/><rect x="8" y="12" width="15" height="13" fill="#80ffff" stroke="#000"/>
        <path d="M8 25l5-7 4 4 2-2 4 5z" fill="#008000"/><circle cx="19" cy="15" r="2" fill="#ffd400"/>`),
    calc: svg(`<rect x="6" y="2" width="20" height="28" fill="#c0c0c0" stroke="#000"/><rect x="9" y="5" width="14" height="6" fill="#d8f0d0" stroke="#000"/><rect x="17" y="7" width="4" height="2" fill="#000"/>
        <rect x="9" y="14" width="4" height="3" fill="#000080"/><rect x="14" y="14" width="4" height="3" fill="#000080"/><rect x="19" y="14" width="4" height="3" fill="#b22222"/>
        <rect x="9" y="19" width="4" height="3" fill="#000080"/><rect x="14" y="19" width="4" height="3" fill="#000080"/><rect x="19" y="19" width="4" height="3" fill="#b22222"/>
        <rect x="9" y="24" width="9" height="3" fill="#000080"/><rect x="19" y="24" width="4" height="3" fill="#b22222"/>`),
    exe: svg(`<rect x="3" y="6" width="26" height="20" fill="#fff" stroke="#000"/><rect x="3" y="6" width="26" height="4" fill="#000080"/><rect x="24" y="7" width="3" height="2" fill="#c0c0c0"/>
        <rect x="6" y="13" width="20" height="10" fill="#c0c0c0"/>`),
    help: svg(`<path d="M4 5h11c1 0 1 1 1 1v22s0-1-1-1H4z" fill="#ffd400" stroke="#000"/><path d="M28 5H17c-1 0-1 1-1 1v22s0-1 1-1h11z" fill="#ffe680" stroke="#000"/>
        <path d="M19 12c0-3 6-3 6 0 0 2-3 2-3 5" fill="none" stroke="#000080" stroke-width="2"/><rect x="21" y="19" width="2" height="2" fill="#000080"/>`),
    // Панель керування: Екран, Миша, Панель задач, Дата і час, Звуки
    display: svg(`<rect x="3" y="3" width="26" height="19" fill="#c0c0c0" stroke="#000"/><rect x="6" y="6" width="20" height="13" fill="#008080"/>
        <rect x="9" y="8" width="11" height="7" fill="#c0c0c0" stroke="#000"/><rect x="9" y="8" width="11" height="2" fill="var(--accent,#000080)"/>
        <rect x="12" y="22" width="8" height="3" fill="#808080"/><rect x="7" y="25" width="18" height="3" fill="#c0c0c0" stroke="#000"/><rect x="21" y="16" width="3" height="2" fill="#ffd400"/>`),
    mouse: svg(`<path d="M16 2c0 3-2 4-2 7" fill="none" stroke="#000"/><path d="M8 13c0-4 3-5 8-5s8 1 8 5v8c0 5-3 9-8 9s-8-4-8-9z" fill="#e6e6e6" stroke="#000"/>
        <path d="M8 16h16M16 8v8" stroke="#000"/><rect x="9" y="9" width="6" height="6" fill="#b5b5b5"/>`),
    taskbar: svg(`<rect x="2" y="6" width="28" height="16" fill="#008080" stroke="#000"/><rect x="2" y="22" width="28" height="5" fill="#c0c0c0" stroke="#000"/>
        <rect x="4" y="23" width="7" height="3" fill="#c0c0c0" stroke="#000"/><rect x="13" y="23" width="8" height="3" fill="#dcdcdc" stroke="#808080"/><rect x="24" y="23" width="5" height="3" fill="#c0c0c0" stroke="#808080"/>
        <rect x="6" y="9" width="12" height="9" fill="#c0c0c0" stroke="#000"/><rect x="6" y="9" width="12" height="2" fill="var(--accent,#000080)"/>`),
    clock: svg(`<circle cx="16" cy="16" r="13" fill="#fff" stroke="#000"/><circle cx="16" cy="16" r="11" fill="none" stroke="#c0c0c0"/>
        <rect x="15" y="5" width="2" height="2" fill="#000"/><rect x="15" y="25" width="2" height="2" fill="#000"/><rect x="5" y="15" width="2" height="2" fill="#000"/><rect x="25" y="15" width="2" height="2" fill="#000"/>
        <path d="M16 16V8M16 16l6 3" stroke="var(--accent,#000080)" stroke-width="2"/>`),
    sound: svg(`<path d="M4 12h6l8-7v22l-8-7H4z" fill="#c0c0c0" stroke="#000"/><rect x="4" y="12" width="6" height="8" fill="#808080"/>
        <path d="M21 11c2 2 2 8 0 10M24 8c4 4 4 12 0 16" fill="none" stroke="var(--accent,#000080)" stroke-width="2"/>`),
    // Стороння веб-програма без власного значка: вікно з «глобусом»
    webapp: svg(`<rect x="2" y="5" width="28" height="22" fill="#fff" stroke="#000"/><rect x="2" y="5" width="28" height="4" fill="var(--accent,#000080)"/>
        <rect x="25" y="6" width="3" height="2" fill="#c0c0c0"/><circle cx="16" cy="18" r="6" fill="#7fdbff" stroke="#000"/>
        <path d="M10 18h12M16 12c-3 3-3 9 0 12M16 12c3 3 3 9 0 12" fill="none" stroke="#000080"/>`),
    // Пакет програми (ZIP-архів): коробка з «блискавкою»
    package: svg(`<path d="M4 11l12-6 12 6v14l-12 5-12-5z" fill="#e8c15a" stroke="#000"/><path d="M4 11l12 6 12-6M16 17v13" fill="none" stroke="#6b4e00"/>
        <rect x="14" y="5" width="4" height="12" fill="#c0c0c0" stroke="#000"/><path d="M14 8h4M14 11h4M14 14h4" stroke="#000"/>
        <path d="M21 20l5-2v4l-5 2z" fill="#1e90ff" stroke="#000"/>`),
};

// Значок встановленої веб-програми — data URL зображення з її пакета (перевіряє сервер, WebApps::iconOrNull)
const IMAGE_DATA = /^data:image\/(png|jpeg|gif|webp|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/]+=*$/;

export const icon = (name, size = 32) => (typeof name === 'string' && IMAGE_DATA.test(name)
    ? `<img class="icon-img" src="${name}" width="${size}" height="${size}" alt="" aria-hidden="true" draggable="false">`
    : (icons[name] ?? icons.file).replace('width="32" height="32"', `width="${size}" height="${size}"`));
