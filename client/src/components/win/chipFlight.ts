import type { RefObject } from 'react';
import { playSound } from '../../audio/sound';
import { CHIP_COLORS } from '../blackjack/parts';
import styles from './chipFlight.module.css';

/*
 * Winnings that visibly travel across the table (pot → winner, dealer → bet). Places on the table
 * are marked with `data-fly="name"`; the chips are drawn in an empty `<FlightLayer>` element that
 * covers the same positioned parent, so React never sees them.
 */

export interface FlightOptions {
  /** Wait before the first chip leaves (ms). */
  delay?: number;
  /** Text that floats up where the chips land, e.g. "+150". */
  label?: string;
  count?: number;
}

const COLORS = Object.values(CHIP_COLORS);
const FLIGHT_MS = 620;
const STAGGER_MS = 42;

/** Class for the element handed to `flyChips`; its parent must be positioned. */
export const flightLayerClass = styles.layer!;

function reducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/** Sends a stream of chips from one marked place to another. Does nothing if either is missing. */
export function flyChips(layerRef: RefObject<HTMLElement | null>, from: string, to: string, options: FlightOptions = {}): void {
  const { delay = 0, label, count = 12 } = options;
  window.setTimeout(() => {
    const layer = layerRef.current;
    const scope = layer?.parentElement;
    const source = scope?.querySelector(`[data-fly="${from}"]`);
    const target = scope?.querySelector(`[data-fly="${to}"]`);
    if (!layer || !source || !target) return;

    // The page may be zoomed (uiScale.ts): turn screen distances into this layer's own pixels.
    const box = layer.getBoundingClientRect();
    if (box.width === 0) return;
    const ratio = layer.offsetWidth / box.width;
    const centre = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: (r.left + r.width / 2 - box.left) * ratio, y: (r.top + r.height / 2 - box.top) * ratio };
    };
    const a = centre(source);
    const b = centre(target);
    const calm = reducedMotion();

    if (!calm) {
      const lift = 40 + Math.hypot(b.x - a.x, b.y - a.y) * 0.16;
      for (let i = 0; i < count; i++) {
        const chip = document.createElement('span');
        chip.className = styles.chip!;
        chip.style.setProperty('--chip', COLORS[i % COLORS.length]!);
        layer.append(chip);
        const spread = () => (Math.random() - 0.5) * 34;
        const sx = a.x + spread();
        const sy = a.y + spread() * 0.6;
        const ex = b.x + spread() * 0.7;
        const ey = b.y + spread() * 0.5;
        const turn = (Math.random() - 0.5) * 540;
        const at = (x: number, y: number, rot: number, scale: number) =>
          `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${rot}deg) scale(${scale})`;
        const flight = chip.animate(
          [
            { transform: at(sx, sy, 0, 0.4), opacity: 0, easing: 'ease-out' },
            { transform: at(sx, sy - 10, turn * 0.1, 1), opacity: 1, offset: 0.14, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' },
            { transform: at((sx + ex) / 2, (sy + ey) / 2 - lift, turn * 0.6, 1.2), opacity: 1, offset: 0.56, easing: 'ease-in' },
            { transform: at(ex, ey, turn, 0.85), opacity: 1, offset: 0.92 },
            { transform: at(ex, ey, turn, 0.5), opacity: 0 },
          ],
          { duration: FLIGHT_MS + 120, delay: i * STAGGER_MS, fill: 'both' },
        );
        flight.onfinish = () => chip.remove();
      }
      target.animate([{ scale: 1 }, { scale: 1.13 }, { scale: 1 }], { duration: 190, delay: FLIGHT_MS - 40, iterations: 3 });
    }
    playSound('chips');

    if (label) {
      const tag = document.createElement('span');
      tag.className = styles.label!;
      tag.textContent = label;
      tag.style.left = `${b.x}px`;
      tag.style.top = `${b.y}px`;
      layer.append(tag);
      const shown = tag.animate(
        calm
          ? [{ opacity: 1 }, { opacity: 1 }]
          : [
              { opacity: 0, translate: '-50% -20%', scale: 0.6 },
              { opacity: 1, translate: '-50% -130%', scale: 1.1, offset: 0.16 },
              { opacity: 1, translate: '-50% -150%', scale: 1, offset: 0.75 },
              { opacity: 0, translate: '-50% -210%', scale: 1 },
            ],
        { duration: 1700, delay: calm ? 0 : FLIGHT_MS - 80, fill: 'both' },
      );
      shown.onfinish = () => tag.remove();
    }
  }, delay);
}
