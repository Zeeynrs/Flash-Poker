import { memo, type CSSProperties, type ReactNode } from 'react';
import { useTheme } from '../../theme/themes';
import styles from './TableAmbience.module.css';

/*
 * The room around the table: a back wall (drawn on a 1600×340 stage that always covers the width)
 * and a floor below it. Each theme is its own place. Scenery is static SVG; everything that moves
 * is a separate element animated with transform/opacity only, so phones do not repaint the scene.
 */

const W = 1600;
const H = 340;

/** Deterministic pseudo-random numbers, so the scenery never changes between renders. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a * 16807) % 2147483647;
    return a / 2147483647;
  };
}

/** Places a sprite on the stage, in stage units. */
function at(x: number, y: number, w: number, h: number, extra: Record<string, string | number> = {}): CSSProperties {
  return {
    left: `calc(${x} * var(--u))`,
    top: `calc(${y} * var(--u))`,
    width: `calc(${w} * var(--u))`,
    height: `calc(${h} * var(--u))`,
    ...extra,
  } as CSSProperties;
}

function Layer({ children }: { children: ReactNode }) {
  return (
    <svg className={styles.layer} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      {children}
    </svg>
  );
}

/* ============ Felt Klasik: the bar ============ */

const BOTTLES = [
  'M3,60 V26 Q3,19 8,16 V3 H14 V16 Q19,19 19,26 V60 Z',
  'M1,60 V30 Q1,22 8,20 V8 H14 V20 Q21,22 21,30 V60 Z',
  'M5,60 V24 Q5,14 9,10 V0 H13 V10 Q17,14 17,24 V60 Z',
  'M2,60 V32 H8 V16 H14 V32 H20 V60 Z',
] as const;
const GLASS = ['#8a4a14', '#3f5a2c', '#6b1f22', '#b0752a', '#2d4a4a', '#9c8a5a', '#54301a'];

const BAR_BOTTLES = (() => {
  const rnd = seeded(71);
  const out: { x: number; y: number; s: number; d: string; fill: string }[] = [];
  for (let bay = 0; bay < 5; bay++) {
    for (const shelf of [132, 206]) {
      for (let x = bay * 320 + 40; x < bay * 320 + 276; x += 21 + rnd() * 9) {
        if (rnd() < 0.1) continue; // a gap where a bottle is in use
        const s = 0.78 + rnd() * 0.22;
        out.push({
          x,
          y: shelf - 60 * s,
          s,
          d: BOTTLES[Math.floor(rnd() * BOTTLES.length)]!,
          fill: GLASS[Math.floor(rnd() * GLASS.length)]!,
        });
      }
    }
  }
  return out;
})();

const BAYS = [0, 1, 2, 3, 4];

/** Head and shoulders, seen from behind or far away. */
function Guest({ hair, long = false }: { hair: string; long?: boolean }) {
  return (
    <svg className={styles.fill} viewBox="0 0 120 170">
      <path d="M8,170 C8,112 16,88 46,79 L48,60 H72 L74,79 C104,88 112,112 112,170 Z" fill="#1a100c" />
      <path d="M14,122 C18,100 26,90 46,83 M106,122 C102,100 94,90 74,83" fill="none" stroke="#c98a3e" strokeWidth="2" opacity="0.55" />
      <ellipse cx="60" cy="40" rx="20" ry="25" fill="#24150e" />
      <path
        d={long ? 'M38,46 C34,8 86,8 82,46 L86,88 Q60,98 34,88 Z' : 'M39,42 C35,8 85,8 81,42 Q80,56 60,57 Q40,56 39,42 Z'}
        fill={hair}
      />
      <path d="M41,34 C44,16 60,13 70,17" fill="none" stroke="#d99a4a" strokeWidth="2" opacity="0.5" />
    </svg>
  );
}

function Waiter() {
  return (
    <svg className={styles.fill} viewBox="0 0 140 270">
      <g className={styles.legBack}>
        <path d="M60,150 L56,262 H70 L76,150 Z" fill="#0d0908" />
      </g>
      <g className={styles.legFront}>
        <path d="M62,150 L64,262 H78 L82,150 Z" fill="#15100e" />
      </g>
      <path d="M50,70 Q70,60 88,70 L90,158 H50 Z" fill="#e2d6c0" />
      <path d="M50,70 L64,66 L70,100 L76,66 L88,70 L90,160 H50 Z" fill="#251716" />
      <path d="M64,70 L70,74 L76,70 V79 L70,75 L64,79 Z" fill="#8f2430" />
      <path d="M54,80 Q44,112 58,132" fill="none" stroke="#d9ccb4" strokeWidth="11" strokeLinecap="round" />
      <path d="M86,80 Q108,92 112,62" fill="none" stroke="#e2d6c0" strokeWidth="11" strokeLinecap="round" />
      <ellipse cx="70" cy="40" rx="14" ry="18" fill="#9c6a48" />
      <path d="M55,38 Q54,18 72,19 Q88,20 85,38 Q80,28 66,29 Q58,30 55,38 Z" fill="#1b110c" />
      <path d="M82,53 H140" stroke="#c9a55a" strokeWidth="5" strokeLinecap="round" />
      <path d="M94,50 V30 H104 V50 Z M116,50 L112,32 H126 L122,50 Z" fill="#e0a544" opacity="0.85" />
    </svg>
  );
}

function Barman() {
  return (
    <svg className={styles.fill} viewBox="0 0 130 190">
      <path d="M14,190 C14,122 22,96 50,86 L52,70 H78 L80,86 C108,96 116,122 116,190 Z" fill="#cdbfa6" />
      <path d="M40,92 L58,190 H72 L90,92 L80,88 L65,112 L50,88 Z" fill="#2b1a18" />
      <path d="M36,94 L34,190 H58 L50,90 Z M94,94 L96,190 H72 L80,90 Z" fill="#33201c" />
      <path d="M56,92 L65,97 L74,92 V104 L65,99 L56,104 Z" fill="#8f2430" />
      <ellipse cx="65" cy="46" rx="19" ry="25" fill="#a8744f" />
      <path d="M45,44 Q42,16 66,17 Q90,17 85,44 Q80,31 64,31 Q50,31 45,44 Z" fill="#1d120d" />
      <path d="M54,60 Q65,74 76,60 Q74,76 65,76 Q56,76 54,60 Z" fill="#1d120d" />
      <g className={styles.polish}>
        <path d="M100,112 Q112,146 78,148" fill="none" stroke="#cdbfa6" strokeWidth="15" strokeLinecap="round" />
        <path d="M62,134 H80 L77,160 H65 Z" fill="#f3e6c4" opacity="0.6" />
      </g>
      <path d="M28,116 Q22,156 60,156" fill="none" stroke="#d8cab0" strokeWidth="15" strokeLinecap="round" />
    </svg>
  );
}

function BarScene() {
  return (
    <>
      <Layer>
        <defs>
          <linearGradient id="amb-bar-wall" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#150c09" />
            <stop offset="1" stopColor="#2c1910" />
          </linearGradient>
          <radialGradient id="amb-bar-glow" cx="0.5" cy="0.45" r="0.62">
            <stop offset="0" stopColor="#c47a2c" />
            <stop offset="0.55" stopColor="#71401a" />
            <stop offset="1" stopColor="#321b0f" />
          </radialGradient>
          <linearGradient id="amb-bar-post" x1="0" x2="1">
            <stop offset="0" stopColor="#22130c" />
            <stop offset="0.4" stopColor="#5a341d" />
            <stop offset="1" stopColor="#24140d" />
          </linearGradient>
        </defs>
        <rect width={W} height={H} fill="url(#amb-bar-wall)" />
        {BAYS.map((bay) => (
          <g key={bay} transform={`translate(${bay * 320} 0)`}>
            <path d="M28,280 V74 Q160,14 292,74 V280 Z" fill="url(#amb-bar-glow)" />
            <path d="M28,280 V74 Q160,14 292,74 V280" fill="none" stroke="#6b4022" strokeWidth="5" />
          </g>
        ))}
        {BAR_BOTTLES.map((b, i) => (
          <g key={i} transform={`translate(${b.x} ${b.y}) scale(${b.s})`}>
            <path d={b.d} fill={b.fill} />
            <path d="M6,28 V52" stroke="#ffd58a" strokeWidth="2" opacity="0.5" />
            <rect x="5" y="36" width="12" height="12" fill="#e5cf9d" opacity="0.42" />
          </g>
        ))}
        {BAYS.map((bay) => (
          <g key={bay} transform={`translate(${bay * 320} 0)`}>
            <path d="M28,132 H292 V139 H28 Z M28,206 H292 V213 H28 Z" fill="#4a2a17" />
            <path d="M28,132 H292 M28,206 H292" stroke="#c98b45" strokeWidth="1.5" opacity="0.7" />
            <rect x="-28" y="0" width="56" height="290" fill="url(#amb-bar-post)" />
            <path d="M-34,62 H34 V72 H-34 Z" fill="#6b4022" />
          </g>
        ))}
        <rect x="1572" width="28" height="290" fill="url(#amb-bar-post)" />
      </Layer>

      <div className={`${styles.sprite} ${styles.barman}`} style={at(690, 96, 118, 172)}>
        <Barman />
      </div>

      <Layer>
        <rect y="262" width={W} height="78" fill="#26140c" />
        {Array.from({ length: 16 }, (_, i) => (
          <rect key={i} x={i * 100 + 9} y="283" width="82" height="46" rx="3" fill="#321b10" stroke="#54301b" strokeWidth="2" />
        ))}
        <rect y="256" width={W} height="15" fill="#6d4021" />
        <rect y="256" width={W} height="2.5" fill="#d79a54" opacity="0.75" />
      </Layer>

      <div className={`${styles.sprite} ${styles.sway}`} style={at(96, 168, 124, 176)}>
        <Guest hair="#130b08" />
      </div>
      <div className={`${styles.sprite} ${styles.sway}`} style={at(204, 174, 118, 170, { '--d': '-2.3s', '--t': '6.4s' })}>
        <Guest hair="#3a1d10" long />
      </div>
      <div className={`${styles.sprite} ${styles.sway}`} style={at(590, 172, 118, 172, { '--d': '-4s', '--t': '7.6s' })}>
        <Guest hair="#1a0f0a" long />
      </div>
      <div className={`${styles.sprite} ${styles.sway}`} style={at(930, 170, 122, 174, { '--d': '-1.2s', '--t': '8.2s' })}>
        <Guest hair="#4a3524" />
      </div>
      <div className={`${styles.sprite} ${styles.sway}`} style={at(1322, 170, 122, 174, { '--d': '-3.1s', '--t': '5.8s' })}>
        <Guest hair="#150c08" />
      </div>

      <div className={`${styles.sprite} ${styles.waiter}`} style={at(0, 84, 136, 262)}>
        <div className={`${styles.fill} ${styles.waiterBob}`}>
          <Waiter />
        </div>
      </div>

      {[80, 400, 660, 940, 1200, 1520].map((x, i) => (
        <div key={x} className={`${styles.sprite} ${styles.lamp}`} style={at(x - 90, -30, 180, 240, { '--d': `${i * -1.7}s` })}>
          <div className={styles.lampGlow} />
          <svg className={styles.fill} viewBox="0 0 180 240">
            <path d="M90,0 V138" stroke="#0c0706" strokeWidth="3" />
            <path d="M84,134 H96 L98,142 Q126,148 132,172 H48 Q54,148 82,142 Z" fill="#1d4030" />
            <path d="M58,160 Q66,148 84,145" fill="none" stroke="#7fb593" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
            <ellipse cx="90" cy="172" rx="42" ry="5" fill="#ffe2a0" />
            <path d="M48,172 H132" stroke="#c9a04a" strokeWidth="2.5" />
          </svg>
        </div>
      ))}
    </>
  );
}

/* ============ Kasino Malam: the city from the top floor ============ */

interface Tower {
  x: number;
  y: number;
  w: number;
}

function skyline(seed: number, minH: number, maxH: number, base: number): Tower[] {
  const rnd = seeded(seed);
  const out: Tower[] = [];
  for (let x = -20; x < W; ) {
    const w = 46 + rnd() * 62;
    out.push({ x, y: base - minH - rnd() * (maxH - minH), w });
    x += w + (rnd() < 0.3 ? 6 + rnd() * 12 : 0);
  }
  return out;
}

const FAR_TOWERS = skyline(19, 90, 190, 300);
const NEAR_TOWERS = skyline(43, 50, 150, 306);

/** Lit windows, split into groups so a few can switch on and off on their own. */
const WINDOWS = (() => {
  const rnd = seeded(97);
  const groups = ['', '', '', '', ''];
  for (const t of NEAR_TOWERS) {
    for (let y = t.y + 12; y < 292; y += 13) {
      for (let x = t.x + 8; x < t.x + t.w - 9; x += 11) {
        if (rnd() > 0.42) continue;
        const roll = rnd();
        const g = roll < 0.6 ? 0 : 1 + Math.floor(rnd() * 4);
        groups[g] += `M${x.toFixed(1)},${y.toFixed(1)}h5.5v7h-5.5z`;
      }
    }
  }
  return groups;
})();

const FAR_WINDOWS = (() => {
  const rnd = seeded(131);
  let d = '';
  for (const t of FAR_TOWERS) {
    for (let y = t.y + 10; y < 280; y += 9) {
      for (let x = t.x + 6; x < t.x + t.w - 6; x += 8) if (rnd() < 0.24) d += `M${x.toFixed(1)},${y.toFixed(1)}h3v4h-3z`;
    }
  }
  return d;
})();

const towersPath = (towers: readonly Tower[]) => towers.map((t) => `M${t.x},${H}V${t.y}h${t.w}V${H}Z`).join('');

/** Neon signs on the roofs; the polished floor mirrors each one. */
const NEON = [
  { x: 246, y: 130, color: '#ff5f7e', d: 'M31,55 C6,37 12,18 24,20 Q30,21 31,28 Q32,21 38,20 C50,18 56,37 31,55 Z' },
  { x: 1012, y: 128, color: '#41e0cf', d: 'M31,15 C45,31 50,36 44,44 Q38,50 33,43 L37,56 H25 L29,43 Q24,50 18,44 C12,36 17,31 31,15 Z' },
  { x: 1392, y: 136, color: '#ffb547', d: 'M31,14 L47,36 L31,58 L15,36 Z' },
].map((sign, i) => ({ ...sign, delay: `${i * -3.7}s` }));

function NeonReflections() {
  return NEON.map((sign) => (
    <div
      key={sign.x}
      className={`${styles.reflection} ${styles.neonFlicker}`}
      style={{ left: `calc(50% + ${sign.x - 800 - 60} * var(--u))`, color: sign.color, '--d': sign.delay } as CSSProperties}
    />
  ));
}

function CityScene() {
  return (
    <>
      <Layer>
        <defs>
          <linearGradient id="amb-city-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0a1226" />
            <stop offset="0.55" stopColor="#1d2a4c" />
            <stop offset="0.88" stopColor="#5a4468" />
          </linearGradient>
        </defs>
        <rect width={W} height={H} fill="url(#amb-city-sky)" />
        <circle cx="640" cy="92" r="24" fill="#e9dfc8" opacity="0.9" />
        <circle cx="632" cy="86" r="5" fill="#cbbfa6" opacity="0.6" />
        <circle cx="648" cy="100" r="4" fill="#cbbfa6" opacity="0.6" />
        <path d={towersPath(FAR_TOWERS)} fill="#1a2543" />
        <path d={FAR_WINDOWS} fill="#b6a37c" opacity="0.5" />
      </Layer>
      <div className={`${styles.sprite} ${styles.plane}`} style={at(0, 78, 12, 12)}>
        <i />
      </div>
      <Layer>
        <path d={towersPath(NEAR_TOWERS)} fill="#0d1426" />
        <path d={WINDOWS[0]} fill="#ffcf7d" opacity="0.8" />
        {[1, 2, 3, 4].map((g) => (
          <path key={g} d={WINDOWS[g]} fill={g % 2 ? '#ffe3ad' : '#9fd6e6'} className={styles.windows} style={{ '--d': `${g * -4.3}s` } as CSSProperties} />
        ))}
      </Layer>
      {NEON.map((sign) => (
        <div
          key={sign.x}
          className={`${styles.sprite} ${styles.neon} ${styles.neonFlicker}`}
          style={at(sign.x, sign.y, 62, 72, { color: sign.color, '--d': sign.delay })}
        >
          <svg className={styles.fill} viewBox="0 0 62 72">
            <rect x="3" y="3" width="56" height="66" rx="7" fill="#0b1020" stroke="currentColor" strokeWidth="2.5" />
            <path d={sign.d} fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
          </svg>
        </div>
      ))}
      <div className={styles.road}>
        <div className={styles.headlights} />
        <div className={styles.taillights} />
      </div>
      <div className={styles.rain} />
      <div className={`${styles.rain} ${styles.rainNear}`} />
      <Layer>
        {/* Window frames and the sill the guests lean on */}
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <g key={i} transform={`translate(${i * 320} 0)`}>
            <rect x="-9" width="18" height={H} fill="#080c14" />
            <rect x="7" width="2" height={H} fill="#47607c" opacity="0.6" />
          </g>
        ))}
        <path d="M60,0 L0,120 V0 Z M470,0 L350,240 V190 L440,0 Z M1090,0 L970,240 V190 L1060,0 Z M1420,0 L1290,260 V210 L1390,0 Z" fill="#bcd8ff" opacity="0.045" />
        <rect y="306" width={W} height="34" fill="#0a0f18" />
        <rect y="306" width={W} height="2.5" fill="#58718c" opacity="0.8" />
      </Layer>
      <div className={`${styles.sprite} ${styles.sway} ${styles.cool}`} style={at(64, 156, 126, 186, { '--t': '7s' })}>
        <Guest hair="#0b0f18" />
      </div>
      <div className={`${styles.sprite} ${styles.sway} ${styles.cool}`} style={at(172, 164, 116, 178, { '--d': '-3s', '--t': '6s' })}>
        <Guest hair="#141826" long />
      </div>
      <div className={`${styles.sprite} ${styles.sway} ${styles.cool}`} style={at(918, 160, 122, 182, { '--d': '-2s', '--t': '8s' })}>
        <Guest hair="#0c101a" long />
      </div>
    </>
  );
}

/* ============ Santai Cerah: the seaside terrace ============ */

const CLOUD = 'M22,58 Q2,58 4,42 Q6,28 24,30 Q28,8 52,10 Q70,11 76,26 Q86,16 100,22 Q112,28 108,40 Q126,40 126,50 Q126,58 112,58 Z';
const GULL = 'M0,10 Q10,-2 20,9 Q30,-2 40,10 Q29,5 20,13 Q11,5 0,10 Z';

/** One palm leaf: a curved rib with leaflets on both sides. */
const FROND = (() => {
  let d = '';
  let rib = '';
  for (let i = 0; i <= 22; i++) {
    const t = i / 22;
    const x = 8 + t * 236;
    const y = 72 - Math.sin(t * Math.PI * 0.62) * 54 + t * t * 62;
    rib += `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
    const len = 18 + Math.sin(Math.min(1, t * 1.25) * Math.PI) * 48;
    d += `M${x.toFixed(1)},${y.toFixed(1)}q${(len * 0.55).toFixed(1)},${(len * 0.2).toFixed(1)} ${(len * 0.5).toFixed(1)},${len.toFixed(1)}q${(-len * 0.32).toFixed(1)},${(-len * 0.4).toFixed(1)} ${(-len * 0.5 - 5).toFixed(1)},${(-len).toFixed(1)}z`;
    d += `M${x.toFixed(1)},${y.toFixed(1)}q${(len * 0.3).toFixed(1)},${(-len * 0.5).toFixed(1)} ${(len * 0.78).toFixed(1)},${(-len * 0.5).toFixed(1)}q${(-len * 0.2).toFixed(1)},${(len * 0.3).toFixed(1)} ${(-len * 0.78 - 4).toFixed(1)},${(len * 0.5).toFixed(1)}z`;
  }
  return { leaflets: d, rib };
})();

function Palm({ side }: { side: 'left' | 'right' }) {
  return (
    <div className={`${styles.palm} ${side === 'right' ? styles.palmRight : ''}`}>
      {[-8, 24, 58].map((angle, i) => (
        <div key={angle} className={styles.frond} style={{ '--a': `${angle}deg`, '--d': `${i * -1.9}s` } as CSSProperties}>
          <svg viewBox="0 0 280 170">
            <path d={FROND.leaflets} fill={['#2f8f63', '#3fa873', '#25785a'][i]} />
            <path d={FROND.rib} fill="none" stroke="#1d6248" strokeWidth="3" strokeLinecap="round" opacity="0.65" />
          </svg>
        </div>
      ))}
    </div>
  );
}

function TerraceScene() {
  return (
    <>
      <Layer>
        <defs>
          <linearGradient id="amb-sea-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8fd3ec" />
            <stop offset="0.62" stopColor="#d9f2ee" />
          </linearGradient>
          <linearGradient id="amb-sea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#58b5c4" />
            <stop offset="1" stopColor="#2f93a6" />
          </linearGradient>
        </defs>
        <rect width={W} height={H} fill="url(#amb-sea-sky)" />
        <circle cx="1010" cy="104" r="58" fill="#fff6cf" opacity="0.55" />
        <circle cx="1010" cy="104" r="34" fill="#ffe48a" />
      </Layer>
      {[
        [120, 92, 210, 98, 94, -10],
        [700, 76, 160, 76, 128, -70],
        [1180, 122, 190, 88, 110, -52],
        [420, 140, 120, 56, 150, -120],
      ].map(([, y, w, h, t, d], i) => (
        <div key={i} className={`${styles.sprite} ${styles.cloud}`} style={at(0, y!, w!, h!, { '--t': `${t}s`, '--d': `${d}s` })}>
          <svg className={styles.fill} viewBox="0 0 130 62">
            <path d={CLOUD} fill="#ffffff" opacity="0.92" />
          </svg>
        </div>
      ))}
      <Layer>
        <path d="M0,206 Q70,160 150,186 Q220,150 300,196 L350,208 H0 Z" fill="#6fae94" />
        <path d="M1290,208 Q1370,168 1450,190 Q1530,158 1600,186 V208 Z" fill="#83bda2" />
        <rect y="206" width={W} height="134" fill="url(#amb-sea)" />
      </Layer>
      <div className={`${styles.sprite} ${styles.boat}`} style={at(0, 168, 60, 54)}>
        <div className={`${styles.fill} ${styles.boatRock}`}>
          <svg className={styles.fill} viewBox="0 0 84 76">
            <path d="M40,4 V56 H8 Q30,40 40,4 Z" fill="#ffffff" />
            <path d="M45,12 Q68,32 72,56 H45 Z" fill="#ff7a45" />
            <path d="M4,60 H80 L70,73 H16 Z" fill="#1d3b2f" />
          </svg>
        </div>
      </div>
      <div className={styles.waves} />
      <div className={`${styles.waves} ${styles.wavesNear}`} />
      {[
        [96, 46, 23, -4],
        [118, 34, 23, -5.2],
        [84, 30, 31, -19],
      ].map(([y, w, t, d], i) => (
        <div key={i} className={`${styles.sprite} ${styles.gull}`} style={at(0, y!, w!, w! * 0.4, { '--t': `${t}s`, '--d': `${d}s` })}>
          <svg className={`${styles.fill} ${styles.flap}`} viewBox="0 0 40 16">
            <path d={GULL} fill="#34574b" />
          </svg>
        </div>
      ))}
      <Layer>
        <path d="M0,262 H1600 V272 H0 Z" fill="#ffffff" />
        <path d="M0,272 H1600 V275 H0 Z" fill="#b3cfc5" />
        {Array.from({ length: 54 }, (_, i) => (
          <path key={i} d={`M${i * 30 + 3},275 h12 l-3,9 q9,16 4,30 l-3,14 h-8 l-3,-14 q-5,-14 4,-30 z`} fill="#f7fcfa" />
        ))}
        <path d="M0,328 H1600 V340 H0 Z" fill="#ffffff" />
        {[40, 520, 780, 1060, 1560].map((x) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <path d="M-34,284 H34 L26,338 H-26 Z" fill="#d9683c" />
            <path d="M-38,276 H38 V288 H-38 Z" fill="#ef8354" />
            <path d="M-40,278 Q-58,240 -24,246 Q-26,214 2,226 Q30,208 32,242 Q60,242 40,278 Z" fill="#3b9a6c" />
            {[[-30, 258], [-10, 240], [14, 236], [30, 256], [4, 260], [-18, 268], [22, 270]].map(([cx, cy], i) => (
              <circle key={i} cx={cx} cy={cy} r="5.5" fill={i % 3 ? '#ff6f91' : '#ffd23f'} />
            ))}
          </g>
        ))}
      </Layer>
    </>
  );
}

/* ============ Assembly ============ */

const DUST = (() => {
  const rnd = seeded(211);
  return Array.from({ length: 14 }, () => ({
    left: `${(rnd() * 100).toFixed(1)}%`,
    top: `${(18 + rnd() * 70).toFixed(1)}%`,
    '--t': `${(13 + rnd() * 12).toFixed(1)}s`,
    '--d': `${(rnd() * -25).toFixed(1)}s`,
    '--s': (0.6 + rnd() * 0.9).toFixed(2),
  })) as CSSProperties[];
})();

/**
 * Living backdrop for the game screens. Its parent needs `isolation: isolate`, so this sits above
 * the parent's own background and behind everything else.
 */
export const TableAmbience = memo(function TableAmbience() {
  const [theme] = useTheme();
  return (
    <div className={`${styles.scene} ${styles[theme]}`} aria-hidden="true">
      <div className={styles.floor}>
        <div className={styles.floorPattern} />
        <div className={styles.floorLight} />
        {theme === 'malam' && <NeonReflections />}
      </div>
      <div className={styles.wall}>
        <div className={styles.stage}>
          {theme === 'klasik' ? <BarScene /> : theme === 'malam' ? <CityScene /> : <TerraceScene />}
        </div>
      </div>
      {theme === 'cerah' && (
        <>
          <Palm side="left" />
          <Palm side="right" />
        </>
      )}
      {theme === 'klasik' && DUST.map((style, i) => <span key={i} className={styles.dust} style={style} />)}
      <div className={styles.shade} />
    </div>
  );
});
