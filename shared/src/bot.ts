import { SUIT_STRENGTH_MAP, sortCardsByRank } from './cards';
import {
  FIVE_CARD_STRENGTH,
  canBeatCombo,
  evaluateCombo,
  type FiveCardComboType,
} from './combos';
import type { RoundState } from './gameEngine';
import type { Card, Combo, Rank, SuitMode } from './types';

export type BotAction = { type: 'play'; cardIds: string[] } | { type: 'pass' };

function isBombCombo(combo: Combo): boolean {
  return combo.type === 'four_kind' || combo.type === 'straight_flush';
}

function comboHasTwo(combo: Combo): boolean {
  return combo.cards.some((card) => card.rank === 15);
}

function isFiveCardNonBomb(type: Combo['type']): type is Exclude<FiveCardComboType, 'straight_flush'> {
  return type === 'straight' || type === 'flush' || type === 'full_house';
}

function buildRankCounts(hand: readonly Card[]): Map<Rank, number> {
  const counts = new Map<Rank, number>();
  for (const card of hand) {
    counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
  }
  return counts;
}

function breaksFourOfAKind(combo: Combo, rankCounts: ReadonlyMap<Rank, number>): boolean {
  if (combo.type === 'four_kind') {
    return false;
  }
  return combo.cards.some((card) => rankCounts.get(card.rank) === 4);
}

function countBrokenSetPenalty(combo: Combo, rankCounts: ReadonlyMap<Rank, number>): number {
  const usedCounts = new Map<Rank, number>();
  for (const card of combo.cards) {
    usedCounts.set(card.rank, (usedCounts.get(card.rank) ?? 0) + 1);
  }

  let penalty = 0;
  for (const [rank, used] of usedCounts) {
    const total = rankCounts.get(rank) ?? 0;
    if (total >= 2 && used < total) {
      penalty += total === 3 ? 2 : 1;
    }
  }
  return penalty;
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

function compareComboStrength(a: Combo, b: Combo, suitMode: SuitMode): number {
  if (a.cards.length !== b.cards.length) {
    return a.cards.length - b.cards.length;
  }

  if (a.cards.length === 5 && b.cards.length === 5) {
    const strengthA = FIVE_CARD_STRENGTH[a.type as FiveCardComboType];
    const strengthB = FIVE_CARD_STRENGTH[b.type as FiveCardComboType];
    if (strengthA !== strengthB) {
      return strengthA - strengthB;
    }

    if (a.type === 'flush' && b.type === 'flush') {
      if (suitMode === 'ranked') {
        const suitDiff = SUIT_STRENGTH_MAP[a.primarySuit] - SUIT_STRENGTH_MAP[b.primarySuit];
        if (suitDiff !== 0) {
          return suitDiff;
        }
      }
      return compareRankArraysDesc(a.tieBreakerRanks, b.tieBreakerRanks);
    }
  }

  if (a.primaryRank !== b.primaryRank) {
    return a.primaryRank - b.primaryRank;
  }

  return SUIT_STRENGTH_MAP[a.primarySuit] - SUIT_STRENGTH_MAP[b.primarySuit];
}

function toPlayAction(combo: Combo): BotAction {
  return {
    type: 'play',
    cardIds: combo.cards.map((card) => card.id),
  };
}

function isValidFiveCardTuple(
  c0: Card,
  c1: Card,
  c2: Card,
  c3: Card,
  c4: Card,
): boolean {
  const isFlush =
    c0.suit === c1.suit &&
    c1.suit === c2.suit &&
    c2.suit === c3.suit &&
    c3.suit === c4.suit;
  if (isFlush) {
    return true;
  }

  const isStraight =
    c1.rank === c0.rank + 1 &&
    c2.rank === c1.rank + 1 &&
    c3.rank === c2.rank + 1 &&
    c4.rank === c3.rank + 1;
  if (isStraight) {
    return true;
  }

  const isLowTrisFullHouse =
    c0.rank === c1.rank &&
    c1.rank === c2.rank &&
    c3.rank === c4.rank &&
    c2.rank !== c3.rank;
  if (isLowTrisFullHouse) {
    return true;
  }

  const isHighTrisFullHouse =
    c0.rank === c1.rank &&
    c2.rank === c3.rank &&
    c3.rank === c4.rank &&
    c1.rank !== c2.rank;
  return isHighTrisFullHouse;
}

/**
 * Enumerate all valid Capsa Banting combos from `hand`, filtered to combos that beat `tableCombo` when provided.
 */
export function findAllPlayableCombos(
  hand: readonly Card[],
  tableCombo: Combo | null,
  suitMode: SuitMode,
): Combo[] {
  const sorted = sortCardsByRank(hand);
  const uniqueHand: Card[] = [];
  const seenIds = new Set<string>();
  for (const card of sorted) {
    if (!seenIds.has(card.id)) {
      seenIds.add(card.id);
      uniqueHand.push(card);
    }
  }

  const combos: Combo[] = [];
  const pushIfPlayable = (cards: Card[]) => {
    const combo = evaluateCombo(cards, suitMode);
    if (!combo) {
      return;
    }
    if (tableCombo !== null && !canBeatCombo(combo, tableCombo, suitMode)) {
      return;
    }
    combos.push(combo);
  };

  // Singles
  for (const card of uniqueHand) {
    pushIfPlayable([card]);
  }

  // Group by rank for Pairs, Tris, and Four of a Kind
  const byRank = new Map<Rank, Card[]>();
  for (const card of uniqueHand) {
    const group = byRank.get(card.rank);
    if (group) {
      group.push(card);
    } else {
      byRank.set(card.rank, [card]);
    }
  }

  for (const group of byRank.values()) {
    const count = group.length;
    if (count >= 2) {
      for (let i = 0; i < count; i++) {
        for (let j = i + 1; j < count; j++) {
          const a = group[i];
          const b = group[j];
          if (a && b) {
            pushIfPlayable([a, b]);
          }
        }
      }
    }
    if (count >= 3) {
      for (let i = 0; i < count; i++) {
        for (let j = i + 1; j < count; j++) {
          for (let k = j + 1; k < count; k++) {
            const a = group[i];
            const b = group[j];
            const c = group[k];
            if (a && b && c) {
              pushIfPlayable([a, b, c]);
            }
          }
        }
      }
    }
    if (count === 4) {
      pushIfPlayable([...group]);
    }
  }

  // 5-card combos (straight, flush, full_house, straight_flush)
  const n = uniqueHand.length;
  if (n >= 5) {
    for (let i0 = 0; i0 < n - 4; i0++) {
      const c0 = uniqueHand[i0];
      if (!c0) continue;
      for (let i1 = i0 + 1; i1 < n - 3; i1++) {
        const c1 = uniqueHand[i1];
        if (!c1) continue;
        for (let i2 = i1 + 1; i2 < n - 2; i2++) {
          const c2 = uniqueHand[i2];
          if (!c2) continue;
          for (let i3 = i2 + 1; i3 < n - 1; i3++) {
            const c3 = uniqueHand[i3];
            if (!c3) continue;
            for (let i4 = i3 + 1; i4 < n; i4++) {
              const c4 = uniqueHand[i4];
              if (!c4) continue;
              if (isValidFiveCardTuple(c0, c1, c2, c3, c4)) {
                pushIfPlayable([c0, c1, c2, c3, c4]);
              }
            }
          }
        }
      }
    }
  }

  return combos;
}

function scoreFreeTurnCombo(
  combo: Combo,
  rankCounts: ReadonlyMap<Rank, number>,
  minOpponentCards: number,
): number {
  const hasTwo = comboHasTwo(combo);
  const isBomb = isBombCombo(combo);
  const splitsFour = breaksFourOfAKind(combo, rankCounts);
  const brokenSets = countBrokenSetPenalty(combo, rankCounts);
  const suitScore = SUIT_STRENGTH_MAP[combo.primarySuit];

  if (minOpponentCards <= 2) {
    let score = 0;
    if (splitsFour) {
      score -= 1_000_000;
    }
    if (isBomb) {
      score -= 500_000;
    }

    if (isFiveCardNonBomb(combo.type)) {
      score += 40_000;
      if (hasTwo) {
        score -= 3_000;
      }
      score -= FIVE_CARD_STRENGTH[combo.type] * 500 + combo.primaryRank * 30 + brokenSets * 500;
    } else if (combo.type === 'tris') {
      score += hasTwo ? 12_000 : 35_000 - combo.primaryRank * 20;
    } else if (combo.type === 'pair') {
      if (hasTwo) {
        score += 8_000;
      } else if (minOpponentCards === 1) {
        // 1-card opponent cannot beat any pair
        score += 30_000 - combo.primaryRank * 20 - brokenSets * 500;
      } else {
        // With 2 cards left, prefer multi-card pair over low single, higher pair is slightly safer
        score += 25_000 + combo.primaryRank * 20 - brokenSets * 500;
      }
    } else if (combo.type === 'single') {
      // Lead high single to block opponent with <= 2 cards from going out
      score += 10_000 + combo.primaryRank * 200 + suitScore * 10 - brokenSets * 250;
    }

    return score;
  }

  let score = 0;
  if (splitsFour) {
    score -= 300_000;
  }
  if (isBomb) {
    score -= 200_000;
  } else if (hasTwo) {
    score -= 100_000;
  }

  if (isFiveCardNonBomb(combo.type)) {
    score += 40_000 - FIVE_CARD_STRENGTH[combo.type] * 500 - brokenSets * 1_500;
  } else if (combo.type === 'tris') {
    score += 30_000 - brokenSets * 4_000;
  } else if (combo.type === 'pair') {
    score += 20_000 - brokenSets * 4_000;
  } else if (combo.type === 'single') {
    score += 10_000 - brokenSets * 4_000;
  }

  score -= combo.primaryRank * 50 + suitScore * 5;
  return score;
}

function chooseFreeTurnAction(
  playable: readonly Combo[],
  hand: readonly Card[],
  rankCounts: ReadonlyMap<Rank, number>,
  minOpponentCards: number,
): BotAction {
  const closing = playable.find((combo) => combo.cards.length === hand.length);
  if (closing) {
    return toPlayAction(closing);
  }

  let bestCombo = playable[0];
  let bestScore = -Infinity;

  for (const combo of playable) {
    const score = scoreFreeTurnCombo(combo, rankCounts, minOpponentCards);
    if (score > bestScore) {
      bestScore = score;
      bestCombo = combo;
    }
  }

  return bestCombo ? toPlayAction(bestCombo) : { type: 'pass' };
}

function pickLowest(combos: readonly Combo[], suitMode: SuitMode): Combo | undefined {
  if (combos.length === 0) {
    return undefined;
  }
  const sorted = [...combos].sort((a, b) => compareComboStrength(a, b, suitMode));
  return sorted[0];
}

function shouldSpendTwoEarly(tableCombo: Combo, handLength: number): boolean {
  if (handLength <= 4) {
    return true;
  }
  switch (tableCombo.type) {
    case 'single':
      return tableCombo.primaryRank >= 12;
    case 'pair':
    case 'tris':
      return tableCombo.primaryRank >= 11;
    case 'straight':
      return handLength <= 7;
    case 'flush':
    case 'full_house':
      return true;
    default:
      return false;
  }
}

function shouldSpendBombEarly(tableCombo: Combo, handLength: number): boolean {
  if (handLength <= 5) {
    return true;
  }
  if (tableCombo.type === 'single' && tableCombo.primaryRank === 15) {
    return true;
  }
  if (tableCombo.type === 'four_kind' || tableCombo.type === 'straight_flush') {
    return true;
  }
  if (tableCombo.type === 'full_house' && tableCombo.primaryRank >= 10) {
    return true;
  }
  return false;
}

function chooseResponseAction(
  playable: readonly Combo[],
  tableCombo: Combo,
  hand: readonly Card[],
  rankCounts: ReadonlyMap<Rank, number>,
  minOpponentCards: number,
  suitMode: SuitMode,
): BotAction {
  if (playable.length === 0) {
    return { type: 'pass' };
  }

  const closing = playable.find((combo) => combo.cards.length === hand.length);
  if (closing) {
    return toPlayAction(closing);
  }

  const nonBombNoTwoClean = playable.filter(
    (combo) => !isBombCombo(combo) && !comboHasTwo(combo) && !breaksFourOfAKind(combo, rankCounts),
  );
  const twoClean = playable.filter(
    (combo) => !isBombCombo(combo) && comboHasTwo(combo) && !breaksFourOfAKind(combo, rankCounts),
  );
  const bombs = playable.filter((combo) => isBombCombo(combo));

  // Defensive blocking on single response when an opponent has <= 2 cards
  if (minOpponentCards <= 2 && tableCombo.type === 'single') {
    if (tableCombo.primaryRank === 15) {
      const bombPick = pickLowest(bombs, suitMode);
      if (bombPick) {
        return toPlayAction(bombPick);
      }
      const higherTwo = pickLowest(twoClean, suitMode);
      if (higherTwo) {
        return toPlayAction(higherTwo);
      }
    } else {
      const nonBombSingles = playable.filter(
        (combo) =>
          combo.type === 'single' &&
          !breaksFourOfAKind(combo, rankCounts),
      );
      const candidates =
        nonBombSingles.length > 0
          ? nonBombSingles
          : playable.filter((combo) => combo.type === 'single');
      if (candidates.length > 0) {
        const highestSingle = [...candidates].sort((a, b) => {
          if (b.primaryRank !== a.primaryRank) {
            return b.primaryRank - a.primaryRank;
          }
          const brokenDiff =
            countBrokenSetPenalty(a, rankCounts) - countBrokenSetPenalty(b, rankCounts);
          if (brokenDiff !== 0) {
            return brokenDiff;
          }
          return SUIT_STRENGTH_MAP[b.primarySuit] - SUIT_STRENGTH_MAP[a.primarySuit];
        })[0];
        if (highestSingle) {
          return toPlayAction(highestSingle);
        }
      }
    }
  }

  // Normal response: prefer lowest clean non-2 non-bomb beating combo
  const cleanPick = pickLowest(nonBombNoTwoClean, suitMode);
  if (cleanPick) {
    return toPlayAction(cleanPick);
  }

  // Table has a single 2: beat with higher 2 (if available) or bomb it
  if (tableCombo.type === 'single' && tableCombo.primaryRank === 15) {
    if (minOpponentCards <= 3) {
      const bombPick = pickLowest(bombs, suitMode);
      if (bombPick) {
        return toPlayAction(bombPick);
      }
    }
    const twoPick = pickLowest(twoClean, suitMode);
    if (twoPick) {
      return toPlayAction(twoPick);
    }
    const bombPick = pickLowest(bombs, suitMode);
    if (bombPick) {
      return toPlayAction(bombPick);
    }
  }

  // Only 2s, bombs, or 4-of-a-kind splits remain
  if (minOpponentCards <= 3) {
    const twoPick = pickLowest(twoClean, suitMode);
    if (twoPick) {
      return toPlayAction(twoPick);
    }
    const bombPick = pickLowest(bombs, suitMode);
    if (bombPick) {
      return toPlayAction(bombPick);
    }
  }

  if (twoClean.length > 0 && shouldSpendTwoEarly(tableCombo, hand.length)) {
    const twoPick = pickLowest(twoClean, suitMode);
    if (twoPick) {
      return toPlayAction(twoPick);
    }
  }

  if (bombs.length > 0 && shouldSpendBombEarly(tableCombo, hand.length)) {
    const bombPick = pickLowest(bombs, suitMode);
    if (bombPick) {
      return toPlayAction(bombPick);
    }
  }

  return { type: 'pass' };
}

/**
 * Choose a strictly legal casual-smart `BotAction` for `seatIndex` given the current `RoundState`.
 */
export function chooseBotAction(state: RoundState, seatIndex: number): BotAction {
  if (state.phase !== 'playing') {
    return { type: 'pass' };
  }

  const seat = state.seats[seatIndex];
  if (!seat || seat.hand.length === 0 || seat.passedThisTrick) {
    return { type: 'pass' };
  }

  const opponentCounts = state.seats
    .filter((s) => s.seatIndex !== seatIndex)
    .map((s) => s.hand.length);
  const minOpponentCards = opponentCounts.length > 0 ? Math.min(...opponentCounts) : 13;

  const rankCounts = buildRankCounts(seat.hand);
  const playable = findAllPlayableCombos(seat.hand, state.lastPlayedCombo, state.suitMode);

  if (state.lastPlayedCombo === null) {
    return chooseFreeTurnAction(playable, seat.hand, rankCounts, minOpponentCards);
  }

  return chooseResponseAction(
    playable,
    state.lastPlayedCombo,
    seat.hand,
    rankCounts,
    minOpponentCards,
    state.suitMode,
  );
}
