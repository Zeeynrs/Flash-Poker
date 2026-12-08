import { useId } from 'react';
import type { FrameId } from '@capsa/shared';
import styles from './Frame.module.css';

/*
 * Avatar frames: an SVG drawn around a round avatar. The SVG box is 144% of the avatar, so in its
 * 144×144 viewBox the avatar is the circle of radius 50 around (72, 72).
 */

const LEAVES = [{ x: 54.1, y: 127.2, r: 223 }, { x: 36.3, y: 117.7, r: 243 }, { x: 22.8, y: 102.7, r: 263 }, { x: 15.3, y: 84.1, r: 283 }, { x: 14.6, y: 63.9, r: 303 }, { x: 20.8, y: 44.8, r: 323 }, { x: 33.2, y: 28.9, r: 343 }, { x: 89.9, y: 127.2, r: 137 }, { x: 107.7, y: 117.7, r: 117 }, { x: 121.2, y: 102.7, r: 97 }, { x: 128.7, y: 84.1, r: 77 }, { x: 129.4, y: 63.9, r: 57 }, { x: 123.2, y: 44.8, r: 37 }, { x: 110.8, y: 28.9, r: 17 }];

const FLAMES = [
'M63.9,20.6 Q63.2,9.2 77.0,1.2 Q84.6,12.8 80.1,20.6 Z',
'M84.1,21.4 Q88.2,9.4 104.6,6.5 Q106.8,21.3 99.2,27.7 Z',
'M102.6,29.9 Q109.0,22.9 123.2,27.5 Q121.6,39.8 114.1,41.4 Z',
'M116.3,44.8 Q124.7,41.0 135.7,50.7 Q129.9,61.3 122.6,59.9 Z',
'M123.4,63.9 Q128.2,64.1 131.9,76.2 Q126.4,83.6 123.4,80.1 Z',
'M122.6,84.1 Q128.7,86.7 128.4,100.1 Q118.9,104.3 116.3,99.2 Z',
'M114.1,102.6 Q117.4,106.2 111.4,117.3 Q102.3,118.6 102.6,114.1 Z',
'M99.2,116.3 Q101.7,122.5 92.0,131.7 Q82.4,128.0 84.1,122.6 Z',
'M80.1,123.4 Q79.9,128.2 67.8,131.9 Q60.4,126.4 63.9,123.4 Z',
'M59.9,122.6 Q57.3,128.7 43.9,128.4 Q39.7,118.9 44.8,116.3 Z',
'M41.4,114.1 Q37.8,117.4 26.7,111.4 Q25.4,102.3 29.9,102.6 Z',
'M27.7,99.2 Q21.5,101.7 12.3,92.0 Q16.0,82.4 21.4,84.1 Z',
'M20.6,80.1 Q15.8,79.9 12.1,67.8 Q17.6,60.4 20.6,63.9 Z',
'M21.4,59.9 Q12.8,56.7 11.9,42.0 Q23.5,38.7 27.7,44.8 Z',
'M29.9,41.4 Q22.9,35.0 27.5,20.8 Q39.8,22.4 41.4,29.9 Z',
'M44.8,27.7 Q39.2,16.3 48.8,2.6 Q60.8,11.5 59.9,21.4 Z',
];

const GEMS = [{ x: 72.0, y: 18.0 }, { x: 118.8, y: 45.0 }, { x: 118.8, y: 99.0 }, { x: 72.0, y: 126.0 }, { x: 25.2, y: 99.0 }, { x: 25.2, y: 45.0 }];
const GEM_COLORS = ['#ff4d6d', '#4dabff', '#40d98a', '#b57bff', '#3ee6e6', '#ffb347'];

const NEON_TICKS = 'M132.5,72.0 L134.5,72.0 M130.4,87.7 L132.4,88.2 M124.4,102.2 L126.1,103.2 M114.8,114.8 L116.2,116.2 M102.2,124.4 L103.2,126.1 M87.7,130.4 L88.2,132.4 M72.0,132.5 L72.0,134.5 M56.3,130.4 L55.8,132.4 M41.8,124.4 L40.8,126.1 M29.2,114.8 L27.8,116.2 M19.6,102.2 L17.9,103.2 M13.6,87.7 L11.6,88.2 M11.5,72.0 L9.5,72.0 M13.6,56.3 L11.6,55.8 M19.6,41.7 L17.9,40.7 M29.2,29.2 L27.8,27.8 M41.7,19.6 L40.7,17.9 M56.3,13.6 L55.8,11.6 M72.0,11.5 L72.0,9.5 M87.7,13.6 L88.2,11.6 M102.2,19.6 L103.2,17.9 M114.8,29.2 L116.2,27.8 M124.4,41.7 L126.1,40.7 M130.4,56.3 L132.4,55.8';

function GoldRing({ id }: { id: string }) {
  return (
    <>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff1a8" />
          <stop offset="45%" stopColor="#e8b923" />
          <stop offset="100%" stopColor="#9a6a0c" />
        </linearGradient>
      </defs>
      <circle cx="72" cy="72" r="53.5" fill="none" stroke="#5b3d06" strokeWidth="7" />
      <circle cx="72" cy="72" r="53.5" fill="none" stroke={`url(#${id})`} strokeWidth="5" />
    </>
  );
}

export function AvatarFrame({ frame, className = '' }: { frame: FrameId | undefined; className?: string }) {
  const uid = useId().replace(/:/g, '');
  if (!frame || frame === 'polos') return null;
  const gold = `fgold-${uid}`;

  let art;
  switch (frame) {
    case 'emas':
      art = (
        <>
          <GoldRing id={gold} />
          {LEAVES.map((leaf, i) => (
            <ellipse
              key={i}
              cx={leaf.x}
              cy={leaf.y}
              rx="6.5"
              ry="2.8"
              fill={i % 2 ? '#d9a521' : '#f2cd4f'}
              stroke="#6b4a08"
              strokeWidth="0.8"
              transform={`rotate(${leaf.r} ${leaf.x} ${leaf.y})`}
            />
          ))}
          <path d="M72,120 L77,128 L72,136 L67,128 Z" fill="#ff4d6d" stroke="#6b4a08" strokeWidth="1.2" />
        </>
      );
      break;
    case 'permata':
      art = (
        <>
          <defs>
            <linearGradient id={gold} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="50%" stopColor="#b9c3d1" />
              <stop offset="100%" stopColor="#6b7686" />
            </linearGradient>
          </defs>
          <circle cx="72" cy="72" r="54" fill="none" stroke="#3b4350" strokeWidth="8" />
          <circle cx="72" cy="72" r="54" fill="none" stroke={`url(#${gold})`} strokeWidth="6" />
          {GEMS.map((gem, i) => (
            <g key={i} transform={`translate(${gem.x} ${gem.y}) rotate(45)`}>
              <rect x="-6" y="-6" width="12" height="12" rx="1.5" fill={GEM_COLORS[i]} stroke="#1f2430" strokeWidth="1.4" />
              <rect x="-3.5" y="-3.5" width="4" height="4" fill="#ffffff" opacity="0.7" />
            </g>
          ))}
        </>
      );
      break;
    case 'api':
      art = (
        <>
          <defs>
            <radialGradient id={gold} cx="72" cy="72" r="72" gradientUnits="userSpaceOnUse">
              <stop offset="66%" stopColor="#ff3d00" />
              <stop offset="80%" stopColor="#ff9100" />
              <stop offset="100%" stopColor="#ffe066" />
            </radialGradient>
          </defs>
          <g className={styles.flicker}>
            {FLAMES.map((d, i) => (
              <path key={i} d={d} fill={`url(#${gold})`} stroke="#a32000" strokeWidth="0.8" />
            ))}
          </g>
          <circle cx="72" cy="72" r="53" fill="none" stroke="#7a1a00" strokeWidth="6.5" />
          <circle cx="72" cy="72" r="53" fill="none" stroke="#ff6a00" strokeWidth="4" />
        </>
      );
      break;
    case 'neon':
      art = (
        <g className={styles.neonGlow}>
          <circle cx="72" cy="72" r="53" fill="none" stroke="#3ef2ff" strokeWidth="3.5" />
          <circle cx="72" cy="72" r="58.5" fill="none" stroke="#ff3ecf" strokeWidth="2.5" />
          <path d={NEON_TICKS} stroke="#ff3ecf" strokeWidth="2" strokeLinecap="round" />
          <circle cx="72" cy="72" r="53" fill="none" stroke="#ffffff" strokeWidth="1" opacity="0.8" />
        </g>
      );
      break;
    case 'mahkota':
      art = (
        <>
          <GoldRing id={gold} />
          <path
            d="M50,24 L46,6 L59,15 L72,0 L85,15 L98,6 L94,24 Q72,30 50,24 Z"
            fill={`url(#${gold})`}
            stroke="#5b3d06"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="72" cy="2" r="3" fill="#ff4d6d" stroke="#5b3d06" strokeWidth="1" />
          <circle cx="46" cy="7" r="2.4" fill="#4dabff" stroke="#5b3d06" strokeWidth="1" />
          <circle cx="98" cy="7" r="2.4" fill="#4dabff" stroke="#5b3d06" strokeWidth="1" />
          <circle cx="72" cy="20" r="3" fill="#40d98a" stroke="#5b3d06" strokeWidth="1" />
        </>
      );
      break;
  }

  return (
    <svg className={`${styles.frame} ${className}`} viewBox="0 0 144 144" aria-hidden="true">
      {art}
    </svg>
  );
}

/** Border style for name tags (seats without a round avatar). */
export function frameTagClass(frame: FrameId | undefined): string {
  if (!frame || frame === 'polos') return '';
  return styles[`tag_${frame}`] ?? '';
}
