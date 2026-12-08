// Клієнтські сценарії сайту Vikno Academy. Усі перевірки тут — лише для зручності:
// права, ліміти місць і валідацію остаточно перевіряє сервер Laravel.

// Мобільне меню
document.addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-nav-toggle]');
    if (!toggle) return;
    const nav = document.getElementById(toggle.getAttribute('aria-controls'));
    const open = nav.classList.toggle('hidden') === false;
    toggle.setAttribute('aria-expanded', String(open));
});

// Підтвердження небезпечних дій (видалення практикуму, скасування заявки)
document.addEventListener('submit', (event) => {
    const message = event.target.dataset?.confirm;
    if (message && !window.confirm(message)) event.preventDefault();
});

// Попередній перегляд зображення й перевірка розміру до відправки форми
document.querySelectorAll('input[type="file"][data-preview]').forEach((input) => {
    const preview = document.getElementById(input.dataset.preview);
    const empty = preview?.parentElement.querySelector('[data-preview-empty]');
    const error = input.parentElement.querySelector('[data-file-error]');
    const original = preview?.getAttribute('src') ?? '';
    input.addEventListener('change', () => {
        const file = input.files?.[0];
        const tooBig = file && Number(input.dataset.maxBytes) && file.size > Number(input.dataset.maxBytes);
        if (error) {
            error.hidden = !tooBig;
            error.textContent = tooBig ? `Файл ${(file.size / 1048576).toFixed(1).replace('.', ',')} МБ — більше за 2 МБ, сервер його не прийме.` : '';
        }
        if (!preview) return;
        if (file && file.type.startsWith('image/')) {
            preview.src = URL.createObjectURL(file);
            preview.hidden = false;
            if (empty) empty.hidden = true;
        } else {
            preview.src = original;
            preview.hidden = !original;
            if (empty) empty.hidden = Boolean(original);
        }
    });
});

// Лічильник символів опису
document.querySelectorAll('[data-counter]').forEach((field) => {
    const counter = document.getElementById(field.dataset.counter);
    const update = () => { counter.textContent = String(field.value.length); };
    field.addEventListener('input', update);
    update();
});

// Дата завершення за замовчуванням — через 3 години після початку
const startsAt = document.querySelector('input[name="starts_at"]');
const endsAt = document.querySelector('input[name="ends_at"]');
if (startsAt && endsAt) {
    const pad = (n) => String(n).padStart(2, '0');
    const toLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    startsAt.addEventListener('change', () => {
        if (!startsAt.value || (endsAt.value && endsAt.value > startsAt.value)) return;
        const end = new Date(startsAt.value);
        end.setHours(end.getHours() + 3);
        endsAt.value = toLocal(end);
    });
}
