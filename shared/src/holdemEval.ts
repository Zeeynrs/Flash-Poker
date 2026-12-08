import type { Card } from './types';
import { pokerValue } from './videoPoker';

/** Standard poker hand categories, weakest first. */
export type PokerCategory =
  | 'high_card'
  | 'one_pair'
  | 'two_pair'
  | 'three_kind'
  | 'straight'
  | 'flush'
  | 'full_house'
  | 'four_kind'
  | 'straight_flush';

const CATEGORY_ORDER: readonly PokerCategory[] = [
  'high_card',
  'one_pair',
  'two_pair',
  'three_kind',
  'straight',
  'flush',
  'full_house',
  'four_kind',
  'straight_flush',
];

export interface PokerHandValue {
  category: PokerCategory;
  /** Comparison key: category index, then tie-break values (high to low). */
  score: number[];
  /** The five cards that make the hand. */
  cards: Card[];
  label: string;
}

const VALUE_NAMES: Record<number, string> = {
  2: '2',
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
};

function name(v: number): string {
  return VALUE_NAMES[v] ?? String(v);
}

function evaluateFive(cards: Card[]): PokerHandValue {
  const values = cards.map(pokerValue).sort((a, b) => b - a);
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  // Groups by count desc, then value desc.
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const flush = cards.every((c) => c.suit === cards[0]!.suit);
  const unique = counts.size === 5;
  const wheel = unique && values[0] === 14 && values[1] === 5 && values[4] === 2;
  const straight = unique && (values[0]! - values[4]! === 4 || wheel);
  const straightHigh = wheel ? 5 : values[0]!;

  let category: PokerCategory;
  let tiebreak: number[];
  let label: string;

  if (straight && flush) {
    category = 'straight_flush';
    tiebreak = [straightHigh];
    label = straightHigh === 14 ? 'Royal Flush' : `Straight Flush ${name(straightHigh)}`;
  } else if (groups[0]![1] === 4) {
    category = 'four_kind';
    tiebreak = [groups[0]![0], groups[1]![0]];
    label = `Four of a Kind ${name(groups[0]![0])}`;
  } else if (groups[0]![1] === 3 && groups[1]![1] === 2) {
    category = 'full_house';
    tiebreak = [groups[0]![0], groups[1]![0]];
    label = `Full House ${name(groups[0]![0])} & ${name(groups[1]![0])}`;
  } else if (flush) {
    category = 'flush';
    tiebreak = values;
    label = `Flush ${name(values[0]!)}`;
  } else if (straight) {
    category = 'straight';
    tiebreak = [straightHigh];
    label = `Straight ${name(straightHigh)}`;
  } else if (groups[0]![1] === 3) {
    category = 'three_kind';
    tiebreak = [groups[0]![0], ...groups.slice(1).map((g) => g[0])];
    label = `Three of a Kind ${name(groups[0]![0])}`;
  } else if (groups[0]![1] === 2 && groups[1]![1] === 2) {
    category = 'two_pair';
    tiebreak = [groups[0]![0], groups[1]![0], groups[2]![0]];
    label = `Two Pair ${name(groups[0]![0])} & ${name(groups[1]![0])}`;
  } else if (groups[0]![1] === 2) {
    category = 'one_pair';
    tiebreak = [groups[0]![0], ...groups.slice(1).map((g) => g[0])];
    label = `Pair ${name(groups[0]![0])}`;
  } else {
    category = 'high_card';
    tiebreak = values;
    label = `Kartu tertinggi ${name(values[0]!)}`;
  }

  return { category, score: [CATEGORY_ORDER.indexOf(category), ...tiebreak], cards, label };
}

export function comparePokerHands(a: PokerHandValue, b: PokerHandValue): number {
  const len = Math.max(a.score.length, b.score.length);
  for (let i = 0; i < len; i++) {
    const diff = (a.score[i] ?? 0) - (b.score[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** Best five-card hand from 5–7 cards. */
export function evaluateBestHand(cards: readonly Card[]): PokerHandValue {
  if (cards.length < 5) throw new Error('Need at least 5 cards');
  let best: PokerHandValue | null = null;
  const n = cards.length;
  for (let a = 0; a < n - 4; a++)
    for (let b = a + 1; b < n - 3; b++)
      for (let c = b + 1; c < n - 2; c++)
        for (let d = c + 1; d < n - 1; d++)
          for (let e = d + 1; e < n; e++) {
            const value = evaluateFive([cards[a]!, cards[b]!, cards[c]!, cards[d]!, cards[e]!]);
            if (!best || comparePokerHands(value, best) > 0) best = value;
          }
  return best!;
}

export function pokerCategoryIndex(category: PokerCategory): number {
  return CATEGORY_ORDER.indexOf(category);
}
