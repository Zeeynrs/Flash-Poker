import type { Card, Rank, Suit } from './types';

export const SUITS: readonly Suit[] = ['D', 'C', 'H', 'S'];

export const RANKS: readonly Rank[] = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

export const RANK_VALUE_MAP: Readonly<Record<Rank, number>> = {
  3: 3,
  4: 4,
  5: 5,
  6: 6,
  7: 7,
  8: 8,
  9: 9,
  10: 10,
  11: 11,
  12: 12,
  13: 13,
  14: 14,
  15: 15,
};

export const SUIT_STRENGTH_MAP: Readonly<Record<Suit, number>> = {
  D: 0,
  C: 1,
  H: 2,
  S: 3,
};

export const CARD_3_SPADE_ID = '3S';

const RANK_LABELS: Readonly<Record<Rank, string>> = {
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
  15: '2',
};

const SUIT_SYMBOLS: Readonly<Record<Suit, string>> = {
  D: '♦',
  C: '♣',
  H: '♥',
  S: '♠',
};

/**
 * Format a numeric rank into its human-readable card label (`3`..`10`, `J`, `Q`, `K`, `A`, `2`).
 */
export function formatRankLabel(rank: Rank): string {
  return RANK_LABELS[rank];
}

/**
 * Format a suit code into its Unicode suit symbol.
 */
export function formatSuitSymbol(suit: Suit): string {
  return SUIT_SYMBOLS[suit];
}

/**
 * Format a card into its display label (e.g. `3♠`, `2♥`).
 */
export function formatCardLabel(card: Card): string {
  return `${formatRankLabel(card.rank)}${formatSuitSymbol(card.suit)}`;
}

/**
 * Create a standard 52-card Capsa Banting deck without jokers.
 */
export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const rank of RANKS) {
    const rankLabel = formatRankLabel(rank);
    for (const suit of SUITS) {
      deck.push({
        id: `${rankLabel}${suit}`,
        rank,
        suit,
      });
    }
  }
  return deck;
}

/**
 * Return a new shuffled copy of `deck` using Fisher-Yates shuffle.
 */
export function shuffleDeck(deck: readonly Card[], rng: () => number = Math.random): Card[] {
  const copy = [...deck];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const current = copy[i];
    const target = copy[j];
    if (current !== undefined && target !== undefined) {
      copy[i] = target;
      copy[j] = current;
    }
  }
  return copy;
}

/**
 * Effective comparison rank (`3..15` normally; `2` drops to `2` below `3` when `twoDemoted` is active).
 */
export function getEffectiveRankValue(rank: Rank, twoDemoted = false): number {
  if (twoDemoted && rank === 15) {
    return 2;
  }
  return RANK_VALUE_MAP[rank];
}

/**
 * Return a new array sorted by rank ascending (`3..A..2`, or `2..3..A` when `twoDemoted`), then suit (`D < C < H < S`).
 */
export function sortCardsByRank(cards: readonly Card[], twoDemoted = false): Card[] {
  return [...cards].sort((a, b) => {
    const rankDiff =
      getEffectiveRankValue(a.rank, twoDemoted) - getEffectiveRankValue(b.rank, twoDemoted);
    if (rankDiff !== 0) {
      return rankDiff;
    }
    return SUIT_STRENGTH_MAP[a.suit] - SUIT_STRENGTH_MAP[b.suit];
  });
}

/**
 * Return a new array sorted by suit (`D < C < H < S`), then rank ascending.
 */
export function sortCardsBySuit(cards: readonly Card[], twoDemoted = false): Card[] {
  return [...cards].sort((a, b) => {
    const suitDiff = SUIT_STRENGTH_MAP[a.suit] - SUIT_STRENGTH_MAP[b.suit];
    if (suitDiff !== 0) {
      return suitDiff;
    }
    return (
      getEffectiveRankValue(a.rank, twoDemoted) - getEffectiveRankValue(b.rank, twoDemoted)
    );
  });
}
