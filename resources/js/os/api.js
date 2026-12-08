// HTTP-клієнт до Laravel: JSON, CSRF-токен із <meta>, обробка завершеного сеансу, скасування (AbortSignal).
const token = () => document.querySelector('meta[name="csrf-token"]')?.content ?? '';

export class ApiError extends Error {
    constructor(message, status, data) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.data = data;
    }
}

export async function api(method, url, body, { signal } = {}) {
    const res = await fetch(url, {
        method,
        signal,
        credentials: 'same-origin',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'X-CSRF-TOKEN': token(),
            'X-Requested-With': 'XMLHttpRequest',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data = null;
    try { data = await res.json(); } catch { /* порожня відповідь */ }

    if (res.status === 401 || res.status === 419) {
        location.href = '/login';
        throw new ApiError('Сеанс завершено', res.status, data);
    }
    if (!res.ok) {
        const first = data?.errors ? Object.values(data.errors)[0]?.[0] : null;
        throw new ApiError(first || data?.message || `Помилка HTTP ${res.status}`, res.status, data);
    }
    return data;
}

// Події ядра для журналу (не блокують інтерфейс і не показують помилок користувачу)
export function logEvent(type, message) {
    api('POST', '/api/events', { type, message: String(message).slice(0, 200) }).catch(() => {});
}
