import { getHoldemLegalActions, holdemPotTotal, type HoldemAction, type HoldemHand } from './holdem';
import { evaluateBestHand, pokerCategoryIndex } from './holdemEval';
import type { Card } from './types';
import { pokerValue } from './videoPoker';

/** Rough pre-flop strength 0..1 from pair / high cards / suited / connected. */
export function preflopStrength(hole: readonly Card[]): number {
  const [a, b] = hole.map(pokerValue).sort((x, y) => y - x) as [number, number];
  const suited = hole[0]!.suit === hole[1]!.suit;
  if (a === b) return Math.min(1, 0.5 + (a - 2) * 0.04); // 22 ≈ .5, AA ≈ .98
  let s = (a + b - 4) / 48; // high cards
  if (suited) s += 0.08;
  const gap = a - b;
  if (gap === 1) s += 0.06;
  else if (gap === 2) s += 0.03;
  else if (gap >= 5) s -= 0.05;
  if (a === 14) s += 0.08;
  return Math.max(0, Math.min(0.85, s));
}

function drawBonus(hole: readonly Card[], community: readonly Card[]): number {
  if (community.length >= 5) return 0;
  const cards = [...hole, ...community];
  let bonus = 0;
  // Flush draw: four of a suit including a hole card.
  for (const suit of ['S', 'H', 'C', 'D'] as const) {
    const n = cards.filter((c) => c.suit === suit).length;
    if (n === 4 && hole.some((c) => c.suit === suit)) bonus = Math.max(bonus, 0.16);
  }
  // Open-ended straight draw: four consecutive distinct values.
  const values = new Set(cards.map(pokerValue));
  if (values.has(14)) values.add(1);
  for (let low = 1; low <= 11; low++) {
    if ([0, 1, 2, 3].every((k) => values.has(low + k))) bonus = Math.max(bonus, 0.12);
  }
  return bonus;
}

/** Post-flop strength 0..1 of the made hand (+ draws), ignoring pairs that are only on the board. */
export function postflopStrength(hole: readonly Card[], community: readonly Card[]): number {
  const best = evaluateBestHand([...hole, ...community]);
  const cat = pokerCategoryIndex(best.category);
  const base = [0.12, 0.4, 0.66, 0.76, 0.82, 0.86, 0.93, 0.97, 0.995][cat] ?? 0.1;
  let s = base;
  if (community.length >= 5) {
    const board = evaluateBestHand(community);
    if (pokerCategoryIndex(board.category) >= cat) s = 0.15; // playing the board
  }
  if (best.category === 'one_pair') {
    const boardTop = Math.max(...community.map(pokerValue));
    const pairValue = best.score[1]!;
    const usesHole = hole.some((c) => pokerValue(c) === pairValue);
    if (!usesHole) s = 0.18;
    else if (pairValue >= boardTop) s += 0.14; // top pair / overpair
  }
  return Math.min(1, s + drawBonus(hole, community));
}

/** A simple, slightly random poker bot. */
export function chooseHoldemBotAction(hand: HoldemHand, pos: number, rng: () => number = Math.random): HoldemAction {
  const legal = getHoldemLegalActions(hand, pos);
  const me = hand.players[pos]!;
  const strength =
    (hand.community.length === 0 ? preflopStrength(me.hole) : postflopStrength(me.hole, hand.community)) +
    (rng() - 0.5) * 0.18;
  const pot = holdemPotTotal(hand);
  const toCall = legal.callAmount;
  const clamp = (to: number) => Math.max(legal.minRaiseTo, Math.min(legal.maxRaiseTo, Math.round(to / 5) * 5));

  if (toCall === 0) {
    // Nobody has bet yet: bots mostly check and only lead with strong hands (sometimes slow-playing),
    // so human players get plenty of chances to check too.
    if (legal.canRaise && strength > 0.78 && rng() < 0.8) {
      return { type: 'raise', to: clamp(hand.currentBet + Math.max(hand.bigBlind * 2, pot * (0.5 + rng() * 0.25))) };
    }
    if (legal.canRaise && strength > 0.55 && rng() < 0.1) {
      return { type: 'raise', to: clamp(hand.currentBet + Math.max(hand.bigBlind, pot * 0.35)) };
    }
    return { type: 'check' };
  }

  const potOdds = toCall / (pot + toCall);
  if (legal.canRaise && strength > 0.86 && rng() < 0.75) {
    return { type: 'raise', to: clamp(hand.currentBet * 2.5 + pot * 0.3) };
  }
  if (strength > potOdds + 0.12 || (toCall <= hand.bigBlind && strength > 0.28)) {
    return { type: 'call' };
  }
  // Occasional loose call so bots are not perfectly predictable.
  if (toCall <= hand.bigBlind * 2 && rng() < 0.12) return { type: 'call' };
  return { type: 'fold' };
}
