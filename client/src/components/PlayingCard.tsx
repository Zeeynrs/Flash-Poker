import type { CSSProperties } from 'react';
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
  style?: CSSProperties;
}

const SIZE_CLASS_MAP: Record<PlayingCardSize, string | undefined> = {
  hand: styles.sizeHand,
  table: styles.sizeTable,
  mini: styles.sizeMini,
  back: styles.sizeBack,
};

const SUIT_NAMES: Record<Card['suit'], string> = {
  S: 'Sekop',
  H: 'Hati',
  C: 'Keriting',
  D: 'Wajik',
};

export function PlayingCard({
  card,
  faceDown = false,
  selected = false,
  disabled = false,
  size = 'hand',
  onClick,
  className = '',
  style,
}: PlayingCardProps) {
  const sizeClass = SIZE_CLASS_MAP[size] ?? '';

  if (faceDown || !card) {
    return (
      <div
        className={`${styles.card} ${styles.cardBack} ${sizeClass} ${className}`}
        style={style}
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
  const label = `${rankLabel} ${SUIT_NAMES[card.suit]}`;

  const content = (
    <>
      <span className={styles.corner} aria-hidden="true">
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

  const classes = [
    styles.card,
    sizeClass,
    colorClass,
    onClick ? styles.interactive : '',
    selected ? styles.selected : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (onClick) {
    return (
      <button
        type="button"
        className={classes}
        style={style}
        onClick={onClick}
        disabled={disabled}
        aria-pressed={selected}
        aria-label={`Kartu ${label}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={classes} style={style} role="img" aria-label={`Kartu ${label}`}>
      {content}
    </div>
  );
}
