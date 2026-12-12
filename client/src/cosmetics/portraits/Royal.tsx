import { Crown, Halo, Jewel, Mirror, gold, ink, pearl, type PortraitProps } from './Motifs';

const skin = '#ffdbac';
const shadow = '#dc8a59';
const hair = '#4e2331';

function Jack({ cloth }: { cloth: string }) {
  return (
    <g stroke={ink} strokeWidth="2">
      <path fill={hair} d="M26 43Q2 67 23 82Q20 104 7 106Q19 121 39 110L57 89 89 64 92 39Z" />
      <path
        fill={skin}
        d="M41 57 80 41Q94 47 90 68L102 82 92 85 89 104Q88 110 77 111L65 110 65 132 34 110 46 94 34 76Z"
      />
      <path
        fill={shadow}
        stroke="none"
        d="M65 110 65 119Q43 110 43 94L47 76 62 99 82 110ZM90 69 90 81 99 82 88 85 84 80Z"
      />
      <path fill={hair} d="M28 91C23 76 13 47 38 41L88 33Q95 60 64 58L73 51Q66 66 50 62L47 79 39 73 36 94Z" />
      <path d="M43 75C31 59 29 86 44 85" fill={skin} />
      <path d="M37 78q2-4 5 2M65 67q12-8 21-4M79 93l12-1" fill="none" />
      <path d="M68 74q10-6 17-2l-5 5Z" fill="white" strokeWidth="1" />
      <circle cx="79" cy="74" r="2.8" fill={ink} stroke="none" />
      <path d="M60 79l14 3-9 5Z" fill="#ec9568" stroke="none" />
      <circle cx="42" cy="88" r="4" fill={gold} />
      <path fill={cloth} d="M10 49C-4 22 51 20 63 25Q105 22 100 48Q64 39 22 67Z" />
      <path d="M17 58Q61 32 99 44L98 51Q60 41 21 67Z" fill={gold} />
      <path fill={pearl} d="M37 42Q30 5 88 7L74 14 82 16 54 24 62 25Z" />
      <path d="M32 49Q53 16 77 11M23 96Q36 101 36 88M22 107Q37 108 40 97" fill="none" stroke={gold} strokeWidth="1.4" />
      <circle cx="33" cy="46" r="7" fill={gold} />
      <circle cx="33" cy="46" r="3" fill={cloth} />
      <path d="M18 106 23 95 40 103 46 98 58 113 67 111 74 126 58 140Z" fill={pearl} />
      <path d="M27 101l13 15m7-11 9 17" fill="none" stroke={shadow} />
    </g>
  );
}

function Queen({ cloth }: { cloth: string }) {
  return (
    <g stroke={ink} strokeWidth="2">
      <path d="M23 67Q18 25 60 25T97 69Q112 85 101 104L115 125 6 127 16 105Q3 93 23 67Z" fill={hair} />
      <Mirror>
        <path d="M25 75Q10 94 23 105T20 118M32 89Q20 94 33 103T30 117" fill="none" stroke="#a34942" />
      </Mirror>
      <path fill={skin} d="M47 92V110L31 119 60 145 89 119 73 110V92Z" />
      <path d="M47 99Q66 98 73 100L47 116Z" fill={shadow} stroke="none" />
      <path fill={skin} d="M29 67Q31 91 52 104Q60 110 68 104Q89 91 91 67Q70 62 60 43Q50 62 29 67Z" />
      <Mirror>
        <path d="M34 69Q38 63 52 69L46 69Z" fill={ink} strokeWidth="1" />
        <path d="M35 72Q44 76 51 75Q43 83 35 72Z" fill="white" strokeWidth="1.4" />
        <circle cx="44" cy="76" r="2.4" fill={ink} stroke="none" />
        <ellipse cx="41" cy="84" rx="5" ry="2.6" fill="#f2876b" stroke="none" />
        <path d="M30 84l6 13-6 10-6-10Z" fill={gold} />
        <circle cx="30" cy="96" r="2.6" fill={cloth} stroke="none" />
      </Mirror>
      <path d="M60 74 55 86 62 86" stroke="none" fill={shadow} />
      <path d="M51 92l6-2 3 1 3-1 6 2Q60 102 51 92" fill="#ad2037" stroke="none" />
      <path d="M28 60Q60 28 92 60" stroke={gold} strokeWidth="3" fill="none" />
      <Crown color={cloth} y={43} scale={0.76} />
      <path d="M60 42l5 10-5 7-5-7Z" fill={cloth} stroke={gold} />
      <path d="M42 117Q60 137 78 117" fill="none" stroke={gold} strokeWidth="5" strokeDasharray=".3 5" />
    </g>
  );
}

function King({ cloth }: { cloth: string }) {
  return (
    <g stroke={ink} strokeWidth="2">
      <path
        fill="#e9d7ad"
        d="M27 46Q9 60 19 73Q3 91 16 97L6 109 37 123H84L114 109 104 97Q117 91 101 73Q111 60 93 46Z"
      />
      <path fill="#efa471" d="M30 40 90 40 87 84 60 111 33 84Z" />
      <path fill={skin} stroke="none" d="M34 49H60V61L55 83 67 84 59 96 37 84Z" />
      <path
        fill={pearl}
        d="M30 65Q20 83 31 115L36 109 40 133 45 126 60 144 75 126 80 133 84 110 89 115Q100 83 90 65L79 89 60 85 41 89Z"
      />
      <Mirror>
        <path d="M30 59L55 67 51 60 37 55Z" fill="white" />
        <path d="M37 69 52 71Q45 78 37 69Z" fill="white" strokeWidth="1.4" />
        <circle cx="45" cy="71" r="2.5" fill={ink} stroke="none" />
        <path d="M24 79Q13 87 24 92M25 97 19 105M39 104Q42 115 47 118M50 109 57 131" stroke="#bb8b57" fill="none" />
      </Mirror>
      <path d="M52 98Q60 94 68 98L61 102Z" fill={hair} />
      <path d="M60 86C45 73 41 100 24 88Q32 108 60 93Q88 108 96 88C79 100 75 73 60 86Z" fill="white" />
      <path d="M59 66 53 82 60 86 67 82" fill={skin} strokeWidth="1.7" />
      <Crown color={cloth} y={52} />
    </g>
  );
}

export function Royal({ rank, red, suit }: PortraitProps) {
  const cloth = red ? '#b8233e' : '#115882';
  return (
    <>
      <Halo ground={ink} disc={red ? '#76263a' : '#124e61'} />
      <path d="M-5 177V133Q8 109 60 109T125 133V177Z" fill={cloth} stroke={ink} strokeWidth="3" />
      <Mirror>
        <path d="M-4 137L31 113 60 150V178H40Z" fill={ink} stroke={gold} strokeWidth="3" />
        <path d="M6 137L28 122 54 153M-2 150 24 177" stroke={pearl} strokeWidth="1.4" fill="none" />
        <path d="M16 144l11-12 11 15-10 14Z" fill={gold} />
        <circle cx="27" cy="146" r="4" fill={cloth} />
      </Mirror>
      {rank === 11 ? <Jack cloth={cloth} /> : rank === 12 ? <Queen cloth={cloth} /> : <King cloth={cloth} />}
      <Jewel suit={suit} y={155} />
    </>
  );
}
