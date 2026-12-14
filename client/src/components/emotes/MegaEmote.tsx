import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { Zap } from 'lucide-react';
import { EMOTES, type EmoteId } from '@capsa/shared';
import { MegaCharacter } from './MegaCharacter';
import styles from './MegaEmote.module.css';

export interface MegaReaction {
  id: number;
  emote: EmoteId;
  name: string;
  seat: number;
}

export const MEGA_DURATION = 2400;

const burst =
  'M12 137 58 121 25 71 89 86 81 32 126 70 149 13 171 62 226 29 211 86 282 62 247 117 294 139 245 158 281 210 212 191 228 247 173 212 151 269 125 217 68 251 82 195 14 218 55 161Z';
const sparkle = 'M0-16Q2-2 13 0Q2 1 0 16Q-2 1-13 0Q-2-2 0-16Z';

export function MegaEmote({ reaction }: { reaction: MegaReaction }) {
  const overlay = useRef<HTMLDivElement>(null);
  // A manual popover sits above the round summary dialog without taking focus.
  useLayoutEffect(() => {
    overlay.current?.showPopover();
  }, []);

  const { emote, name } = reaction;
  return (
    <div
      ref={overlay}
      popover="manual"
      className={styles.stage}
      role="status"
      data-mega={emote}
      style={{ '--life': `${MEGA_DURATION}ms` } as CSSProperties}
    >
      <div className={styles.sticker}>
        <svg className={styles.burst} viewBox="0 0 300 280" aria-hidden="true" strokeLinejoin="round">
          <path d={burst} fill="#27112d" stroke="#27112d" strokeWidth="9" transform="translate(1 7)" />
          <path d={burst} fill="var(--rim)" stroke="#fff4d4" strokeWidth="4" />
          <path d={burst} fill="var(--flash)" transform="translate(24 22) scale(.84)" />
          <path
            fill="#fff5ae"
            d="M76 115 142 130 52 145 126 149 77 188 156 157 207 202 186 155 251 134 185 129 218 94 163 117 144 61 132 122Z"
          />
          {[0, 1].map((side) => (
            <g key={side} transform={side ? 'translate(300 -8) scale(-1 1)' : undefined}>
              <path d="M18 95 43 116 29 114 44 128 5 107 22 109Z" fill="#fff4be" stroke="#291431" strokeWidth="3" />
              <path d={sparkle} transform="translate(59 49)" fill="white" stroke="#291431" strokeWidth="3" />
              <path d={sparkle} transform="translate(34 179) scale(.74)" fill="#fff1a0" />
            </g>
          ))}
        </svg>
        <div className={styles.sparks} aria-hidden="true">
          {Array.from({ length: 14 }, (_, i) => (
            <i key={i} style={{ rotate: `${(i * 360) / 14}deg` }} />
          ))}
        </div>
        <div className={styles.character}>
          <MegaCharacter id={emote} />
        </div>
        <strong>{EMOTES[emote]}</strong>
        <span className={styles.sender}>
          <Zap size="1em" fill="currentColor" aria-hidden="true" />
          <bdi>{name}</bdi>
        </span>
      </div>
    </div>
  );
}
