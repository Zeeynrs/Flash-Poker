import { useEffect, useMemo, type CSSProperties } from 'react';
import { COLLECT_THREES_INTRO_MS, type Card, type ClientGameState } from '@capsa/shared';
import { playSound } from '../audio/sound';
import { PlayingCard } from './PlayingCard';
import { getRelativeSeatDirection, type SeatDirection } from './thrownPile';
import styles from './CollectThreesIntro.module.css';

export interface CollectThreesIntroProps {
  state: ClientGameState;
  onDone: () => void;
}

/** Timeline (ms). Keep the total in step with COLLECT_THREES_INTRO_MS. */
const FIRST_CARD_AT = 260;
const CARD_STAGGER = 150;
const FLY_MS = 500;
const HIGHLIGHT_AT = 1_250;
const SWEEP_AT = 2_050;

/** Where a seat's cards start, relative to the centre of the table zone (container units). */
const ORIGIN: Record<SeatDirection, { x: string; y: string }> = {
  bottom: { x: '0cqw', y: '52cqh' },
  left: { x: '-44cqw', y: '0cqh' },
  top: { x: '0cqw', y: '-44cqh' },
  right: { x: '44cqw', y: '0cqh' },
};

interface FlyingCard {
  card: Card;
  seatIndex: number;
  style: CSSProperties;
  isStarterCard: boolean;
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Round-start animation for the "kumpul kartu 3" rule: every player's 3s fly from their seat into
 * the middle, the 3♠ lights up to show who opens, then the pile is swept off the table.
 */
export function CollectThreesIntro({ state, onDone }: CollectThreesIntroProps) {
  const reduced = prefersReducedMotion();

  const cards = useMemo<FlyingCard[]>(() => {
    const list = state.collectedThrees.flatMap((entry) =>
      entry.cards.map((card) => ({ card, seatIndex: entry.seatIndex })),
    );
    const center = (list.length - 1) / 2;
    return list.map(({ card, seatIndex }, index) => {
      const origin = ORIGIN[getRelativeSeatDirection(seatIndex, state.viewerSeatIndex)];
      const offset = index - center;
      return {
        card,
        seatIndex,
        isStarterCard: card.id === '3S',
        style: {
          '--fx': origin.x,
          '--fy': origin.y,
          '--frot': `${(index % 2 === 0 ? -1 : 1) * (18 + index * 6)}deg`,
          '--tx': `calc(var(--table-card-w) * ${(offset * 0.62).toFixed(2)})`,
          '--ty': `${Math.round(Math.abs(offset) * 6)}px`,
          '--rot': `${(offset * 8).toFixed(1)}deg`,
          '--delay': `${FIRST_CARD_AT + index * CARD_STAGGER}ms`,
          zIndex: index + 1,
        } as CSSProperties,
      };
    });
  }, [state.collectedThrees, state.viewerSeatIndex]);

  useEffect(() => {
    if (reduced) {
      onDone();
      return;
    }
    const timers = cards.map((_, index) =>
      window.setTimeout(() => playSound('flick'), FIRST_CARD_AT + index * CARD_STAGGER + FLY_MS * 0.7),
    );
    timers.push(window.setTimeout(() => playSound('select'), HIGHLIGHT_AT));
    timers.push(window.setTimeout(() => playSound('sweep'), SWEEP_AT));
    timers.push(window.setTimeout(onDone, COLLECT_THREES_INTRO_MS));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
    // Runs once per mount; the parent mounts a fresh intro for each collect-3 round.
  }, []);

  if (reduced) return null;

  const starter = state.seats[state.starterSeat];
  const starterLabel =
    state.starterSeat === state.viewerSeatIndex ? 'Anda jalan duluan' : `${starter?.name ?? 'Pemain'} jalan duluan`;

  return (
    <div
      className={styles.layer}
      style={
        {
          '--highlight-at': `${HIGHLIGHT_AT}ms`,
          '--sweep-at': `${SWEEP_AT}ms`,
        } as CSSProperties
      }
      role="status"
      aria-label={`Kumpul kartu 3. ${starterLabel}, pemegang tiga sekop.`}
    >
      <div className={styles.veil} aria-hidden="true" />
      <div className={styles.title} aria-hidden="true">
        Kumpul kartu 3
      </div>

      <div className={styles.pile} aria-hidden="true">
        {cards.map(({ card, style, isStarterCard }) => (
          <div key={card.id} className={`${styles.card} ${isStarterCard ? styles.starterCard : ''}`} style={style}>
            <PlayingCard card={card} size="table" />
          </div>
        ))}
      </div>

      <div className={styles.caption} aria-hidden="true">
        <strong>{starterLabel}</strong>
        <span>pemegang 3♠</span>
      </div>
    </div>
  );
}
