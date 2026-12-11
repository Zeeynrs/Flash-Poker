import { describe, expect, it } from 'vitest';
import { createDeck, formatRankLabel } from '../src/cards';
import type { Card, Rank, Suit } from '../src/types';
import {
  applyPass,
  applyPlay,
  calculateBombPenalties,
  calculateRoundPenalties,
  createRoundState,
  dealtHasAllFourTwos,
  FOUR_TWOS_REDEAL_LABEL,
  toClientGameState,
  type RoundSeatInternal,
} from '../src/gameEngine';

function card(rank: Rank, suit: Suit): Card {
  return {
    id: `${formatRankLabel(rank)}${suit}`,
    rank,
    suit,
  };
}

function makeSeats(scores: [number, number, number, number] = [0, 0, 0, 0]) {
  return [
    { name: 'Andi', isBot: false, connected: true, cumulativeScore: scores[0] },
    { name: 'Bot 1', isBot: true, connected: true, cumulativeScore: scores[1] },
    { name: 'Bot 2', isBot: true, connected: true, cumulativeScore: scores[2] },
    { name: 'Bot 3', isBot: true, connected: true, cumulativeScore: scores[3] },
  ];
}

/**
 * Build a deterministic 52-card deck from four explicit hands (partial or full),
 * filling any remaining slots from the remaining cards of a standard 52-card deck.
 */
function buildFixedDeckFromHands(
  seatHands: [Card[], Card[], Card[], Card[]],
): Card[] {
  const usedIds = new Set<string>();
  for (const hand of seatHands) {
    for (const c of hand) {
      if (usedIds.has(c.id)) {
        throw new Error(`Duplicate test card ${c.id}`);
      }
      usedIds.add(c.id);
    }
  }

  const remaining = createDeck().filter((c) => !usedIds.has(c.id));
  const paddedSeats = seatHands.map((hand) => {
    const copy = [...hand];
    while (copy.length < 13) {
      const next = remaining.shift();
      if (!next) {
        throw new Error('Ran out of cards while padding fixed deck');
      }
      copy.push(next);
    }
    if (copy.length !== 13) {
      throw new Error(`Seat hand exceeded 13 cards: ${copy.length}`);
    }
    return copy;
  });

  return paddedSeats.flat();
}

describe('gameEngine deterministic round state machine', () => {
  describe('createRoundState validation', () => {
    it('throws when seatConfigs length is not 4 or fixedDeck length is not 52', () => {
      expect(() =>
        createRoundState({
          roundNumber: 1,
          suitMode: 'ranked',
          seatConfigs: makeSeats().slice(0, 3),
          shouldCollectThrees: true,
        }),
      ).toThrow();

      expect(() =>
        createRoundState({
          roundNumber: 1,
          suitMode: 'ranked',
          seatConfigs: makeSeats(),
          shouldCollectThrees: true,
          fixedDeck: createDeck().slice(0, 51),
        }),
      ).toThrow();
    });
  });

  describe('Round 1 with collect threes (shouldCollectThrees: true)', () => {
    it('finds 3♠ holder before stripping 3s, collects all 3s, and lets former 3♠ holder open with any combo', () => {
      // Seat 1 holds 3♠ and 3♦; Seat 0 holds 3♣; Seat 3 holds 3♥.
      const fixedDeck = buildFixedDeckFromHands([
        [card(3, 'C'), card(4, 'D'), card(6, 'D')],
        [card(3, 'S'), card(3, 'D'), card(5, 'D'), card(5, 'C'), card(8, 'H')],
        [card(7, 'D'), card(9, 'C')],
        [card(3, 'H'), card(10, 'D')],
      ]);

      const state = createRoundState({
        roundNumber: 1,
        suitMode: 'ranked',
        seatConfigs: makeSeats([10, 20, 30, 40]),
        shouldCollectThrees: true,
        fixedDeck,
      });

      expect(state.phase).toBe('playing');
      expect(state.collectThreesApplied).toBe(true);
      expect(state.starterReason).toBe('3S');
      expect(state.starterSeat).toBe(1);
      expect(state.currentTurnSeat).toBe(1);
      expect(state.lastPlayedCombo).toBeNull();
      expect(state.lastPlayedSeat).toBeNull();

      // All rank-3 cards were stripped from hands
      for (const seat of state.seats) {
        expect(seat.hand.some((c) => c.rank === 3)).toBe(false);
        expect(seat.hasPlayedAnyCard).toBe(false);
        expect(seat.passedThisTrick).toBe(false);
      }

      // Check initialHandCount after stripping 3s
      expect(state.seats[0]?.initialHandCount).toBe(12);
      expect(state.seats[1]?.initialHandCount).toBe(11);
      expect(state.seats[2]?.initialHandCount).toBe(13);
      expect(state.seats[3]?.initialHandCount).toBe(12);

      // Check collectedThrees contains all four 3s mapped to their original seats
      const allCollectedIds = state.collectedThrees.flatMap((entry) =>
        entry.cards.map((c) => c.id),
      );
      expect(allCollectedIds.sort()).toEqual(['3C', '3D', '3H', '3S']);
      expect(
        state.collectedThrees.find((e) => e.seatIndex === 1)?.cards.map((c) => c.id),
      ).toEqual(['3D', '3S']);

      // Former 3♠ holder (seat 1) can open with any valid combo (e.g. Pair 5, no 3♠ needed)
      const openPlay = applyPlay(state, 1, ['5D', '5C']);
      expect(openPlay.ok).toBe(true);
      if (openPlay.ok) {
        expect(openPlay.bombed).toBe(false);
        expect(openPlay.state.lastPlayedCombo?.type).toBe('pair');
        expect(openPlay.state.lastPlayedSeat).toBe(1);
        expect(openPlay.state.currentTurnSeat).toBe(2);
        expect(openPlay.state.seats[1]?.hasPlayedAnyCard).toBe(true);
      }
    });
  });

  describe('Subsequent round without collect threes (shouldCollectThrees: false)', () => {
    it('keeps all 3s in hands, makes 3s playable, and lets forcedStarterSeat open freely', () => {
      const fixedDeck = buildFixedDeckFromHands([
        [card(3, 'C')],
        [card(3, 'D')],
        [card(3, 'S'), card(4, 'H')],
        [card(3, 'H')],
      ]);

      const state = createRoundState({
        roundNumber: 2,
        suitMode: 'unranked',
        seatConfigs: makeSeats(),
        shouldCollectThrees: false,
        forcedStarterSeat: 2,
        fixedDeck,
      });

      expect(state.collectThreesApplied).toBe(false);
      expect(state.collectedThrees).toEqual([]);
      expect(state.starterReason).toBe('prev_winner');
      expect(state.starterSeat).toBe(2);
      expect(state.currentTurnSeat).toBe(2);

      for (const seat of state.seats) {
        expect(seat.initialHandCount).toBe(13);
        expect(seat.hand).toHaveLength(13);
      }
      expect(state.seats[2]?.hand.some((c) => c.id === '3S')).toBe(true);

      const playThree = applyPlay(state, 2, ['3S']);
      expect(playThree.ok).toBe(true);
      if (playThree.ok) {
        expect(playThree.state.lastPlayedCombo?.primaryRank).toBe(3);
        expect(playThree.state.currentTurnSeat).toBe(3);
      }
    });
  });

  describe('Pass lock, validation, and trick reset', () => {
    it('enforces pass lock for already-passed seats and resets trick when all others pass', () => {
      const fixedDeck = buildFixedDeckFromHands([
        [card(3, 'S'), card(4, 'D'), card(8, 'D')],
        [card(5, 'D'), card(6, 'D')],
        [card(7, 'D'), card(9, 'D')],
        [card(10, 'D'), card(11, 'D')],
      ]);

      let state = createRoundState({
        roundNumber: 2,
        suitMode: 'ranked',
        seatConfigs: makeSeats(),
        shouldCollectThrees: false,
        forcedStarterSeat: 0,
        fixedDeck,
      });

      // Cannot pass on a free turn
      const illegalPass = applyPass(state, 0);
      expect(illegalPass.ok).toBe(false);

      // Wrong seat cannot play or pass
      expect(applyPlay(state, 1, ['5D']).ok).toBe(false);
      expect(applyPass(state, 1).ok).toBe(false);

      // Seat 0 plays 4♦
      const p0 = applyPlay(state, 0, ['4D']);
      expect(p0.ok).toBe(true);
      if (!p0.ok) return;
      state = p0.state;
      expect(state.currentTurnSeat).toBe(1);

      // Seat 1 passes (locked for this trick)
      const pass1 = applyPass(state, 1);
      expect(pass1.ok).toBe(true);
      if (!pass1.ok) return;
      state = pass1.state;
      expect(state.seats[1]?.passedThisTrick).toBe(true);
      expect(state.currentTurnSeat).toBe(2);

      // Seat 2 passes (locked for this trick)
      const pass2 = applyPass(state, 2);
      expect(pass2.ok).toBe(true);
      if (!pass2.ok) return;
      state = pass2.state;
      expect(state.seats[2]?.passedThisTrick).toBe(true);
      expect(state.currentTurnSeat).toBe(3);

      // Seat 3 beats 4♦ with 10♦ -> turn skips locked seats? No, seat 0 hasn't passed, so turn goes to 0!
      const p3 = applyPlay(state, 3, ['10D']);
      expect(p3.ok).toBe(true);
      if (!p3.ok) return;
      state = p3.state;
      expect(state.lastPlayedSeat).toBe(3);
      expect(state.currentTurnSeat).toBe(0);

      // Seat 0 cannot beat or chooses to pass -> seats 1 and 2 are already locked, so trick resets immediately to seat 3!
      const pass0 = applyPass(state, 0);
      expect(pass0.ok).toBe(true);
      if (!pass0.ok) return;
      state = pass0.state;

      expect(state.lastPlayedCombo).toBeNull();
      expect(state.lastPlayedSeat).toBeNull();
      expect(state.currentTurnSeat).toBe(3);
      for (const seat of state.seats) {
        expect(seat.passedThisTrick).toBe(false);
      }

      // Seat 3 now has a free turn and cannot pass
      expect(applyPass(state, 3).ok).toBe(false);
    });

    it('rejects empty selection, duplicate cardIds, missing cards, invalid combo, and weaker combo', () => {
      const fixedDeck = buildFixedDeckFromHands([
        [card(6, 'S'), card(7, 'D')],
        [card(5, 'D'), card(8, 'D')],
        [card(9, 'D')],
        [card(10, 'D')],
      ]);

      const state = createRoundState({
        roundNumber: 2,
        suitMode: 'ranked',
        seatConfigs: makeSeats(),
        shouldCollectThrees: false,
        forcedStarterSeat: 0,
        fixedDeck,
      });

      expect(applyPlay(state, 0, []).ok).toBe(false);
      expect(applyPlay(state, 0, ['6S', '6S']).ok).toBe(false);
      expect(applyPlay(state, 0, ['2S']).ok).toBe(false);
      expect(applyPlay(state, 0, ['6S', '7D']).ok).toBe(false);

      const p0 = applyPlay(state, 0, ['6S']);
      expect(p0.ok).toBe(true);
      if (!p0.ok) return;

      // Seat 1 tries to play weaker 5♦ against 6♠
      expect(applyPlay(p0.state, 1, ['5D']).ok).toBe(false);
      // Original state remains untouched (immutability check)
      expect(state.currentTurnSeat).toBe(0);
      expect(state.lastPlayedCombo).toBeNull();
    });
  });

  describe('Bomb ends the round', () => {
    function bombSetup(scores: [number, number, number, number] = [0, 0, 0, 0]) {
      const fixedDeck = buildFixedDeckFromHands([
        [card(15, 'D'), card(4, 'D'), card(5, 'D')],
        [card(8, 'D'), card(8, 'C'), card(8, 'H'), card(8, 'S'), card(6, 'C')],
        [card(9, 'H'), card(10, 'H')],
        [card(5, 'C'), card(6, 'S'), card(7, 'S')],
      ]);
      return createRoundState({
        roundNumber: 2,
        suitMode: 'ranked',
        seatConfigs: makeSeats(scores),
        shouldCollectThrees: false,
        forcedStarterSeat: 0,
        fixedDeck,
      });
    }

    it('ends immediately: bombed -1, bomber +1, everyone else 0', () => {
      const state0 = bombSetup([3, 0, 1, 0]);
      const two = applyPlay(state0, 0, ['2D']);
      if (!two.ok) throw new Error(two.error);
      const bomb = applyPlay(two.state, 1, ['8D', '8C', '8H', '8S']);
      if (!bomb.ok) throw new Error(bomb.error);
      expect(bomb.bombed).toBe(true);
      const s = bomb.state;
      expect(s.phase).toBe('round_end');
      expect(s.roundHadBomb).toBe(true);
      const summary = s.roundSummary!;
      expect(summary.bombEnd).toEqual({ bomberSeat: 1, bombedSeat: 0 });
      const bySeat = new Map(summary.results.map((r) => [r.seatIndex, r]));
      expect(bySeat.get(0)).toMatchObject({ bombRole: 'bombed', finishRank: 4, roundDelta: -1, cumulativeScore: 2 });
      expect(bySeat.get(1)).toMatchObject({ bombRole: 'bomber', finishRank: null, roundDelta: 1, cumulativeScore: 1 });
      expect(bySeat.get(2)).toMatchObject({ bombRole: null, finishRank: null, roundDelta: 0, cumulativeScore: 1 });
      expect(bySeat.get(3)).toMatchObject({ bombRole: null, finishRank: null, roundDelta: 0 });
      expect(s.seats[0]!.cumulativeScore).toBe(2);
      expect(s.seats[1]!.cumulativeScore).toBe(1);

      const client = toClientGameState(s, 2, { roomCode: null, roomPhase: 'round_end', hostSeat: 0, mode: 'solo' });
      expect(client.seats[0]!.bombRole).toBe('bombed');
      expect(client.seats[1]!.bombRole).toBe('bomber');
      expect(client.seats[2]!.finishRank).toBeNull();
    });

    it('players who already finished keep their place and score', () => {
      const seats = bombSetup().seats;
      const summary = calculateBombPenalties(seats, [2], 1, 0, { roundNumber: 2 });
      const bySeat = new Map(summary.results.map((r) => [r.seatIndex, r]));
      expect(bySeat.get(2)).toMatchObject({ finishRank: 1, roundDelta: 2 });
      expect(bySeat.get(1)).toMatchObject({ bombRole: 'bomber', roundDelta: 1 });
      expect(bySeat.get(0)).toMatchObject({ bombRole: 'bombed', roundDelta: -1 });
      expect(bySeat.get(3)).toMatchObject({ finishRank: null, roundDelta: 0 });
      expect(summary.winnerSeat).toBe(2);

      // A bomb that also empties the bomber's hand scores the better of +1 and their place.
      const finishingBomb = calculateBombPenalties(seats, [1], 1, 0);
      expect(finishingBomb.results.find((r) => r.seatIndex === 1)).toMatchObject({ finishRank: 1, roundDelta: 2 });
    });
  });

  describe('Bomb flag precision', () => {
    it('sets roundHadBomb: false for four_kind on a free turn, and true only when bombing a single 2', () => {
      const fixedDeck = buildFixedDeckFromHands([
        [
          card(7, 'D'),
          card(7, 'C'),
          card(7, 'H'),
          card(7, 'S'),
          card(15, 'D'),
          card(4, 'D'),
        ],
        [
          card(8, 'D'),
          card(8, 'C'),
          card(8, 'H'),
          card(8, 'S'),
          card(15, 'S'),
        ],
        [
          card(9, 'D'),
          card(10, 'D'),
          card(11, 'D'),
          card(12, 'D'),
          card(13, 'D'),
        ],
        [card(5, 'C'), card(6, 'C')],
      ]);

      const state0 = createRoundState({
        roundNumber: 2,
        suitMode: 'ranked',
        seatConfigs: makeSeats(),
        shouldCollectThrees: false,
        forcedStarterSeat: 0,
        fixedDeck,
      });

      // Opening with four_kind on a free turn is NOT a bomb cut
      const freeFourKind = applyPlay(state0, 0, ['7D', '7C', '7H', '7S']);
      expect(freeFourKind.ok).toBe(true);
      if (freeFourKind.ok) {
        expect(freeFourKind.bombed).toBe(false);
        expect(freeFourKind.state.roundHadBomb).toBe(false);
      }

      // Seat 0 opens with single 2♦, Seat 1 cuts with four_kind 8s -> bombed: true, roundHadBomb: true
      const playTwo = applyPlay(state0, 0, ['2D']);
      expect(playTwo.ok).toBe(true);
      if (!playTwo.ok) return;

      const bombCut = applyPlay(playTwo.state, 1, ['8D', '8C', '8H', '8S']);
      expect(bombCut.ok).toBe(true);
      if (bombCut.ok) {
        expect(bombCut.bombed).toBe(true);
        expect(bombCut.state.roundHadBomb).toBe(true);
      }

      // Also verify straight_flush cutting single 2 sets bombed: true & roundHadBomb: true
      const playTwoBySeat1 = applyPlay(
        { ...state0, currentTurnSeat: 1 },
        1,
        ['2S'],
      );
      expect(playTwoBySeat1.ok).toBe(true);
      if (!playTwoBySeat1.ok) return;

      const sfBomb = applyPlay(playTwoBySeat1.state, 2, [
        '9D',
        '10D',
        'JD',
        'QD',
        'KD',
      ]);
      expect(sfBomb.ok).toBe(true);
      if (sfBomb.ok) {
        expect(sfBomb.bombed).toBe(true);
        expect(sfBomb.state.roundHadBomb).toBe(true);
      }
    });

    it('demotes 2 to smallest and disables bombs when a 5-card 2-3 straight_flush is played', () => {
      const seat0Hand = [
        card(12, 'S'),
        card(13, 'S'),
        card(14, 'S'),
        card(15, 'S'),
        card(3, 'S'),
        card(5, 'D'),
      ];
      const seat1Hand = [
        card(15, 'D'),
        card(3, 'D'),
        card(4, 'D'),
        card(4, 'C'),
        card(4, 'H'),
        card(4, 'S'),
      ];
      const seat2Hand = [card(3, 'C'), card(6, 'C')];
      const fixedDeck = buildFixedDeckFromHands([seat0Hand, seat1Hand, seat2Hand, []]);

      const start = createRoundState({
        roundNumber: 2,
        suitMode: 'ranked',
        seatConfigs: makeSeats(),
        shouldCollectThrees: false,
        forcedStarterSeat: 0,
        fixedDeck,
      });

      expect(start.twoDemoted).toBe(false);

      // Seat 0 plays Q-K-A-2-3♠ -> triggers twoDemoted!
      const afterWrap = applyPlay(start, 0, ['QS', 'KS', 'AS', '2S', '3S']);
      expect(afterWrap.ok).toBe(true);
      if (!afterWrap.ok) return;
      expect(afterWrap.state.twoDemoted).toBe(true);
      expect(afterWrap.state.roundHadBomb).toBe(false);
      // Seat 1's hand is re-sorted so 2D is now smallest at index 0
      expect(afterWrap.state.seats[1]?.hand[0]?.id).toBe('2D');

      // Seat 1 plays 2D on a free turn, then Seat 1's 4x4 cannot bomb 2D anymore,
      // while Seat 2 CAN beat 2D with 3C!
      const play2DFree = applyPlay(
        {
          ...afterWrap.state,
          currentTurnSeat: 1,
          lastPlayedCombo: null,
          lastPlayedSeat: null,
        },
        1,
        ['2D'],
      );
      expect(play2DFree.ok).toBe(true);
      if (!play2DFree.ok) return;

      const bombAttempt = applyPlay(
        { ...play2DFree.state, currentTurnSeat: 1 },
        1,
        ['4D', '4C', '4H', '4S'],
      );
      expect(bombAttempt.ok).toBe(false);

      const threeBeatsTwo = applyPlay(play2DFree.state, 2, ['3C']);
      expect(threeBeatsTwo.ok).toBe(true);
    });
  });

  describe('Finish order continuation & rank scoring (+2, +1, 0, -1)', () => {
    it('calculates rank scores (+2, +1, 0, -1) for finishOrder [0, 2, 1, 3]', () => {
      const deck = createDeck();
      const seat0: RoundSeatInternal = {
        seatIndex: 0,
        name: 'Andi',
        isBot: false,
        connected: true,
        hand: [],
        initialHandCount: 12,
        hasPlayedAnyCard: true,
        passedThisTrick: false,
        cumulativeScore: 100,
      };
      const seat1: RoundSeatInternal = {
        seatIndex: 1,
        name: 'Bot 1',
        isBot: true,
        connected: true,
        hand: [],
        initialHandCount: 11,
        hasPlayedAnyCard: true,
        passedThisTrick: false,
        cumulativeScore: 50,
      };
      const seat2: RoundSeatInternal = {
        seatIndex: 2,
        name: 'Bot 2',
        isBot: true,
        connected: true,
        hand: [],
        initialHandCount: 13,
        hasPlayedAnyCard: true,
        passedThisTrick: false,
        cumulativeScore: 0,
      };
      const seat3: RoundSeatInternal = {
        seatIndex: 3,
        name: 'Bot 3',
        isBot: true,
        connected: true,
        hand: deck.slice(21, 26),
        initialHandCount: 12,
        hasPlayedAnyCard: true,
        passedThisTrick: false,
        cumulativeScore: -10,
      };

      const summary = calculateRoundPenalties([seat0, seat1, seat2, seat3], [0, 2, 1, 3]);
      expect(summary.winnerSeat).toBe(0);
      expect(summary.winnerName).toBe('Andi');

      const [r0, r1, r2, r3] = summary.results;
      expect(r0).toMatchObject({
        seatIndex: 0,
        finishRank: 1,
        remainingCount: 0,
        roundDelta: 2,
        cumulativeScore: 102,
      });
      expect(r1).toMatchObject({
        seatIndex: 1,
        finishRank: 3,
        remainingCount: 0,
        roundDelta: 0,
        cumulativeScore: 50,
      });
      expect(r2).toMatchObject({
        seatIndex: 2,
        finishRank: 2,
        remainingCount: 0,
        roundDelta: 1,
        cumulativeScore: 1,
      });
      expect(r3).toMatchObject({
        seatIndex: 3,
        finishRank: 4,
        remainingCount: 5,
        roundDelta: -1,
        cumulativeScore: -11,
      });
    });

    it('forbids leaving a 2 for last: no closing play with a 2, no hand of only 2s', () => {
      const state = createRoundState({
        roundNumber: 3,
        suitMode: 'ranked',
        seatConfigs: makeSeats([0, 0, 0, 0]),
        shouldCollectThrees: false,
        forcedStarterSeat: 0,
      });
      const withHand = (hand: Card[], twoDemoted = false) => ({
        ...state,
        twoDemoted,
        lastPlayedCombo: null,
        lastPlayedSeat: null,
        seats: state.seats.map((s) => (s.seatIndex === 0 ? { ...s, hand } : s)),
      });

      const closeWithTwo = applyPlay(withHand([card(15, 'S')]), 0, ['2S']);
      expect(closeWithTwo.ok).toBe(false);
      if (!closeWithTwo.ok) expect(closeWithTwo.error).toContain('Kartu 2');

      expect(applyPlay(withHand([card(5, 'D'), card(15, 'S')]), 0, ['5D']).ok).toBe(false);
      expect(applyPlay(withHand([card(5, 'D'), card(15, 'S')]), 0, ['2S']).ok).toBe(true);
      expect(applyPlay(withHand([card(5, 'D'), card(5, 'C'), card(15, 'S'), card(15, 'H')]), 0, ['5D', '5C']).ok).toBe(false);

      // Once 2 has dropped to the smallest card the rule no longer applies.
      expect(applyPlay(withHand([card(15, 'S')], true), 0, ['2S']).ok).toBe(true);
    });

    it('continues playing after 1st & 2nd finish with free turn on next active player until 1 loser remains', () => {
      const fixedDeck = buildFixedDeckFromHands([
        [card(14, 'S')],
        [card(4, 'D'), card(8, 'D')],
        [card(5, 'D'), card(7, 'D')],
        [card(6, 'D'), card(9, 'D')],
      ]);

      const state = createRoundState({
        roundNumber: 3,
        suitMode: 'ranked',
        seatConfigs: makeSeats([10, 20, 30, 40]),
        shouldCollectThrees: false,
        forcedStarterSeat: 0,
        fixedDeck,
      });

      const almostWonState = {
        ...state,
        seats: state.seats.map((s) => {
          if (s.seatIndex === 0) return { ...s, hand: [card(14, 'S')] };
          if (s.seatIndex === 1) return { ...s, hand: [card(4, 'D'), card(8, 'D')] };
          if (s.seatIndex === 2) return { ...s, hand: [card(5, 'D'), card(7, 'D')] };
          return { ...s, hand: [card(6, 'D'), card(9, 'D')] };
        }),
      };

      // Seat 0 empties hand with A♠ -> 1st place! Game continues; trick resets so Seat 1 can play anything (4♦)!
      const win1 = applyPlay(almostWonState, 0, ['AS']);
      expect(win1.ok).toBe(true);
      if (!win1.ok) return;

      expect(win1.state.phase).toBe('playing');
      expect(win1.state.finishOrder).toEqual([0]);
      expect(win1.state.lastPlayedCombo).toBeNull();
      expect(win1.state.lastPlayedSeat).toBeNull();
      expect(win1.state.currentTurnSeat).toBe(1);

      // Seat 1 plays 4♦ (free turn even though Seat 0 closed with A♠!), Seat 2 plays 5♦, Seat 3 plays 6♦ -> wraps to Seat 1 (skips finished Seat 0!)
      const p1 = applyPlay(win1.state, 1, ['4D']);
      expect(p1.ok).toBe(true);
      if (!p1.ok) return;
      const p2 = applyPlay(p1.state, 2, ['5D']);
      expect(p2.ok).toBe(true);
      if (!p2.ok) return;
      const p3 = applyPlay(p2.state, 3, ['6D']);
      expect(p3.ok).toBe(true);
      if (!p3.ok) return;
      // Seat 0 is skipped -> back to Seat 1
      expect(p3.state.currentTurnSeat).toBe(1);

      // Seat 1 empties hand with 8♦ -> 2nd place! Game continues between Seat 2 & Seat 3; Seat 2 gets free turn!
      const win2 = applyPlay(p3.state, 1, ['8D']);
      expect(win2.ok).toBe(true);
      if (!win2.ok) return;
      expect(win2.state.phase).toBe('playing');
      expect(win2.state.finishOrder).toEqual([0, 1]);
      expect(win2.state.lastPlayedCombo).toBeNull();
      expect(win2.state.currentTurnSeat).toBe(2);

      // Seat 2 empties hand with 7♦ (even though Seat 1 closed with 8♦!) -> 3rd place! Only Seat 3 remains -> round_end!
      const win3 = applyPlay(win2.state, 2, ['7D']);
      expect(win3.ok).toBe(true);
      if (!win3.ok) return;

      expect(win3.state.phase).toBe('round_end');
      expect(win3.state.winnerSeat).toBe(0);
      expect(win3.state.finishOrder).toEqual([0, 1, 2]);
      expect(win3.state.roundSummary).not.toBeNull();
      expect(win3.state.roundSummary?.roundNumber).toBe(3);
      expect(win3.state.roundSummary?.winnerSeat).toBe(0);
      expect(win3.state.seats[0]?.cumulativeScore).toBe(10 + 2);
      expect(win3.state.seats[1]?.cumulativeScore).toBe(20 + 1);
      expect(win3.state.seats[2]?.cumulativeScore).toBe(30 + 0);
      expect(win3.state.seats[3]?.cumulativeScore).toBe(40 - 1);

      // Cannot play or pass after round_end
      expect(applyPlay(win3.state, 3, ['9D']).ok).toBe(false);
      expect(applyPass(win3.state, 3).ok).toBe(false);
    });
  });

  describe('toClientGameState privacy', () => {
    it('exposes only the viewer hand and never leaks opponent cards', () => {
      const fixedDeck = buildFixedDeckFromHands([
        [card(4, 'D')],
        [card(5, 'D')],
        [card(6, 'D')],
        [card(7, 'D')],
      ]);

      const state = createRoundState({
        roundNumber: 2,
        suitMode: 'ranked',
        seatConfigs: makeSeats(),
        shouldCollectThrees: false,
        forcedStarterSeat: 0,
        fixedDeck,
      });

      const clientView = toClientGameState(state, 2, {
        roomCode: 'ABCD',
        roomPhase: 'playing',
        hostSeat: 0,
        mode: 'multiplayer',
      });

      expect(clientView.viewerSeatIndex).toBe(2);
      expect(clientView.roomCode).toBe('ABCD');
      expect(clientView.roomPhase).toBe('playing');
      expect(clientView.hostSeat).toBe(0);
      expect(clientView.mode).toBe('multiplayer');
      expect(clientView.hand).toEqual(state.seats[2]?.hand);
      expect(clientView.seats).toHaveLength(4);

      for (const seatSnapshot of clientView.seats) {
        expect('hand' in seatSnapshot).toBe(false);
        expect(seatSnapshot.cardCount).toBe(13);
      }

      // Ensure no opponent card IDs appear anywhere in the serialized client view
      const serialized = JSON.stringify(clientView);
      for (const oppSeatIndex of [0, 1, 3]) {
        for (const oppCard of state.seats[oppSeatIndex]?.hand ?? []) {
          expect(serialized).not.toContain(`"${oppCard.id}"`);
        }
      }
    });
  });
});

describe('house rule: no hand may hold all four 2s', () => {
  // Fisher-Yates with an rng just under 1 swaps every card with itself, so the deck keeps
  // createDeck() order: ranks ascending, which puts all four 2s in the last seat's 13 cards.
  const identityRng = () => 0.999999;
  const twosPerSeat = (state: ReturnType<typeof createRoundState>) =>
    state.seats.map((seat) => seat.hand.filter((c) => c.rank === 15).length);

  it('detects a deal that gives one seat all four 2s', () => {
    expect(dealtHasAllFourTwos(createDeck())).toBe(true);
    const deck = createDeck();
    // Swap one 2 into the first seat's block.
    [deck[0], deck[51]] = [deck[51]!, deck[0]!];
    expect(dealtHasAllFourTwos(deck)).toBe(false);
  });

  it('shuffles and deals again straight away, and tells the table why', () => {
    let calls = 0;
    // First shuffle: unchanged deck (four 2s in seat 3). After that: an ordinary random shuffle.
    const rng = () => (calls++ < 51 ? identityRng() : Math.random());
    const state = createRoundState({
      roundNumber: 1,
      suitMode: 'ranked',
      seatConfigs: makeSeats(),
      shouldCollectThrees: false,
      rng,
    });
    expect(twosPerSeat(state).every((n) => n < 4)).toBe(true);
    expect(state.lastActionLabel).toBe(FOUR_TWOS_REDEAL_LABEL);
    const ids = state.seats.flatMap((s) => s.hand.map((c) => c.id));
    expect(new Set(ids).size).toBe(52);
  });

  it('still never deals four 2s to one seat with an rng that keeps repeating the same deal', () => {
    const state = createRoundState({
      roundNumber: 1,
      suitMode: 'ranked',
      seatConfigs: makeSeats(),
      shouldCollectThrees: false,
      rng: identityRng,
    });
    expect(twosPerSeat(state).every((n) => n < 4)).toBe(true);
    expect(state.lastActionLabel).toBe(FOUR_TWOS_REDEAL_LABEL);
    expect(new Set(state.seats.flatMap((s) => s.hand.map((c) => c.id))).size).toBe(52);
  });

  it('deals a fixed (test) deck exactly as given, without a redeal or notice', () => {
    const deck = createDeck();
    [deck[0], deck[51]] = [deck[51]!, deck[0]!];
    // A fixed deck is dealt exactly as given: no redeal, no notice.
    const state = createRoundState({
      roundNumber: 1,
      suitMode: 'ranked',
      seatConfigs: makeSeats(),
      shouldCollectThrees: false,
      fixedDeck: deck,
    });
    expect(state.lastActionLabel).toBeNull();
    expect(twosPerSeat(state)).toEqual([1, 0, 0, 3]);
  });
});
