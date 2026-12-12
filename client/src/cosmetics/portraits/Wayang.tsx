import { Jewel, gold, pearl, type PortraitProps } from './Motifs';

const ink = '#251521';
const bronze = '#aa541f';

function Rosette({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} stroke={ink} strokeWidth="1.2">
      {[0, 45, 90, 135].map((a) => (
        <ellipse key={a} rx="3.8" ry="11" fill={gold} transform={`rotate(${a})`} />
      ))}
      <circle r="5" fill="#b91c27" />
      <circle r="2" fill={pearl} stroke="none" />
    </g>
  );
}

function Headdress({ rank, cloth }: { rank: PortraitProps['rank']; cloth: string }) {
  return (
    <>
      {rank === 11 ? (
        <>
          <path fill={ink} d="M40 80Q-3 50 39 19C72-6 99 30 77 42Q53 53 54 32Q58 22 68 28Q47 25 52 47L68 72Z" />
          <path fill="none" stroke={gold} d="M34 65Q18 43 44 24C73 4 92 36 71 39Q57 40 62 31M47 65Q30 44 48 31" />
        </>
      ) : rank === 12 ? (
        <>
          <path fill={ink} d="M18 66C9 26 31 13 60 36Q91 36 90 64Q72 52 53 81L41 98Q22 114 8 96Q1 75 18 66Z" />
          <path
            stroke={gold}
            fill="none"
            d="M23 61Q12 32 36 31Q50 32 46 44Q43 49 36 44M32 68Q0 85 19 99Q30 105 39 88"
          />
          <Rosette x={46} y={34} />
          <Rosette x={60} y={44} scale={0.8} />
        </>
      ) : (
        <>
          <path fill={cloth} d="M30 73 35 46 44 37 47 24 58 18 61 6 72 14 76 27 85 39 86 58 94 70Z" />
          <path stroke={gold} strokeWidth="4" d="M41 46Q55 31 81 36M49 31Q61 23 73 26M61 12 66 19" fill="none" />
          <path d="M33 65Q9 49 25 28Q29 48 57 46Z" fill={gold} />
          <Rosette x={62} y={46} scale={1.16} />
        </>
      )}
      <path d="M34 81Q45 44 90 48L98 69Q77 48 47 82Z" fill={gold} />
      <path d="M43 70Q64 43 93 60" fill="none" stroke={bronze} strokeWidth="3" />
      <path d="M38 87Q10 70 14 44Q19 60 38 61Q50 63 50 82Z" fill={gold} />
      <path d="M26 62Q25 77 43 78" fill="none" stroke={bronze} />
      <Rosette x={48} y={79} />
      <path d="M48 89l6 12-6 10-6-10Z" fill={gold} />
      <circle cx="48" cy="100" r="2" fill={cloth} stroke="none" />
    </>
  );
}

export function Wayang({ rank, red, suit }: PortraitProps) {
  const cloth = red ? '#a4252b' : '#126773';
  const queen = rank === 12;
  const skin = queen ? '#fff1ca' : ink;
  const line = queen ? ink : gold;
  return (
    <g stroke={ink} strokeWidth="2">
      <rect width="120" height="176" fill="#efc67d" stroke="none" />
      <circle cx="60" cy="79" r="55" fill="#ffe0a2" stroke="#cc903f" />
      <circle cx="60" cy="79" r="51" fill="none" stroke="#ce8a39" strokeDasharray="1 5" />
      <path
        d="M122 30H96Q82 28 89 19Q96 9 108 19Q121 17 117 24H98M-6 121H24Q40 116 30 108Q23 103 15 112H1"
        fill="none"
        stroke="#c38137"
      />
      <path
        d="M35 73Q37 58 75 55L87 62Q89 76 115 95L88 91 85 96 88 100 80 113Q76 116 62 106Q57 117 75 131L32 142Q46 127 45 102Z"
        fill={skin}
      />
      <path d="M58 68Q72 55 85 70L76 63ZM61 72Q78 68 90 83Q77 75 61 72" stroke={line} strokeWidth="1.4" fill={line} />
      <path d="M62 72Q68 86 84 79L75 73Z" fill={pearl} stroke={line} strokeWidth="1" />
      <circle cx="76" cy="77" r="3.5" fill={ink} stroke="none" />
      <path d="M83 97Q76 101 64 94Q75 109 87 100Z" fill="#e33737" stroke={line} strokeWidth="1.2" />
      {rank === 13 && (
        <path d="M89 93Q80 89 72 92C50 97 56 76 64 84Q59 78 55 85Q52 103 81 94Z" fill={gold} stroke="none" />
      )}
      <Headdress rank={rank} cloth={cloth} />
      <path d="M-6 178 6 141Q9 125 39 113Q49 124 68 122L100 151 112 178Z" fill={cloth} />
      <path d="M4 144 35 122Q50 138 74 134L83 141Q50 152 34 134L1 158Z" fill={gold} />
      <path d="M5 151 34 128Q47 144 80 138" fill="none" stroke={bronze} strokeDasharray="2 4" />
      <path d="M0 178L41 146 29 167 51 153 37 178M68 180 83 156 81 178" fill={ink} stroke={gold} />
      <Rosette x={26} y={136} scale={1.34} />
      <Jewel suit={suit} y={156} />
    </g>
  );
}
