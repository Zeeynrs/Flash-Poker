import { memo, useId } from 'react';
import { Royal } from '../cosmetics/portraits/Royal';
import type { GameId } from './GamePicker';

const ink = '#191932';
const red = '#d31e40';
const gold = '#ffcf60';
const spade = 'M0-20C-6-11-18-6-18 4C-18 15-7 18-2 10Q-3 16-9 20H9Q3 16 2 10C7 18 18 15 18 4C18-6 6-11 0-20Z';
const heart = 'M0 18C-34-6-12-27 0-12C12-27 34-6 0 18Z';
const ranks = ['10', 'J', 'Q', 'K', 'A'] as const;

function Card({ rank, hearts, transform }: { rank: (typeof ranks)[number]; hearts?: boolean; transform: string }) {
  const suit = hearts ? heart : spade;
  const color = hearts ? red : ink;
  return (
    <g transform={transform} fill={color}>
      <rect x="-47" y="-62" width="92" height="133" rx="10" fill="#08091d" opacity=".25" />
      <rect x="-44" y="-61" width="88" height="128" rx="8" fill="#c08b50" stroke={ink} strokeWidth="2" />
      <rect x="-44" y="-64" width="88" height="128" rx="8" fill="var(--paper)" stroke={ink} strokeWidth="2" />
      <rect x="-41" y="-61" width="82" height="122" rx="6" fill="none" stroke="#edc980" />
      {[0, 180].map((angle) => (
        <g key={angle} transform={`rotate(${angle}) translate(-30 -39)`}>
          <text textAnchor="middle" fontSize={rank === '10' ? 16 : 22}>
            {rank}
          </text>
          <path d={suit} transform="translate(0 10) scale(.34)" />
        </g>
      ))}
      {rank === 'K' && hearts ? (
        <svg x="-23" y="-34" width="46" height="68" viewBox="0 0 120 176">
          <Royal rank={13} red suit="H" />
        </svg>
      ) : (
        <>
          <path d={suit} transform="scale(1.46)" stroke="#dba241" strokeWidth="1.4" />
          <path d="M6-16 -10 2H-1L-6 13 10-5H1Z" fill={gold} />
        </>
      )}
    </g>
  );
}

// The side wall stays the same thickness when the face is foreshortened.
function Chips({
  transform,
  color,
  count = 1,
  tilt = 0.87,
}: {
  transform: string;
  color: string;
  count?: number;
  tilt?: number;
}) {
  const depth = 10 / tilt;
  const edge = `M-40 0v${depth}a40 40 0 0 0 80 0V0Z`;
  return (
    <g transform={transform} fill={color} stroke={ink} strokeWidth="2">
      {Array.from({ length: count }, (_, i) => (
        <g key={i} transform={`translate(0 ${(count - i - 1) * 10}) scale(1 ${tilt})`}>
          <path d={edge} />
          <path
            d={`M-39 8v${depth}l4 10V18M-22 33v${depth}l12 5.7V38M10 38.7v${depth}l12-5.7V33M35 18v${depth}l4-10V8`}
            fill={gold}
            stroke="none"
          />
          <path d={edge} fill="var(--edge)" />
          <circle r="40" />
        </g>
      ))}
      <g transform={`scale(1 ${tilt})`}>
        <circle r="39" stroke="#fff5c8" strokeWidth="1.5" />
        <circle r="34" fill="none" stroke={gold} strokeWidth="10" strokeDasharray="14 12.7" transform="rotate(11)" />
        <circle r="28" fill="none" stroke={ink} />
        <circle r="24" stroke="#ffdc7a" strokeDasharray="2 3" />
        <path d={spade} transform="scale(.84)" fill={gold} strokeWidth="1.6" />
        <circle r="39" fill="var(--glint)" stroke="none" />
      </g>
    </g>
  );
}

function Capsa() {
  return (
    <>
      {ranks.map((rank, i) => (
        <Card
          key={rank}
          rank={rank}
          transform={`translate(${82 + i * 25} ${110 + (i - 2.4) ** 2 * 5}) rotate(${i * 14 - 31})`}
        />
      ))}
      <Chips transform="translate(97 187) rotate(27) scale(.94)" color="#068759" tilt={0.74} />
    </>
  );
}

const pips: Record<number, ReadonlyArray<readonly [number, number]>> = {
  1: [[0, 0]],
  3: [[-12, -12], [0, 0], [12, 12]],
  5: [[-12, -12], [12, -12], [0, 0], [-12, 12], [12, 12]],
  6: [[-12, -14], [12, -14], [-12, 0], [12, 0], [-12, 14], [12, 14]],
};

function Domino({ top, bottom, transform }: { top: number; bottom: number; transform: string }) {
  return (
    <g transform={transform} stroke={ink} strokeWidth="2">
      <rect x="-27" y="-47" width="60" height="110" rx="10" fill="#08091d" opacity=".25" stroke="none" />
      <rect x="-29" y="-50" width="58" height="108" rx="9" fill="#b98747" />
      <rect x="-29" y="-56" width="58" height="108" rx="9" fill="var(--paper)" />
      <rect x="-25" y="-52" width="50" height="100" rx="6" fill="none" stroke="#edc980" strokeWidth="1" />
      <path d="M-20-2H20" stroke="#c79a55" strokeWidth="3" strokeLinecap="round" />
      <circle cy="-2" r="4" fill={gold} strokeWidth="1.4" />
      {[top, bottom].map((n, i) => (
        <g key={i} transform={`translate(0 ${i === 0 ? -28 : 24})`} stroke="none" fill={n === 1 || n === 3 ? red : ink}>
          {pips[n]!.map(([x, y]) => (
            <circle key={`${x},${y}`} cx={x} cy={y} r={n === 1 ? 8 : 4.9} />
          ))}
        </g>
      ))}
    </g>
  );
}

function Gaple() {
  return (
    <>
      <Domino top={3} bottom={5} transform="translate(176 84) rotate(24) scale(1.06)" />
      <Domino top={6} bottom={6} transform="translate(96 100) rotate(-14) scale(1.2)" />
      <Domino top={1} bottom={5} transform="translate(150 186) rotate(72) scale(1.12)" />
    </>
  );
}

function Blackjack() {
  return (
    <>
      <Card rank="A" transform="translate(96 110) rotate(-13) scale(1.22)" />
      <Card rank="K" hearts transform="translate(166 117) rotate(15) scale(1.22)" />
      <Chips transform="translate(162 203) rotate(-12) scale(.95)" color="#282442" tilt={0.52} />
      <Chips transform="translate(85 184) rotate(28)" color="#cc1737" />
    </>
  );
}

function Holdem() {
  return (
    <>
      <Card rank="A" transform="translate(109 94) rotate(-17)" />
      <Card rank="A" hearts transform="translate(172 105) rotate(17)" />
      <Chips transform="translate(183 144)" color="#292744" count={5} tilt={0.43} />
      <Chips transform="translate(84 119)" color="#1957cf" count={8} tilt={0.43} />
      <Chips transform="translate(138 184) rotate(-24) scale(1.12)" color="#165fef" />
    </>
  );
}

function VideoPoker() {
  return (
    <g transform="translate(125 128) rotate(-7)" stroke="#1a1136" strokeWidth="3">
      <path d="M66-92 90-74Q96-70 96-58V68L74 92H-62V-84Z" fill="#48267a" />
      <path d="M82-69 89-63V65L78 77" stroke="#ff6cee" strokeWidth="4" fill="none" />
      <rect x="-74" y="-92" width="151" height="185" rx="12" fill="#813ed0" />
      <rect x="-70" y="-88" width="143" height="177" rx="9" fill="#361859" stroke="#f8a8ff" />
      <rect x="-64" y="-82" width="131" height="32" rx="7" fill="#a5259c" stroke={gold} />
      {[-2, -1, 0, 1, 2].map((n) => (
        <path
          key={n}
          transform={`translate(${n * 25 + 1} -66) scale(${1 - Math.abs(n) * 0.18})`}
          d="M0-13 4-4 14-3 7 4 9 13 0 8-9 13-7 4-14-3-4-4Z"
          strokeWidth="1.5"
          fill={gold}
        />
      ))}
      <rect x="-64" y="-42" width="131" height="71" rx="6" fill="#171134" stroke="#cc7eff" />
      {ranks.map((rank, i) => (
        <g key={rank} transform={`translate(${(i - 2) * 25 + 1} -6)`} stroke="none" fill={red}>
          <rect x="-11" y="-21" width="22" height="42" rx="3" fill="var(--paper)" />
          <text y="-2" fontSize="16" textAnchor="middle">
            {rank}
          </text>
          <path d={heart} transform="translate(0 9) scale(.38)" />
        </g>
      ))}
      <path d="M-60 27 -23-41H7L-30 27ZM-18 27 19-41H29L-8 27Z" fill="#fff" opacity=".15" stroke="none" />
      <path d="M-74 34H77L70 62H-86V53Z" fill="#ad62fa" />
      <path d="M-86 55H70V66H-86Z" fill="#72299e" stroke="#ff8de1" />
      {[gold, '#ff476b', '#49fbec', '#ff476b', gold].map((color, i) => (
        <rect key={i} x={-62 + i * 27} y="39" width="21" height="11" rx="3" fill={color} transform="skewX(-15)" />
      ))}
      <rect x="-31" y="73" width="65" height="8" rx="3" fill={ink} stroke={gold} strokeWidth="2" />
    </g>
  );
}

const scenes = { capsa: Capsa, gaple: Gaple, blackjack: Blackjack, holdem: Holdem, videopoker: VideoPoker };

export const GameArt = memo(function GameArt({ game }: { game: GameId }) {
  const id = useId();
  const Scene = scenes[game];
  return (
    <svg
      className="game-art"
      aria-hidden="true"
      viewBox="0 0 260 260"
      strokeLinejoin="round"
      fontFamily="Outfit Variable, sans-serif"
      fontWeight="800"
      style={
        {
          '--paper': `url(#${id}-paper)`,
          '--edge': `url(#${id}-edge)`,
          '--glint': `url(#${id}-glint)`,
        } as React.CSSProperties
      }
    >
      <defs>
        <linearGradient id={`${id}-paper`} x2=".75" y2="1">
          <stop stopColor="#fff9de" />
          <stop offset=".45" stopColor="#fff" />
          <stop offset="1" stopColor="#ffe3a6" />
        </linearGradient>
        <linearGradient id={`${id}-edge`}>
          <stop stopColor="#0c092a" stopOpacity=".58" />
          <stop offset=".3" stopColor="#ffebc0" stopOpacity=".08" />
          <stop offset="1" stopColor="#0c092a" stopOpacity=".68" />
        </linearGradient>
        <linearGradient id={`${id}-glint`} x2=".5" y2="1">
          <stop stopColor="white" stopOpacity=".5" />
          <stop offset=".5" stopColor="white" stopOpacity="0" />
          <stop offset="1" stopColor={ink} stopOpacity=".3" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="var(--tint)" opacity=".28" transform="rotate(-22 130 130)">
        <ellipse cx="130" cy="130" rx="124" ry="69" />
        <ellipse cx="130" cy="130" rx="117" ry="103" strokeDasharray="2 7" />
      </g>
      {[
        [29, 55, 1],
        [211, 41, 0.7],
        [229, 179, 1],
        [39, 202, 0.6],
        [199, 222, 0.5],
      ].map(([x, y, s]) => (
        <path
          key={x}
          transform={`translate(${x} ${y}) scale(${s})`}
          d="M0-11Q1-1 9 0Q1 1 0 11Q-1 1-9 0Q-1-1 0-11Z"
          fill="#ffe598"
        />
      ))}
      <Scene />
    </svg>
  );
});
