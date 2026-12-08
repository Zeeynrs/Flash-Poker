import type { CSSProperties } from 'react';
import { formatRankLabel, formatSuitSymbol, type Card, type CardBackId } from '@capsa/shared';
import { FaceArt, isFaceRank, type FaceSetId } from '../cosmetics/FaceArt';
import { useEquippedCardBack, useEquippedFaceSet } from '../cosmetics/store';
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
  /** J/Q/K artwork set; defaults to the set the player has equipped in the shop. */
  faceSet?: FaceSetId;
  /** Back design for face-down cards; defaults to the back the player has equipped. */
  cardBack?: CardBackId;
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
  faceSet,
  cardBack,
}: PlayingCardProps) {
  const equippedFaceSet = useEquippedFaceSet();
  const equippedBack = useEquippedCardBack();
  const activeBack = cardBack ?? equippedBack;
  const activeFaceSet = faceSet ?? equippedFaceSet;
  const sizeClass = SIZE_CLASS_MAP[size] ?? '';

  if (faceDown || !card) {
    return (
      <div
        className={`${styles.card} ${styles.cardBack} ${activeBack !== 'klasik' ? (styles[`back_${activeBack}`] ?? '') : ''} ${sizeClass} ${className}`}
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

  const hasArt = activeFaceSet !== 'klasik' && isFaceRank(card.rank);
  const content = (
    <>
      {hasArt && <FaceArt set={activeFaceSet} rank={card.rank} suit={card.suit} className={styles.faceArt} />}
      <span className={`${styles.corner} ${hasArt ? styles.cornerOnArt : ''}`} aria-hidden="true">
        <span className={styles.rank}>{rankLabel}</span>
        <span className={styles.suitSmall}>{suitSymbol}</span>
      </span>
      {!hasArt && (
        <span className={styles.centerSuit} aria-hidden="true">
          {suitSymbol}
        </span>
      )}
      <span className={`${styles.corner} ${styles.cornerBottom} ${hasArt ? styles.cornerOnArt : ''}`} aria-hidden="true">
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
