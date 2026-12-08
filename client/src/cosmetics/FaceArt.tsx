import { useId, type ReactElement } from 'react';
import type { Suit } from '@capsa/shared';

/**
 * Original SVG artwork for the J, Q and K face cards. Drawn in a 100×140 box; the picture sits in a
 * central frame (x 21–79) so the rank/suit corners of the card stay readable.
 */

import type { FaceSetId } from '@capsa/shared';

export type { FaceSetId };
export type FaceRank = 11 | 12 | 13;

interface ArtProps {
  rank: FaceRank;
  red: boolean;
  uid: string;
}

const SKIN = '#f3cfa8';
const GOLD = '#f2c94c';
const GOLD_DARK = '#8a6d1c';

/* ---------------------------------------------------------------- Kerajaan */

function Kerajaan({ rank, red }: ArtProps) {
  const accent = red ? '#c3262c' : '#1f3b73';
  const frame = (
    <rect x="21" y="8" width="58" height="124" rx="5" fill="#fff6df" stroke="#c9a03a" strokeWidth="1.6" />
  );
  if (rank === 13) {
    return (
      <g>
        {frame}
        <path d="M24,132 L24,106 Q26,86 50,84 Q74,86 76,106 L76,132 Z" fill={accent} />
        <rect x="48" y="96" width="4" height="36" fill={GOLD} />
        <path d="M33,88 Q50,99 67,88 Q64,96 50,100 Q36,96 33,88Z" fill="#fff" stroke="#bbb" strokeWidth="0.6" />
        {[38, 45, 55, 62].map((x) => (
          <circle key={x} cx={x} cy={92} r="0.9" fill="#222" />
        ))}
        <circle cx="50" cy="62" r="13" fill={SKIN} stroke="#8a5a2b" strokeWidth="0.8" />
        <path d="M37,63 Q39,83 50,86 Q61,83 63,63 Q57,72 50,72 Q43,72 37,63Z" fill="#7a4a22" />
        <path d="M43,68 Q50,64 57,68" stroke="#5a3414" strokeWidth="2" fill="none" strokeLinecap="round" />
        <circle cx="45" cy="59" r="1.4" fill="#222" />
        <circle cx="55" cy="59" r="1.4" fill="#222" />
        <path d="M35,50 L35,36 L41,43 L46,31 L50,39 L54,31 L59,43 L65,36 L65,50 Z" fill={GOLD} stroke={GOLD_DARK} strokeWidth="1" />
        <circle cx="50" cy="45" r="2.3" fill="#c3262c" />
        <circle cx="41" cy="47" r="1.4" fill="#2d6cdf" />
        <circle cx="59" cy="47" r="1.4" fill="#2d6cdf" />
        <line x1="70" y1="96" x2="70" y2="128" stroke={GOLD_DARK} strokeWidth="2.6" />
        <circle cx="70" cy="92" r="3.8" fill={GOLD} stroke={GOLD_DARK} strokeWidth="1" />
        <circle cx="70" cy="106" r="3" fill={SKIN} stroke="#8a5a2b" strokeWidth="0.6" />
      </g>
    );
  }
  if (rank === 12) {
    return (
      <g>
        {frame}
        <path d="M34,66 Q32,44 50,42 Q68,44 66,66 Q69,82 63,90 L37,90 Q31,82 34,66Z" fill="#6b3a1e" />
        <path d="M26,132 L28,104 Q32,88 50,88 Q68,88 72,104 L74,132Z" fill={accent} />
        <path d="M40,90 Q50,103 60,90" fill="none" stroke={GOLD} strokeWidth="2.6" />
        <circle cx="50" cy="99" r="2.2" fill={GOLD} stroke={GOLD_DARK} strokeWidth="0.6" />
        <circle cx="50" cy="64" r="12" fill={SKIN} stroke="#8a5a2b" strokeWidth="0.8" />
        <circle cx="45.5" cy="62" r="1.3" fill="#222" />
        <circle cx="54.5" cy="62" r="1.3" fill="#222" />
        <circle cx="43" cy="67" r="2" fill="#f2a0a8" opacity="0.7" />
        <circle cx="57" cy="67" r="2" fill="#f2a0a8" opacity="0.7" />
        <path d="M47,70.5 Q50,72.5 53,70.5" stroke="#c3262c" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <path d="M38,53 L40,45 L45,49 L50,39 L55,49 L60,45 L62,53 Q50,48 38,53Z" fill={GOLD} stroke={GOLD_DARK} strokeWidth="1" />
        <circle cx="50" cy="46" r="1.8" fill="#2d6cdf" />
        <path d="M36,113 Q38,120 40,128" stroke="#2f8a3a" strokeWidth="1.8" fill="none" />
        <path d="M38,120 Q44,116 44,121 Q40,123 38,120Z" fill="#2f8a3a" />
        <circle cx="36" cy="108" r="5" fill="#e0435a" stroke="#9a1f30" strokeWidth="0.8" />
        <path d="M33,108 Q36,104 39,108 Q36,111 33,108" fill="none" stroke="#9a1f30" strokeWidth="0.7" />
      </g>
    );
  }
  return (
    <g>
      {frame}
      <path d="M27,132 L28,104 Q32,88 50,87 Q68,88 72,104 L73,132Z" fill={accent} />
      <path d="M31,96 L70,122 L70,129 L31,103Z" fill={GOLD} opacity="0.92" />
      <path d="M42,88 L50,97 L58,88 Z" fill="#fff" stroke="#bbb" strokeWidth="0.6" />
      <circle cx="50" cy="65" r="12" fill={SKIN} stroke="#8a5a2b" strokeWidth="0.8" />
      <path d="M38,63 Q40,51 50,51 Q60,51 62,63 Q56,57 50,58 Q44,57 38,63Z" fill="#a0522d" />
      <circle cx="45.5" cy="65" r="1.3" fill="#222" />
      <circle cx="54.5" cy="65" r="1.3" fill="#222" />
      <path d="M46,71 Q50,73.5 54,71" stroke="#8a3a20" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      <path d="M34,55 Q50,36 66,55 Q50,50 34,55Z" fill={accent} stroke={GOLD_DARK} strokeWidth="0.8" />
      <path d="M35,55 Q50,50 65,55 L65,58 Q50,53 35,58Z" fill={GOLD} />
      <path d="M62,47 Q82,30 75,54 Q71,45 62,47Z" fill="#fff" stroke="#999" strokeWidth="0.7" />
      <line x1="30" y1="86" x2="30" y2="130" stroke="#7a4a22" strokeWidth="2" />
      <path d="M30,80 L23,88 L30,95 Z" fill="#b8c0cc" stroke="#6b7380" strokeWidth="0.7" />
      <path d="M30,80 L30,74" stroke="#6b7380" strokeWidth="1.6" />
    </g>
  );
}

/* ---------------------------------------------------------------- Wayang */

function Wayang({ rank, red, uid }: ArtProps) {
  const ink = '#2a1a0e';
  const gold = '#d4a73c';
  const kain = red ? '#9a2a1e' : '#3b4a6b';
  const pid = `batik-${uid}`;
  return (
    <g>
      <defs>
        <pattern id={pid} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0,4 Q2,0 4,4 T8,4" fill="none" stroke="#d9b98a" strokeWidth="1.1" />
        </pattern>
      </defs>
      <rect x="21" y="8" width="58" height="124" rx="5" fill="#f4e3c1" stroke="#7a4a22" strokeWidth="1.6" />
      <rect x="21" y="8" width="58" height="124" rx="5" fill={`url(#${pid})`} />
      {/* back arm */}
      <path d="M46,80 Q37,94 33,107 Q31,111 35,110" fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" />
      {/* kain (skirt) with gold triangles */}
      <path d="M36,100 L64,100 L70,132 L30,132Z" fill={kain} stroke={ink} strokeWidth="1.2" />
      <path d="M34,112 L40,104 L46,112 L52,104 L58,112 L64,104 L66,112" fill="none" stroke={gold} strokeWidth="1.3" />
      <path d="M32,124 L38,116 L44,124 L50,116 L56,124 L62,116 L68,124" fill="none" stroke={gold} strokeWidth="1.3" />
      {/* torso */}
      <path d="M43,76 Q50,72 57,76 L59,101 L41,101 Z" fill={ink} />
      <path d="M44,84 L56,84" stroke={gold} strokeWidth="1.6" />
      {/* front arm reaching forward */}
      <path d="M56,79 Q67,90 72,103 Q74,107 70,106" fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" />
      <circle cx="56.5" cy="79" r="2.2" fill={gold} />
      {/* neck + head in profile with the long wayang nose */}
      <rect x="47" y="62" width="6" height="12" fill={ink} />
      <path d="M45,52 Q43,43 50,41 Q57,40 58,47 L67,52 L58,54.5 Q57,62 52,64 L48,64 Q44,60 45,52Z" fill={ink} />
      <path d="M50,49 Q53,47 55,49 Q53,50.5 50,49Z" fill={gold} />
      {rank === 13 && (
        <g>
          <path d="M41,46 L49,16 L58,44 Q54,39 50,41 Q46,39 41,46Z" fill={ink} stroke={gold} strokeWidth="1.2" />
          <circle cx="49" cy="27" r="2.4" fill={gold} />
          <path d="M44,40 Q40,34 44,30" fill="none" stroke={gold} strokeWidth="1.2" />
          <path d="M55,40 Q59,34 55,30" fill="none" stroke={gold} strokeWidth="1.2" />
          <line x1="70" y1="106" x2="70" y2="126" stroke={gold} strokeWidth="2" />
        </g>
      )}
      {rank === 12 && (
        <g>
          <circle cx="42" cy="44" r="6.5" fill={ink} stroke={gold} strokeWidth="1.1" />
          <path d="M37,47 Q30,64 34,82" fill="none" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
          <line x1="40" y1="38" x2="36" y2="33" stroke={gold} strokeWidth="1.3" />
          <circle cx="35.5" cy="32.5" r="1.6" fill={gold} />
          <path d="M45,42 Q50,37 56,41" fill="none" stroke={gold} strokeWidth="1.3" />
        </g>
      )}
      {rank === 11 && (
        <g>
          <path d="M44,47 Q47,33 57,38 Q62,42 58,47 Q52,41 44,47Z" fill={ink} stroke={gold} strokeWidth="1.1" />
          <path d="M57,38 Q64,30 60,26" fill="none" stroke={gold} strokeWidth="1.3" />
          <path d="M60,96 L74,84" stroke={gold} strokeWidth="2" strokeLinecap="round" />
          <path d="M74,84 L77,80" stroke={ink} strokeWidth="3" strokeLinecap="round" />
        </g>
      )}
    </g>
  );
}

/* ---------------------------------------------------------------- Hewan */

function Hewan({ rank, red }: ArtProps) {
  const shirt = red ? '#e2525a' : '#3f6fc4';
  if (rank === 11) {
    // Fox
    return (
      <g>
        <rect x="21" y="8" width="58" height="124" rx="5" fill="#ffe8cf" stroke="#e2b46b" strokeWidth="1.6" />
        <path d="M30,132 Q32,98 50,95 Q68,98 70,132Z" fill={shirt} />
        <path d="M30,62 L37,34 L46,52 L54,52 L63,34 L70,62 Q71,82 50,90 Q29,82 30,62Z" fill="#f08a2e" stroke="#7a3e10" strokeWidth="1.2" />
        <path d="M37,40 L41,50 L36,52Z" fill="#fff2e0" />
        <path d="M63,40 L59,50 L64,52Z" fill="#fff2e0" />
        <path d="M37,68 Q50,93 63,68 Q57,75 50,75 Q43,75 37,68Z" fill="#fff" />
        <circle cx="42" cy="63" r="2.6" fill="#222" />
        <circle cx="58" cy="63" r="2.6" fill="#222" />
        <circle cx="42.8" cy="62.2" r="0.8" fill="#fff" />
        <circle cx="58.8" cy="62.2" r="0.8" fill="#fff" />
        <ellipse cx="50" cy="76" rx="3.2" ry="2.4" fill="#222" />
        <path d="M33,40 Q50,26 64,38 Q50,34 33,40Z" fill="#2f8a3a" />
        <path d="M60,34 Q72,22 68,40" fill="#fff" stroke="#bbb" strokeWidth="0.6" />
      </g>
    );
  }
  if (rank === 12) {
    // Cat
    return (
      <g>
        <rect x="21" y="8" width="58" height="124" rx="5" fill="#ffe1ec" stroke="#e6a3bd" strokeWidth="1.6" />
        <path d="M30,132 Q32,98 50,95 Q68,98 70,132Z" fill={shirt} />
        <path d="M40,104 Q50,110 60,104" fill="none" stroke="#fff" strokeWidth="2" />
        <path d="M30,68 L32,40 L44,53 L56,53 L68,40 L70,68 Q70,88 50,90 Q30,88 30,68Z" fill="#c9c9d6" stroke="#555" strokeWidth="1.2" />
        <path d="M34,46 L42,54 L35,56Z" fill="#f5b8c8" />
        <path d="M66,46 L58,54 L65,56Z" fill="#f5b8c8" />
        <path d="M46,56 L48,62 M50,55 L50,62 M54,56 L52,62" stroke="#888" strokeWidth="1.2" />
        <ellipse cx="42" cy="68" rx="3.4" ry="4" fill="#3fae5a" />
        <ellipse cx="58" cy="68" rx="3.4" ry="4" fill="#3fae5a" />
        <ellipse cx="42" cy="68" rx="1.2" ry="3" fill="#111" />
        <ellipse cx="58" cy="68" rx="1.2" ry="3" fill="#111" />
        <path d="M48,75 L52,75 L50,78Z" fill="#f07a9a" />
        <path d="M50,78 Q47,82 44,80 M50,78 Q53,82 56,80" fill="none" stroke="#555" strokeWidth="1" />
        <path d="M36,74 L24,72 M36,77 L24,79 M64,74 L76,72 M64,77 L76,79" stroke="#555" strokeWidth="0.8" />
        <path d="M40,46 L42,38 L46,42 L50,34 L54,42 L58,38 L60,46 Q50,42 40,46Z" fill={GOLD} stroke={GOLD_DARK} strokeWidth="0.9" />
        <circle cx="50" cy="41" r="1.6" fill="#e0435a" />
      </g>
    );
  }
  // Lion
  const mane = Array.from({ length: 18 }, (_, i) => {
    const a = (Math.PI * 2 * i) / 18;
    const r = i % 2 === 0 ? 26 : 19;
    return `${50 + Math.cos(a) * r},${66 + Math.sin(a) * r}`;
  }).join(' ');
  return (
    <g>
      <rect x="21" y="8" width="58" height="124" rx="5" fill="#fff1c2" stroke="#e0b84e" strokeWidth="1.6" />
      <path d="M28,132 Q30,98 50,95 Q70,98 72,132Z" fill={shirt} />
      <path d="M36,99 Q50,108 64,99 Q61,105 50,108 Q39,105 36,99Z" fill="#fff" />
      <polygon points={mane} fill="#c8782c" stroke="#7a4410" strokeWidth="1" />
      <circle cx="50" cy="67" r="16" fill="#f2c06a" stroke="#9a6a20" strokeWidth="1" />
      <circle cx="44" cy="63" r="2.4" fill="#222" />
      <circle cx="56" cy="63" r="2.4" fill="#222" />
      <circle cx="44.7" cy="62.3" r="0.7" fill="#fff" />
      <circle cx="56.7" cy="62.3" r="0.7" fill="#fff" />
      <path d="M46,70 L54,70 L50,74Z" fill="#7a3e10" />
      <path d="M50,74 Q46,79 43,76 M50,74 Q54,79 57,76" fill="none" stroke="#7a3e10" strokeWidth="1.2" />
      <path d="M36,44 L36,32 L42,38 L46,28 L50,35 L54,28 L58,38 L64,32 L64,44 Z" fill={GOLD} stroke={GOLD_DARK} strokeWidth="1" />
      <circle cx="50" cy="40" r="2" fill="#2d6cdf" />
    </g>
  );
}

/* ---------------------------------------------------------------- Neon */

interface Tube {
  d: string;
  c: string;
  w?: number;
}

/** Neon-sign look: a wide blurred glow under each line, with a bright white core on top. */
function NeonTubes({ tubes, glowId }: { tubes: Tube[]; glowId: string }) {
  return (
    <>
      <g filter={`url(#${glowId})`} opacity="0.95" fill="none" strokeLinecap="round" strokeLinejoin="round">
        {tubes.map((t, i) => (
          <path key={i} d={t.d} stroke={t.c} strokeWidth={(t.w ?? 1.8) + 2} />
        ))}
      </g>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {tubes.map((t, i) => (
          <path key={i} d={t.d} stroke={t.c} strokeWidth={t.w ?? 1.8} />
        ))}
      </g>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" opacity="0.85">
        {tubes.map((t, i) => (
          <path key={i} d={t.d} stroke="#ffffff" strokeWidth={(t.w ?? 1.8) * 0.4} />
        ))}
      </g>
    </>
  );
}

function Neon({ rank, red, uid }: ArtProps) {
  const main = red ? '#ff3ecf' : '#3ef2ff';
  const accent = red ? '#3ef2ff' : '#ff3ecf';
  const gold = '#ffd23f';
  const dark = '#0b0620';
  const ids = {
    glow: `nglow-${uid}`,
    bg: `nbg-${uid}`,
    sun: `nsun-${uid}`,
    clip: `nclip-${uid}`,
    sunClip: `nsunclip-${uid}`,
  };

  let silhouettes: string[] = [];
  let tubes: Tube[] = [];

  if (rank === 13) {
    silhouettes = [
      'M24,132 L26,112 Q30,96 44,92 L56,92 Q70,96 74,112 L76,132 Z',
      'M38,58 Q38,44 50,44 Q62,44 62,58 Q62,82 50,88 Q38,82 38,58 Z',
      'M36,46 L36,30 L43,38 L50,24 L57,38 L64,30 L64,46 Z',
    ];
    tubes = [
      { d: silhouettes[0]!, c: main },
      { d: 'M38,92 L33,80 L43,88 M62,92 L67,80 L57,88', c: gold, w: 1.5 },
      { d: 'M50,100 L55,106 L50,112 L45,106 Z', c: accent, w: 1.4 },
      { d: 'M50,116 L50,132', c: gold, w: 1.2 },
      { d: silhouettes[1]!, c: main },
      { d: 'M40,66 Q42,80 50,84 Q58,80 60,66', c: main, w: 1.2 },
      { d: 'M43,70 Q47,67 50,69 Q53,67 57,70', c: accent, w: 1.4 },
      { d: 'M42,54 L47,55.5 M58,54 L53,55.5', c: main, w: 1.2 },
      { d: 'M43,59 L47,59 M53,59 L57,59', c: '#ffffff', w: 1.4 },
      { d: silhouettes[2]!, c: gold },
      { d: 'M36,42 L64,42', c: gold, w: 1.2 },
      { d: 'M36,29 m-1.8,0 a1.8,1.8 0 1,0 3.6,0 a1.8,1.8 0 1,0 -3.6,0 M50,23 m-2,0 a2,2 0 1,0 4,0 a2,2 0 1,0 -4,0 M64,29 m-1.8,0 a1.8,1.8 0 1,0 3.6,0 a1.8,1.8 0 1,0 -3.6,0', c: accent, w: 1.2 },
      { d: 'M29,130 L29,102', c: gold, w: 1.6 },
      { d: 'M29,96 m-4.5,0 a4.5,4.5 0 1,0 9,0 a4.5,4.5 0 1,0 -9,0', c: accent, w: 1.5 },
      { d: 'M30,92.5 L27.5,96.5 L30,96.5 L28,99.5', c: '#ffffff', w: 1 },
    ];
  } else if (rank === 12) {
    silhouettes = [
      'M26,132 L27,114 Q30,98 50,96 Q70,98 73,114 L74,132 Z',
      'M39,60 Q39,48 50,48 Q61,48 61,60 Q61,76 50,82 Q39,76 39,60 Z',
    ];
    tubes = [
      { d: 'M36,62 Q31,84 29,104 Q35,99 38,92 M64,62 Q69,84 71,104 Q65,99 62,92', c: main, w: 1.4 },
      { d: 'M34,70 Q30,90 33,110 M66,70 Q70,90 67,110', c: accent, w: 1 },
      { d: silhouettes[0]!, c: main },
      { d: 'M40,98 Q50,109 60,98', c: gold, w: 1.4 },
      { d: 'M50,105 L52.5,108.5 L50,112 L47.5,108.5 Z', c: accent, w: 1.2 },
      { d: 'M46,82 L46,94 M54,82 L54,94', c: main, w: 1.2 },
      { d: 'M36,63 Q34,40 50,40 Q66,40 64,63', c: main, w: 1.6 },
      { d: silhouettes[1]!, c: main },
      { d: 'M43,62 Q45.5,64.5 48,62 M52,62 Q54.5,64.5 57,62', c: '#ffffff', w: 1.2 },
      { d: 'M43.5,63.5 L42.5,65 M46,64.3 L45.8,66 M53.5,64.3 L53.3,66 M56.5,63.5 L57.5,65', c: main, w: 0.8 },
      { d: 'M47,72.5 Q50,75 53,72.5', c: accent, w: 1.3 },
      { d: 'M40,48 L44,40 L47,45 L50,35 L53,45 L56,40 L60,48', c: gold, w: 1.5 },
      { d: 'M50,29 L52.5,32.5 L50,36 L47.5,32.5 Z', c: accent, w: 1.2 },
      { d: 'M39,70 m-1.6,0 a1.6,1.6 0 1,0 3.2,0 a1.6,1.6 0 1,0 -3.2,0 M61,70 m-1.6,0 a1.6,1.6 0 1,0 3.2,0 a1.6,1.6 0 1,0 -3.2,0', c: gold, w: 1 },
    ];
  } else {
    silhouettes = [
      'M24,132 L26,110 Q30,96 50,94 Q70,96 74,110 L76,132 Z',
      'M36,62 Q36,42 50,40 Q64,42 64,62 L64,74 Q58,84 50,84 Q42,84 36,74 Z',
    ];
    tubes = [
      { d: silhouettes[0]!, c: main },
      { d: 'M26,110 Q30,100 40,98 M74,110 Q70,100 60,98', c: accent, w: 1.4 },
      { d: 'M50,96 L50,132 M38,112 L46,118 L54,118 L62,112', c: main, w: 1.2 },
      { d: 'M45,84 L45,94 M55,84 L55,94', c: main, w: 1.2 },
      { d: silhouettes[1]!, c: main },
      { d: 'M50,40 L50,27 Q57,31 55,40', c: accent, w: 1.4 },
      { d: 'M37.5,57 L62.5,57 L60,66 L40,66 Z', c: gold, w: 1.5 },
      { d: 'M42,59.5 L49,59.5', c: '#ffffff', w: 1.1 },
      { d: 'M36,66 m-2.6,0 a2.6,2.6 0 1,0 5.2,0 a2.6,2.6 0 1,0 -5.2,0 M64,66 m-2.6,0 a2.6,2.6 0 1,0 5.2,0 a2.6,2.6 0 1,0 -5.2,0', c: accent, w: 1.1 },
      { d: 'M46,74 L54,74 M47,77.5 L53,77.5', c: main, w: 1 },
      { d: 'M33,128 L26,90', c: accent, w: 1.6 },
      { d: 'M36,101 L25,104', c: gold, w: 1.6 },
    ];
  }

  return (
    <g>
      <defs>
        <radialGradient id={ids.bg} cx="50%" cy="42%" r="70%">
          <stop offset="0%" stopColor="#3a1468" />
          <stop offset="60%" stopColor="#170a36" />
          <stop offset="100%" stopColor="#07041a" />
        </radialGradient>
        <linearGradient id={ids.sun} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffe14a" />
          <stop offset="55%" stopColor="#ff8a3e" />
          <stop offset="100%" stopColor="#ff3e9a" />
        </linearGradient>
        <clipPath id={ids.clip}>
          <rect x="21" y="8" width="58" height="124" rx="5" />
        </clipPath>
        <clipPath id={ids.sunClip}>
          <rect x="20" y="36" width="60" height="26" />
          <rect x="20" y="63.5" width="60" height="3" />
          <rect x="20" y="68.5" width="60" height="2.4" />
          <rect x="20" y="72.8" width="60" height="1.8" />
          <rect x="20" y="76.4" width="60" height="1.3" />
        </clipPath>
        <filter id={ids.glow} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="1.8" />
        </filter>
      </defs>

      <g clipPath={`url(#${ids.clip})`}>
        <rect x="21" y="8" width="58" height="124" fill={`url(#${ids.bg})`} />
        {[
          [28, 16],
          [70, 20],
          [33, 30],
          [74, 40],
          [26, 50],
          [66, 13],
        ].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="0.6" fill="#ffffff" opacity="0.8" />
        ))}
        <circle cx="50" cy="60" r="21" fill={`url(#${ids.sun})`} clipPath={`url(#${ids.sunClip})`} opacity="0.85" />
        <g stroke={accent} strokeWidth="0.6" opacity="0.55">
          {[100, 104, 109, 115, 122, 130].map((y) => (
            <line key={y} x1="21" y1={y} x2="79" y2={y} />
          ))}
          {[-40, -10, 20, 50, 80, 110, 140].map((x) => (
            <line key={x} x1="50" y1="96" x2={x} y2="132" />
          ))}
        </g>
        {silhouettes.map((d, i) => (
          <path key={i} d={d} fill={dark} />
        ))}
        <NeonTubes tubes={tubes} glowId={ids.glow} />
      </g>
      <rect x="21" y="8" width="58" height="124" rx="5" fill="none" stroke={main} strokeWidth="1.2" />
    </g>
  );
}

const ART: Record<Exclude<FaceSetId, 'klasik'>, (props: ArtProps) => ReactElement> = {
  kerajaan: Kerajaan,
  wayang: Wayang,
  hewan: Hewan,
  neon: Neon,
};

export interface FaceArtProps {
  set: FaceSetId;
  rank: number;
  suit: Suit;
  className?: string;
}

export function isFaceRank(rank: number): rank is FaceRank {
  return rank === 11 || rank === 12 || rank === 13;
}

/** Picture for a J/Q/K card in the given skin; null for the plain "klasik" set or non-face ranks. */
export function FaceArt({ set, rank, suit, className }: FaceArtProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  if (set === 'klasik' || !isFaceRank(rank)) return null;
  const Art = ART[set];
  return (
    <svg className={className} viewBox="0 0 100 140" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <Art rank={rank} red={suit === 'H' || suit === 'D'} uid={uid} />
    </svg>
  );
}
