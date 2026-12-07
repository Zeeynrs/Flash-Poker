import type { Card, Combo, ComboType, Rank, SuitMode } from './types';
import {
  SUIT_STRENGTH_MAP,
  formatRankLabel,
  formatSuitSymbol,
  sortCardsByRank,
} from './cards';

export type FiveCardComboType = 'straight' | 'flush' | 'full_house' | 'straight_flush';

/**
 * Relative strength ordering for 5-card Capsa Banting combinations.
 */
export const FIVE_CARD_STRENGTH: Record<FiveCardComboType, number> = {
  straight: 1,
  flush: 2,
  full_house: 3,
  straight_flush: 4,
};

function hasUniqueCardIds(cards: readonly Card[]): boolean {
  const seen = new Set<string>();
  for (const card of cards) {
    if (seen.has(card.id)) {
      return false;
    }
    seen.add(card.id);
  }
  return true;
}

function isFiveCardComboType(type: ComboType): type is FiveCardComboType {
  return (
    type === 'straight' ||
    type === 'flush' ||
    type === 'full_house' ||
    type === 'straight_flush'
  );
}

function compareRankArraysDesc(a: readonly Rank[], b: readonly Rank[]): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const rankA = a[i];
    const rankB = b[i];
    if (rankA !== undefined && rankB !== undefined && rankA !== rankB) {
      return rankA - rankB;
    }
  }
  return 0;
}

function compareRankThenOptionalSuit(
  candidate: Combo,
  tableCombo: Combo,
  suitMode: SuitMode,
): boolean {
  if (candidate.primaryRank !== tableCombo.primaryRank) {
    return candidate.primaryRank > tableCombo.primaryRank;
  }
  if (suitMode === 'ranked') {
    return (
      SUIT_STRENGTH_MAP[candidate.primarySuit] > SUIT_STRENGTH_MAP[tableCombo.primarySuit]
    );
  }
  return false;
}

function evaluateFiveCardCombo(sorted: Card[]): Combo | null {
  const [c0, c1, c2, c3, c4] = sorted;
  if (!c0 || !c1 || !c2 || !c3 || !c4) {
    return null;
  }

  const ranksDesc: Rank[] = [c4.rank, c3.rank, c2.rank, c1.rank, c0.rank];
  const isFlush =
    c0.suit === c1.suit &&
    c1.suit === c2.suit &&
    c2.suit === c3.suit &&
    c3.suit === c4.suit;
  const isStraight =
    c1.rank === c0.rank + 1 &&
    c2.rank === c1.rank + 1 &&
    c3.rank === c2.rank + 1 &&
    c4.rank === c3.rank + 1;

  if (isStraight && isFlush) {
    return {
      type: 'straight_flush',
      cards: sorted,
      primaryRank: c4.rank,
      primarySuit: c4.suit,
      tieBreakerRanks: ranksDesc,
    };
  }

  const isLowTrisFullHouse =
    c0.rank === c1.rank &&
    c1.rank === c2.rank &&
    c3.rank === c4.rank &&
    c2.rank !== c3.rank;
  if (isLowTrisFullHouse) {
    return {
      type: 'full_house',
      cards: sorted,
      primaryRank: c2.rank,
      primarySuit: c2.suit,
      tieBreakerRanks: [c2.rank, c4.rank],
    };
  }

  const isHighTrisFullHouse =
    c0.rank === c1.rank &&
    c2.rank === c3.rank &&
    c3.rank === c4.rank &&
    c1.rank !== c2.rank;
  if (isHighTrisFullHouse) {
    return {
      type: 'full_house',
      cards: sorted,
      primaryRank: c4.rank,
      primarySuit: c4.suit,
      tieBreakerRanks: [c4.rank, c0.rank],
    };
  }

  if (isFlush) {
    return {
      type: 'flush',
      cards: sorted,
      primaryRank: c4.rank,
      primarySuit: c4.suit,
      tieBreakerRanks: ranksDesc,
    };
  }

  if (isStraight) {
    return {
      type: 'straight',
      cards: sorted,
      primaryRank: c4.rank,
      primarySuit: c4.suit,
      tieBreakerRanks: ranksDesc,
    };
  }

  return null;
}

/**
 * Evaluate a played card group into a valid Capsa Banting `Combo`, or `null` if invalid.
 */
export function evaluateCombo(cards: readonly Card[], _suitMode: SuitMode): Combo | null {
  if (cards.length < 1 || cards.length > 5 || !hasUniqueCardIds(cards)) {
    return null;
  }

  const sorted = sortCardsByRank(cards);

  if (sorted.length === 1) {
    const [c0] = sorted;
    if (!c0) return null;
    return {
      type: 'single',
      cards: sorted,
      primaryRank: c0.rank,
      primarySuit: c0.suit,
      tieBreakerRanks: [c0.rank],
    };
  }

  if (sorted.length === 2) {
    const [c0, c1] = sorted;
    if (!c0 || !c1 || c0.rank !== c1.rank) {
      return null;
    }
    return {
      type: 'pair',
      cards: sorted,
      primaryRank: c1.rank,
      primarySuit: c1.suit,
      tieBreakerRanks: [c1.rank],
    };
  }

  if (sorted.length === 3) {
    const [c0, c1, c2] = sorted;
    if (!c0 || !c1 || !c2 || c0.rank !== c1.rank || c1.rank !== c2.rank) {
      return null;
    }
    return {
      type: 'tris',
      cards: sorted,
      primaryRank: c2.rank,
      primarySuit: c2.suit,
      tieBreakerRanks: [c2.rank],
    };
  }

  if (sorted.length === 4) {
    const [c0, c1, c2, c3] = sorted;
    if (
      !c0 ||
      !c1 ||
      !c2 ||
      !c3 ||
      c0.rank !== c1.rank ||
      c1.rank !== c2.rank ||
      c2.rank !== c3.rank
    ) {
      return null;
    }
    return {
      type: 'four_kind',
      cards: sorted,
      primaryRank: c3.rank,
      primarySuit: c3.suit,
      tieBreakerRanks: [c3.rank],
    };
  }

  return evaluateFiveCardCombo(sorted);
}

/**
 * Determine whether `candidate` legally beats `tableCombo` under the active `suitMode`.
 */
export function canBeatCombo(
  candidate: Combo,
  tableCombo: Combo,
  suitMode: SuitMode,
): boolean {
  if (candidate.type === 'four_kind') {
    if (tableCombo.type === 'single' && tableCombo.primaryRank === 15) {
      return true;
    }
    if (tableCombo.type === 'four_kind') {
      return candidate.primaryRank > tableCombo.primaryRank;
    }
    return false;
  }

  if (candidate.type === 'straight_flush') {
    if (tableCombo.type === 'single' && tableCombo.primaryRank === 15) {
      return true;
    }
    if (tableCombo.type === 'four_kind') {
      return true;
    }
    if (tableCombo.type === 'straight_flush') {
      return compareRankThenOptionalSuit(candidate, tableCombo, suitMode);
    }
    return (
      tableCombo.type === 'straight' ||
      tableCombo.type === 'flush' ||
      tableCombo.type === 'full_house'
    );
  }

  if (tableCombo.type === 'four_kind' || tableCombo.type === 'straight_flush') {
    return false;
  }

  if (candidate.type === tableCombo.type) {
    switch (candidate.type) {
      case 'single':
      case 'pair':
      case 'straight':
        return compareRankThenOptionalSuit(candidate, tableCombo, suitMode);
      case 'tris':
      case 'full_house':
        return candidate.primaryRank > tableCombo.primaryRank;
      case 'flush': {
        if (suitMode === 'ranked') {
          const suitDiff =
            SUIT_STRENGTH_MAP[candidate.primarySuit] -
            SUIT_STRENGTH_MAP[tableCombo.primarySuit];
          if (suitDiff !== 0) {
            return suitDiff > 0;
          }
        }
        return compareRankArraysDesc(candidate.tieBreakerRanks, tableCombo.tieBreakerRanks) > 0;
      }
    }
  }

  if (isFiveCardComboType(candidate.type) && isFiveCardComboType(tableCombo.type)) {
    return FIVE_CARD_STRENGTH[candidate.type] > FIVE_CARD_STRENGTH[tableCombo.type];
  }

  return false;
}

/**
 * Return `true` only when a bomb (`four_kind` or `straight_flush`) cuts a single `2`.
 */
export function isBombCut(candidate: Combo, tableCombo: Combo): boolean {
  return (
    tableCombo.type === 'single' &&
    tableCombo.primaryRank === 15 &&
    (candidate.type === 'four_kind' || candidate.type === 'straight_flush')
  );
}

/**
 * Format a combination into a concise Indonesian UI/log label.
 */
export function describeCombo(combo: Combo): string {
  const rankLabel = formatRankLabel(combo.primaryRank);
  switch (combo.type) {
    case 'single':
      return `${rankLabel}${formatSuitSymbol(combo.primarySuit)}`;
    case 'pair':
      return `Pair ${rankLabel}`;
    case 'tris':
      return `Tris ${rankLabel}`;
    case 'straight':
      return `Straight ${rankLabel}`;
    case 'flush':
      return `Flush ${formatSuitSymbol(combo.primarySuit)}`;
    case 'full_house':
      return `Full House ${rankLabel}`;
    case 'four_kind':
      return `Bom 4×${rankLabel}`;
    case 'straight_flush':
      return `Straight Flush ${rankLabel}`;
  }
}
