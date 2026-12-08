import { describe, expect, it } from 'vitest';
import {
  CARD_3_SPADE_ID,
  createDeck,
  formatCardLabel,
  shuffleDeck,
  sortCardsByRank,
  sortCardsBySuit,
} from '../src/cards';

describe('cards model', () => {
  it('creates 52 unique cards without jokers', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck.map((c) => c.id)).size).toBe(52);
    expect(deck.some((c) => c.id === CARD_3_SPADE_ID)).toBe(true);
  });

  it('sorts by rank ascending (3..A..2) then suit (D<C<H<S)', () => {
    const unsorted = [
      { id: '2D', rank: 15, suit: 'D' },
      { id: '3S', rank: 3, suit: 'S' },
      { id: '3D', rank: 3, suit: 'D' },
      { id: 'AC', rank: 14, suit: 'C' },
    ] as const;
    expect(sortCardsByRank([...unsorted]).map((c) => c.id)).toEqual(['3D', '3S', 'AC', '2D']);
    expect(sortCardsByRank([...unsorted], true).map((c) => c.id)).toEqual(['2D', '3D', '3S', 'AC']);
  });

  it('sorts by suit (D<C<H<S) then rank ascending', () => {
    const unsorted = [
      { id: '2D', rank: 15, suit: 'D' },
      { id: '3S', rank: 3, suit: 'S' },
      { id: '5D', rank: 5, suit: 'D' },
    ] as const;
    expect(sortCardsBySuit([...unsorted]).map((c) => c.id)).toEqual(['5D', '2D', '3S']);
  });

  it('shuffles without losing or duplicating cards and formats labels', () => {
    const deck = createDeck();
    const shuffled = shuffleDeck(deck, () => 0.42);
    expect(shuffled).toHaveLength(52);
    expect(new Set(shuffled.map((c) => c.id)).size).toBe(52);
    expect(formatCardLabel({ id: '3S', rank: 3, suit: 'S' })).toBe('3♠');
    expect(formatCardLabel({ id: '2H', rank: 15, suit: 'H' })).toBe('2♥');
  });
});
