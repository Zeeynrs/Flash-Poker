import type { Card, Combo, Rank, SuitMode } from './types';
import {
  SUIT_STRENGTH_MAP,
  formatRankLabel,
  formatSuitSymbol,
  sortCardsByRank,
} from './cards';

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

/**
 * Return `true` when `sorted` cards (length >= 3) share the same suit and strictly consecutive ascending ranks.
 */
export function isConsecutiveSameSuit(sorted: readonly Card[]): boolean {
  const first = sorted[0];
  if (!first || sorted.length < 3) {
    return false;
  }
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (!prev || !curr || curr.suit !== first.suit || curr.rank !== prev.rank + 1) {
      return false;
    }
  }
  return true;
}

/**
 * Split a rank-sorted 5-card array into a 3-card consecutive same-suit run and a pair, if valid.
 */
export function splitStraightFlushThreeAndPair(
  sorted: readonly Card[],
): { seqTop: Card; pairRank: Rank } | null {
  if (sorted.length !== 5) {
    return null;
  }
  for (let i = 0; i < 4; i++) {
    const a = sorted[i];
    if (!a) continue;
    for (let j = i + 1; j < 5; j++) {
      const b = sorted[j];
      if (!b || a.rank !== b.rank) continue;
      const remaining: Card[] = [];
      for (let k = 0; k < 5; k++) {
        if (k !== i && k !== j) {
          const card = sorted[k];
          if (card) remaining.push(card);
        }
      }
      if (remaining.length === 3 && isConsecutiveSameSuit(remaining)) {
        const seqTop = remaining[2];
        if (seqTop) {
          return { seqTop, pairRank: a.rank };
        }
      }
    }
  }
  return null;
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

  if (isConsecutiveSameSuit(sorted)) {
    return {
      type: 'straight_flush',
      cards: sorted,
      primaryRank: c4.rank,
      primarySuit: c4.suit,
      tieBreakerRanks: [c4.rank, c3.rank, c2.rank, c1.rank, c0.rank],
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

  const sfPair = splitStraightFlushThreeAndPair(sorted);
  if (sfPair) {
    return {
      type: 'straight_flush_pair',
      cards: sorted,
      primaryRank: sfPair.seqTop.rank,
      primarySuit: sfPair.seqTop.suit,
      tieBreakerRanks: [sfPair.seqTop.rank, sfPair.pairRank],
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
    if (!c0 || !c1 || !c2) {
      return null;
    }
    if (c0.rank === c1.rank && c1.rank === c2.rank) {
      return {
        type: 'tris',
        cards: sorted,
        primaryRank: c2.rank,
        primarySuit: c2.suit,
        tieBreakerRanks: [c2.rank],
      };
    }
    if (isConsecutiveSameSuit(sorted)) {
      return {
        type: 'straight_3',
        cards: sorted,
        primaryRank: c2.rank,
        primarySuit: c2.suit,
        tieBreakerRanks: [c2.rank, c1.rank, c0.rank],
      };
    }
    return null;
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
    if (tableCombo.type === 'straight_flush') {
      return compareRankThenOptionalSuit(candidate, tableCombo, suitMode);
    }
    return false;
  }

  if (tableCombo.type === 'four_kind' || tableCombo.type === 'straight_flush') {
    return false;
  }

  if (candidate.type !== tableCombo.type) {
    return false;
  }

  switch (candidate.type) {
    case 'single':
    case 'pair':
    case 'straight_3':
    case 'straight_flush_pair':
      return compareRankThenOptionalSuit(candidate, tableCombo, suitMode);
    case 'tris':
    case 'full_house':
      return candidate.primaryRank > tableCombo.primaryRank;
  }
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
    case 'straight_3':
      return `Beruntun ${rankLabel}${formatSuitSymbol(combo.primarySuit)}`;
    case 'full_house':
      return `Full House ${rankLabel}`;
    case 'straight_flush_pair':
      return `Beruntun ${rankLabel}${formatSuitSymbol(combo.primarySuit)} + Pair`;
    case 'four_kind':
      return `Bom 4×${rankLabel}`;
    case 'straight_flush':
      return `Bom Straight Flush ${rankLabel}`;
  }
}
