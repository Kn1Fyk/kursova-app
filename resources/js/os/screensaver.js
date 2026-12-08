// Заставки екрана (Властивості екрана → Заставка). Заставка запускається після простою як окремий процес ядра:
// її видно в Диспетчері завдань, а час ЦП кожного кадру рахується через kernel.track, як для програм.
import { kernel } from './kernel.js';
import { h } from './ui.js';

const rand = (min, max) => min + Math.random() * (max - min);

/** Розмір полотна = розмір на екрані (без devicePixelRatio: пікселі навмисно «старі»). */
function fit(canvas) {
    const width = Math.max(1, Math.round(canvas.clientWidth || canvas.width));
    const height = Math.max(1, Math.round(canvas.clientHeight || canvas.height));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
}

/** Віконце з хрестовиною й чотирма шибками — «логотип» Vikno для літаючих віконець. */
function drawVikno(g, x, y, size, color) {
    const bar = Math.max(1, size * 0.12);
    const pane = (size - 3 * bar) / 2;
    g.fillStyle = color;
    g.fillRect(x, y, size, size);
    g.fillStyle = '#7fdbff';
    for (const [col, row] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        g.fillRect(x + bar + col * (pane + bar), y + bar + row * (pane + bar), pane, pane);
    }
    g.fillStyle = 'rgba(255, 255, 255, .6)';
    g.fillRect(x + bar + pane * 0.15, y + bar + pane * 0.15, pane * 0.3, pane * 0.3);
}

const SAVERS = {
    blank: () => (g, w, hgt) => {
        g.fillStyle = '#000';
        g.fillRect(0, 0, w, hgt);
    },

    stars: () => {
        const respawn = (s, z = 1) => Object.assign(s, { x: rand(-1, 1), y: rand(-1, 1), z });
        const stars = Array.from({ length: 220 }, () => respawn({}, rand(0.05, 1)));
        return (g, w, hgt, dt) => {
            g.fillStyle = '#000';
            g.fillRect(0, 0, w, hgt);
            const scale = Math.max(w, hgt) / 4;
            for (const s of stars) {
                s.z -= dt * 0.00035;
                if (s.z <= 0.02) respawn(s);
                const x = w / 2 + (s.x / s.z) * scale;
                const y = hgt / 2 + (s.y / s.z) * scale;
                if (x < 0 || y < 0 || x > w || y > hgt) {
                    respawn(s);
                    continue;
                }
                const size = Math.max(1, (1 - s.z) * 3 * Math.max(1, scale / 150));
                const c = Math.round(110 + (1 - s.z) * 145);
                g.fillStyle = `rgb(${c},${c},${c})`;
                g.fillRect(x, y, size, size);
            }
        };
    },

    flying: () => {
        const colors = ['#ff5f56', '#27c93f', '#3b82f6', '#ffd400', '#c0c0c0', '#ff8fd8'];
        const respawn = (it, z = 1) => Object.assign(it, { x: rand(-1, 1), y: rand(-1, 1), z, color: colors[Math.floor(Math.random() * colors.length)] });
        const items = Array.from({ length: 16 }, () => respawn({}, rand(0.15, 1)));
        return (g, w, hgt, dt) => {
            g.fillStyle = '#000';
            g.fillRect(0, 0, w, hgt);
            const scale = Math.min(w, hgt) / 2;
            items.sort((a, b) => b.z - a.z); // спершу далекі
            for (const it of items) {
                it.z -= dt * 0.00022;
                const size = (scale * 0.16) / Math.max(it.z, 0.05);
                const x = w / 2 + (it.x / it.z) * scale;
                const y = hgt / 2 + (it.y / it.z) * scale;
                if (it.z <= 0.05 || x < -size || y < -size || x > w + size || y > hgt + size) {
                    respawn(it);
                    continue;
                }
                drawVikno(g, x - size / 2, y - size / 2, size, it.color);
            }
        };
    },

    lines: () => {
        const shapes = [0, 180].map((hue) => ({
            hue, acc: 0, trail: [],
            points: Array.from({ length: 4 }, () => ({ x: Math.random(), y: Math.random(), vx: rand(-1, 1) * 0.0003, vy: rand(-1, 1) * 0.0003 })),
        }));
        return (g, w, hgt, dt) => {
            g.fillStyle = '#000';
            g.fillRect(0, 0, w, hgt);
            for (const s of shapes) {
                for (const p of s.points) {
                    p.x += p.vx * dt;
                    p.y += p.vy * dt;
                    if (p.x < 0 || p.x > 1) { p.vx = -p.vx; p.x = Math.min(1, Math.max(0, p.x)); }
                    if (p.y < 0 || p.y > 1) { p.vy = -p.vy; p.y = Math.min(1, Math.max(0, p.y)); }
                }
                s.hue = (s.hue + dt * 0.02) % 360;
                s.acc += dt;
                if (s.acc >= 45 || !s.trail.length) {
                    s.acc = 0;
                    s.trail.unshift(s.points.map((p) => [p.x * w, p.y * hgt]));
                    s.trail.length = Math.min(s.trail.length, 8);
                }
                s.trail.forEach((poly, i) => {
                    g.strokeStyle = `hsla(${s.hue}, 100%, 60%, ${1 - i / s.trail.length})`;
                    g.lineWidth = 1;
                    g.beginPath();
                    poly.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y)));
                    g.closePath();
                    g.stroke();
                });
            }
        };
    },

    marquee: ({ text }) => {
        let x = null;
        let y = 0.5;
        return (g, w, hgt, dt) => {
            const size = Math.max(14, Math.round(hgt / 8));
            g.fillStyle = '#000';
            g.fillRect(0, 0, w, hgt);
            g.font = `italic 700 ${size}px "Times New Roman", Georgia, serif`;
            g.textBaseline = 'middle';
            const width = g.measureText(text).width;
            if (x === null || x < -width) {
                x = w;
                y = rand(0.2, 0.8);
            }
            x -= dt * (w / 7000); // екран — приблизно за 7 секунд
            g.fillStyle = '#ffff00';
            g.fillText(text, x, y * hgt);
        };
    },
};

/** Заставка на полотні: frame(now) малює наступний кадр (використовують і повноекранний режим, і попередній перегляд). */
export function createSaver(kind, canvas, { text = 'Vikno OS' } = {}) {
    const draw = (SAVERS[kind] ?? SAVERS.blank)({ text: text || 'Vikno OS' });
    const g = canvas.getContext('2d');
    let last = null;
    return {
        frame(now) {
            fit(canvas);
            const dt = last === null ? 16 : Math.min(100, now - last);
            last = now;
            draw(g, canvas.width, canvas.height, dt);
        },
    };
}

/** Облік простою і запуск заставки. */
export class ScreenSaverManager {
    constructor() {
        this.kind = 'none';
        this.waitMs = 5 * 60000;
        this.text = 'Vikno OS';
        this.lastInput = performance.now();
        this.proc = null;
        this.startedAt = 0;
        this.origin = null;
        const activity = (e) => this.activity(e);
        // Перехоплення на document: поки заставка на екрані, перша дія лише прибирає її і далі не йде
        for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, activity, true);
        for (const type of ['pointermove', 'wheel', 'touchstart']) document.addEventListener(type, activity, { capture: true, passive: true });
        document.addEventListener('visibilitychange', () => { if (!document.hidden) this.lastInput = performance.now(); });
        kernel.interval(kernel.system.shell, () => this.check(), 1000);
    }

    configure(s) {
        this.kind = s.screensaver ?? 'none';
        this.waitMs = Math.max(1, Number(s.screensaver_wait) || 5) * 60000;
        this.text = s.screensaver_text || 'Vikno OS';
        this.lastInput = performance.now();
    }

    check() {
        if (this.proc || this.kind === 'none' || kernel.panicked || document.hidden) return;
        if (performance.now() - this.lastInput >= this.waitMs) this.start();
    }

    activity(e) {
        this.lastInput = performance.now();
        if (!this.proc) return;
        if (e.type === 'pointermove') {
            // Дрібне тремтіння миші заставку не прибирає
            this.origin ??= [e.clientX, e.clientY];
            if (Math.hypot(e.clientX - this.origin[0], e.clientY - this.origin[1]) < 8) return;
        }
        if (e.type === 'keydown' || e.type === 'pointerdown') {
            e.preventDefault();
            e.stopPropagation();
        }
        // Пів секунди після запуску (кнопка «Перегляд») рух не рахується
        if (performance.now() - this.startedAt < 500) return;
        this.stop();
    }

    start({ kind = this.kind } = {}) {
        if (this.proc || !kind || kind === 'none') return null;
        const label = kernel.boot.screensavers?.[kind] ?? kind;
        const proc = kernel.spawn({ appId: 'screensaver', name: `Заставка «${label}»`, icon: 'display', parent: kernel.system.shell });
        const canvas = h('canvas', { 'aria-hidden': 'true' });
        const overlay = h('div', { class: 'saver', role: 'presentation' }, canvas);
        document.body.append(overlay);
        const saver = createSaver(kind, canvas, { text: this.text });
        let raf = 0;
        const step = kernel.track(proc, (now) => {
            saver.frame(now);
            raf = requestAnimationFrame(step);
        });
        raf = requestAnimationFrame(step);
        this.proc = proc;
        this.startedAt = performance.now();
        this.origin = null;
        kernel.log(`Заставка «${label}» запущена: PID ${proc.pid}`);
        kernel.onExit(proc, () => {
            cancelAnimationFrame(raf);
            // Прозорий «щит» ще мить ловить клацання, яке розбудило систему, — щоб воно не натиснуло щось під заставкою
            overlay.classList.add('gone');
            setTimeout(() => overlay.remove(), 400);
            if (this.proc === proc) this.proc = null;
            this.lastInput = performance.now();
        });
        return proc;
    }

    stop() {
        if (this.proc) kernel.exit(this.proc.pid);
    }
}
