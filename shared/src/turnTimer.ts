import { SUIT_STRENGTH_MAP, getEffectiveRankValue, sortCardsByRank } from './cards';
import { findAllPlayableCombos, type BotAction } from './bot';
import { leavesTwoForLast } from './combos';
import type { RoundState } from './gameEngine';
import type { Card, Combo, SuitMode } from './types';

/** Default time a human player gets per turn before the table acts for them. */
export const DEFAULT_TURN_TIME_LIMIT_MS = 30_000;

/**
 * Length of the client's "kumpul kartu 3" intro animation. On rounds that collect the 3s the
 * opening turn waits this much longer (bot delay / human timer) so the animation is not cut off.
 */
export const COLLECT_THREES_INTRO_MS = 2_600;

/**
 * Action applied when a human player's turn timer runs out:
 * pass when there is a combo on the table, otherwise lead the lowest single card that does not leave a 2 for last.
 */
export function chooseTimeoutAction(state: RoundState, seatIndex: number): BotAction {
  const seat = state.seats[seatIndex];
  if (!seat || seat.hand.length === 0) {
    return { type: 'pass' };
  }
  if (state.lastPlayedCombo !== null) {
    return { type: 'pass' };
  }
  const lowest = sortCardsByRank(seat.hand, state.twoDemoted).find(
    (card) => !leavesTwoForLast(seat.hand, [card], state.twoDemoted),
  );
  return lowest ? { type: 'play', cardIds: [lowest.id] } : { type: 'pass' };
}

function isBombType(combo: Combo, twoDemoted: boolean): boolean {
  return !twoDemoted && (combo.type === 'four_kind' || combo.type === 'straight_flush');
}

/**
 * All legal combos from `hand` against `tableCombo`, ordered for the "Saran" (hint) button:
 * non-bombs first, then weakest primary rank/suit, then combos that shed more cards.
 */
export function listSuggestedCombos(
  hand: readonly Card[],
  tableCombo: Combo | null,
  suitMode: SuitMode,
  twoDemoted = false,
): Combo[] {
  const combos = findAllPlayableCombos(hand, tableCombo, suitMode, twoDemoted);
  return [...combos].sort((a, b) => {
    const bombDiff = Number(isBombType(a, twoDemoted)) - Number(isBombType(b, twoDemoted));
    if (bombDiff !== 0) return bombDiff;
    const rankDiff =
      getEffectiveRankValue(a.primaryRank, twoDemoted) -
      getEffectiveRankValue(b.primaryRank, twoDemoted);
    if (rankDiff !== 0) return rankDiff;
    const suitDiff = SUIT_STRENGTH_MAP[a.primarySuit] - SUIT_STRENGTH_MAP[b.primarySuit];
    if (suitDiff !== 0) return suitDiff;
    return b.cards.length - a.cards.length;
  });
}
