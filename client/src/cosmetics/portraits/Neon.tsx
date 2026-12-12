import { Mirror, Jewel, type PortraitProps } from './Motifs';

const night = '#110d30';
const violet = '#492778';
const cyan = '#47faff';
const pink = '#ff3fa8';
const yellow = '#ffe883';

function Runner() {
  return (
    <>
      <path
        d="M31 85 18 59 30 61 20 42 39 43 32 30 62 34 94 14 86 33 108 29 90 49 100 48 91 82 79 67 69 53 42 65Z"
        fill="#1277be"
        stroke={cyan}
      />
      <path d="M24 46 54 49 44 36 63 40 90 23 73 44 95 36 74 52 39 61Z" fill={cyan} stroke="none" />
      <path d="M29 65 49 56 64 53 41 63M57 46 50 40 61 43 81 33" fill={night} stroke="none" />
      <path d="M24 69 60 65 96 69 89 85 69 88 60 81 51 88 31 85Z" fill={night} stroke={cyan} />
      <path d="M28 71 60 69 92 71 86 82 70 84 60 78 50 84 34 82Z" fill={pink} stroke="none" />
      <path d="M37 80 47 71H53L43 81ZM49 79 56 71H58ZM72 81 82 72H86L76 81Z" fill="white" stroke="none" />
      <path d="M48 99 61 101 71 97 63 104 56 104Z" fill={night} stroke="none" />
    </>
  );
}

function Empress() {
  return (
    <>
      <Mirror>
        <path d="M60 46Q36 58 35 83L39 121 17 137 24 86 21 69Q16 33 60 30" fill="#c11683" stroke={pink} />
        <path d="M25 107 31 73Q31 49 52 40L34 44 24 57 28 71Z" fill={pink} stroke="none" />
        <path d="M28 83 35 91 29 108 24 94Z" fill={cyan} />
        <path d="M36 72 53 77M40 67 49 66 54 70" strokeWidth="3.5" fill="none" />
        <path d="M38 74 53 78 47 82Z" fill={cyan} stroke="none" />
      </Mirror>
      <path
        d="M26 34 47 46 44 21 56 41 60 13 65 41 76 21 73 46 94 34 82 54 70 51 60 62 50 51 38 54Z"
        fill={night}
        stroke={cyan}
      />
      <path d="M60 32 66 47 60 56 54 47Z" fill={yellow} stroke="none" />
      <path d="M48 99 57 96 60 98 63 96 72 99 62 105H58Z" fill={pink} strokeWidth="1.2" />
    </>
  );
}

function Monarch() {
  return (
    <>
      <path d="M26 67 20 23 42 43 44 22 52 37 60 10 68 37 76 22 78 43 100 23 94 67 60 56Z" fill={yellow} />
      <path d="M29 39 43 50 60 35 77 50 91 39 89 59 60 50 31 59Z" fill="#fc718a" />
      <path d="M60 28 67 44 60 54 53 44Z" fill={cyan} />
      <path d="M30 80 43 92 60 87 77 92 90 80 84 112 60 135 36 112Z" fill={night} stroke={cyan} />
      <Mirror>
        <path d="M32 67 55 74 53 82 41 80Z" fill={night} />
        <path d="M38 73 52 77 44 78Z" fill={yellow} stroke={yellow} strokeWidth="1" />
        <path d="M37 95 41 108 55 122 49 104 49 112Z" fill={violet} stroke="none" />
        <path d="M42 98 55 93 58 94M55 103 58 118" fill="none" stroke={cyan} />
      </Mirror>
    </>
  );
}

export function Neon({ rank, red, suit }: PortraitProps) {
  const light = red ? pink : cyan;
  return (
    <g stroke={night} strokeWidth="2">
      <rect width="120" height="176" fill={night} />
      <circle cx="60" cy="80" r="54" fill={pink} />
      <path d="M6 77A54 54 0 0 1 114 77Z" fill="#ff8366" stroke="none" />
      {[58, 66, 75, 85, 96, 108].map((y, i) => (
        <path key={y} d={`M4 ${y}H116`} strokeWidth={2 + i} />
      ))}
      <path d="M104 10v10M99 15h10M12 115v6M9 118h6M35 12v4M33 14h4" fill="none" stroke={light} />
      <Mirror>
        <path d="M60 106 14 98 24 125 0 141V178H60" fill={violet} stroke={light} />
        <path d="M60 145 21 105 33 130 6 148V179H60" fill={night} stroke={pink} />
        <path d="M19 172V155L34 140 46 153 35 164V178M24 160 33 151" fill="none" stroke={cyan} />
      </Mirror>
      <path d="M46 98 44 121 60 141 76 121 74 98" fill={violet} />
      <path d="M30 57 60 38 90 57 86 92 68 113 60 117 52 113 34 92Z" fill="#a968c6" />
      <path d="M60 48V78L54 91 60 93V114L51 109 36 91 33 63Z" fill="#f9a5ad" stroke="none" />
      <path d="M60 82 56 90 61 91" fill="none" />
      {rank === 11 ? <Runner /> : rank === 12 ? <Empress /> : <Monarch />}
      <Jewel suit={suit} trim={light} />
    </g>
  );
}
