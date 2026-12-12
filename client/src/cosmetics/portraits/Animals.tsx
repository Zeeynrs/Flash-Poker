import { Crown, Halo, Jewel, Mirror, gold, ink, pearl, type PortraitProps } from './Motifs';

const cream = '#fff5de';

function Eyes({ iris, cat = false }: { iris: string; cat?: boolean }) {
  return (
    <Mirror>
      <ellipse cx="39" cy="81" rx="10" ry="12" fill={iris} stroke={ink} strokeWidth="2.5" />
      <ellipse cx="40" cy="79" rx="8" ry="10" fill={ink} />
      <circle cx="36" cy="75" r="3.8" fill="white" />
      <circle cx="43" cy="84" r="1.7" fill="white" />
      <ellipse cx="28" cy="95" rx="7" ry="3.2" fill="#f18272" opacity=".72" />
      {cat && <path d="M32 72Q28 74 24 69Q24 76 30 77Z" fill={ink} />}
    </Mirror>
  );
}

function Fox({ scarf }: { scarf: string }) {
  return (
    <>
      <path
        d="M23 70Q10 58 14 27Q31 32 43 51H77Q89 32 106 27Q110 58 97 70L111 83 103 84 114 94Q96 113 60 124Q24 113 6 94L17 84 9 83Z"
        fill="#ec6d28"
      />
      <Mirror>
        <path d="M20 38Q20 52 26 61L37 54Z" fill="#74343a" />
        <path d="M13 93Q31 80 60 102V121Q32 111 13 93" fill={cream} stroke="none" />
        <path d="M31 66Q34 60 42 62" stroke={cream} strokeWidth="4" fill="none" />
      </Mirror>
      <path d="M60 76L50 99H70Z" fill={cream} stroke="none" />
      <Eyes iris="#ffc435" />
      <path d="M22 54Q49 18 85 33L98 48Q54 40 31 61Z" fill={scarf} />
      <path d="M65 42Q72 5 103 12L89 22 95 22Q80 28 65 42Z" fill={cream} />
      <path d="M24 56Q54 37 93 45" stroke={gold} strokeWidth="5" fill="none" />
      <circle cx="68" cy="43" r="6" fill={gold} />
    </>
  );
}

function Cat() {
  return (
    <>
      <path d="M15 71Q10 46 17 31L43 48Q60 43 77 48L103 31Q110 46 105 71C128 143-8 143 15 71Z" fill="#b2afca" />
      <Mirror>
        <path d="M21 43L35 53 20 65Z" fill="#f799a6" strokeWidth="1.4" />
        <path d="M12 77l13 5-14 3m1 4 16 3-13 6" fill="#635574" stroke="none" />
      </Mirror>
      <path
        d="M60 67C52 80 56 91 34 92C12 93 24 123 60 122C96 123 108 93 86 92C64 91 68 80 60 67Z"
        fill={cream}
        stroke="none"
      />
      <path d="M43 49l8 15 1-15m3-2 5 17 5-17m3 2 1 15 8-15" fill="#635574" stroke="none" />
      <Eyes iris="#56deb4" cat />
      <Mirror>
        <path d="M28 99 5 96M28 104 7 109" strokeWidth="1.6" />
      </Mirror>
      <Crown color="#e94d86" y={51} scale={0.76} />
    </>
  );
}

function Lion() {
  return (
    <>
      <path
        d="M60 24Q74 21 82 36Q107 28 105 56Q125 62 113 82Q128 100 105 111Q103 137 83 133Q67 155 60 143Q47 154 37 133Q13 135 15 111Q-8 100 7 82Q-6 62 15 56Q13 28 38 36Q44 22 60 24Z"
        fill="#af4124"
      />
      <Mirror>
        <path d="M28 119Q9 98 24 81Q15 68 33 49L53 109 45 131Z" fill="#df6527" stroke="none" />
        <circle cx="29" cy="59" r="14" fill={gold} />
        <circle cx="29" cy="59" r="7" fill="#b44128" />
      </Mirror>
      <path d="M60 45C28 43 19 70 23 94C27 129 93 129 97 94C101 70 92 43 60 45Z" fill="#ffbd45" />
      <ellipse cx="60" cy="104" rx="23" ry="17" fill={cream} stroke="none" />
      <Eyes iris="#ff9b21" />
      <Mirror>
        <path d="M35 64l8-2" stroke="#9a4525" strokeWidth="4" />
        <circle cx="43" cy="101" r="1" fill={ink} stroke="none" />
        <circle cx="46" cy="105" r="1" fill={ink} stroke="none" />
      </Mirror>
      <Crown color="#bf2d33" y={52} scale={0.92} />
    </>
  );
}

export function Animals({ rank, red, suit }: PortraitProps) {
  const cloth = red ? '#b72c49' : '#076d75';
  const sky = rank === 11 ? '#42b799' : rank === 12 ? '#f5829f' : '#6699e2';
  return (
    <g stroke={ink} strokeWidth="2.5">
      <Halo ground={sky} disc={pearl} line={cream} />
      <path d="M6 180Q0 116 60 116T114 180Z" fill={cloth} />
      <Mirror>
        <path d="M17 119Q4 148 58 161L60 132Z" fill={cream} />
        <path d="M7 158 44 175M15 154 40 165" stroke={gold} strokeWidth="3" />
      </Mirror>
      {rank === 11 ? <Fox scarf={cloth} /> : rank === 12 ? <Cat /> : <Lion />}
      <path d="M51 105Q60 112 69 105Q61 123 51 105Z" fill="#fa7886" strokeWidth="1.6" />
      <path d="M60 98V102Q54 109 48 103M60 102Q66 109 72 103" strokeWidth="1.8" fill="none" />
      <path d="M53 94Q60 91 67 94Q66 98 60 100Q54 98 53 94Z" fill={rank === 12 ? '#ec6b8c' : ink} strokeWidth="1.4" />
      <path d="M60 139Q19 116 29 153L60 147 91 153Q101 116 60 139Z" fill={cloth} />
      <Jewel suit={suit} y={144} />
    </g>
  );
}
