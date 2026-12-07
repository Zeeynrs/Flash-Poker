import { describe, expect, it } from 'vitest';
import type { Card, Rank, Suit } from '../src/types';
import { formatRankLabel } from '../src/cards';
import {
  FIVE_CARD_STRENGTH,
  canBeatCombo,
  describeCombo,
  evaluateCombo,
  isBombCut,
} from '../src/combos';

function card(rank: Rank, suit: Suit, idOverride?: string): Card {
  return {
    id: idOverride ?? `${formatRankLabel(rank)}${suit}`,
    rank,
    suit,
  };
}

describe('combos evaluator & comparator', () => {
  describe('input validation', () => {
    it('returns null for invalid lengths (0 or 6)', () => {
      expect(evaluateCombo([], 'ranked')).toBeNull();
      expect(
        evaluateCombo(
          [card(3, 'D'), card(4, 'D'), card(5, 'D'), card(6, 'D'), card(7, 'D'), card(8, 'D')],
          'ranked',
        ),
      ).toBeNull();
    });

    it('returns null for duplicate card IDs', () => {
      expect(evaluateCombo([card(7, 'S'), card(7, 'S')], 'ranked')).toBeNull();
      expect(
        evaluateCombo(
          [card(5, 'D'), card(5, 'C'), card(5, 'H'), card(5, 'H', '5H'), card(9, 'S')],
          'ranked',
        ),
      ).toBeNull();
    });

    it('rejects invalid 2, 3, 4, and 5 card hands', () => {
      expect(evaluateCombo([card(7, 'D'), card(8, 'S')], 'ranked')).toBeNull();
      expect(evaluateCombo([card(7, 'D'), card(7, 'C'), card(8, 'S')], 'ranked')).toBeNull();
      expect(
        evaluateCombo([card(7, 'D'), card(7, 'C'), card(7, 'H'), card(8, 'S')], 'ranked'),
      ).toBeNull();
      expect(
        evaluateCombo([card(7, 'D'), card(7, 'C'), card(8, 'H'), card(8, 'S')], 'ranked'),
      ).toBeNull();
      // 5-card 4+1 kicker MUST return null
      expect(
        evaluateCombo(
          [card(9, 'D'), card(9, 'C'), card(9, 'H'), card(9, 'S'), card(14, 'D')],
          'ranked',
        ),
      ).toBeNull();
      // Random non-combo 5 cards
      expect(
        evaluateCombo(
          [card(3, 'D'), card(5, 'C'), card(8, 'H'), card(11, 'S'), card(14, 'D')],
          'ranked',
        ),
      ).toBeNull();
    });
  });

  describe('single, pair, tris', () => {
    it('evaluates single and compares in ranked vs unranked modes', () => {
      const sevenS = evaluateCombo([card(7, 'S')], 'ranked')!;
      const sevenD = evaluateCombo([card(7, 'D')], 'ranked')!;
      const eightD = evaluateCombo([card(8, 'D')], 'ranked')!;

      expect(sevenS.type).toBe('single');
      expect(eightD.primaryRank).toBe(8);
      expect(canBeatCombo(eightD, sevenS, 'ranked')).toBe(true);
      expect(canBeatCombo(eightD, sevenS, 'unranked')).toBe(true);
      expect(canBeatCombo(sevenS, sevenD, 'ranked')).toBe(true);
      expect(canBeatCombo(sevenD, sevenS, 'ranked')).toBe(false);
      expect(canBeatCombo(sevenS, sevenD, 'unranked')).toBe(false);
    });

    it('evaluates pair and uses highest suit in ranked mode only', () => {
      const pair7SD = evaluateCombo([card(7, 'D'), card(7, 'S')], 'ranked')!;
      const pair7HC = evaluateCombo([card(7, 'C'), card(7, 'H')], 'ranked')!;
      const pair9DC = evaluateCombo([card(9, 'D'), card(9, 'C')], 'ranked')!;

      expect(pair7SD.type).toBe('pair');
      expect(pair7SD.primaryRank).toBe(7);
      expect(pair7SD.primarySuit).toBe('S');
      expect(canBeatCombo(pair9DC, pair7SD, 'unranked')).toBe(true);
      expect(canBeatCombo(pair7SD, pair7HC, 'ranked')).toBe(true);
      expect(canBeatCombo(pair7HC, pair7SD, 'ranked')).toBe(false);
      expect(canBeatCombo(pair7SD, pair7HC, 'unranked')).toBe(false);
    });

    it('evaluates tris and compares primaryRank', () => {
      const trisK = evaluateCombo([card(13, 'D'), card(13, 'C'), card(13, 'H')], 'ranked')!;
      const trisQ = evaluateCombo([card(12, 'D'), card(12, 'C'), card(12, 'S')], 'ranked')!;

      expect(trisK.type).toBe('tris');
      expect(trisK.primaryRank).toBe(13);
      expect(canBeatCombo(trisK, trisQ, 'ranked')).toBe(true);
      expect(canBeatCombo(trisK, trisQ, 'unranked')).toBe(true);
      expect(canBeatCombo(trisQ, trisK, 'ranked')).toBe(false);
    });

    it('rejects cross-category comparisons between single, pair, tris', () => {
      const single2 = evaluateCombo([card(15, 'S')], 'ranked')!;
      const pair3 = evaluateCombo([card(3, 'D'), card(3, 'C')], 'ranked')!;
      const tris4 = evaluateCombo([card(4, 'D'), card(4, 'C'), card(4, 'H')], 'ranked')!;

      expect(canBeatCombo(pair3, single2, 'ranked')).toBe(false);
      expect(canBeatCombo(tris4, pair3, 'ranked')).toBe(false);
      expect(canBeatCombo(tris4, single2, 'ranked')).toBe(false);
    });
  });

  describe('straight', () => {
    it('accepts 3-4-5-6-7, 10-J-Q-K-A, and J-Q-K-A-2 (highest straight)', () => {
      const low = evaluateCombo(
        [card(3, 'D'), card(4, 'C'), card(5, 'H'), card(6, 'S'), card(7, 'D')],
        'ranked',
      );
      const broadway = evaluateCombo(
        [card(10, 'D'), card(11, 'C'), card(12, 'H'), card(13, 'S'), card(14, 'D')],
        'ranked',
      );
      const highest = evaluateCombo(
        [card(11, 'D'), card(12, 'C'), card(13, 'H'), card(14, 'S'), card(15, 'C')],
        'ranked',
      );

      expect(low?.type).toBe('straight');
      expect(low?.primaryRank).toBe(7);
      expect(broadway?.type).toBe('straight');
      expect(broadway?.primaryRank).toBe(14);
      expect(highest?.type).toBe('straight');
      expect(highest?.primaryRank).toBe(15);

      expect(canBeatCombo(highest!, broadway!, 'unranked')).toBe(true);
      expect(canBeatCombo(broadway!, low!, 'unranked')).toBe(true);
    });

    it('rejects A-2-3-4-5, 2-3-4-5-6, and Q-K-A-2-3 wrap-arounds', () => {
      expect(
        evaluateCombo(
          [card(14, 'D'), card(15, 'C'), card(3, 'H'), card(4, 'S'), card(5, 'D')],
          'ranked',
        ),
      ).toBeNull();
      expect(
        evaluateCombo(
          [card(15, 'D'), card(3, 'C'), card(4, 'H'), card(5, 'S'), card(6, 'D')],
          'ranked',
        ),
      ).toBeNull();
      expect(
        evaluateCombo(
          [card(12, 'D'), card(13, 'C'), card(14, 'H'), card(15, 'S'), card(3, 'D')],
          'ranked',
        ),
      ).toBeNull();
    });

    it('breaks straight ties by highest card suit only in ranked mode', () => {
      const straight7S = evaluateCombo(
        [card(3, 'D'), card(4, 'C'), card(5, 'H'), card(6, 'D'), card(7, 'S')],
        'ranked',
      )!;
      const straight7D = evaluateCombo(
        [card(3, 'S'), card(4, 'H'), card(5, 'C'), card(6, 'S'), card(7, 'D')],
        'ranked',
      )!;

      expect(canBeatCombo(straight7S, straight7D, 'ranked')).toBe(true);
      expect(canBeatCombo(straight7D, straight7S, 'ranked')).toBe(false);
      expect(canBeatCombo(straight7S, straight7D, 'unranked')).toBe(false);
    });
  });

  describe('flush', () => {
    it('compares suit first in ranked mode and ranks descending in unranked mode', () => {
      const flushSpadeLow = evaluateCombo(
        [card(14, 'S'), card(9, 'S'), card(7, 'S'), card(5, 'S'), card(3, 'S')],
        'ranked',
      )!;
      const flushDiamondHigh = evaluateCombo(
        [card(15, 'D'), card(13, 'D'), card(12, 'D'), card(11, 'D'), card(9, 'D')],
        'ranked',
      )!;
      const flushSpadeHigh = evaluateCombo(
        [card(15, 'S'), card(13, 'S'), card(12, 'S'), card(11, 'S'), card(9, 'S')],
        'ranked',
      )!;

      expect(flushSpadeLow.type).toBe('flush');
      // Ranked: suit first (♠ > ♦)
      expect(canBeatCombo(flushSpadeLow, flushDiamondHigh, 'ranked')).toBe(true);
      expect(canBeatCombo(flushDiamondHigh, flushSpadeLow, 'ranked')).toBe(false);
      // Ranked same suit: tieBreakerRanks descending
      expect(canBeatCombo(flushSpadeHigh, flushSpadeLow, 'ranked')).toBe(true);

      // Unranked: ranks descending directly
      expect(canBeatCombo(flushDiamondHigh, flushSpadeLow, 'unranked')).toBe(true);
      expect(canBeatCombo(flushSpadeLow, flushDiamondHigh, 'unranked')).toBe(false);
    });

    it('returns false in unranked mode when two flushes have identical ranks', () => {
      const flushD = evaluateCombo(
        [card(13, 'D'), card(12, 'D'), card(11, 'D'), card(9, 'D'), card(4, 'D')],
        'unranked',
      )!;
      const flushS = evaluateCombo(
        [card(13, 'S'), card(12, 'S'), card(11, 'S'), card(9, 'S'), card(4, 'S')],
        'unranked',
      )!;

      expect(canBeatCombo(flushS, flushD, 'unranked')).toBe(false);
      expect(canBeatCombo(flushS, flushD, 'ranked')).toBe(true);
    });
  });

  describe('full house', () => {
    it('compares tris rank regardless of pair rank or card order', () => {
      const fh8 = evaluateCombo(
        [card(15, 'S'), card(8, 'D'), card(8, 'C'), card(15, 'D'), card(8, 'H')],
        'ranked',
      )!;
      const fh7 = evaluateCombo(
        [card(7, 'D'), card(7, 'C'), card(7, 'S'), card(14, 'H'), card(14, 'S')],
        'ranked',
      )!;
      const fhK = evaluateCombo(
        [card(3, 'D'), card(3, 'C'), card(13, 'D'), card(13, 'C'), card(13, 'H')],
        'ranked',
      )!;
      const fhJ = evaluateCombo(
        [card(11, 'D'), card(11, 'C'), card(11, 'H'), card(15, 'C'), card(15, 'H')],
        'ranked',
      )!;

      expect(fh8.type).toBe('full_house');
      expect(fh8.primaryRank).toBe(8);
      expect(fh7.primaryRank).toBe(7);
      expect(fhK.primaryRank).toBe(13);
      expect(fhJ.primaryRank).toBe(11);
      expect(canBeatCombo(fh8, fh7, 'ranked')).toBe(true);
      expect(canBeatCombo(fh8, fh7, 'unranked')).toBe(true);
      expect(canBeatCombo(fh7, fh8, 'ranked')).toBe(false);
      expect(canBeatCombo(fhK, fhJ, 'unranked')).toBe(true);
    });
  });

  describe('5-card hierarchy & straight flush', () => {
    it('orders FIVE_CARD_STRENGTH as straight < flush < full_house < straight_flush', () => {
      expect(FIVE_CARD_STRENGTH.straight).toBeLessThan(FIVE_CARD_STRENGTH.flush);
      expect(FIVE_CARD_STRENGTH.flush).toBeLessThan(FIVE_CARD_STRENGTH.full_house);
      expect(FIVE_CARD_STRENGTH.full_house).toBeLessThan(FIVE_CARD_STRENGTH.straight_flush);
    });

    it('compares across 5-card categories properly', () => {
      const straight = evaluateCombo(
        [card(11, 'D'), card(12, 'C'), card(13, 'H'), card(14, 'S'), card(15, 'C')],
        'ranked',
      )!;
      const flush = evaluateCombo(
        [card(3, 'D'), card(5, 'D'), card(7, 'D'), card(9, 'D'), card(11, 'D')],
        'ranked',
      )!;
      const fullHouse = evaluateCombo(
        [card(3, 'D'), card(3, 'C'), card(3, 'H'), card(4, 'D'), card(4, 'C')],
        'ranked',
      )!;
      const straightFlushLow = evaluateCombo(
        [card(3, 'D'), card(4, 'D'), card(5, 'D'), card(6, 'D'), card(7, 'D')],
        'ranked',
      )!;
      const straightFlushLowSpade = evaluateCombo(
        [card(3, 'S'), card(4, 'S'), card(5, 'S'), card(6, 'S'), card(7, 'S')],
        'ranked',
      )!;
      const straightFlushHigh = evaluateCombo(
        [card(10, 'C'), card(11, 'C'), card(12, 'C'), card(13, 'C'), card(14, 'C')],
        'ranked',
      )!;
      const fourKind = evaluateCombo(
        [card(15, 'D'), card(15, 'C'), card(15, 'H'), card(15, 'S')],
        'ranked',
      )!;

      expect(straightFlushLow.type).toBe('straight_flush');
      expect(canBeatCombo(flush, straight, 'ranked')).toBe(true);
      expect(canBeatCombo(straight, flush, 'ranked')).toBe(false);
      expect(canBeatCombo(fullHouse, flush, 'ranked')).toBe(true);
      expect(canBeatCombo(flush, fullHouse, 'ranked')).toBe(false);

      // Straight flush beats straight, flush, full house, and four_kind
      expect(canBeatCombo(straightFlushLow, straight, 'unranked')).toBe(true);
      expect(canBeatCombo(straightFlushLow, flush, 'unranked')).toBe(true);
      expect(canBeatCombo(straightFlushLow, fullHouse, 'unranked')).toBe(true);
      expect(canBeatCombo(straightFlushLow, fourKind, 'unranked')).toBe(true);

      // Two straight flushes compare rank first, then suit only if ranked
      expect(canBeatCombo(straightFlushHigh, straightFlushLowSpade, 'ranked')).toBe(true);
      expect(canBeatCombo(straightFlushHigh, straightFlushLowSpade, 'unranked')).toBe(true);
      expect(canBeatCombo(straightFlushLowSpade, straightFlushLow, 'ranked')).toBe(true);
      expect(canBeatCombo(straightFlushLowSpade, straightFlushLow, 'unranked')).toBe(false);
    });
  });

  describe('four of a kind & bomb rules', () => {
    it('evaluates pure 4-card four_kind and handles bomb rules accurately', () => {
      const four7 = evaluateCombo(
        [card(7, 'D'), card(7, 'C'), card(7, 'H'), card(7, 'S')],
        'ranked',
      )!;
      const fourK = evaluateCombo(
        [card(13, 'D'), card(13, 'C'), card(13, 'H'), card(13, 'S')],
        'ranked',
      )!;
      const single2D = evaluateCombo([card(15, 'D')], 'ranked')!;
      const single2S = evaluateCombo([card(15, 'S')], 'ranked')!;
      const singleAS = evaluateCombo([card(14, 'S')], 'ranked')!;
      const pair2 = evaluateCombo([card(15, 'D'), card(15, 'S')], 'ranked')!;
      const straight = evaluateCombo(
        [card(3, 'D'), card(4, 'C'), card(5, 'H'), card(6, 'S'), card(7, 'D')],
        'ranked',
      )!;
      const flush = evaluateCombo(
        [card(3, 'D'), card(5, 'D'), card(7, 'D'), card(9, 'D'), card(11, 'D')],
        'ranked',
      )!;
      const fullHouse = evaluateCombo(
        [card(3, 'D'), card(3, 'C'), card(3, 'H'), card(4, 'D'), card(4, 'C')],
        'ranked',
      )!;
      const straightFlush = evaluateCombo(
        [card(3, 'C'), card(4, 'C'), card(5, 'C'), card(6, 'C'), card(7, 'C')],
        'ranked',
      )!;

      expect(four7.type).toBe('four_kind');
      expect(canBeatCombo(fourK, four7, 'ranked')).toBe(true);
      expect(canBeatCombo(four7, fourK, 'ranked')).toBe(false);

      // Four of a kind bombs single 2
      expect(canBeatCombo(four7, single2D, 'ranked')).toBe(true);
      expect(canBeatCombo(four7, single2S, 'unranked')).toBe(true);

      // Four of a kind CANNOT beat single A, pair 2, straight, flush, full house, straight flush
      expect(canBeatCombo(fourK, singleAS, 'ranked')).toBe(false);
      expect(canBeatCombo(fourK, pair2, 'ranked')).toBe(false);
      expect(canBeatCombo(fourK, straight, 'ranked')).toBe(false);
      expect(canBeatCombo(fourK, flush, 'ranked')).toBe(false);
      expect(canBeatCombo(fourK, fullHouse, 'ranked')).toBe(false);
      expect(canBeatCombo(fourK, straightFlush, 'ranked')).toBe(false);

      // Straight flush bombs single 2, CANNOT beat pair 2 or single A
      expect(canBeatCombo(straightFlush, single2S, 'ranked')).toBe(true);
      expect(canBeatCombo(straightFlush, pair2, 'ranked')).toBe(false);
      expect(canBeatCombo(straightFlush, singleAS, 'ranked')).toBe(false);

      // Normal combos cannot beat four_kind
      expect(canBeatCombo(fullHouse, four7, 'ranked')).toBe(false);

      // isBombCut checks
      expect(isBombCut(four7, single2S)).toBe(true);
      expect(isBombCut(straightFlush, single2D)).toBe(true);
      expect(isBombCut(fourK, four7)).toBe(false);
      expect(isBombCut(fourK, pair2)).toBe(false);
      expect(isBombCut(fourK, singleAS)).toBe(false);
      expect(isBombCut(straightFlush, fullHouse)).toBe(false);
      expect(isBombCut(straightFlush, fourK)).toBe(false);
    });
  });

  describe('describeCombo', () => {
    it('formats Indonesian combination labels', () => {
      expect(describeCombo(evaluateCombo([card(3, 'S')], 'ranked')!)).toBe('3♠');
      expect(describeCombo(evaluateCombo([card(9, 'D'), card(9, 'S')], 'ranked')!)).toBe('Pair 9');
      expect(
        describeCombo(evaluateCombo([card(13, 'D'), card(13, 'C'), card(13, 'H')], 'ranked')!),
      ).toBe('Tris K');
      expect(
        describeCombo(
          evaluateCombo(
            [card(11, 'D'), card(12, 'C'), card(13, 'H'), card(14, 'S'), card(15, 'C')],
            'ranked',
          )!,
        ),
      ).toBe('Straight 2');
      expect(
        describeCombo(
          evaluateCombo(
            [card(3, 'S'), card(5, 'S'), card(7, 'S'), card(9, 'S'), card(11, 'S')],
            'ranked',
          )!,
        ),
      ).toBe('Flush ♠');
      expect(
        describeCombo(
          evaluateCombo(
            [card(8, 'D'), card(8, 'C'), card(8, 'H'), card(4, 'D'), card(4, 'C')],
            'ranked',
          )!,
        ),
      ).toBe('Full House 8');
      expect(
        describeCombo(
          evaluateCombo([card(13, 'D'), card(13, 'C'), card(13, 'H'), card(13, 'S')], 'ranked')!,
        ),
      ).toBe('Bom 4×K');
      expect(
        describeCombo(
          evaluateCombo(
            [card(10, 'H'), card(11, 'H'), card(12, 'H'), card(13, 'H'), card(14, 'H')],
            'ranked',
          )!,
        ),
      ).toBe('Straight Flush A');
    });
  });
});
