import { memo } from 'react';
import styles from './DominoTile.module.css';

/** Pip positions inside a 100 × 100 half. */
const PIPS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [],
  [[50, 50]],
  [[28, 28], [72, 72]],
  [[26, 26], [50, 50], [74, 74]],
  [[28, 28], [72, 28], [28, 72], [72, 72]],
  [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
];

/** Each number has its own colour, so matching ends are easy to spot on a small screen. */
const PIP_COLORS = ['', '#c62839', '#1d7a46', '#1f5fbf', '#8a3fb0', '#b35408', '#1b2230'];

export interface DominoTileProps {
  /** Number on the top (or left) half. */
  first: number;
  second: number;
  horizontal?: boolean;
  className?: string;
}

/** A domino face. Its size comes from the CSS variable `--u`, the length of one half. */
export const DominoTile = memo(function DominoTile({ first, second, horizontal = false, className = '' }: DominoTileProps) {
  return (
    <span className={`${styles.tile} ${horizontal ? styles.horizontal : ''} ${className}`} aria-hidden="true">
      <svg viewBox={horizontal ? '0 0 200 100' : '0 0 100 200'}>
        <g transform={horizontal ? 'translate(0 100) rotate(-90)' : undefined}>
          {[first, second].map((n, i) => (
            <g key={i} transform={`translate(0 ${i * 100})`} fill={PIP_COLORS[n]}>
              {PIPS[n]!.map(([x, y]) => (
                <circle key={`${x},${y}`} cx={x} cy={y} r={n === 1 ? 15 : 11.5} />
              ))}
            </g>
          ))}
          <path d="M16 100H84" className={styles.bar} />
          <circle cx="50" cy="100" r="6" className={styles.pin} />
        </g>
      </svg>
    </span>
  );
});

export function DominoBack({ className = '' }: { className?: string }) {
  return <span className={`${styles.tile} ${styles.back} ${className}`} aria-hidden="true" />;
}
