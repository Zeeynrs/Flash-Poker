import { SUIT_STRENGTH_MAP, getEffectiveRankValue, sortCardsByRank } from './cards';
import {
  canBeatCombo,
  evaluateCombo,
  isConsecutiveSameSuitThree,
  leavesTwoForLast,
  matchFiveCardStraightFlush,
  splitStraightFlushThreeAndPair,
} from './combos';
import type { RoundState } from './gameEngine';
import type { Card, Combo, Rank, Suit, SuitMode } from './types';

export type BotAction = { type: 'play'; cardIds: string[] } | { type: 'pass' };

function isBombCombo(combo: Combo, twoDemoted: boolean): boolean {
  return !twoDemoted && (combo.type === 'four_kind' || combo.type === 'straight_flush');
}

function comboHasPowerCard(combo: Combo, twoDemoted: boolean): boolean {
  const powerRank: Rank = twoDemoted ? 14 : 15;
  return combo.cards.some((card) => card.rank === powerRank);
}

function isFiveCardNonBomb(type: Combo['type']): boolean {
  return type === 'full_house' || type === 'straight_flush_pair';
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

function compareComboStrength(
  a: Combo,
  b: Combo,
  _suitMode: SuitMode,
  twoDemoted: boolean,
): number {
  if (a.cards.length !== b.cards.length) {
    return a.cards.length - b.cards.length;
  }

  if (a.type !== b.type) {
    if (a.type === 'straight_flush') return 1;
    if (b.type === 'straight_flush') return -1;
    return a.type.localeCompare(b.type);
  }

  if (a.type === 'straight_flush' && b.type === 'straight_flush') {
    const orderDiff =
      (a.sequenceOrder ?? a.primaryRank) - (b.sequenceOrder ?? b.primaryRank);
    if (orderDiff !== 0) {
      return orderDiff;
    }
    return SUIT_STRENGTH_MAP[a.primarySuit] - SUIT_STRENGTH_MAP[b.primarySuit];
  }

  const rankA =
    a.type === 'straight_3' || a.type === 'straight_flush_pair'
      ? a.primaryRank
      : getEffectiveRankValue(a.primaryRank, twoDemoted);
  const rankB =
    b.type === 'straight_3' || b.type === 'straight_flush_pair'
      ? b.primaryRank
      : getEffectiveRankValue(b.primaryRank, twoDemoted);

  if (rankA !== rankB) {
    return rankA - rankB;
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
  twoDemoted: boolean,
): boolean {
  const tuple = [c0, c1, c2, c3, c4];
  if (matchFiveCardStraightFlush(tuple) !== null) {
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
  if (isHighTrisFullHouse) {
    return true;
  }

  return splitStraightFlushThreeAndPair(tuple, twoDemoted) !== null;
}

/**
 * Enumerate all legal Capsa Banting combos from `hand`, filtered to combos that beat `tableCombo` when provided
 * and that do not leave a 2 for last.
 */
export function findAllPlayableCombos(
  hand: readonly Card[],
  tableCombo: Combo | null,
  suitMode: SuitMode,
  twoDemoted = false,
): Combo[] {
  const sorted = sortCardsByRank(hand, false);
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
    const combo = evaluateCombo(cards, suitMode, twoDemoted);
    if (!combo) {
      return;
    }
    if (tableCombo !== null && !canBeatCombo(combo, tableCombo, suitMode, twoDemoted)) {
      return;
    }
    if (leavesTwoForLast(hand, cards, twoDemoted)) {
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

  // 3-card consecutive same-suit runs (straight_3)
  const bySuit = new Map<Suit, Card[]>();
  for (const card of uniqueHand) {
    const suitGroup = bySuit.get(card.suit);
    if (suitGroup) {
      suitGroup.push(card);
    } else {
      bySuit.set(card.suit, [card]);
    }
  }
  for (const suitGroup of bySuit.values()) {
    for (let i = 0; i <= suitGroup.length - 3; i++) {
      const a = suitGroup[i];
      const b = suitGroup[i + 1];
      const c = suitGroup[i + 2];
      if (a && b && c && isConsecutiveSameSuitThree([a, b, c], twoDemoted)) {
        pushIfPlayable([a, b, c]);
      }
    }
    // Wrap-around A-2-3 (its cards are not adjacent in rank order).
    const three = suitGroup.find((card) => card.rank === 3);
    const ace = suitGroup.find((card) => card.rank === 14);
    const two = suitGroup.find((card) => card.rank === 15);
    if (three && ace && two && suitGroup.length > 3 && isConsecutiveSameSuitThree([three, ace, two], twoDemoted)) {
      pushIfPlayable([three, ace, two]);
    }
  }

  // 5-card combos (full_house, straight_flush_pair, straight_flush)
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
              if (isValidFiveCardTuple(c0, c1, c2, c3, c4, twoDemoted)) {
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
  twoDemoted: boolean,
): number {
  const hasPower = comboHasPowerCard(combo, twoDemoted);
  const isBomb = isBombCombo(combo, twoDemoted);
  const splitsFour = breaksFourOfAKind(combo, rankCounts);
  const brokenSets = countBrokenSetPenalty(combo, rankCounts);
  const suitScore = SUIT_STRENGTH_MAP[combo.primarySuit];
  const effectiveRank =
    combo.type === 'straight_3' || combo.type === 'straight_flush_pair'
      ? combo.primaryRank
      : getEffectiveRankValue(combo.primaryRank, twoDemoted);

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
      if (hasPower) {
        score -= 3_000;
      }
      score -= effectiveRank * 30 + brokenSets * 500;
    } else if (combo.type === 'tris' || combo.type === 'straight_3') {
      score += hasPower ? 12_000 : 35_000 - effectiveRank * 20 - brokenSets * 500;
    } else if (combo.type === 'pair') {
      if (hasPower) {
        score += 8_000;
      } else if (minOpponentCards === 1) {
        // 1-card opponent cannot beat any pair
        score += 30_000 - effectiveRank * 20 - brokenSets * 500;
      } else {
        // With 2 cards left, prefer multi-card pair over low single, higher pair is slightly safer
        score += 25_000 + effectiveRank * 20 - brokenSets * 500;
      }
    } else if (combo.type === 'single') {
      // Lead high single to block opponent with <= 2 cards from going out
      score += 10_000 + effectiveRank * 200 + suitScore * 10 - brokenSets * 250;
    }

    return score;
  }

  let score = 0;
  if (splitsFour) {
    score -= 300_000;
  }
  if (isBomb) {
    score -= 200_000;
  } else if (hasPower) {
    score -= 100_000;
  }

  if (isFiveCardNonBomb(combo.type)) {
    score += 40_000 - brokenSets * 1_500;
  } else if (combo.type === 'tris' || combo.type === 'straight_3') {
    score += 30_000 - brokenSets * 4_000;
  } else if (combo.type === 'pair') {
    score += 20_000 - brokenSets * 4_000;
  } else if (combo.type === 'single') {
    score += 10_000 - brokenSets * 4_000;
  }

  score -= effectiveRank * 50 + suitScore * 5;
  return score;
}

function chooseFreeTurnAction(
  playable: readonly Combo[],
  hand: readonly Card[],
  rankCounts: ReadonlyMap<Rank, number>,
  minOpponentCards: number,
  twoDemoted: boolean,
): BotAction {
  const closing = playable.find((combo) => combo.cards.length === hand.length);
  if (closing) {
    return toPlayAction(closing);
  }

  let bestCombo = playable[0];
  let bestScore = -Infinity;

  for (const combo of playable) {
    const score = scoreFreeTurnCombo(combo, rankCounts, minOpponentCards, twoDemoted);
    if (score > bestScore) {
      bestScore = score;
      bestCombo = combo;
    }
  }

  return bestCombo ? toPlayAction(bestCombo) : { type: 'pass' };
}

function pickLowest(combos: readonly Combo[], suitMode: SuitMode, twoDemoted: boolean): Combo | undefined {
  if (combos.length === 0) {
    return undefined;
  }
  const sorted = [...combos].sort((a, b) => compareComboStrength(a, b, suitMode, twoDemoted));
  return sorted[0];
}

function shouldSpendPowerEarly(
  tableCombo: Combo,
  handLength: number,
  twoDemoted: boolean,
): boolean {
  if (handLength <= 4) {
    return true;
  }
  const effRank = getEffectiveRankValue(tableCombo.primaryRank, twoDemoted);
  switch (tableCombo.type) {
    case 'single':
      return effRank >= 12;
    case 'pair':
    case 'tris':
      return effRank >= 11;
    case 'straight_3':
      return tableCombo.primaryRank >= 12;
    case 'full_house':
    case 'straight_flush_pair':
      return true;
    default:
      return false;
  }
}

function shouldSpendBombEarly(
  tableCombo: Combo,
  handLength: number,
  twoDemoted: boolean,
): boolean {
  if (twoDemoted) {
    return true;
  }
  if (handLength <= 5) {
    return true;
  }
  if (tableCombo.type === 'single' && tableCombo.primaryRank === 15) {
    return true;
  }
  if (tableCombo.type === 'four_kind' || tableCombo.type === 'straight_flush') {
    return true;
  }
  return false;
}

/**
 * Chance (0..1) that a relaxed bot passes instead of beating with `combo`: there is always some,
 * and more when beating would split a pair/tris or spend an A/K.
 */
function holdBackChance(combo: Combo, rankCounts: ReadonlyMap<Rank, number>, twoDemoted: boolean): number {
  let chance = 0.2;
  if (countBrokenSetPenalty(combo, rankCounts) > 0) chance += 0.3;
  const effRank =
    combo.type === 'straight_3' || combo.type === 'straight_flush_pair'
      ? combo.primaryRank
      : getEffectiveRankValue(combo.primaryRank, twoDemoted);
  if (effRank >= 13) chance += 0.2;
  if (combo.cards.length >= 5) chance -= 0.1; // dumping a big combo is usually worth it
  return Math.max(0, Math.min(0.7, chance));
}

function chooseResponseAction(
  playable: readonly Combo[],
  tableCombo: Combo,
  hand: readonly Card[],
  rankCounts: ReadonlyMap<Rank, number>,
  minOpponentCards: number,
  suitMode: SuitMode,
  twoDemoted: boolean,
  rng: () => number,
): BotAction {
  if (playable.length === 0) {
    return { type: 'pass' };
  }

  const closing = playable.find((combo) => combo.cards.length === hand.length);
  if (closing) {
    return toPlayAction(closing);
  }

  const nonBombNoPowerClean = playable.filter(
    (combo) =>
      !isBombCombo(combo, twoDemoted) &&
      !comboHasPowerCard(combo, twoDemoted) &&
      !breaksFourOfAKind(combo, rankCounts),
  );
  const powerClean = playable.filter(
    (combo) =>
      !isBombCombo(combo, twoDemoted) &&
      comboHasPowerCard(combo, twoDemoted) &&
      !breaksFourOfAKind(combo, rankCounts),
  );
  const bombs = playable.filter((combo) => isBombCombo(combo, twoDemoted));

  // Defensive blocking on single response when an opponent has <= 2 cards
  if (minOpponentCards <= 2 && tableCombo.type === 'single') {
    if (!twoDemoted && tableCombo.primaryRank === 15) {
      const bombPick = pickLowest(bombs, suitMode, twoDemoted);
      if (bombPick) {
        return toPlayAction(bombPick);
      }
      const higherTwo = pickLowest(powerClean, suitMode, twoDemoted);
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
          const effDiff =
            getEffectiveRankValue(b.primaryRank, twoDemoted) -
            getEffectiveRankValue(a.primaryRank, twoDemoted);
          if (effDiff !== 0) {
            return effDiff;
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

  // Not under pressure: the bot does not always fight back just because it can.
  const relaxed = minOpponentCards > 3 && hand.length > 3;

  // Normal response: prefer the lowest clean beating combo that keeps pairs/tris intact.
  const unbroken = nonBombNoPowerClean.filter((combo) => countBrokenSetPenalty(combo, rankCounts) === 0);
  const cleanPick = pickLowest(unbroken.length > 0 ? unbroken : nonBombNoPowerClean, suitMode, twoDemoted);
  if (cleanPick) {
    if (relaxed && rng() < holdBackChance(cleanPick, rankCounts, twoDemoted)) {
      return { type: 'pass' };
    }
    return toPlayAction(cleanPick);
  }

  // Only 2s / bombs can beat it: when nobody is close to going out, the bot often saves them.
  if (relaxed && rng() < 0.5) {
    return { type: 'pass' };
  }

  // Table has a single 2 while 2 is still active: beat with higher 2 or bomb it
  if (!twoDemoted && tableCombo.type === 'single' && tableCombo.primaryRank === 15) {
    if (minOpponentCards <= 3) {
      const bombPick = pickLowest(bombs, suitMode, twoDemoted);
      if (bombPick) {
        return toPlayAction(bombPick);
      }
    }
    const twoPick = pickLowest(powerClean, suitMode, twoDemoted);
    if (twoPick) {
      return toPlayAction(twoPick);
    }
    const bombPick = pickLowest(bombs, suitMode, twoDemoted);
    if (bombPick) {
      return toPlayAction(bombPick);
    }
  }

  // Only power cards, bombs, or 4-of-a-kind splits remain
  if (minOpponentCards <= 3) {
    const powerPick = pickLowest(powerClean, suitMode, twoDemoted);
    if (powerPick) {
      return toPlayAction(powerPick);
    }
    const bombPick = pickLowest(bombs, suitMode, twoDemoted);
    if (bombPick) {
      return toPlayAction(bombPick);
    }
  }

  if (powerClean.length > 0 && shouldSpendPowerEarly(tableCombo, hand.length, twoDemoted)) {
    const powerPick = pickLowest(powerClean, suitMode, twoDemoted);
    if (powerPick) {
      return toPlayAction(powerPick);
    }
  }

  if (bombs.length > 0 && shouldSpendBombEarly(tableCombo, hand.length, twoDemoted)) {
    const bombPick = pickLowest(bombs, suitMode, twoDemoted);
    if (bombPick) {
      return toPlayAction(bombPick);
    }
  }

  return { type: 'pass' };
}

/**
 * Choose a strictly legal casual-smart `BotAction` for `seatIndex` given the current `RoundState`.
 */
export function chooseBotAction(
  state: RoundState,
  seatIndex: number,
  rng: () => number = Math.random,
): BotAction {
  if (state.phase !== 'playing') {
    return { type: 'pass' };
  }

  const seat = state.seats[seatIndex];
  if (!seat || seat.hand.length === 0 || seat.passedThisTrick) {
    return { type: 'pass' };
  }

  const opponentCounts = state.seats
    .filter((s) => s.seatIndex !== seatIndex && s.hand.length > 0)
    .map((s) => s.hand.length);
  const minOpponentCards = opponentCounts.length > 0 ? Math.min(...opponentCounts) : 13;

  const twoDemoted = state.twoDemoted ?? false;
  const rankCounts = buildRankCounts(seat.hand);
  const playable = findAllPlayableCombos(
    seat.hand,
    state.lastPlayedCombo,
    state.suitMode,
    twoDemoted,
  );

  if (state.lastPlayedCombo === null) {
    return chooseFreeTurnAction(playable, seat.hand, rankCounts, minOpponentCards, twoDemoted);
  }

  return chooseResponseAction(
    playable,
    state.lastPlayedCombo,
    seat.hand,
    rankCounts,
    minOpponentCards,
    state.suitMode,
    twoDemoted,
    rng,
  );
}
