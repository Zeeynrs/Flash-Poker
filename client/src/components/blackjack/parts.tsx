import type { CSSProperties } from 'react';
import { blackjackTotal, type BlackjackAction, type BlackjackHand, type Card } from '@capsa/shared';
import { formatChips } from '../../wallet/wallet';
import type { FaceSetId } from '../../cosmetics/FaceArt';
import { PlayingCard } from '../PlayingCard';
import type { WinCelebrationOptions } from '../WinCelebration';
import styles from '../BlackjackScreen.module.css';

export const CHIP_VALUES = [10, 25, 50, 100, 500, 1_000, 5_000] as const;
export const CHIP_COLORS: Record<number, string> = {
  10: '#2d6cdf',
  25: '#1f9d55',
  50: '#c0392b',
  100: '#1b1b1f',
  500: '#7a3fbf',
  1000: '#b8860b',
  5000: '#b0306a',
};

export const ACTION_LABELS: Record<BlackjackAction, string> = {
  hit: 'Ambil',
  stand: 'Cukup',
  double: 'Gandakan',
  split: 'Pisah',
};

export function totalLabel(cards: readonly Card[]): string {
  const { total, soft } = blackjackTotal(cards);
  if (total > 21) return `Bust ${total}`;
  if (soft && total < 21) return `${total - 10}/${total}`;
  return String(total);
}

export type OutcomeTone = 'win' | 'push' | 'lose' | 'bj';

export function outcomeLabel(hand: BlackjackHand): { text: string; tone: OutcomeTone } | null {
  switch (hand.outcome) {
    case 'blackjack':
      return { text: `Blackjack! +${formatChips(hand.payout - hand.bet)}`, tone: 'bj' };
    case 'win':
      return { text: `Menang +${formatChips(hand.payout - hand.bet)}`, tone: 'win' };
    case 'push':
      return { text: 'Seri', tone: 'push' };
    case 'lose':
      return { text: blackjackTotal(hand.cards).total > 21 ? 'Bust' : 'Kalah', tone: 'lose' };
    default:
      return null;
  }
}

/** What the win overlay shows for a won round: the hand that won and how much it made. */
export function blackjackWinShow(hands: readonly BlackjackHand[], net: number): WinCelebrationOptions {
  const natural = hands.find((h) => h.outcome === 'blackjack');
  const best = natural ?? hands.find((h) => h.outcome === 'win');
  return {
    title: natural ? 'BLACKJACK!' : 'MENANG!',
    detail: `+${formatChips(net)} chip`,
    big: natural !== undefined,
    ...(best ? { cards: best.cards } : {}),
  };
}

/** Fly-in delay so the opening deal goes player, dealer, player, dealer. */
export function dealDelay(index: number, dealer: boolean): string {
  if (index > 1) return '0ms';
  return `${index * 300 + (dealer ? 150 : 0)}ms`;
}

export function ChipStack({ amount }: { amount: number }) {
  const chips: number[] = [];
  let rest = amount;
  for (const value of [...CHIP_VALUES].reverse()) {
    while (rest >= value && chips.length < 6) {
      chips.push(value);
      rest -= value;
    }
  }
  return (
    <span className={styles.stack} aria-hidden="true">
      {chips.reverse().map((value, i) => (
        <span
          key={i}
          className={styles.stackChip}
          style={{ '--chip': CHIP_COLORS[value], bottom: `${i * 5}px` } as CSSProperties}
        />
      ))}
    </span>
  );
}

/** Dealer cards; `null` entries are drawn face down. */
export function DealerHand({ cards }: { cards: readonly (Card | null)[] }) {
  return (
    <div className={styles.hand}>
      {cards.map((card, index) =>
        card === null ? (
          <PlayingCard
            key={`hole-${index}`}
            faceDown
            size="table"
            className={styles.dealIn}
            style={{ '--deal-delay': dealDelay(index, true) } as CSSProperties}
          />
        ) : (
          <PlayingCard
            key={card.id}
            card={card}
            size="table"
            className={index === 1 ? styles.flipIn : styles.dealIn}
            style={{ '--deal-delay': index === 1 ? '0ms' : dealDelay(index, true) } as CSSProperties}
          />
        ),
      )}
    </div>
  );
}

export function dealerTotalLabel(cards: readonly (Card | null)[]): string | null {
  if (cards.length === 0) return null;
  const visible = cards.filter((c): c is Card => c !== null);
  if (visible.length < cards.length) return `${totalLabel(visible)} + ?`;
  return totalLabel(visible);
}

export interface HandViewProps {
  hand: BlackjackHand;
  active: boolean;
  showBet: boolean;
  /** J-Q-K skin of the hand's owner; the viewer's own when omitted. */
  faceSet?: FaceSetId | undefined;
}

export function HandView({ hand, active, showBet, faceSet }: HandViewProps) {
  const outcome = outcomeLabel(hand);
  return (
    <div
      className={`${styles.playerHand} ${active ? styles.playerHandActive : ''} ${
        outcome ? (styles[`result_${outcome.tone}`] ?? '') : ''
      }`}
    >
      <div className={styles.handRow}>
        <div className={styles.hand}>
          {hand.cards.map((card, index) => (
            <PlayingCard
              key={card.id}
              card={card}
              size="table"
              faceSet={faceSet}
              className={styles.dealIn}
              style={{ '--deal-delay': dealDelay(index, false) } as CSSProperties}
            />
          ))}
        </div>
        <span className={`${styles.total} ${active ? styles.totalActive : ''}`}>{totalLabel(hand.cards)}</span>
      </div>
      {outcome && <span className={`${styles.outcome} ${styles[`outcome_${outcome.tone}`] ?? ''}`}>{outcome.text}</span>}
      {showBet && (
        <span className={styles.handBet}>
          Taruhan {formatChips(hand.bet)}
          {hand.doubled ? ' (double)' : ''}
        </span>
      )}
    </div>
  );
}

export interface BetChipsProps {
  /** Highest total bet allowed right now. */
  limit: number;
  current: number;
  onAdd: (value: number) => void;
}

export function BetChips({ limit, current, onAdd }: BetChipsProps) {
  // Big chips appear once the player can afford them; at most six fit in the row.
  const values = CHIP_VALUES.filter((value) => value <= 500 || value <= limit).slice(-6);
  return (
    <div className={styles.chipRow} role="group" aria-label="Tambah taruhan">
      {values.map((value) => (
        <button
          key={value}
          type="button"
          className={styles.betChip}
          style={{ '--chip': CHIP_COLORS[value] } as CSSProperties}
          onClick={() => onAdd(value)}
          disabled={current + value > limit}
          aria-label={`Tambah taruhan ${formatChips(value)}`}
        >
          {value >= 1_000 ? `${value / 1_000}rb` : value}
        </button>
      ))}
      <button
        type="button"
        className={`${styles.betChip} ${styles.betChipAll}`}
        style={{ '--chip': '#a3231b' } as CSSProperties}
        onClick={() => onAdd(limit - current)}
        disabled={limit <= 0 || current >= limit}
        aria-label={`Pasang semua, ${formatChips(limit)} chip`}
      >
        Semua
      </button>
    </div>
  );
}
