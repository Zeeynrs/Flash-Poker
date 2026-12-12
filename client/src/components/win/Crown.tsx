import { useId } from 'react';

/** Gold crown with gems, used for the Capsa champion (seat and celebration). */
export function Crown({ className }: { className?: string | undefined }) {
  const id = `crown${useId().replace(/:/g, '')}`;
  return (
    <svg className={className} viewBox="0 0 140 100" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff3b4" />
          <stop offset="0.45" stopColor="#f3c336" />
          <stop offset="1" stopColor="#a86c0c" />
        </linearGradient>
      </defs>
      <g stroke="#5b3606" strokeWidth="3.5" strokeLinejoin="round">
        <path d="M22,78 L10,26 L42,48 L70,10 L98,48 L130,26 L118,78 Z" fill={`url(#${id})`} />
        <path d="M22,78 Q70,90 118,78 L116,92 Q70,104 24,92 Z" fill="#e0a526" />
        <circle cx="10" cy="22" r="7" fill="#5ab0ff" />
        <circle cx="70" cy="9" r="8" fill="#ff5470" />
        <circle cx="130" cy="22" r="7" fill="#5ab0ff" />
        <path d="M70,46 L80,60 L70,74 L60,60 Z" fill="#ff5470" strokeWidth="2.5" />
        <circle cx="42" cy="64" r="5.5" fill="#43d696" strokeWidth="2.5" />
        <circle cx="98" cy="64" r="5.5" fill="#43d696" strokeWidth="2.5" />
      </g>
      <path d="M30,70 L21,38 L40,52 M50,48 L68,22" fill="none" stroke="#fffbe0" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.75" />
    </svg>
  );
}
