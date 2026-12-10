import { useEffect, useRef, useState } from 'react';
import { playSound } from '../audio/sound';
import styles from './WinCelebration.module.css';

export interface WinCelebrationOptions {
  /** Big gold headline; defaults to "MENANG!". */
  title?: string;
  /** Pill under the headline, e.g. "+150 chip". */
  detail?: string;
  /** Longer show with more coins and a bigger fanfare (blackjack, royal flush, ...). */
  big?: boolean;
}

interface Shown {
  id: number;
  title: string;
  detail: string | undefined;
  big: boolean;
}

const listeners = new Set<(options: WinCelebrationOptions) => void>();

/**
 * Celebrate a win on whatever screen is showing. Call it only once per win (the games pair it with
 * `awardDiamonds`, which is already once-only), so a refresh or reconnect never replays it.
 */
export function celebrateWin(options: WinCelebrationOptions = {}): void {
  for (const listener of listeners) listener(options);
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

const SHOW_MS = 2600;
const BIG_SHOW_MS = 3400;

/** Full-screen win overlay (headline, coin and confetti shower, fanfare). It never blocks taps. */
export function WinCelebration() {
  const [shown, setShown] = useState<Shown | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let counter = 0;
    let timer: number | undefined;
    const listener = (options: WinCelebrationOptions) => {
      const id = ++counter;
      const big = options.big === true;
      setShown({ id, title: options.title ?? 'MENANG!', detail: options.detail, big });
      playSound(big ? 'bigwin' : 'win');
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setShown((s) => (s?.id === id ? null : s)), big ? BIG_SHOW_MS : SHOW_MS);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      window.clearTimeout(timer);
    };
  }, []);

  const showId = shown?.id;
  const big = shown?.big ?? false;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (showId === undefined || !canvas || prefersReducedMotion()) return;
    return runShower(canvas, big);
  }, [showId, big]);

  if (!shown) return null;
  return (
    <div key={shown.id} className={`${styles.overlay} ${shown.big ? styles.big : ''}`} role="status" aria-live="polite">
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
      <div className={styles.banner}>
        <span className={styles.rays} aria-hidden="true" />
        <span className={styles.title}>{shown.title}</span>
        {shown.detail && <span className={styles.detail}>{shown.detail}</span>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- coin & confetti shower

type Kind = 'coin' | 'chip' | 'confetti';

interface Particle {
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  /** Flip phase: coins and confetti turn over as they fall. */
  flip: number;
  vflip: number;
  size: number;
  color: string;
}

const CONFETTI = ['#ffd75e', '#ff6b6b', '#4dd4ac', '#5ab0ff', '#c084fc', '#fff4d7'];
const CHIPS = ['#d63b3b', '#2f6fd6', '#1f9d55', '#7a4cc2', '#24242b'];

function pick<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)]!;
}

function makeParticle(kind: Kind, x: number, y: number, vx: number, vy: number, scale: number): Particle {
  const size = (kind === 'confetti' ? 5 + Math.random() * 5 : 9 + Math.random() * 6) * scale;
  return {
    kind,
    x,
    y,
    vx,
    vy,
    rot: Math.random() * Math.PI * 2,
    vr: (Math.random() - 0.5) * 8,
    flip: Math.random() * Math.PI * 2,
    vflip: 6 + Math.random() * 8,
    size,
    color: kind === 'chip' ? pick(CHIPS) : kind === 'confetti' ? pick(CONFETTI) : '#ffd75e',
  };
}

function drawParticle(ctx: CanvasRenderingContext2D, p: Particle): void {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  const turn = Math.cos(p.flip);
  if (p.kind === 'confetti') {
    ctx.scale(1, Math.max(0.15, Math.abs(turn)));
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
  } else if (p.kind === 'coin') {
    ctx.scale(Math.max(0.12, Math.abs(turn)), 1);
    ctx.beginPath();
    ctx.arc(0, 0, p.size, 0, Math.PI * 2);
    ctx.fillStyle = turn > 0 ? '#ffd75e' : '#e9a929';
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, p.size * 0.16);
    ctx.strokeStyle = '#a8650f';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, p.size * 0.6, 0, Math.PI * 2);
    ctx.strokeStyle = '#fff1b0';
    ctx.lineWidth = Math.max(1, p.size * 0.1);
    ctx.stroke();
  } else {
    ctx.scale(1, Math.max(0.2, Math.abs(turn)));
    ctx.beginPath();
    ctx.arc(0, 0, p.size, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.setLineDash([p.size * 0.45, p.size * 0.45]);
    ctx.lineWidth = p.size * 0.28;
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, p.size * 0.82, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Burst of coins, chips and confetti from the headline; a big win also rains from the top. */
function runShower(canvas: HTMLCanvasElement, big: boolean): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const scale = Math.min(1.4, Math.max(0.75, Math.min(w, h) / 620));
  const particles: Particle[] = [];
  const cx = w / 2;
  const cy = h * 0.4;
  const burst = big ? 120 : 75;
  for (let i = 0; i < burst; i++) {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.15;
    const speed = (480 + Math.random() * 620) * scale;
    const kind: Kind = i % 3 === 0 ? 'coin' : i % 3 === 1 ? 'confetti' : Math.random() < 0.5 ? 'chip' : 'confetti';
    particles.push(makeParticle(kind, cx + (Math.random() - 0.5) * 60 * scale, cy, Math.cos(angle) * speed, Math.sin(angle) * speed, scale));
  }
  if (big) {
    for (let i = 0; i < 90; i++) {
      const kind: Kind = i % 2 === 0 ? 'coin' : 'confetti';
      particles.push(makeParticle(kind, Math.random() * w, -Math.random() * h * 0.6, (Math.random() - 0.5) * 80, 120 + Math.random() * 220, scale));
    }
  }

  const duration = big ? BIG_SHOW_MS - 300 : SHOW_MS - 300;
  const gravity = 1250 * scale;
  let start = 0;
  let last = 0;
  let raf = 0;
  const frame = (now: number) => {
    if (!start) start = last = now;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const elapsed = now - start;
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = Math.min(1, Math.max(0, (duration - elapsed) / 600));
    for (const p of particles) {
      const drag = p.kind === 'confetti' ? 0.985 : 0.995;
      p.vx *= drag;
      p.vy = p.vy * drag + gravity * dt * (p.kind === 'confetti' ? 0.55 : 1);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.flip += p.vflip * dt;
      if (p.y < h + 40) drawParticle(ctx, p);
    }
    if (elapsed < duration) raf = requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, w, h);
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}
