import { describe, expect, it } from 'vitest';
import type { Card, Rank, Suit } from '../src/types';
import { formatRankLabel } from '../src/cards';
import {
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

  describe('3-card straight flush (beruntun 3 kartu kembang sama)', () => {
    it('accepts 3 consecutive same-suit cards from 3-4-5 up to K-A-2 and rejects mixed suits or wrap-arounds', () => {
      const low = evaluateCombo([card(3, 'D'), card(4, 'D'), card(5, 'D')], 'ranked');
      const high = evaluateCombo([card(13, 'S'), card(14, 'S'), card(15, 'S')], 'ranked');

      expect(low?.type).toBe('straight_3');
      expect(low?.primaryRank).toBe(5);
      expect(low?.primarySuit).toBe('D');
      expect(high?.type).toBe('straight_3');
      expect(high?.primaryRank).toBe(15);

      // Mixed suits rejected
      expect(evaluateCombo([card(4, 'D'), card(5, 'S'), card(6, 'D')], 'ranked')).toBeNull();
      // 2-3-4 is not a run
      expect(evaluateCombo([card(15, 'S'), card(3, 'S'), card(4, 'S')], 'ranked')).toBeNull();
      // When 2 is demoted, K-A-2 and A-2-3 are no longer runs
      expect(evaluateCombo([card(13, 'S'), card(14, 'S'), card(15, 'S')], 'ranked', true)).toBeNull();
      expect(evaluateCombo([card(14, 'S'), card(15, 'S'), card(3, 'S')], 'ranked', true)).toBeNull();
    });

    it('accepts A-2-3 of one suit as the lowest 3-card run', () => {
      const a23 = evaluateCombo([card(15, 'H'), card(3, 'H'), card(14, 'H')], 'ranked')!;
      expect(a23.type).toBe('straight_3');
      expect(a23.cards.map((c) => c.rank)).toEqual([14, 15, 3]);
      expect(a23.primaryRank).toBe(3);
      expect(describeCombo(a23)).toBe('Beruntun A-2-3♥');
      expect(evaluateCombo([card(14, 'H'), card(15, 'S'), card(3, 'H')], 'ranked')).toBeNull();

      const seq345 = evaluateCombo([card(3, 'D'), card(4, 'D'), card(5, 'D')], 'ranked')!;
      expect(canBeatCombo(seq345, a23, 'ranked')).toBe(true);
      expect(canBeatCombo(a23, seq345, 'ranked')).toBe(false);
      const a23S = evaluateCombo([card(14, 'S'), card(15, 'S'), card(3, 'S')], 'ranked')!;
      expect(canBeatCombo(a23S, a23, 'ranked')).toBe(true);
      expect(canBeatCombo(a23S, a23, 'unranked')).toBe(false);

      // Also works as the run of "Beruntun + Pair"
      const withPair = evaluateCombo(
        [card(14, 'C'), card(15, 'C'), card(3, 'C'), card(9, 'D'), card(9, 'H')],
        'ranked',
      )!;
      expect(withPair.type).toBe('straight_flush_pair');
      expect(withPair.primaryRank).toBe(3);
    });

    it('only compares against another straight_3 (cannot cross-beat tris) and respects suitMode', () => {
      const seq5D = evaluateCombo([card(3, 'D'), card(4, 'D'), card(5, 'D')], 'ranked')!;
      const seq5S = evaluateCombo([card(3, 'S'), card(4, 'S'), card(5, 'S')], 'ranked')!;
      const seq6D = evaluateCombo([card(4, 'D'), card(5, 'D'), card(6, 'D')], 'ranked')!;
      const tris3 = evaluateCombo([card(3, 'D'), card(3, 'C'), card(3, 'H')], 'ranked')!;
      const trisA = evaluateCombo([card(14, 'D'), card(14, 'C'), card(14, 'H')], 'ranked')!;
      const single2S = evaluateCombo([card(15, 'S')], 'ranked')!;

      expect(canBeatCombo(seq6D, seq5S, 'ranked')).toBe(true);
      expect(canBeatCombo(seq6D, seq5S, 'unranked')).toBe(true);
      expect(canBeatCombo(seq5S, seq5D, 'ranked')).toBe(true);
      expect(canBeatCombo(seq5S, seq5D, 'unranked')).toBe(false);

      // Same tier as tris, separate tracks: cannot beat each other
      expect(canBeatCombo(seq6D, tris3, 'ranked')).toBe(false);
      expect(canBeatCombo(trisA, seq5D, 'ranked')).toBe(false);

      // straight_3 is NOT a bomb
      expect(canBeatCombo(seq6D, single2S, 'ranked')).toBe(false);
      expect(isBombCut(seq6D, single2S)).toBe(false);
    });
  });

  describe('removed 5-card straight & flush', () => {
    it('rejects 5-card mixed-suit straight and 5-card non-consecutive flush', () => {
      // Mixed-suit straight
      expect(
        evaluateCombo(
          [card(3, 'D'), card(4, 'C'), card(5, 'H'), card(6, 'S'), card(7, 'D')],
          'ranked',
        ),
      ).toBeNull();
      // Non-consecutive flush
      expect(
        evaluateCombo(
          [card(3, 'S'), card(5, 'S'), card(7, 'S'), card(9, 'S'), card(11, 'S')],
          'ranked',
        ),
      ).toBeNull();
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

  describe('straight_flush_pair (beruntun 3 + pair bantalan)', () => {
    it('evaluates 3 consecutive same-suit cards plus a pair, even when sharing a rank', () => {
      const sfPair6 = evaluateCombo(
        [card(4, 'S'), card(5, 'S'), card(6, 'S'), card(13, 'D'), card(13, 'C')],
        'ranked',
      )!;
      const sfPairSharedRank = evaluateCombo(
        [card(4, 'S'), card(5, 'S'), card(6, 'S'), card(6, 'D'), card(6, 'C')],
        'ranked',
      )!;
      const sfPair7D = evaluateCombo(
        [card(5, 'D'), card(6, 'D'), card(7, 'D'), card(3, 'C'), card(3, 'H')],
        'ranked',
      )!;
      const sfPair6D = evaluateCombo(
        [card(4, 'D'), card(5, 'D'), card(6, 'D'), card(14, 'C'), card(14, 'H')],
        'ranked',
      )!;
      const fullHouseA = evaluateCombo(
        [card(14, 'D'), card(14, 'C'), card(14, 'H'), card(3, 'D'), card(3, 'C')],
        'ranked',
      )!;

      expect(sfPair6.type).toBe('straight_flush_pair');
      expect(sfPair6.primaryRank).toBe(6);
      expect(sfPair6.primarySuit).toBe('S');

      expect(sfPairSharedRank.type).toBe('straight_flush_pair');
      expect(sfPairSharedRank.primaryRank).toBe(6);

      // Higher beruntun beats lower regardless of pair rank
      expect(canBeatCombo(sfPair7D, sfPair6, 'ranked')).toBe(true);
      expect(canBeatCombo(sfPair7D, sfPair6, 'unranked')).toBe(true);

      // Equal rank tie-breaks on suit only in ranked mode
      expect(canBeatCombo(sfPair6, sfPair6D, 'ranked')).toBe(true);
      expect(canBeatCombo(sfPair6, sfPair6D, 'unranked')).toBe(false);

      // Separate track from full_house: cannot cross-beat
      expect(canBeatCombo(sfPair7D, fullHouseA, 'ranked')).toBe(false);
      expect(canBeatCombo(fullHouseA, sfPair6D, 'ranked')).toBe(false);
    });
  });

  describe('5-card straight flush & bomb rules', () => {
    it('evaluates 5-card straight_flush strictly within 3..A..2 and treats it as bomb-only', () => {
      const sfLowD = evaluateCombo(
        [card(3, 'D'), card(4, 'D'), card(5, 'D'), card(6, 'D'), card(7, 'D')],
        'ranked',
      )!;
      const sfLowS = evaluateCombo(
        [card(3, 'S'), card(4, 'S'), card(5, 'S'), card(6, 'S'), card(7, 'S')],
        'ranked',
      )!;
      const sfHighest = evaluateCombo(
        [card(11, 'C'), card(12, 'C'), card(13, 'C'), card(14, 'C'), card(15, 'C')],
        'ranked',
      )!;
      const fullHouse = evaluateCombo(
        [card(3, 'D'), card(3, 'C'), card(3, 'H'), card(4, 'D'), card(4, 'C')],
        'ranked',
      )!;
      const sfPair = evaluateCombo(
        [card(4, 'S'), card(5, 'S'), card(6, 'S'), card(13, 'D'), card(13, 'C')],
        'ranked',
      )!;
      const fourK = evaluateCombo(
        [card(13, 'D'), card(13, 'C'), card(13, 'H'), card(13, 'S')],
        'ranked',
      )!;
      const single2S = evaluateCombo([card(15, 'S')], 'ranked')!;
      const singleAS = evaluateCombo([card(14, 'S')], 'ranked')!;
      const pair2 = evaluateCombo([card(15, 'D'), card(15, 'S')], 'ranked')!;

      const sfA5 = evaluateCombo(
        [card(14, 'S'), card(15, 'S'), card(3, 'S'), card(4, 'S'), card(5, 'S')],
        'ranked',
      )!;
      const sf26 = evaluateCombo(
        [card(15, 'S'), card(3, 'S'), card(4, 'S'), card(5, 'S'), card(6, 'S')],
        'ranked',
      )!;
      const sfQK3 = evaluateCombo(
        [card(12, 'H'), card(13, 'H'), card(14, 'H'), card(15, 'H'), card(3, 'H')],
        'ranked',
      )!;
      const sfKA4 = evaluateCombo(
        [card(13, 'D'), card(14, 'D'), card(15, 'D'), card(3, 'D'), card(4, 'D')],
        'ranked',
      )!;

      expect(sfLowD.type).toBe('straight_flush');
      expect(sfHighest.type).toBe('straight_flush');
      expect(sfHighest.primaryRank).toBe(15);
      expect(sfHighest.connectsTwoAndThree).toBe(false);

      // Circular 5-card 2-3 wrap-arounds are valid and ordered:
      // A-2-3-4-5 < 2-3-4-5-6 < 3-4-5-6-7 < ... < J-Q-K-A-2 < Q-K-A-2-3 < K-A-2-3-4
      expect(sfA5.type).toBe('straight_flush');
      expect(sfA5.connectsTwoAndThree).toBe(true);
      expect(sf26.type).toBe('straight_flush');
      expect(sf26.connectsTwoAndThree).toBe(true);
      expect(sfQK3.type).toBe('straight_flush');
      expect(sfQK3.connectsTwoAndThree).toBe(true);
      expect(sfKA4.type).toBe('straight_flush');
      expect(sfKA4.connectsTwoAndThree).toBe(true);

      expect(canBeatCombo(sf26, sfA5, 'unranked')).toBe(true);
      expect(canBeatCombo(sfLowD, sf26, 'unranked')).toBe(true);
      expect(canBeatCombo(sfQK3, sfHighest, 'unranked')).toBe(true);
      expect(canBeatCombo(sfKA4, sfQK3, 'unranked')).toBe(true);
      expect(canBeatCombo(sfA5, sfLowD, 'ranked')).toBe(false);

      // Beats smaller 5-card straight flush (suitMode respected) and bombs single 2 when 2 is not demoted
      expect(canBeatCombo(sfHighest, sfLowS, 'unranked')).toBe(true);
      expect(canBeatCombo(sfLowS, sfLowD, 'ranked')).toBe(true);
      expect(canBeatCombo(sfLowS, sfLowD, 'unranked')).toBe(false);
      expect(canBeatCombo(sfLowD, single2S, 'ranked', false)).toBe(true);
      // When twoDemoted is true, straight_flush can no longer bomb single 2
      expect(canBeatCombo(sfLowD, single2S, 'ranked', true)).toBe(false);
      expect(isBombCut(sfLowD, single2S, true)).toBe(false);

      // Bomb-only: CANNOT beat full_house, straight_flush_pair, four_kind, pair 2, or single A
      expect(canBeatCombo(sfHighest, fullHouse, 'ranked')).toBe(false);
      expect(canBeatCombo(sfHighest, sfPair, 'ranked')).toBe(false);
      expect(canBeatCombo(sfHighest, fourK, 'ranked')).toBe(false);
      expect(canBeatCombo(sfHighest, pair2, 'ranked')).toBe(false);
      expect(canBeatCombo(sfHighest, singleAS, 'ranked')).toBe(false);
    });

    it('demotes rank 2 to smallest and disables four_kind bomb when twoDemoted is true', () => {
      const single2S = evaluateCombo([card(15, 'S')], 'ranked', true)!;
      const single3D = evaluateCombo([card(3, 'D')], 'ranked', true)!;
      const pair2 = evaluateCombo([card(15, 'D'), card(15, 'S')], 'ranked', true)!;
      const pair3 = evaluateCombo([card(3, 'D'), card(3, 'C')], 'ranked', true)!;
      const four2 = evaluateCombo(
        [card(15, 'D'), card(15, 'C'), card(15, 'H'), card(15, 'S')],
        'ranked',
        true,
      )!;
      const four3 = evaluateCombo(
        [card(3, 'D'), card(3, 'C'), card(3, 'H'), card(3, 'S')],
        'ranked',
        true,
      )!;

      expect(canBeatCombo(single3D, single2S, 'unranked', true)).toBe(true);
      expect(canBeatCombo(single2S, single3D, 'ranked', true)).toBe(false);
      expect(canBeatCombo(pair3, pair2, 'unranked', true)).toBe(true);
      expect(canBeatCombo(four3, four2, 'ranked', true)).toBe(true);

      // Bombs disabled after 2 is demoted
      expect(canBeatCombo(four3, single2S, 'ranked', true)).toBe(false);
      expect(isBombCut(four3, single2S, true)).toBe(false);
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

      // Four of a kind CANNOT beat single A, pair 2, full house, straight flush
      expect(canBeatCombo(fourK, singleAS, 'ranked')).toBe(false);
      expect(canBeatCombo(fourK, pair2, 'ranked')).toBe(false);
      expect(canBeatCombo(fourK, fullHouse, 'ranked')).toBe(false);
      expect(canBeatCombo(fourK, straightFlush, 'ranked')).toBe(false);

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
        describeCombo(evaluateCombo([card(4, 'S'), card(5, 'S'), card(6, 'S')], 'ranked')!),
      ).toBe('Beruntun 6♠');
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
          evaluateCombo(
            [card(4, 'S'), card(5, 'S'), card(6, 'S'), card(13, 'D'), card(13, 'C')],
            'ranked',
          )!,
        ),
      ).toBe('Beruntun 6♠ + Pair');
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
      ).toBe('Bom Straight Flush A');
    });
  });
});
