/* Review-system dual particle engine:
 * 1. Lightweight per-card Canvas particle layer (stars 4–5, done burst)
 * 2. 16-square DOM .fx-bit burst on 5-star click (preserved from reference)
 * Strictly disabled under prefers-reduced-motion: reduce (zero canvas, rAF, timers). */

export type ParticleShape = 'star' | 'dot' | 'line';

export interface CanvasBurstOptions {
  count?: number;
  power?: number;
  size?: number;
  gravity?: number;
  drag?: number;
  upward?: boolean;
  colors?: string[];
  shapes?: ParticleShape[];
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  rotation: number;
  spin: number;
  size: number;
  life: number;
  color: string;
  shape: ParticleShape;
  points: number;
  glow: number;
}

export function prefersReducedMotion(): boolean {
  return Boolean(
    typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function isElementVisible(el: Element | null | undefined): el is HTMLElement {
  return Boolean(el && el.getClientRects().length > 0);
}

function resolveColor(value: string, host: HTMLElement): string {
  if (!value) return '#d6ef83';
  if (value.startsWith('var(')) {
    const name = value.slice(4, -1).trim();
    return getComputedStyle(host).getPropertyValue(name).trim() || '#d6ef83';
  }
  return value;
}

function starPath(ctx: CanvasRenderingContext2D, outer: number, inner: number, points = 4): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const radius = i % 2 ? inner : outer;
    const angle = (Math.PI * i) / points - Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawParticle(ctx: CanvasRenderingContext2D, p: Particle): void {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rotation);
  ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 10));
  ctx.fillStyle = p.color;
  ctx.strokeStyle = p.color;
  ctx.shadowColor = p.color;
  ctx.shadowBlur = p.glow;

  if (p.shape === 'star') {
    starPath(ctx, p.size, p.size * 0.34, p.points);
    ctx.fill();
  } else if (p.shape === 'line') {
    ctx.lineWidth = Math.max(1, p.size * 0.24);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-p.size, 0);
    ctx.lineTo(p.size, 0);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, p.size * 0.48, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export interface ParticleController {
  burstCanvas: (anchor: Element, options?: CanvasBurstOptions) => void;
  burstSquares: (anchor: Element) => void;
  hasActiveRaf: () => boolean;
  destroy: () => void;
}

export function createParticleController(host: HTMLElement): ParticleController {
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let resizeListener: (() => void) | null = null;
  let particles: Particle[] = [];
  let raf = 0;
  let last = 0;
  let w = 0;
  let h = 0;
  let destroyed = false;
  const squareTimers = new Set<number>();
  const squareEls = new Set<HTMLElement>();

  function resize(): void {
    if (!canvas || !ctx || destroyed) return;
    const rect = host.getBoundingClientRect();
    w = rect.width;
    h = rect.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function ensureCanvas(): CanvasRenderingContext2D | null {
    if (destroyed || prefersReducedMotion()) return null;
    if (ctx && canvas) return ctx;
    if (getComputedStyle(host).position === 'static') {
      host.style.position = 'relative';
    }
    const created = document.createElement('canvas');
    created.className = 'fx-particle-canvas';
    created.setAttribute('aria-hidden', 'true');
    const context = created.getContext('2d');
    if (!context) return null;

    host.appendChild(created);
    canvas = created;
    ctx = context;

    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(host);
    } else {
      resizeListener = resize;
      window.addEventListener('resize', resizeListener, { passive: true });
    }
    resize();
    return ctx;
  }

  function startLoop(): void {
    if (raf || destroyed || !ctx) return;
    last = performance.now();
    const frame = (now: number) => {
      if (destroyed || !ctx) {
        raf = 0;
        return;
      }
      const dt = Math.min(0.8, Math.max(0.2, (now - last) / 16.667));
      last = now;
      ctx.clearRect(0, 0, w, h);

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0 || p.y > h + 180) {
          particles.splice(i, 1);
          continue;
        }
        const drag = Math.pow(p.drag, dt);
        p.vx *= drag;
        p.vy = p.vy * drag + p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rotation += p.spin * dt;
        drawParticle(ctx, p);
      }

      if (particles.length > 0) {
        raf = window.requestAnimationFrame(frame);
      } else {
        raf = 0;
        ctx.clearRect(0, 0, w, h);
      }
    };
    raf = window.requestAnimationFrame(frame);
  }

  function burstCanvas(anchor: Element, options: CanvasBurstOptions = {}): void {
    if (destroyed || prefersReducedMotion()) return;
    if (!isElementVisible(anchor) || !isElementVisible(host)) return;
    const context = ensureCanvas();
    if (!context) return;

    const a = anchor.getBoundingClientRect();
    const hr = host.getBoundingClientRect();
    const count = options.count ?? 18;
    const colors = (options.colors ?? ['var(--star-active)', 'var(--accent-lime)', 'var(--green)']).map(c =>
      resolveColor(c, host)
    );
    const shapes: ParticleShape[] = options.shapes ?? ['star', 'dot', 'line'];
    const power = options.power ?? 1;
    const originX = a.left - hr.left + a.width / 2;
    const originY = a.top - hr.top + a.height / 2;

    for (let i = 0; i < count; i++) {
      const angle = options.upward
        ? -Math.PI * (0.12 + Math.random() * 0.76)
        : (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.28;
      const speed = (1.8 + Math.random() * 4.2) * power;
      particles.push({
        x: originX + (Math.random() - 0.5) * 10,
        y: originY + (Math.random() - 0.5) * 8,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (options.upward ? 0.55 : 0),
        gravity: options.gravity ?? 0.14,
        drag: options.drag ?? 0.986,
        rotation: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 0.24,
        size: (options.size ?? 5) * (0.55 + Math.random() * 0.9),
        life: 48 + Math.random() * 28,
        color: colors[i % colors.length],
        shape: shapes[i % shapes.length],
        points: i % 3 === 0 ? 5 : 4,
        glow: 5 + Math.random() * 7
      });
    }
    startLoop();
  }

  function burstSquares(anchor: Element): void {
    if (destroyed || prefersReducedMotion()) return;
    if (!isElementVisible(anchor) || !isElementVisible(host)) return;
    const a = anchor.getBoundingClientRect();
    const hr = host.getBoundingClientRect();
    const colors = ['var(--star-active)', '#d6ef83', '#7ae5aa'];
    const cx = a.left - hr.left + a.width / 2;
    const cy = a.top - hr.top + a.height / 2;

    for (let i = 0; i < 16; i++) {
      const bit = document.createElement('i');
      const angle = (i / 16) * Math.PI * 2;
      const dist = 36 + Math.random() * 48;
      bit.className = 'fx-bit';
      bit.setAttribute('aria-hidden', 'true');
      bit.style.left = `${cx}px`;
      bit.style.top = `${cy}px`;
      bit.style.background = colors[i % 3];
      bit.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
      bit.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);
      host.appendChild(bit);
      squareEls.add(bit);
      const timer = window.setTimeout(() => {
        squareTimers.delete(timer);
        squareEls.delete(bit);
        bit.remove();
      }, 950);
      squareTimers.add(timer);
    }
  }

  function destroy(): void {
    destroyed = true;
    if (raf) {
      window.cancelAnimationFrame(raf);
      raf = 0;
    }
    particles = [];
    for (const timer of squareTimers) {
      window.clearTimeout(timer);
    }
    squareTimers.clear();
    for (const el of squareEls) {
      el.remove();
    }
    squareEls.clear();
    resizeObserver?.disconnect();
    resizeObserver = null;
    if (resizeListener) {
      window.removeEventListener('resize', resizeListener);
      resizeListener = null;
    }
    canvas?.remove();
    canvas = null;
    ctx = null;
  }

  return {
    burstCanvas,
    burstSquares,
    hasActiveRaf: () => raf !== 0,
    destroy
  };
}
