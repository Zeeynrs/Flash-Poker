import { createDeck, shuffleDeck } from './cards';
import type { Card } from './types';

/**
 * Video Poker — "Jacks or Better" (single 52-card deck, one draw).
 * Rank values in `Card` follow Capsa order (3..14=A, 15='2'); poker treats '2' as the lowest card.
 */

export type VideoPokerHand =
  | 'royal_flush'
  | 'straight_flush'
  | 'four_kind'
  | 'full_house'
  | 'flush'
  | 'straight'
  | 'three_kind'
  | 'two_pair'
  | 'jacks_or_better';

export const VIDEO_POKER_HANDS: readonly VideoPokerHand[] = [
  'royal_flush',
  'straight_flush',
  'four_kind',
  'full_house',
  'flush',
  'straight',
  'three_kind',
  'two_pair',
  'jacks_or_better',
];

export const VIDEO_POKER_HAND_LABELS: Readonly<Record<VideoPokerHand, string>> = {
  royal_flush: 'Royal Flush',
  straight_flush: 'Straight Flush',
  four_kind: 'Four of a Kind',
  full_house: 'Full House',
  flush: 'Flush',
  straight: 'Straight',
  three_kind: 'Three of a Kind',
  two_pair: 'Two Pair',
  jacks_or_better: 'Jacks or Better',
};

/** Chips per bet level; the player bets 1–5 levels. */
export const VIDEO_POKER_BET_UNIT = 10;
export const VIDEO_POKER_MAX_LEVEL = 5;

/** Multipliers per bet level (1..5). Royal Flush pays a bonus at max bet (4000 instead of 1250). */
const PAY_MULTIPLIER: Readonly<Record<VideoPokerHand, number>> = {
  royal_flush: 250,
  straight_flush: 50,
  four_kind: 25,
  full_house: 9,
  flush: 6,
  straight: 4,
  three_kind: 3,
  two_pair: 2,
  jacks_or_better: 1,
};

/** Total chips returned for `hand` at `betLevel` (stake included, as in a paytable). */
export function videoPokerPayout(hand: VideoPokerHand | null, betLevel: number): number {
  if (!hand) return 0;
  const level = Math.min(VIDEO_POKER_MAX_LEVEL, Math.max(1, Math.floor(betLevel)));
  const coins =
    hand === 'royal_flush' && level === VIDEO_POKER_MAX_LEVEL ? 4000 : PAY_MULTIPLIER[hand] * level;
  return coins * VIDEO_POKER_BET_UNIT;
}

/** Poker value 2..14 (A high); Capsa stores '2' as rank 15. */
export function pokerValue(card: Card): number {
  return card.rank === 15 ? 2 : card.rank;
}

/** Classify five cards for Jacks or Better; `null` means no paying hand. */
export function evaluateVideoPokerHand(cards: readonly Card[]): VideoPokerHand | null {
  if (cards.length !== 5) return null;
  const values = cards.map(pokerValue).sort((a, b) => a - b);
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);

  const isFlush = cards.every((c) => c.suit === cards[0]!.suit);
  const unique = counts.size === 5;
  const isWheel = unique && values.join(',') === '2,3,4,5,14';
  const isStraight = unique && (values[4]! - values[0]! === 4 || isWheel);

  if (isStraight && isFlush) {
    return values[0] === 10 ? 'royal_flush' : 'straight_flush';
  }
  if (groups[0]![1] === 4) return 'four_kind';
  if (groups[0]![1] === 3 && groups[1]![1] === 2) return 'full_house';
  if (isFlush) return 'flush';
  if (isStraight) return 'straight';
  if (groups[0]![1] === 3) return 'three_kind';
  if (groups[0]![1] === 2 && groups[1]![1] === 2) return 'two_pair';
  if (groups[0]![1] === 2 && groups[0]![0] >= 11) return 'jacks_or_better';
  return null;
}

export type VideoPokerPhase = 'betting' | 'holding' | 'result';

export interface VideoPokerState {
  phase: VideoPokerPhase;
  betLevel: number;
  deck: Card[];
  hand: Card[];
  held: boolean[];
  /** Hand currently formed by `hand` (preview while holding, final after the draw). */
  result: VideoPokerHand | null;
  /** Chips paid for the finished hand (0 until the draw). */
  payout: number;
}

export function createVideoPokerState(betLevel = VIDEO_POKER_MAX_LEVEL): VideoPokerState {
  return { phase: 'betting', betLevel, deck: [], hand: [], held: [], result: null, payout: 0 };
}

export function videoPokerStake(betLevel: number): number {
  return Math.min(VIDEO_POKER_MAX_LEVEL, Math.max(1, Math.floor(betLevel))) * VIDEO_POKER_BET_UNIT;
}

/** Shuffle a fresh deck and deal five cards. The caller takes the stake from the wallet first. */
export function dealVideoPoker(betLevel: number, rng: () => number = Math.random): VideoPokerState {
  const level = Math.min(VIDEO_POKER_MAX_LEVEL, Math.max(1, Math.floor(betLevel)));
  const deck = shuffleDeck(createDeck(), rng);
  const hand = deck.slice(0, 5);
  return {
    phase: 'holding',
    betLevel: level,
    deck: deck.slice(5),
    hand,
    held: [false, false, false, false, false],
    result: evaluateVideoPokerHand(hand),
    payout: 0,
  };
}

export function toggleVideoPokerHold(state: VideoPokerState, index: number): VideoPokerState {
  if (state.phase !== 'holding' || index < 0 || index >= state.hand.length) return state;
  const held = state.held.map((h, i) => (i === index ? !h : h));
  return { ...state, held };
}

/** Replace every card that is not held, score the final hand and compute the payout. */
export function drawVideoPoker(state: VideoPokerState): VideoPokerState {
  if (state.phase !== 'holding') return state;
  const deck = [...state.deck];
  const hand = state.hand.map((card, i) => (state.held[i] ? card : deck.shift()!));
  const result = evaluateVideoPokerHand(hand);
  return {
    ...state,
    phase: 'result',
    deck,
    hand,
    result,
    payout: videoPokerPayout(result, state.betLevel),
  };
}
