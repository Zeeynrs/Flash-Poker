import { describe, expect, it } from 'vitest';
import { formatRankLabel } from '../src/cards';
import type { Card, Rank, Suit } from '../src/types';
import {
  dealVideoPoker,
  drawVideoPoker,
  evaluateVideoPokerHand,
  toggleVideoPokerHold,
  videoPokerPayout,
  videoPokerStake,
} from '../src/videoPoker';

function c(rank: Rank, suit: Suit): Card {
  return { id: `${formatRankLabel(rank)}${suit}`, rank, suit };
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('evaluateVideoPokerHand', () => {
  it.each([
    ['royal_flush', [c(10, 'H'), c(11, 'H'), c(12, 'H'), c(13, 'H'), c(14, 'H')]],
    ['straight_flush', [c(5, 'S'), c(6, 'S'), c(7, 'S'), c(8, 'S'), c(9, 'S')]],
    ['straight_flush', [c(14, 'D'), c(15, 'D'), c(3, 'D'), c(4, 'D'), c(5, 'D')]],
    ['four_kind', [c(9, 'S'), c(9, 'H'), c(9, 'C'), c(9, 'D'), c(4, 'S')]],
    ['full_house', [c(13, 'S'), c(13, 'H'), c(13, 'C'), c(15, 'D'), c(15, 'S')]],
    ['flush', [c(3, 'C'), c(7, 'C'), c(9, 'C'), c(12, 'C'), c(15, 'C')]],
    ['straight', [c(14, 'S'), c(15, 'H'), c(3, 'C'), c(4, 'D'), c(5, 'S')]],
    ['straight', [c(10, 'S'), c(11, 'H'), c(12, 'C'), c(13, 'D'), c(14, 'S')]],
    ['three_kind', [c(4, 'S'), c(4, 'H'), c(4, 'C'), c(9, 'D'), c(14, 'S')]],
    ['two_pair', [c(9, 'C'), c(9, 'D'), c(13, 'H'), c(13, 'C'), c(4, 'S')]],
    ['jacks_or_better', [c(11, 'C'), c(11, 'D'), c(3, 'H'), c(8, 'C'), c(5, 'S')]],
  ] as const)('recognises %s', (expected, cards) => {
    expect(evaluateVideoPokerHand(cards)).toBe(expected);
  });

  it('pays nothing for a low pair, high card, or a wrap-around straight', () => {
    expect(evaluateVideoPokerHand([c(10, 'C'), c(10, 'D'), c(3, 'H'), c(8, 'C'), c(5, 'S')])).toBeNull();
    expect(evaluateVideoPokerHand([c(14, 'C'), c(10, 'D'), c(3, 'H'), c(8, 'C'), c(5, 'S')])).toBeNull();
    expect(evaluateVideoPokerHand([c(12, 'C'), c(13, 'D'), c(14, 'H'), c(15, 'C'), c(3, 'S')])).toBeNull();
  });
});

describe('payouts', () => {
  it('scales with bet level and gives the royal bonus only at max bet', () => {
    expect(videoPokerStake(5)).toBe(50);
    expect(videoPokerPayout('jacks_or_better', 1)).toBe(10);
    expect(videoPokerPayout('two_pair', 5)).toBe(100);
    expect(videoPokerPayout('royal_flush', 4)).toBe(10_000);
    expect(videoPokerPayout('royal_flush', 5)).toBe(40_000);
    expect(videoPokerPayout(null, 5)).toBe(0);
  });
});

describe('deal / hold / draw', () => {
  it('keeps held cards, replaces the rest from the same deck, and scores the result', () => {
    const dealt = dealVideoPoker(3, seeded(42));
    expect(dealt.phase).toBe('holding');
    expect(dealt.hand).toHaveLength(5);
    expect(dealt.deck).toHaveLength(47);

    const held = toggleVideoPokerHold(toggleVideoPokerHold(dealt, 0), 3);
    expect(held.held).toEqual([true, false, false, true, false]);

    const done = drawVideoPoker(held);
    expect(done.phase).toBe('result');
    expect(done.hand[0]).toEqual(dealt.hand[0]);
    expect(done.hand[3]).toEqual(dealt.hand[3]);
    expect(done.hand[1]).toEqual(dealt.deck[0]);
    expect(done.hand[2]).toEqual(dealt.deck[1]);
    expect(done.hand[4]).toEqual(dealt.deck[2]);
    expect(done.payout).toBe(videoPokerPayout(done.result, 3));

    const ids = new Set(done.hand.map((card) => card.id));
    expect(ids.size).toBe(5);
    // Drawing again does nothing.
    expect(drawVideoPoker(done)).toBe(done);
  });
});
