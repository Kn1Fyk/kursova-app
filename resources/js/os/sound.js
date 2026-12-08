// Звукові схеми (Панель керування → Звуки). Звуки синтезуються Web Audio API, тож аудіофайли не потрібні.
// Браузер дозволяє звук лише після першої дії користувача на сторінці — до того події «мовчать».
import { kernel } from './kernel.js';

/** Події, яким можна призначити звук (як «Події» у властивостях звуку Windows 95). */
export const SOUND_EVENTS = {
    startup: 'Запуск Vikno OS',
    info: 'Зірочка (повідомлення)',
    question: 'Питання',
    warning: 'Оклик (попередження)',
    error: 'Критична помилка',
    minimize: 'Згортання вікна',
    maximize: 'Розгортання вікна',
    restore: 'Відновлення вікна',
    install: 'Встановлення завершено',
};

// Нота: [частота Гц, початок с, тривалість с, форма хвилі]
const SCHEMES = {
    classic: {
        startup: [[392, 0, 0.18, 'triangle'], [523, 0.16, 0.18, 'triangle'], [659, 0.32, 0.18, 'triangle'], [784, 0.48, 0.5, 'triangle'], [523, 0.48, 0.5, 'sine']],
        info: [[880, 0, 0.12, 'sine'], [1320, 0.09, 0.18, 'sine']],
        question: [[660, 0, 0.12, 'sine'], [880, 0.12, 0.2, 'sine']],
        warning: [[523, 0, 0.12, 'square'], [523, 0.16, 0.16, 'square']],
        error: [[196, 0, 0.18, 'square'], [147, 0.18, 0.3, 'square']],
        minimize: [[700, 0, 0.07, 'sine'], [420, 0.05, 0.08, 'sine']],
        maximize: [[420, 0, 0.07, 'sine'], [700, 0.05, 0.08, 'sine']],
        restore: [[560, 0, 0.08, 'sine']],
        install: [[523, 0, 0.12, 'triangle'], [659, 0.1, 0.12, 'triangle'], [784, 0.2, 0.12, 'triangle'], [1047, 0.3, 0.35, 'triangle']],
    },
    chimes: {
        startup: [[1047, 0, 0.9, 'sine'], [1319, 0.22, 0.9, 'sine'], [1568, 0.44, 1.1, 'sine'], [2093, 0.66, 1.2, 'sine']],
        info: [[1568, 0, 0.6, 'sine']],
        question: [[1319, 0, 0.5, 'sine'], [1760, 0.16, 0.6, 'sine']],
        warning: [[988, 0, 0.5, 'sine'], [988, 0.2, 0.6, 'sine']],
        error: [[740, 0, 0.6, 'sine'], [554, 0.18, 0.8, 'sine']],
        minimize: [[2093, 0, 0.25, 'sine']],
        maximize: [[2637, 0, 0.25, 'sine']],
        restore: [[2349, 0, 0.25, 'sine']],
        install: [[1047, 0, 0.7, 'sine'], [1568, 0.15, 0.7, 'sine'], [2093, 0.3, 1, 'sine']],
    },
};

let audio = null;

/** Чи призначено звук події у схемі. */
export const hasSound = (scheme, event) => Boolean(SCHEMES[scheme]?.[event]);

/**
 * Програвання звуку події. scheme — для кнопки «Перевірити» в налаштуваннях; типово — зі сеансу.
 * Повертає false, якщо звук вимкнено або браузер ще не дозволяє відтворення.
 */
export function play(event, scheme = kernel.session?.settings?.sound_scheme ?? 'none') {
    const notes = SCHEMES[scheme]?.[event];
    if (!notes || typeof AudioContext === 'undefined') return false;
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return false;
    try {
        audio ??= new AudioContext();
        if (audio.state === 'suspended') audio.resume();
        const t0 = audio.currentTime + 0.02;
        for (const [freq, start, duration, type] of notes) {
            const osc = audio.createOscillator();
            const gain = audio.createGain();
            osc.type = type;
            osc.frequency.value = freq;
            // Огинаюча: швидка атака й експоненційне згасання — без клацань на краях
            gain.gain.setValueAtTime(0.0001, t0 + start);
            gain.gain.exponentialRampToValueAtTime(type === 'square' ? 0.05 : 0.14, t0 + start + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + start + duration);
            osc.connect(gain).connect(audio.destination);
            osc.start(t0 + start);
            osc.stop(t0 + start + duration + 0.05);
        }
        return true;
    } catch {
        return false;
    }
}
