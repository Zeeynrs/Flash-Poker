import type { EmoteId } from '@capsa/shared';

const ink = '#381929';

function Expression({ id }: { id: EmoteId }) {
  switch (id) {
    case 'laugh':
      return (
        <>
          <path d="m14 21 9 4-10 4m37-8-9 4 10 4M15 35Q32 40 49 35C46 59 18 59 15 35Z" />
          <path d="M24 48Q32 42 40 48Q32 54 24 48" fill="#ff7993" stroke="none" />
          <path d="M14 28Q0 30 3 39Q10 45 14 28ZM50 28Q64 30 61 39Q54 45 50 28Z" fill="#57dcff" strokeWidth="2" />
        </>
      );
    case 'smug':
      return (
        <>
          <path d="M13 21q6-5 13-2m12-1q7-6 14-1M14 28h12m11-2h12M20 42q17 4 24-6m-3-1 6 3" fill="none" />
          <path d="M21 29v2m23-4v2" strokeWidth="6" />
        </>
      );
    case 'rage':
      return (
        <>
          <path d="M12 21 26 28M52 21 38 28M20 27v4m24-4v4" />
          <path d="M18 47Q32 28 46 47Q32 43 18 47" fill="#fff" />
          <path d="M40 11q6 2 7-5m5 1q-1 6 5 7m-1 5q-6-2-7 4m-5-1q1-5-5-6" stroke="white" fill="none" />
        </>
      );
    case 'cry':
      return (
        <>
          <path d="M14 29h10v24l-10-7ZM40 29h10v17l-10 7Z" fill="#4acbff" stroke="none" />
          <path d="M13 20q7 1 12-5m14 0q5 6 12 5M13 30q7-5 12-1m14 0q5-4 12 1" fill="none" />
          <ellipse cx="32" cy="44" rx="6" ry="9" />
        </>
      );
    case 'sleep':
      return (
        <>
          <path d="M12 29q6 7 13 0m12 0q6 7 13 0" fill="none" />
          <ellipse cx="31" cy="44" rx="4" ry="5" />
          <path d="M39 18h6l-6 6h6M48 6h11L48 17h11" fill="none" stroke="#fff" />
        </>
      );
    case 'cool':
      return (
        <>
          <path d="M8 21H56L52 33Q42 39 37 32L34 25H30L27 32Q22 39 12 33Z" />
          <path d="M16 29l5-5m20 6 6-6" stroke="#9ae8ff" strokeWidth="2" />
          <path d="M20 41Q36 46 45 39Q35 58 20 41Z" fill="white" strokeWidth="2" />
        </>
      );
    case 'tease':
      return (
        <>
          <path d="M12 27q6-8 13 0M16 37Q32 44 49 34Q36 59 16 37Z" />
          <ellipse cx="43" cy="24" rx="5" ry="7" fill="white" />
          <circle cx="42" cy="26" r="2" />
          <path d="M32 43Q45 36 47 43C55 55 40 62 32 43" fill="#ff668e" strokeWidth="2" />
        </>
      );
    case 'star':
      return (
        <>
          {[19, 45].map((x) => (
            <path
              key={x}
              transform={`translate(${x} 24)`}
              d="M0-12 4-4 12-4 6 2 8 11 0 6-8 11-6 2-12-4-4-4Z"
              fill="#ff4365"
              strokeWidth="2.2"
            />
          ))}
          <path d="M17 39Q32 43 47 39Q32 61 17 39" fill="white" strokeWidth="2.5" />
        </>
      );
  }
}

export function Face({ id }: { id: EmoteId }) {
  const hot = id === 'rage';
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      fill={ink}
      stroke={ink}
      strokeWidth="3.5"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <circle cx="32" cy="32" r="29" fill={hot ? '#e73238' : '#ff981d'} />
      <circle cx="32" cy="29" r="25.5" fill={hot ? '#ff6848' : '#ffda3e'} stroke="none" />
      <path d="M15 16Q20 10 29 9" stroke="#fff7ce" fill="none" />
      <Expression id={id} />
    </svg>
  );
}
