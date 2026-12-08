import { Shell } from './os/shell.js';

// Vikno OS — віртуальний лабораторний стенд на /desktop. Повне завантаження (POST, меню boot.ini) —
// при першому відкритті вкладки і після «Перезавантаження»; далі в цій вкладці — швидке, з тим самим пунктом меню.
const root = document.getElementById('desktop');
if (root) {
    const boot = JSON.parse(document.getElementById('os-boot').textContent);
    const forced = sessionStorage.getItem('vikno.reboot') === '1';
    const quiet = new URLSearchParams(location.search).has('nosplash') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const full = forced || (!quiet && !sessionStorage.getItem('vikno.booted'));
    sessionStorage.setItem('vikno.booted', '1');
    sessionStorage.removeItem('vikno.reboot');
    window.vikno = new Shell(root, boot);
    window.vikno.start({ full });
}
