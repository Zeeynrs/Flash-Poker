import type { Card, Combo, Rank, SuitMode } from './types';
import {
  SUIT_STRENGTH_MAP,
  formatRankLabel,
  formatSuitSymbol,
  getEffectiveRankValue,
  sortCardsByRank,
} from './cards';

interface FiveCardRunDefinition {
  sortedKey: string;
  ranksInRunOrder: [Rank, Rank, Rank, Rank, Rank];
  sequenceOrder: number;
  connectsTwoAndThree: boolean;
  primaryRank: Rank;
}

const FIVE_CARD_WHEEL_PATTERNS: readonly FiveCardRunDefinition[] = [
  {
    sortedKey: '3,4,5,14,15',
    ranksInRunOrder: [14, 15, 3, 4, 5],
    sequenceOrder: 5,
    connectsTwoAndThree: true,
    primaryRank: 5,
  },
  {
    sortedKey: '3,4,5,6,15',
    ranksInRunOrder: [15, 3, 4, 5, 6],
    sequenceOrder: 6,
    connectsTwoAndThree: true,
    primaryRank: 6,
  },
  {
    sortedKey: '3,4,5,6,7',
    ranksInRunOrder: [3, 4, 5, 6, 7],
    sequenceOrder: 7,
    connectsTwoAndThree: false,
    primaryRank: 7,
  },
  {
    sortedKey: '4,5,6,7,8',
    ranksInRunOrder: [4, 5, 6, 7, 8],
    sequenceOrder: 8,
    connectsTwoAndThree: false,
    primaryRank: 8,
  },
  {
    sortedKey: '5,6,7,8,9',
    ranksInRunOrder: [5, 6, 7, 8, 9],
    sequenceOrder: 9,
    connectsTwoAndThree: false,
    primaryRank: 9,
  },
  {
    sortedKey: '6,7,8,9,10',
    ranksInRunOrder: [6, 7, 8, 9, 10],
    sequenceOrder: 10,
    connectsTwoAndThree: false,
    primaryRank: 10,
  },
  {
    sortedKey: '7,8,9,10,11',
    ranksInRunOrder: [7, 8, 9, 10, 11],
    sequenceOrder: 11,
    connectsTwoAndThree: false,
    primaryRank: 11,
  },
  {
    sortedKey: '8,9,10,11,12',
    ranksInRunOrder: [8, 9, 10, 11, 12],
    sequenceOrder: 12,
    connectsTwoAndThree: false,
    primaryRank: 12,
  },
  {
    sortedKey: '9,10,11,12,13',
    ranksInRunOrder: [9, 10, 11, 12, 13],
    sequenceOrder: 13,
    connectsTwoAndThree: false,
    primaryRank: 13,
  },
  {
    sortedKey: '10,11,12,13,14',
    ranksInRunOrder: [10, 11, 12, 13, 14],
    sequenceOrder: 14,
    connectsTwoAndThree: false,
    primaryRank: 14,
  },
  {
    sortedKey: '11,12,13,14,15',
    ranksInRunOrder: [11, 12, 13, 14, 15],
    sequenceOrder: 15,
    connectsTwoAndThree: false,
    primaryRank: 15,
  },
  {
    sortedKey: '3,12,13,14,15',
    ranksInRunOrder: [12, 13, 14, 15, 3],
    sequenceOrder: 16,
    connectsTwoAndThree: true,
    primaryRank: 3,
  },
  {
    sortedKey: '3,4,13,14,15',
    ranksInRunOrder: [13, 14, 15, 3, 4],
    sequenceOrder: 17,
    connectsTwoAndThree: true,
    primaryRank: 4,
  },
];

const FIVE_CARD_WHEEL_MAP = new Map<string, FiveCardRunDefinition>(
  FIVE_CARD_WHEEL_PATTERNS.map((def) => [def.sortedKey, def]),
);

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

/** `true` for 3 rank-sorted cards `3, A, 2`: the wrap-around run `A-2-3`. */
function isAceTwoThree(sortedNormal: readonly Card[]): boolean {
  const [c0, c1, c2] = sortedNormal;
  return sortedNormal.length === 3 && c0?.rank === 3 && c1?.rank === 14 && c2?.rank === 15;
}

/**
 * Return `true` when 3 rank-sorted cards share the same suit and consecutive ranks: `A-2-3` (lowest),
 * `3-4-5`..`K-A-2`. When `twoDemoted` is true only `3-4-5`..`Q-K-A` count, since 2 no longer follows A.
 */
export function isConsecutiveSameSuitThree(
  sortedNormal: readonly Card[],
  twoDemoted = false,
): boolean {
  const [c0, c1, c2] = sortedNormal;
  if (!c0 || !c1 || !c2 || sortedNormal.length !== 3) {
    return false;
  }
  if (c0.suit !== c1.suit || c1.suit !== c2.suit) {
    return false;
  }
  if (twoDemoted && c2.rank === 15) {
    return false;
  }
  if (isAceTwoThree(sortedNormal)) {
    return true;
  }
  return c1.rank === c0.rank + 1 && c2.rank === c1.rank + 1;
}

/**
 * Top card of a valid 3-card run given rank-sorted: the 3 for `A-2-3` (so it ranks below `3-4-5`),
 * otherwise the highest card.
 */
export function threeRunTopCard(sortedNormal: readonly Card[]): Card {
  return (isAceTwoThree(sortedNormal) ? sortedNormal[0] : sortedNormal[2])!;
}

/** Cards of a valid 3-card run in play order (`A-2-3` instead of rank-sorted `3-A-2`). */
function threeRunInOrder(sortedNormal: Card[]): Card[] {
  if (!isAceTwoThree(sortedNormal)) {
    return sortedNormal;
  }
  const [three, ace, two] = sortedNormal as [Card, Card, Card];
  return [ace, two, three];
}

/**
 * Match a 5-card group against circular same-suit Straight Flush definitions (including `2-3` wrap-arounds).
 */
export function matchFiveCardStraightFlush(
  cards: readonly Card[],
): { orderedCards: Card[]; def: FiveCardRunDefinition } | null {
  if (cards.length !== 5) {
    return null;
  }
  const first = cards[0];
  if (!first || cards.some((card) => card.suit !== first.suit)) {
    return null;
  }
  const sortedNumeric = [...cards].sort((a, b) => a.rank - b.rank);
  const key = sortedNumeric.map((c) => c.rank).join(',');
  const def = FIVE_CARD_WHEEL_MAP.get(key);
  if (!def) {
    return null;
  }
  const byRank = new Map<Rank, Card>(sortedNumeric.map((c) => [c.rank, c]));
  const orderedCards = def.ranksInRunOrder
    .map((r) => byRank.get(r))
    .filter((c): c is Card => c !== undefined);
  if (orderedCards.length !== 5) {
    return null;
  }
  return { orderedCards, def };
}

/**
 * Split a normal-rank-sorted 5-card array into a 3-card consecutive same-suit run and a pair, if valid.
 */
export function splitStraightFlushThreeAndPair(
  sortedNormal: readonly Card[],
  twoDemoted = false,
): { seqTop: Card; pairRank: Rank } | null {
  if (sortedNormal.length !== 5) {
    return null;
  }
  for (let i = 0; i < 4; i++) {
    const a = sortedNormal[i];
    if (!a) continue;
    for (let j = i + 1; j < 5; j++) {
      const b = sortedNormal[j];
      if (!b || a.rank !== b.rank) continue;
      const remaining: Card[] = [];
      for (let k = 0; k < 5; k++) {
        if (k !== i && k !== j) {
          const card = sortedNormal[k];
          if (card) remaining.push(card);
        }
      }
      if (remaining.length === 3 && isConsecutiveSameSuitThree(remaining, twoDemoted)) {
        return { seqTop: threeRunTopCard(remaining), pairRank: a.rank };
      }
    }
  }
  return null;
}

function compareEffectiveRankThenOptionalSuit(
  candidate: Combo,
  tableCombo: Combo,
  suitMode: SuitMode,
  twoDemoted: boolean,
): boolean {
  const candVal = getEffectiveRankValue(candidate.primaryRank, twoDemoted);
  const tableVal = getEffectiveRankValue(tableCombo.primaryRank, twoDemoted);
  if (candVal !== tableVal) {
    return candVal > tableVal;
  }
  if (suitMode === 'ranked') {
    return (
      SUIT_STRENGTH_MAP[candidate.primarySuit] > SUIT_STRENGTH_MAP[tableCombo.primarySuit]
    );
  }
  return false;
}

function compareSequenceOrderThenOptionalSuit(
  candidate: Combo,
  tableCombo: Combo,
  suitMode: SuitMode,
): boolean {
  const candOrder = candidate.sequenceOrder ?? candidate.primaryRank;
  const tableOrder = tableCombo.sequenceOrder ?? tableCombo.primaryRank;
  if (candOrder !== tableOrder) {
    return candOrder > tableOrder;
  }
  if (suitMode === 'ranked') {
    return (
      SUIT_STRENGTH_MAP[candidate.primarySuit] > SUIT_STRENGTH_MAP[tableCombo.primarySuit]
    );
  }
  return false;
}

function evaluateFiveCardCombo(sortedNormal: Card[], twoDemoted: boolean): Combo | null {
  const [c0, c1, c2, c3, c4] = sortedNormal;
  if (!c0 || !c1 || !c2 || !c3 || !c4) {
    return null;
  }

  const sfMatch = matchFiveCardStraightFlush(sortedNormal);
  if (sfMatch) {
    const { orderedCards, def } = sfMatch;
    const topCard = orderedCards[4]!;
    return {
      type: 'straight_flush',
      cards: orderedCards,
      primaryRank: def.primaryRank,
      primarySuit: topCard.suit,
      tieBreakerRanks: [...def.ranksInRunOrder].reverse(),
      sequenceOrder: def.sequenceOrder,
      connectsTwoAndThree: def.connectsTwoAndThree,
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
      cards: sortedNormal,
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
      cards: sortedNormal,
      primaryRank: c4.rank,
      primarySuit: c4.suit,
      tieBreakerRanks: [c4.rank, c0.rank],
    };
  }

  const sfPair = splitStraightFlushThreeAndPair(sortedNormal, twoDemoted);
  if (sfPair) {
    return {
      type: 'straight_flush_pair',
      cards: sortedNormal,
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
export function evaluateCombo(
  cards: readonly Card[],
  _suitMode: SuitMode,
  twoDemoted = false,
): Combo | null {
  if (cards.length < 1 || cards.length > 5 || !hasUniqueCardIds(cards)) {
    return null;
  }

  const sortedNormal = sortCardsByRank(cards, false);

  if (sortedNormal.length === 1) {
    const [c0] = sortedNormal;
    if (!c0) return null;
    return {
      type: 'single',
      cards: sortedNormal,
      primaryRank: c0.rank,
      primarySuit: c0.suit,
      tieBreakerRanks: [c0.rank],
    };
  }

  if (sortedNormal.length === 2) {
    const [c0, c1] = sortedNormal;
    if (!c0 || !c1 || c0.rank !== c1.rank) {
      return null;
    }
    return {
      type: 'pair',
      cards: sortedNormal,
      primaryRank: c1.rank,
      primarySuit: c1.suit,
      tieBreakerRanks: [c1.rank],
    };
  }

  if (sortedNormal.length === 3) {
    const [c0, c1, c2] = sortedNormal;
    if (!c0 || !c1 || !c2) {
      return null;
    }
    if (c0.rank === c1.rank && c1.rank === c2.rank) {
      return {
        type: 'tris',
        cards: sortedNormal,
        primaryRank: c2.rank,
        primarySuit: c2.suit,
        tieBreakerRanks: [c2.rank],
      };
    }
    if (isConsecutiveSameSuitThree(sortedNormal, twoDemoted)) {
      const ordered = threeRunInOrder(sortedNormal);
      const top = threeRunTopCard(sortedNormal);
      return {
        type: 'straight_3',
        cards: ordered,
        primaryRank: top.rank,
        primarySuit: top.suit,
        tieBreakerRanks: ordered.map((card) => card.rank).reverse(),
      };
    }
    return null;
  }

  if (sortedNormal.length === 4) {
    const [c0, c1, c2, c3] = sortedNormal;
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
      cards: sortedNormal,
      primaryRank: c3.rank,
      primarySuit: c3.suit,
      tieBreakerRanks: [c3.rank],
    };
  }

  return evaluateFiveCardCombo(sortedNormal, twoDemoted);
}

/**
 * Determine whether `candidate` legally beats `tableCombo` under the active `suitMode` and `twoDemoted` flag.
 */
export function canBeatCombo(
  candidate: Combo,
  tableCombo: Combo,
  suitMode: SuitMode,
  twoDemoted = false,
): boolean {
  if (candidate.type === 'four_kind') {
    if (!twoDemoted && tableCombo.type === 'single' && tableCombo.primaryRank === 15) {
      return true;
    }
    if (tableCombo.type === 'four_kind') {
      return (
        getEffectiveRankValue(candidate.primaryRank, twoDemoted) >
        getEffectiveRankValue(tableCombo.primaryRank, twoDemoted)
      );
    }
    return false;
  }

  if (candidate.type === 'straight_flush') {
    if (!twoDemoted && tableCombo.type === 'single' && tableCombo.primaryRank === 15) {
      return true;
    }
    if (tableCombo.type === 'straight_flush') {
      return compareSequenceOrderThenOptionalSuit(candidate, tableCombo, suitMode);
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
      return compareEffectiveRankThenOptionalSuit(candidate, tableCombo, suitMode, twoDemoted);
    case 'straight_3':
    case 'straight_flush_pair':
      return compareSequenceOrderThenOptionalSuit(candidate, tableCombo, suitMode);
    case 'tris':
    case 'full_house':
      return (
        getEffectiveRankValue(candidate.primaryRank, twoDemoted) >
        getEffectiveRankValue(tableCombo.primaryRank, twoDemoted)
      );
  }
}

/**
 * Return `true` only when a bomb (`four_kind` or `straight_flush`) cuts a single `2` while `2` is still active (`!twoDemoted`).
 */
export function isBombCut(
  candidate: Combo,
  tableCombo: Combo,
  twoDemoted = false,
): boolean {
  return (
    !twoDemoted &&
    tableCombo.type === 'single' &&
    tableCombo.primaryRank === 15 &&
    (candidate.type === 'four_kind' || candidate.type === 'straight_flush')
  );
}

/**
 * Return `true` when playing `combo` connects `2` and `3` in a 5-card Straight Flush, demoting `2` to smallest.
 */
/**
 * "Kartu 2 tidak boleh disisakan di akhir": while 2 is still the strongest card, a play is illegal if it
 * empties the hand with a 2 in it, or leaves a hand made only of 2s.
 */
export function leavesTwoForLast(
  hand: readonly Card[],
  playedCards: readonly Card[],
  twoDemoted = false,
): boolean {
  if (twoDemoted) {
    return false;
  }
  const playedIds = new Set(playedCards.map((card) => card.id));
  const rest = hand.filter((card) => !playedIds.has(card.id));
  if (rest.length === 0) {
    return playedCards.some((card) => card.rank === 15);
  }
  return rest.every((card) => card.rank === 15);
}

export function doesPlayDemoteTwo(combo: Combo): boolean {
  return combo.type === 'straight_flush' && combo.connectsTwoAndThree === true;
}

/**
 * Format a combination into a concise Indonesian UI/log label.
 */
export function describeCombo(combo: Combo, twoDemoted = false): string {
  const rankLabel = formatRankLabel(combo.primaryRank);
  switch (combo.type) {
    case 'single':
      return `${rankLabel}${formatSuitSymbol(combo.primarySuit)}`;
    case 'pair':
      return `Pair ${rankLabel}`;
    case 'tris':
      return `Tris ${rankLabel}`;
    case 'straight_3':
      return `Beruntun ${combo.primaryRank === 3 ? 'A-2-3' : rankLabel}${formatSuitSymbol(combo.primarySuit)}`;
    case 'full_house':
      return `Full House ${rankLabel}`;
    case 'straight_flush_pair':
      return `Beruntun ${combo.primaryRank === 3 ? 'A-2-3' : rankLabel}${formatSuitSymbol(combo.primarySuit)} + Pair`;
    case 'four_kind':
      return twoDemoted ? `4×${rankLabel}` : `Bom 4×${rankLabel}`;
    case 'straight_flush': {
      const firstCard = combo.cards[0];
      const runLabel =
        combo.connectsTwoAndThree && firstCard
          ? `${formatRankLabel(firstCard.rank)}–${rankLabel}`
          : rankLabel;
      return twoDemoted ? `Straight Flush ${runLabel}` : `Bom Straight Flush ${runLabel}`;
    }
  }
}
