import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Card } from '@capsa/shared';
import { playSound } from '../audio/sound';
import { PlayingCard } from './PlayingCard';
import { Crown } from './win/Crown';
import styles from './WinCelebration.module.css';

export interface WinCelebrationOptions {
  /** Big gold headline; defaults to "MENANG!". */
  title?: string;
  /** Pill under the headline, e.g. "+150 chip". */
  detail?: string;
  /** Longer show with more coins and a bigger fanfare (blackjack, royal flush, ...). */
  big?: boolean;
  /** Short show for small, frequent wins. */
  brief?: boolean;
  /** Showpiece above the headline: a crown that drops in, or stacks of chips. */
  piece?: 'crown' | 'chips';
  /** Winning cards, thrown down one by one above the headline (instead of `piece`). */
  cards?: readonly Card[];
}

interface Shown extends WinCelebrationOptions {
  id: number;
  title: string;
  big: boolean;
  ms: number;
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

const BRIEF_SHOW_MS = 1850;
const SHOW_MS = 2900;
const BIG_SHOW_MS = 3800;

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
      const ms = big ? BIG_SHOW_MS : options.brief ? BRIEF_SHOW_MS : SHOW_MS;
      setShown({ ...options, id, title: options.title ?? 'MENANG!', big, ms });
      playSound(big ? 'bigwin' : 'win');
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setShown((s) => (s?.id === id ? null : s)), ms);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      window.clearTimeout(timer);
    };
  }, []);

  const showId = shown?.id;
  const big = shown?.big ?? false;
  const ms = shown?.ms ?? SHOW_MS;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (showId === undefined || !canvas || prefersReducedMotion()) return;
    return runShower(canvas, big, ms - 300);
  }, [showId, big, ms]);

  // The backdrop holds still behind the show (TableAmbience.module.css), leaving the device free to draw it smoothly.
  const showing = shown !== null;
  useEffect(() => {
    if (!showing) return;
    document.documentElement.dataset.celebrating = '';
    return () => {
      delete document.documentElement.dataset.celebrating;
    };
  }, [showing]);

  if (!shown) return null;
  return (
    <div
      key={shown.id}
      className={`${styles.overlay} ${shown.big ? styles.big : ''}`}
      style={{ '--show': `${shown.ms}ms` } as CSSProperties}
      role="status"
      aria-live="polite"
    >
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
      <div className={styles.banner}>
        <span className={styles.rays} aria-hidden="true" />
        {shown.cards?.length ? (
          <ThrownCards cards={shown.cards} />
        ) : shown.piece === 'crown' ? (
          <span className={styles.crownDrop} aria-hidden="true">
            <span className={styles.shock} />
            <Crown className={styles.crown} />
          </span>
        ) : shown.piece === 'chips' ? (
          <ChipTowers />
        ) : null}
        <span className={styles.title}>
          {/* The outline is its own layer: stroking the gradient text would show every overlap inside the letters. */}
          <span className={styles.titleEdge} aria-hidden="true">
            {shown.title}
          </span>
          <span className={styles.titleFill}>{shown.title}</span>
        </span>
        {shown.detail && <span className={styles.detail}>{shown.detail}</span>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- showpieces

function ThrownCards({ cards }: { cards: readonly Card[] }) {
  const middle = (cards.length - 1) / 2;
  return (
    <span className={styles.cards} style={{ '--count': cards.length } as CSSProperties} aria-hidden="true">
      {cards.map((card, i) => (
        <span
          key={card.id}
          className={styles.thrown}
          style={{ '--i': i, '--rot': `${(i - middle) * 7}deg`, '--drop': `${Math.abs(i - middle) ** 2 * 4}px` } as CSSProperties}
        >
          <PlayingCard card={card} size="table" />
        </span>
      ))}
    </span>
  );
}

/** Chips per stack and their colour. */
const TOWERS = [
  { height: 4, color: '#2f6fd6' },
  { height: 7, color: '#d63b3b' },
  { height: 5, color: '#1f9d55' },
];

function ChipTowers() {
  return (
    <span className={styles.towers} aria-hidden="true">
      {TOWERS.map((tower, t) => (
        <span key={tower.color} className={styles.tower}>
          {Array.from({ length: tower.height }, (_, i) => (
            <svg key={i} className={styles.towerChip} style={{ '--n': i, '--i': i * 3 + t } as CSSProperties} viewBox="0 0 60 32">
              <path d="M2,14 V20 A28,11 0 0 0 58,20 V14 Z" fill={tower.color} stroke="#1a120a" strokeWidth="1.5" />
              <path d="M9,21 v6 l8,2.4 v-6 Z M26,25 v6 h8 v-6 Z M43,23.4 v6 l8,-2.4 v-6 Z" fill="#fff" />
              <ellipse cx="30" cy="13" rx="28" ry="11" fill={tower.color} stroke="#1a120a" strokeWidth="1.5" />
              <ellipse cx="30" cy="13" rx="23" ry="8.6" fill="none" stroke="#fff" strokeWidth="3.4" strokeDasharray="8 8" />
            </svg>
          ))}
        </span>
      ))}
    </span>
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
function runShower(canvas: HTMLCanvasElement, big: boolean, duration: number): () => void {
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
