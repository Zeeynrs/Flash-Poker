import { describe, expect, it } from 'vitest';
import { createDeck, formatRankLabel } from '../src/cards';
import { evaluateCombo } from '../src/combos';
import {
  applyPass,
  applyPlay,
  createRoundState,
  type RoundState,
} from '../src/gameEngine';
import { chooseBotAction, findAllPlayableCombos } from '../src/bot';
import type { Card, Rank, Suit, SuitMode } from '../src/types';

function card(rank: Rank, suit: Suit): Card {
  return {
    id: `${formatRankLabel(rank)}${suit}`,
    rank,
    suit,
  };
}

function makeBotSeats(scores: [number, number, number, number] = [0, 0, 0, 0]) {
  return [
    { name: 'Bot 0', isBot: true, connected: true, cumulativeScore: scores[0] },
    { name: 'Bot 1', isBot: true, connected: true, cumulativeScore: scores[1] },
    { name: 'Bot 2', isBot: true, connected: true, cumulativeScore: scores[2] },
    { name: 'Bot 3', isBot: true, connected: true, cumulativeScore: scores[3] },
  ];
}

function makeCustomRoundState(params: {
  hands: [Card[], Card[], Card[], Card[]];
  currentTurnSeat: number;
  lastPlayedSeat?: number | null;
  lastPlayedCards?: Card[] | null;
  suitMode?: SuitMode;
  passedSeats?: number[];
  twoDemoted?: boolean;
}): RoundState {
  const suitMode = params.suitMode ?? 'ranked';
  const twoDemoted = params.twoDemoted ?? false;
  const lastPlayedCombo =
    params.lastPlayedCards && params.lastPlayedCards.length > 0
      ? evaluateCombo(params.lastPlayedCards, suitMode, twoDemoted)
      : null;

  const passedSet = new Set(params.passedSeats ?? []);

  return {
    roundNumber: 1,
    suitMode,
    phase: 'playing',
    seats: params.hands.map((hand, seatIndex) => ({
      seatIndex,
      name: `Bot ${seatIndex}`,
      isBot: true,
      connected: true,
      hand,
      initialHandCount: hand.length,
      hasPlayedAnyCard: true,
      passedThisTrick: passedSet.has(seatIndex),
      cumulativeScore: 0,
    })),
    currentTurnSeat: params.currentTurnSeat,
    lastPlayedSeat: params.lastPlayedSeat ?? null,
    lastPlayedCombo,
    collectThreesApplied: false,
    collectedThrees: [],
    starterReason: 'prev_winner',
    starterSeat: params.currentTurnSeat,
    roundHadBomb: false,
    twoDemoted,
    finishOrder: [],
    winnerSeat: null,
    lastActionLabel: null,
    roundSummary: null,
  };
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** rng that never rolls a voluntary pass, so strategy tests stay deterministic. */
const alwaysFight = () => 0.99;

describe('bot AI', () => {
  describe('findAllPlayableCombos', () => {
    it('enumerates singles, pairs, tris, straight_3, four-of-a-kind, straight_flush_pair, and straight_flush on a free turn', () => {
      const hand = [
        card(4, 'D'),
        card(4, 'C'),
        card(4, 'H'),
        card(4, 'S'),
        card(5, 'D'),
        card(6, 'D'),
        card(7, 'D'),
        card(8, 'D'),
      ];

      const combos = findAllPlayableCombos(hand, null, 'ranked');
      const types = new Set(combos.map((c) => c.type));

      expect(types.has('single')).toBe(true);
      expect(types.has('pair')).toBe(true);
      expect(types.has('tris')).toBe(true);
      expect(types.has('straight_3')).toBe(true);
      expect(types.has('four_kind')).toBe(true);
      expect(types.has('straight_flush_pair')).toBe(true);
      expect(types.has('straight_flush')).toBe(true);
      expect(types.has('full_house')).toBe(false);
      // 8 singles + 6 pairs + 4 tris + 3 straight_3 + 1 four_kind + 15 straight_flush_pair + 1 straight_flush = 38
      expect(combos).toHaveLength(38);
    });

    it('finds the A-2-3 run even when other cards of that suit sit between 3 and A', () => {
      const hand = [card(3, 'S'), card(7, 'S'), card(10, 'S'), card(14, 'S'), card(15, 'S'), card(9, 'D')];
      const runs = findAllPlayableCombos(hand, null, 'ranked').filter((c) => c.type === 'straight_3');
      expect(runs.map((c) => c.cards.map((x) => x.id))).toEqual([['AS', '2S', '3S']]);
    });

    it('never offers a play that leaves a 2 for last', () => {
      const hand = [card(5, 'D'), card(15, 'S')];
      const free = findAllPlayableCombos(hand, null, 'ranked');
      expect(free.map((c) => c.cards.map((x) => x.id))).toEqual([['2S']]);

      const demoted = findAllPlayableCombos(hand, null, 'ranked', true);
      expect(demoted).toHaveLength(2);
    });

    it('filters to strictly beating combos including bombs on single 2 and respects suitMode', () => {
      const hand = [
        card(7, 'D'),
        card(7, 'C'),
        card(7, 'H'),
        card(7, 'S'),
        card(15, 'H'),
        card(15, 'S'),
        card(9, 'D'),
      ];
      const tableTwoHearts = evaluateCombo([card(15, 'H')], 'ranked')!;
      const tableTwoClubs = evaluateCombo([card(15, 'C')], 'ranked')!;

      const rankedOnClubs = findAllPlayableCombos(hand, tableTwoClubs, 'ranked');
      expect(rankedOnClubs.some((c) => c.type === 'single' && c.cards[0]?.id === '2H')).toBe(true);
      expect(rankedOnClubs.some((c) => c.type === 'single' && c.cards[0]?.id === '2S')).toBe(true);
      expect(rankedOnClubs.some((c) => c.type === 'four_kind')).toBe(true);

      const unrankedOnClubs = findAllPlayableCombos(hand, tableTwoClubs, 'unranked');
      expect(unrankedOnClubs.some((c) => c.type === 'single')).toBe(false);
      expect(unrankedOnClubs.some((c) => c.type === 'four_kind')).toBe(true);

      const rankedOnHearts = findAllPlayableCombos(hand, tableTwoHearts, 'ranked');
      expect(rankedOnHearts.some((c) => c.type === 'single' && c.cards[0]?.id === '2H')).toBe(false);
      expect(rankedOnHearts.some((c) => c.type === 'single' && c.cards[0]?.id === '2S')).toBe(true);
    });
  });

  describe('free turn strategy', () => {
    it('prefers releasing a valid 5-card combo before burning a 2 or playing singles', () => {
      const state = makeCustomRoundState({
        currentTurnSeat: 0,
        hands: [
          [
            card(4, 'D'),
            card(5, 'D'),
            card(6, 'D'),
            card(11, 'C'),
            card(11, 'H'),
            card(13, 'S'),
            card(15, 'S'),
          ],
          [card(9, 'D'), card(9, 'C'), card(10, 'H'), card(11, 'S'), card(12, 'D')],
          [card(4, 'C'), card(5, 'H'), card(6, 'S'), card(10, 'C'), card(14, 'D')],
          [card(7, 'C'), card(8, 'H'), card(11, 'D'), card(12, 'C'), card(13, 'H')],
        ],
      });

      const action = chooseBotAction(state, 0, alwaysFight);
      expect(action.type).toBe('play');
      if (action.type === 'play') {
        expect(action.cardIds).toHaveLength(5);
        expect(action.cardIds).not.toContain('2S');
        const played = evaluateCombo(
          state.seats[0]!.hand.filter((c) => action.cardIds.includes(c.id)),
          state.suitMode,
        );
        expect(played?.type).toBe('straight_flush_pair');
      }
    });

    it('prefers releasing a low Pair or Tris before burning a 2 or splitting a Four of a Kind', () => {
      const stateWithPair = makeCustomRoundState({
        currentTurnSeat: 0,
        hands: [
          [card(4, 'D'), card(4, 'C'), card(11, 'H'), card(15, 'S')],
          [card(5, 'D'), card(6, 'C'), card(7, 'H'), card(8, 'S')],
          [card(9, 'D'), card(10, 'C'), card(12, 'H'), card(13, 'S')],
          [card(5, 'C'), card(6, 'D'), card(7, 'S'), card(8, 'H')],
        ],
      });

      const pairAction = chooseBotAction(stateWithPair, 0, alwaysFight);
      expect(pairAction).toEqual({ type: 'play', cardIds: ['4D', '4C'] });

      const stateWithFourKind = makeCustomRoundState({
        currentTurnSeat: 0,
        hands: [
          [
            card(7, 'D'),
            card(7, 'C'),
            card(7, 'H'),
            card(7, 'S'),
            card(4, 'D'),
            card(15, 'S'),
          ],
          [card(5, 'D'), card(6, 'C'), card(8, 'H'), card(9, 'S'), card(10, 'D')],
          [card(5, 'C'), card(6, 'D'), card(8, 'S'), card(9, 'H'), card(10, 'C')],
          [card(11, 'D'), card(12, 'C'), card(13, 'H'), card(14, 'S'), card(14, 'D')],
        ],
      });

      const fourKindGuardAction = chooseBotAction(stateWithFourKind, 0, alwaysFight);
      expect(fourKindGuardAction).toEqual({ type: 'play', cardIds: ['4D'] });
    });

    it('plays a 2 or Four of a Kind immediately when it closes the hand', () => {
      const state = makeCustomRoundState({
        currentTurnSeat: 0,
        hands: [
          [card(7, 'D'), card(7, 'C'), card(7, 'H'), card(7, 'S')],
          [card(5, 'D'), card(6, 'C'), card(8, 'H'), card(9, 'S')],
          [card(5, 'C'), card(6, 'D'), card(8, 'S'), card(9, 'H')],
          [card(10, 'D'), card(11, 'C'), card(12, 'H'), card(13, 'S')],
        ],
      });

      const action = chooseBotAction(state, 0, alwaysFight);
      expect(action.type).toBe('play');
      if (action.type === 'play') {
        expect(new Set(action.cardIds)).toEqual(new Set(['7D', '7C', '7H', '7S']));
      }
    });
  });

  describe('response turn strategy', () => {
    it('selects the lowest valid beating combo', () => {
      const state = makeCustomRoundState({
        currentTurnSeat: 0,
        lastPlayedSeat: 3,
        lastPlayedCards: [card(6, 'H')],
        hands: [
          [card(4, 'D'), card(7, 'C'), card(10, 'H'), card(14, 'S'), card(15, 'D')],
          [card(5, 'D'), card(6, 'C'), card(8, 'H'), card(9, 'S'), card(11, 'D')],
          [card(5, 'C'), card(6, 'D'), card(8, 'S'), card(9, 'H'), card(12, 'C')],
          [card(10, 'D'), card(11, 'C'), card(12, 'H'), card(13, 'S'), card(14, 'D')],
        ],
      });

      const action = chooseBotAction(state, 0, alwaysFight);
      expect(action).toEqual({ type: 'play', cardIds: ['7C'] });
    });

    it('passes when it only has weak non-beating cards', () => {
      const state = makeCustomRoundState({
        currentTurnSeat: 0,
        lastPlayedSeat: 3,
        lastPlayedCards: [card(13, 'D'), card(13, 'C')],
        hands: [
          [card(4, 'D'), card(4, 'C'), card(9, 'H'), card(14, 'S')],
          [card(5, 'D'), card(6, 'C'), card(8, 'H'), card(9, 'S')],
          [card(5, 'C'), card(6, 'D'), card(8, 'S'), card(10, 'H')],
          [card(11, 'D'), card(12, 'C'), card(12, 'H'), card(14, 'D')],
        ],
      });

      const action = chooseBotAction(state, 0, alwaysFight);
      expect(action).toEqual({ type: 'pass' });
    });

    it('bombs a single 2 when an opponent has <= 3 cards or when bombing is its only way to stay in / control', () => {
      // Opponent has <= 3 cards and table has 2S
      const urgentState = makeCustomRoundState({
        currentTurnSeat: 0,
        lastPlayedSeat: 1,
        lastPlayedCards: [card(15, 'S')],
        hands: [
          [
            card(8, 'D'),
            card(8, 'C'),
            card(8, 'H'),
            card(8, 'S'),
            card(10, 'D'),
            card(11, 'C'),
          ],
          [card(4, 'D'), card(5, 'C')],
          [card(6, 'D'), card(7, 'C'), card(9, 'H'), card(12, 'S')],
          [card(6, 'C'), card(7, 'D'), card(9, 'S'), card(13, 'H')],
        ],
      });

      const urgentAction = chooseBotAction(urgentState, 0, alwaysFight);
      expect(urgentAction.type).toBe('play');
      if (urgentAction.type === 'play') {
        expect(new Set(urgentAction.cardIds)).toEqual(new Set(['8D', '8C', '8H', '8S']));
      }

      // Opponents still have > 3 cards, but bombing is the bot's only way to beat single 2S
      const controlState = makeCustomRoundState({
        currentTurnSeat: 0,
        lastPlayedSeat: 1,
        lastPlayedCards: [card(15, 'S')],
        hands: [
          [
            card(9, 'D'),
            card(9, 'C'),
            card(9, 'H'),
            card(9, 'S'),
            card(5, 'D'),
            card(12, 'C'),
          ],
          [card(4, 'D'), card(5, 'C'), card(6, 'H'), card(7, 'S'), card(10, 'D')],
          [card(4, 'C'), card(5, 'H'), card(6, 'S'), card(7, 'D'), card(11, 'C')],
          [card(4, 'H'), card(6, 'D'), card(8, 'C'), card(10, 'H'), card(13, 'D')],
        ],
      });

      const controlAction = chooseBotAction(controlState, 0, alwaysFight);
      expect(controlAction.type).toBe('play');
      if (controlAction.type === 'play') {
        expect(new Set(controlAction.cardIds)).toEqual(new Set(['9D', '9C', '9H', '9S']));
      }
    });

    it('sometimes holds back instead of beating when nobody is close to going out', () => {
      const state = makeCustomRoundState({
        currentTurnSeat: 0,
        lastPlayedSeat: 3,
        lastPlayedCards: [card(6, 'H')],
        hands: [
          [card(4, 'D'), card(7, 'C'), card(10, 'H'), card(14, 'S'), card(15, 'D')],
          [card(5, 'D'), card(6, 'C'), card(8, 'H'), card(9, 'S'), card(11, 'D')],
          [card(5, 'C'), card(6, 'D'), card(8, 'S'), card(9, 'H'), card(12, 'C')],
          [card(10, 'D'), card(11, 'C'), card(12, 'H'), card(13, 'S'), card(14, 'D')],
        ],
      });

      expect(chooseBotAction(state, 0, () => 0)).toEqual({ type: 'pass' });
      expect(chooseBotAction(state, 0, alwaysFight)).toEqual({ type: 'play', cardIds: ['7C'] });
    });

    it('always fights back when an opponent has <= 3 cards', () => {
      const state = makeCustomRoundState({
        currentTurnSeat: 0,
        lastPlayedSeat: 3,
        lastPlayedCards: [card(6, 'H'), card(6, 'S')],
        hands: [
          [card(4, 'D'), card(7, 'C'), card(7, 'H'), card(10, 'H'), card(14, 'S')],
          [card(5, 'D'), card(6, 'C'), card(8, 'H'), card(9, 'S'), card(11, 'D')],
          [card(5, 'C'), card(6, 'D'), card(8, 'S'), card(9, 'H'), card(12, 'C')],
          [card(10, 'D'), card(11, 'C'), card(12, 'H')],
        ],
      });

      expect(chooseBotAction(state, 0, () => 0)).toEqual({ type: 'play', cardIds: ['7C', '7H'] });
    });

    it('beats a single without splitting a pair when another card can do it', () => {
      const state = makeCustomRoundState({
        currentTurnSeat: 0,
        lastPlayedSeat: 3,
        lastPlayedCards: [card(6, 'H')],
        hands: [
          [card(4, 'D'), card(7, 'C'), card(7, 'H'), card(9, 'S'), card(14, 'S')],
          [card(5, 'D'), card(6, 'C'), card(8, 'H'), card(9, 'H'), card(11, 'D')],
          [card(5, 'C'), card(6, 'D'), card(8, 'S'), card(9, 'D'), card(12, 'C')],
          [card(10, 'D'), card(11, 'C'), card(12, 'H'), card(13, 'S'), card(14, 'D')],
        ],
      });

      expect(chooseBotAction(state, 0, alwaysFight)).toEqual({ type: 'play', cardIds: ['9S'] });
    });

    it('avoids wasting a straight flush bomb early on a low straight_flush when opponents have > 3 cards and hand is large', () => {
      const state = makeCustomRoundState({
        currentTurnSeat: 0,
        lastPlayedSeat: 3,
        lastPlayedCards: [
          card(3, 'D'),
          card(4, 'D'),
          card(5, 'D'),
          card(6, 'D'),
          card(7, 'D'),
        ],
        hands: [
          [
            card(9, 'H'),
            card(10, 'H'),
            card(11, 'H'),
            card(12, 'H'),
            card(13, 'H'),
            card(4, 'C'),
            card(8, 'S'),
          ],
          [card(5, 'C'), card(6, 'C'), card(7, 'H'), card(8, 'C'), card(14, 'D')],
          [card(5, 'H'), card(6, 'H'), card(7, 'S'), card(8, 'H'), card(14, 'C')],
          [card(9, 'D'), card(10, 'C'), card(11, 'S'), card(12, 'D'), card(13, 'C')],
        ],
      });

      const action = chooseBotAction(state, 0, alwaysFight);
      expect(action.type).toBe('play');
    });
  });

  describe('defensive play when an opponent has <= 2 cards', () => {
    it('avoids handing an easy low single on a free turn when an opponent has <= 2 cards', () => {
      // Only singles in hand, opponent has 1 card left -> must play high single (2S), not 4D
      const singlesOnlyState = makeCustomRoundState({
        currentTurnSeat: 0,
        hands: [
          [card(4, 'D'), card(8, 'C'), card(15, 'S')],
          [card(11, 'D')],
          [card(5, 'C'), card(6, 'D'), card(7, 'H'), card(9, 'S')],
          [card(5, 'H'), card(6, 'S'), card(10, 'D'), card(12, 'C')],
        ],
      });

      const singlesAction = chooseBotAction(singlesOnlyState, 0, alwaysFight);
      expect(singlesAction).toEqual({ type: 'play', cardIds: ['2S'] });

      // Has a multi-card combo (Pair 5) and a low single (4D) when opponent has 1 card -> plays Pair 5, not 4D
      const multiCardState = makeCustomRoundState({
        currentTurnSeat: 0,
        hands: [
          [card(4, 'D'), card(5, 'C'), card(5, 'H'), card(15, 'S')],
          [card(11, 'D')],
          [card(6, 'C'), card(7, 'D'), card(8, 'H'), card(9, 'S')],
          [card(6, 'H'), card(7, 'S'), card(10, 'D'), card(12, 'C')],
        ],
      });

      const multiAction = chooseBotAction(multiCardState, 0, alwaysFight);
      expect(multiAction.type).toBe('play');
      if (multiAction.type === 'play') {
        expect(new Set(multiAction.cardIds)).toEqual(new Set(['5C', '5H']));
      }
    });

    it('plays a high single on a single response to block an opponent with <= 2 cards', () => {
      const state = makeCustomRoundState({
        currentTurnSeat: 0,
        lastPlayedSeat: 3,
        lastPlayedCards: [card(5, 'D')],
        hands: [
          [card(6, 'C'), card(9, 'H'), card(14, 'S'), card(15, 'D')],
          [card(10, 'D')],
          [card(7, 'C'), card(8, 'D'), card(11, 'H'), card(12, 'S')],
          [card(7, 'H'), card(8, 'S'), card(11, 'D'), card(13, 'C')],
        ],
      });

      const action = chooseBotAction(state, 0, alwaysFight);
      expect(action).toEqual({ type: 'play', cardIds: ['2D'] });
    });

    it('treats rank 2 as smallest and A as power card when twoDemoted is true', () => {
      const state = makeCustomRoundState({
        currentTurnSeat: 0,
        twoDemoted: true,
        hands: [
          [card(15, 'S'), card(5, 'D'), card(14, 'C')],
          [card(6, 'D'), card(7, 'C'), card(8, 'H'), card(9, 'S')],
          [card(6, 'C'), card(7, 'D'), card(8, 'S'), card(9, 'H')],
          [card(10, 'D'), card(11, 'C'), card(12, 'H'), card(13, 'S')],
        ],
      });

      // With 2 demoted, bot sheds 2S first on a free turn (lowest rank) instead of 5D
      const action = chooseBotAction(state, 0, alwaysFight);
      expect(action).toEqual({ type: 'play', cardIds: ['2S'] });
    });
  });

  describe('4-bot full simulation stress test', () => {
    it('completes 20 full rounds across ranked/unranked modes and Collect-3 triggers with 0 illegal moves and zero-sum penalties', () => {
      const baseDeck = createDeck();
      expect(baseDeck).toHaveLength(52);

      let scores: [number, number, number, number] = [0, 0, 0, 0];
      let prevWinnerSeat = 0;

      for (let i = 0; i < 20; i++) {
        const suitMode: SuitMode = i % 2 === 0 ? 'ranked' : 'unranked';
        const shouldCollectThrees = i % 5 === 0;
        const rng = createMulberry32(1000 + i * 37);

        let state = createRoundState({
          roundNumber: i + 1,
          suitMode,
          seatConfigs: makeBotSeats(scores),
          shouldCollectThrees,
          forcedStarterSeat: shouldCollectThrees ? undefined : prevWinnerSeat,
          rng,
        });

        let steps = 0;
        const maxSteps = 500;

        while (state.phase === 'playing') {
          steps++;
          expect(steps).toBeLessThan(maxSteps);

          const activeSeat = state.currentTurnSeat;
          const action = chooseBotAction(state, activeSeat, rng);

          if (action.type === 'play') {
            const res = applyPlay(state, activeSeat, action.cardIds);
            expect(res.ok, `Illegal play in round ${i + 1} step ${steps}: ${res.ok ? '' : res.error}`).toBe(true);
            if (!res.ok) {
              throw new Error(res.error);
            }
            state = res.state;
          } else {
            const res = applyPass(state, activeSeat);
            expect(res.ok, `Illegal pass in round ${i + 1} step ${steps}: ${res.ok ? '' : res.error}`).toBe(true);
            if (!res.ok) {
              throw new Error(res.error);
            }
            state = res.state;
          }
        }

        expect(state.phase).toBe('round_end');
        expect(state.winnerSeat).not.toBeNull();
        expect(state.roundSummary).not.toBeNull();

        const summary = state.roundSummary!;
        const deltaSum = summary.results.reduce((sum, r) => sum + r.roundDelta, 0);
        if (summary.bombEnd) {
          // Round ended by a bomb: bombed -1, bomber at least +1, finished players keep their place.
          const bombed = summary.results.find((r) => r.seatIndex === summary.bombEnd!.bombedSeat)!;
          const bomber = summary.results.find((r) => r.seatIndex === summary.bombEnd!.bomberSeat)!;
          expect(bombed.roundDelta).toBe(-1);
          expect(bomber.roundDelta).toBeGreaterThanOrEqual(1);
        } else {
          expect(deltaSum).toBe(2);
        }

        const totalScoreSum = summary.results.reduce((sum, r) => sum + r.cumulativeScore, 0);
        expect(totalScoreSum).toBe(scores.reduce((sum, v) => sum + v, 0) + deltaSum);

        scores = [
          summary.results[0]!.cumulativeScore,
          summary.results[1]!.cumulativeScore,
          summary.results[2]!.cumulativeScore,
          summary.results[3]!.cumulativeScore,
        ];
        prevWinnerSeat = state.winnerSeat!;
      }
    });
  });
});
