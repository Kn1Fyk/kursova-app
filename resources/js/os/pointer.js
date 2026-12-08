// Слід вказівника миші (Панель керування → Миша): напівпрозорі копії стрілки, що відстають від курсора,
// як на старих РК-екранах, де курсор «губився». Лише для миші (pointer: fine).
import { h } from './ui.js';

const ARROW = '<svg width="12" height="19" viewBox="0 0 12 19" shape-rendering="crispEdges" aria-hidden="true"><path d="M.5.5v15l4-4 3 7 2-1-3-6.5h5.5z" fill="#fff" stroke="#000"/></svg>';
const SPACING = 3; // подій руху між сусідніми копіями

export class PointerTrails {
    constructor() {
        this.length = 0;
        this.ghosts = [];
        this.points = [];
        this.frame = 0;
        this.idle = 0;
        document.addEventListener('pointermove', (e) => this.move(e), { capture: true, passive: true });
    }

    configure(length) {
        const n = matchMedia('(pointer: fine)').matches ? Math.max(0, Math.min(7, Number(length) || 0)) : 0;
        if (n === this.length) return;
        this.ghosts.forEach((g) => g.remove());
        this.ghosts = Array.from({ length: n }, (_, i) => h('div', {
            class: 'trail', 'aria-hidden': 'true', hidden: true, style: `opacity:${(0.8 - (i * 0.6) / n).toFixed(2)}`, html: ARROW,
        }));
        document.body.append(...this.ghosts);
        this.length = n;
        this.points = [];
    }

    move(e) {
        if (!this.length || e.pointerType !== 'mouse') return;
        this.points.unshift([e.clientX, e.clientY]);
        this.points.length = Math.min(this.points.length, this.length * SPACING + 1);
        clearTimeout(this.idle);
        this.idle = setTimeout(() => { this.points = []; this.render(); }, 150);
        this.frame ||= requestAnimationFrame(() => { this.frame = 0; this.render(); });
    }

    render() {
        this.ghosts.forEach((ghost, i) => {
            const p = this.points[(i + 1) * SPACING];
            ghost.hidden = !p;
            if (p) ghost.style.transform = `translate(${p[0]}px, ${p[1]}px)`;
        });
    }
}
