import type { ReactNode } from 'react';
import type { Suit } from '@capsa/shared';

export type FaceRank = 11 | 12 | 13;
export interface PortraitProps {
  rank: FaceRank;
  suit: Suit;
  red: boolean;
}

export const ink = '#201c30';
export const gold = '#f6bf53';
export const pearl = '#fff1c5';

export function Mirror({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <g transform="translate(120) scale(-1 1)">{children}</g>
    </>
  );
}

const pips = {
  H: 'M0 8C-18-4-4-12 0-5C4-12 18-4 0 8',
  S: 'M0-9C-16 2-5 8-1 4L-4 8H4L1 4C5 8 16 2 0-9',
  D: 'M0-9L7 0 0 9-7 0Z',
  C: 'M-3-2A4.5 4.5 0 1 1 3-2C12-4 9 10 1 5L4 8H-4L-1 5C-9 10-12-4-3-2',
};

export function Jewel({ suit, y = 150, trim = gold }: { suit: Suit; y?: number; trim?: string }) {
  return (
    <g transform={`translate(60 ${y})`} stroke="none">
      <path d="M0-16 13 0 0 16-13 0Z" fill={trim} stroke={ink} strokeWidth="1.6" />
      <path d="M0-13 10 0 0 13-10 0Z" fill={pearl} />
      <path d={pips[suit]} fill={suit === 'H' || suit === 'D' ? '#c32236' : ink} />
    </g>
  );
}

export function Halo({ ground, disc, line = gold }: { ground: string; disc: string; line?: string }) {
  return (
    <>
      <rect width="120" height="176" fill={ground} />
      <circle cx="60" cy="79" r="54" fill={disc} stroke={line} />
      <circle cx="60" cy="79" r="50" fill="none" stroke={line} strokeDasharray="1 5" strokeWidth="1.5" />
      <path d="M87 14h18v18M15 129v30h18M5 5H115V171H5Z" fill="none" stroke={line} opacity=".6" />
      <path d="M97 19l2 6 5 2-5 2-2 6-2-6-5-2 5-2ZM108 42l1 4 4 1-4 1-1 4-1-4-4-1 4-1Z" fill={line} />
    </>
  );
}

export function Crown({ color, y, scale = 1 }: { color: string; y: number; scale?: number }) {
  return (
    <g transform={`translate(60 ${y}) scale(${scale})`} stroke={ink} strokeWidth="1.8">
      <path d="M-31 1-36-28-20-17-14-33-7-19 0-42 8-19 16-33 21-17 36-28 31 1Q0-6-31 1Z" fill="#b76c20" />
      <path d="M-31 1-36-28-19-12 0-42 19-12 36-28 31 1Q0-6-31 1Z" fill={gold} />
      <path d="M-31-8Q0-15 31-8M-31-4Q0-11 31-4" fill="none" stroke={pearl} />
      <path d="M0-33 7-19 0-11-7-19Z" fill={color} />
      <path d="M0-30V-15L-4-19Z" stroke="none" fill="white" opacity=".55" />
      {[-36, 0, 36].map((x) => (
        <circle key={x} cx={x} cy={x ? -28 : -42} r="3.5" fill={pearl} />
      ))}
    </g>
  );
}
