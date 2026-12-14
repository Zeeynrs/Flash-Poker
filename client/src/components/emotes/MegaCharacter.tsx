import type { ReactNode } from 'react';
import type { EmoteId } from '@capsa/shared';
import styles from './MegaCharacter.module.css';

const ink = '#25142f';
const cream = '#fff6dc';
const gold = '#ffcf39';
const pink = '#ff407d';
const aqua = '#32e0cf';

function Pair({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <g transform="translate(160 0) scale(-1 1)">{children}</g>
    </>
  );
}

function Shine({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${size})`}
      d="M0-15Q2-2 12 0Q2 2 0 15Q-2 2-12 0Q-2-2 0-15Z"
      strokeWidth="2.5"
      fill="#fff9a0"
    />
  );
}

function Bell({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r="8" fill={gold} strokeWidth="3" />
      <circle cx="-2" cy="-3" r="2.5" fill="white" stroke="none" />
      <path d="M0 7V4" strokeWidth="3" />
    </g>
  );
}

function Joker() {
  return (
    <>
      <g className={styles.notes} fill={aqua} strokeWidth="3">
        <path d="M14 72V49L32 44V52L19 55V71C20 83 3 82 6 74Q8 70 14 72Z" />
        <path fill={pink} d="M140 60V35Q154 39 152 50L145 46V60C145 71 128 70 131 62Q133 58 140 60Z" />
      </g>
      <g className={styles.dance}>
        {[false, true].map((right) => (
          <g key={String(right)} transform={right ? 'translate(160 0) scale(-1 1)' : undefined}>
            <g className={right ? styles.offbeat : undefined}>
              <g className={styles.kick}>
                <path d="M67 106 46 119 53 137 67 135 62 125 80 117Z" fill={right ? pink : aqua} />
                <g className={styles.shoe}>
                  <path d="M51 127 67 125 67 143Q36 156 33 131Q44 139 51 127Z" fill={right ? aqua : pink} />
                  <Bell x={32} y={131} />
                </g>
              </g>
              <g className={styles.wave}>
                <path d="M68 82Q54 105 35 87L28 98Q46 125 74 100Z" fill={right ? aqua : pink} />
                <path d="M39 91C38 83 29 72 23 73Q18 74 23 84Q10 78 10 88Q1 96 19 101L31 101Z" fill={cream} />
                <path d="M25 94 38 84 43 100 31 107Z" fill={gold} />
              </g>
            </g>
          </g>
        ))}
        <path fill="#7445cc" d="M65 81H95L105 117 91 113 80 125 68 114 54 117Z" />
        <path d="M80 96 88 106 80 116 72 106Z" fill={gold} strokeWidth="2.5" />
        <g className={styles.jokerHead}>
          <path d="M43 78 58 67H102L117 78 106 79 102 94 91 88 80 100 69 88 58 94 54 79Z" fill="white" />
          <path d="M43 45Q40 87 80 87Q120 87 117 45Z" fill={cream} />
          <Pair>
            <path d="M52 63Q55 52 66 57" fill="none" strokeWidth="5" />
            <path d="M57 65 62 70 57 75 52 70Z" stroke="none" fill={pink} />
          </Pair>
          <path d="M66 68Q80 73 94 68Q81 91 66 68" fill={ink} strokeWidth="2.5" />
          <path d="M74 76Q80 72 86 76Q80 81 74 76" stroke="none" fill={pink} />
          <circle cx="80" cy="62" r="5" fill={pink} strokeWidth="2" />
          <path d="M44 51Q40 17 22 35Q40-2 73 28L81 42 104 18Q129 0 140 35Q122 18 116 51Z" fill={pink} />
          <path d="M80 44Q87 23 104 18Q129 0 140 35Q122 18 116 51Z" fill={aqua} />
          <path d="M61 45Q60 10 95 9L102 17Q82 16 98 45" fill="#9350ef" />
          <path d="M41 53V42Q80 30 119 42V53Q80 43 41 53Z" fill={gold} />
          <path d="M80 31 88 42 80 52 72 42Z" fill={pink} strokeWidth="3" />
          <Bell x={22} y={34} />
          <Bell x={139} y={34} />
          <Bell x={102} y={15} />
        </g>
      </g>
    </>
  );
}

function RoyalCat() {
  return (
    <>
      <path fill="#a13bd7" d="M26 143Q31 103 57 93H105Q132 103 135 143Z" />
      <path
        fill={cream}
        d="M48 101 80 134 111 101Q128 112 108 120Q112 133 94 132Q80 152 65 132Q48 133 52 120Q32 114 48 101Z"
      />
      <g className={styles.scoff}>
        <path fill="white" d="M29 72 28 30 60 48Q80 42 100 48L132 30 130 72Q148 117 80 117Q15 117 29 72Z" />
        <Pair>
          <path fill="#ff91a7" d="M37 45 54 56 37 63Z" stroke="none" />
          <path d="M47 75H69Q59 96 47 75" fill="#5ee3cb" strokeWidth="3" />
          <path d="M60 76v5M39 91l-23-6m22 13-20 5" fill="none" strokeWidth="3.5" />
        </Pair>
        <path d="M48 67 65 69M93 67Q106 58 114 63M68 96Q74 101 80 93Q90 102 99 90" fill="none" />
        <path d="M75 88H85L80 93Z" fill={pink} strokeWidth="3" />
        <g transform="rotate(-11 79 40)">
          <path fill={gold} d="M49 49 43 16 66 29 80 6 94 29 117 16 111 49Z" />
          <path d="M50 44H109" stroke="#ee8011" strokeWidth="5" />
          <path fill={pink} d="M80 22 89 34 80 44 71 34Z" strokeWidth="3" />
        </g>
      </g>
      <path d="M107 133Q104 119 116 119Q116 107 127 111Q139 103 143 116Q156 125 137 141H111Z" fill="white" />
      <g className={styles.toss}>
        <circle cx="135" cy="84" r="17" fill={gold} />
        <circle cx="135" cy="84" r="12" fill="#f89c21" stroke={cream} strokeWidth="3" />
        <path d="M135 76 141 84 135 92 129 84Z" stroke="none" />
      </g>
      <Shine x={26} y={120} size={0.8} />
    </>
  );
}

function Dragon() {
  return (
    <>
      <path fill="#b22b56" d="M19 129Q12 104 4 89Q30 85 43 111L73 100Q94 82 127 91L111 104 127 123 92 119 54 141Z" />
      <g className={styles.roar}>
        <path
          fill="#ff4d30"
          d="M25 66 9 47 31 51 37 26 54 37 70 11 81 34 106 24 99 49Q126 69 101 115L84 141H37L43 115Q14 99 25 66Z"
        />
        <path d="M42 56Q18 47 21 17Q34 34 57 37Z" fill={gold} />
        <path d="M49 138Q47 114 73 112L96 115 83 139" fill="#ffb842" />
        <path d="M36 74 13 61Q17 85 41 86" fill="#ff9941" />
        <path d="M47 59 81 73Q60 93 47 59Z" fill="white" />
        <path d="M67 69v5M50 48l29 16" strokeWidth="6" />
        <path
          d="M111 78Q111 61 130 70Q146 88 121 94L113 111Q128 114 117 123Q79 128 73 102Q69 84 87 77Z"
          fill="#ff8840"
        />
        <path d="M94 96 122 91 112 116Q88 119 85 105Z" fill={ink} />
        <path d="M97 95 102 105 109 93" fill="white" strokeWidth="2" />
        <circle cx="118" cy="81" r="3" stroke="none" />
        <g className={styles.flame}>
          <path
            d="M105 107Q126 106 137 84L138 94 154 87 147 101Q158 117 139 119L145 128Q118 124 105 107Z"
            fill="#ff4a22"
            strokeWidth="3"
          />
          <path d="M105 107Q126 111 140 99L135 107 144 111Q124 116 105 107" fill={gold} stroke="none" />
        </g>
      </g>
      <path fill="none" stroke="#fff8c4" strokeWidth="5" d="M76 46q10 4 12-6m8 2q-3 9 5 12m-3 7q-8-5-12 3" />
    </>
  );
}

function Ghost() {
  return (
    <>
      <ellipse cx="80" cy="141" rx="68" ry="10" fill="#48c2ff" />
      <g className={styles.float}>
        <path
          d="M29 77Q22 21 80 18Q137 21 131 80L139 127Q143 148 118 132Q105 123 97 135Q78 153 65 133Q56 122 38 135Q19 148 22 128Z"
          fill="#b1a8ff"
        />
        <path d="M34 78Q30 22 80 21Q130 20 128 75V120L100 113 83 126 58 115 27 124Z" stroke="none" fill="#def7ff" />
        <path d="M50 52Q62 52 68 42M90 42Q96 52 110 52" fill="none" strokeWidth="6" />
        <ellipse cx="80" cy="96" rx="15" ry="21" fill={ink} />
        <path d="M68 104Q80 96 92 104Q81 124 68 104" fill={pink} stroke="none" />
        <Pair>
          <g className={styles.tears}>
            <path
              d="M59 69Q21 54 12 105L6 113Q15 115 17 109Q24 120 28 113Q38 116 41 110L36 101Q34 81 59 77Z"
              fill="#39beff"
              strokeWidth="3"
            />
            <path d="M47 71Q27 66 20 92" stroke="white" fill="none" />
          </g>
          <path d="M40 65Q52 57 65 70" strokeWidth="6" fill="none" />
          <path d="M54 111Q40 108 43 99T62 97" fill="white" />
        </Pair>
      </g>
    </>
  );
}

function Sloth() {
  return (
    <>
      <path d="M31 128Q8 81 43 70L110 80Q139 86 137 136L79 145Z" fill="#9f6046" />
      <g className={styles.nod}>
        <path d="M21 61Q20 22 62 20L54 10 76 17 83 8 96 22Q129 33 127 71Q122 108 78 106Q27 109 21 61Z" fill="#c38452" />
        <path d="M33 63Q37 34 75 46Q111 33 117 66Q116 102 75 101Q35 99 33 63Z" fill={cream} stroke="none" />
        <g transform="translate(-5 0)">
          <Pair>
            <path d="M39 76Q32 57 54 54Q78 52 69 73L51 88Z" fill="#764136" stroke="none" />
            <path d="M48 63Q56 72 65 64" fill="none" />
          </Pair>
          <ellipse cx="80" cy="71" rx="7" ry="4" />
          <ellipse cx="80" cy="87" rx="4" ry="6" />
        </g>
      </g>
      <g className={styles.clock}>
        <path d="M60 108Q39 113 40 97Q45 82 59 90L66 98M123 93Q127 76 143 85Q156 93 144 106L132 103Z" fill="#ff4756" />
        <circle cx="96" cy="119" r="34" fill="#ff5b55" />
        <circle cx="96" cy="119" r="26" fill="white" strokeWidth="3" />
        <path d="M96 99v3m20 17h-3m-17 20v-3m-20-17h3M96 104V119L109 126" fill="none" />
      </g>
      <path d="M28 107Q15 134 46 141Q64 147 72 129Q75 114 54 116L42 108" fill="#cc8657" />
      <path d="m50 125 8-8m0 14 9-10" fill="none" />
      <g className={styles.snore} fill="none">
        <path d="M112 40h15l-15 15h15M125 11h24l-24 24h24" strokeWidth="10" />
        <path d="M112 40h15l-15 15h15M125 11h24l-24 24h24" stroke="#9afffc" strokeWidth="5" />
      </g>
    </>
  );
}

function Panda() {
  return (
    <>
      <g className={styles.strut}>
        <path d="M27 144Q26 95 80 91Q134 95 133 144Z" fill={aqua} />
        <path d="M44 107 80 141 117 107" fill="none" stroke={gold} strokeWidth="7" />
        <circle cx="80" cy="133" r="13" fill={gold} />
        <path d="M83 123 72 135H79L77 142 88 130H81Z" stroke="none" />
        <Pair>
          <circle cx="34" cy="39" r="23" />
          <circle cx="34" cy="39" r="12" fill="#624270" />
        </Pair>
        <path d="M26 69Q26 23 80 23Q134 23 134 69Q151 111 80 114Q9 111 26 69Z" fill="white" />
        <path d="M73 82Q80 78 87 82L80 87Z" />
        <path d="M61 94Q81 101 100 90Q84 113 61 94Z" fill={cream} strokeWidth="3" />
        <g className={styles.glasses}>
          <path d="M22 50H138L132 76Q109 91 93 75L85 58H75L67 75Q46 91 28 76Z" />
          <path d="M32 56H63L57 65H35ZM96 56H129L124 66H102Z" fill="#7144ba" stroke="none" />
          <path d="m38 67 10-10m-1 11 10-11m49 11 10-11" stroke="#aefcff" strokeWidth="3" />
          <Shine x={130} y={49} />
        </g>
      </g>
      <g className={styles.money} strokeWidth="3">
        <Pair>
          <path d="M1 63 18 55 35 87 16 97Z" fill="#69ff8d" />
          <circle cx="17" cy="76" r="5" fill="#26b677" />
          <path d="M10 69 17 65m3 22 6-4" />
        </Pair>
      </g>
      <Pair>
        <path d="M11 125Q2 94 33 95Q58 102 45 134Q24 149 11 125Z" />
        <ellipse cx="29" cy="121" rx="10" ry="7" fill="#ff95b9" stroke="none" />
        <path d="M17 112v-3m10 0v-4m10 7v-3" stroke="#ff95b9" strokeWidth="5" />
      </Pair>
    </>
  );
}

function Glove() {
  return (
    <>
      <path d="M19 115 34 92 109 88 135 109 116 133Z" fill="#6921aa" />
      <g className={styles.spring}>
        <path d="M63 122C12 100 122 125 101 101S38 115 44 92Q49 75 99 92" fill="none" strokeWidth="13" />
        <path
          d="M63 122C12 100 122 125 101 101S38 115 44 92Q49 75 99 92"
          fill="none"
          stroke="#dbcdf9"
          strokeWidth="6"
        />
      </g>
      <path d="M20 109 112 115 136 107 132 144 108 151 24 145Z" fill="#a261ff" />
      <path d="M112 115 108 151 132 144 136 107Z" fill="#7037bc" />
      <path d="M64 113 70 125 84 126 73 134 75 146 63 139 52 145 55 132 44 123 58 123Z" fill={gold} strokeWidth="3" />
      <g className={styles.punch}>
        <path d="M38 86 44 105 108 94 108 70Z" fill="#ffc439" />
        <path
          d="M34 89Q4 81 21 51Q14 30 36 25Q46 12 64 17Q83 5 99 18Q125 20 125 48Q151 74 113 86L59 96Z"
          fill="#ff3e58"
        />
        <path
          d="M53 92Q34 81 41 58Q52 48 64 56Q64 48 80 49Q84 42 103 47Q117 40 125 48Q107 52 102 66Q90 85 53 92"
          fill="#c6154a"
          stroke="none"
        />
        <path d="M35 86Q26 50 51 56L79 61Q87 81 65 79L74 90M49 32 46 46m25-18-1 16m24-16 1 13" fill="none" />
        <path d="M27 44Q26 28 46 28M59 24 67 22" fill="none" stroke="#ffe4ca" strokeWidth="6" />
        <path d="M117 67Q98 55 88 69Q66 101 103 87L122 83" fill="#ff5264" />
      </g>
      <g className={styles.impact}>
        <path d="M124 23 141 8 135 27 154 22 141 40M16 62 5 53M24 84 6 91" fill="none" strokeWidth="6" />
        <Shine x={134} y={78} />
      </g>
    </>
  );
}

function Champion() {
  return (
    <>
      <path
        fill="#bc4d29"
        d="M80 9Q94 0 106 17Q138 11 135 40Q156 46 144 69Q158 88 136 103Q138 129 112 125L80 144 47 125Q18 131 22 104Q1 96 14 68Q1 48 25 40Q21 12 55 17Q65 3 80 9Z"
      />
      <Pair>
        <circle cx="39" cy="43" r="16" fill="#ffb234" />
        <circle cx="39" cy="43" r="7" fill="#a63a25" />
      </Pair>
      <path fill="#ffc444" d="M35 62Q44 20 80 27Q116 20 125 62C137 131 23 131 35 62Z" />
      <path d="M63 64Q80 51 97 64C134 86 100 108 80 104C60 108 26 86 63 64Z" fill={cream} stroke="none" />
      <Pair>
        <path d="M48 60Q56 43 68 59" fill="none" strokeWidth="6" />
      </Pair>
      <path d="M70 68Q80 63 90 68L80 75ZM66 81Q80 77 94 81Q80 105 66 81" />
      <g className={styles.lift}>
        <Pair>
          <path d="M58 111Q20 90 28 114Q31 130 60 127" fill="none" strokeWidth="13" />
          <path d="M58 111Q20 90 28 114Q31 130 60 127" fill="none" stroke={gold} strokeWidth="6" />
        </Pair>
        <path d="M44 99H116Q114 130 87 134L93 143H67L73 134Q46 130 44 99Z" fill={gold} />
        <path d="M55 106Q57 121 67 124" stroke="#fffac2" fill="none" strokeWidth="6" />
        <path d="M80 104 84 112 94 113 86 119 88 128 80 123 72 128 74 119 66 113 76 112Z" strokeWidth="2" />
        <rect x="56" y="140" width="48" height="12" rx="4" fill="#884433" />
        <Pair>
          <path d="M12 127Q5 105 33 109Q52 124 33 139Q21 141 12 127Z" fill="#ffb53f" />
          <path d="m28 118 9-4m-7 12 10-3" fill="none" strokeWidth="3" />
        </Pair>
        <Shine x={113} y={99} />
      </g>
      <g className={styles.twinkle}>
        <Shine x={25} y={28} />
        <Shine x={131} y={20} size={0.8} />
      </g>
    </>
  );
}

export const characterNames: Record<EmoteId, string> = {
  laugh: 'Joker berjoget',
  smug: 'Kucing raja melempar koin',
  rage: 'Naga menyembur api',
  cry: 'Hantu menangis',
  sleep: 'Kungkang mengantuk',
  cool: 'Panda berkacamata',
  tease: 'Sarung tinju berpegas',
  star: 'Singa mengangkat piala',
};

const characters = {
  laugh: Joker,
  smug: RoyalCat,
  rage: Dragon,
  cry: Ghost,
  sleep: Sloth,
  cool: Panda,
  tease: Glove,
  star: Champion,
};

export function MegaCharacter({ id, preview = false }: { id: EmoteId; preview?: boolean }) {
  const Character = characters[id];
  return (
    <svg
      className={preview ? styles.preview : styles.playing}
      viewBox="0 0 160 160"
      aria-hidden="true"
      fill={ink}
      stroke={ink}
      strokeWidth="4"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <Character />
    </svg>
  );
}
