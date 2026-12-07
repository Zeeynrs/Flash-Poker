import { formatRankLabel, formatSuitSymbol, type Card } from '@capsa/shared';
import styles from './PlayingCard.module.css';

export type PlayingCardSize = 'hand' | 'table' | 'mini' | 'back';

export interface PlayingCardProps {
  card?: Card;
  faceDown?: boolean;
  selected?: boolean;
  disabled?: boolean;
  size?: PlayingCardSize;
  onClick?: () => void;
  className?: string;
}

const SIZE_CLASS_MAP: Record<PlayingCardSize, string | undefined> = {
  hand: styles.sizeHand,
  table: styles.sizeTable,
  mini: styles.sizeMini,
  back: styles.sizeBack,
};

export function PlayingCard({
  card,
  faceDown = false,
  selected = false,
  disabled = false,
  size = 'hand',
  onClick,
  className = '',
}: PlayingCardProps) {
  const sizeClass = SIZE_CLASS_MAP[size] ?? '';

  if (faceDown || !card) {
    return (
      <div
        className={`${styles.card} ${styles.cardBack} ${sizeClass} ${className}`}
        aria-hidden="true"
      >
        <div className={styles.cardBackPattern} />
      </div>
    );
  }

  const isRed = card.suit === 'D' || card.suit === 'H';
  const rankLabel = formatRankLabel(card.rank);
  const suitSymbol = formatSuitSymbol(card.suit);
  const colorClass = isRed ? styles.red : styles.black;

  const content = (
    <>
      <span className={styles.corner}>
        <span className={styles.rank}>{rankLabel}</span>
        <span className={styles.suitSmall}>{suitSymbol}</span>
      </span>
      <span className={styles.centerSuit} aria-hidden="true">
        {suitSymbol}
      </span>
      <span className={`${styles.corner} ${styles.cornerBottom}`} aria-hidden="true">
        <span className={styles.rank}>{rankLabel}</span>
        <span className={styles.suitSmall}>{suitSymbol}</span>
      </span>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className={`${styles.card} ${sizeClass} ${colorClass} ${styles.interactive} ${
          selected ? styles.selected : ''
        } ${className}`}
        onClick={onClick}
        disabled={disabled}
        aria-pressed={selected}
        aria-label={`Kartu ${rankLabel} ${suitSymbol}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      className={`${styles.card} ${sizeClass} ${colorClass} ${
        selected ? styles.selected : ''
      } ${className}`}
      aria-label={`Kartu ${rankLabel} ${suitSymbol}`}
    >
      {content}
    </div>
  );
}
