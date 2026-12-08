import { describe, expect, it } from 'vitest';
import { evaluateCombo, type Card, type ClientGameState, type SeatSnapshot } from '@capsa/shared';
import { mustPass } from '../src/components/autoPass';

function seat(seatIndex: number, overrides: Partial<SeatSnapshot> = {}): SeatSnapshot {
  return {
    seatIndex,
    name: `P${seatIndex}`,
    isBot: seatIndex !== 0,
    temporaryBot: false,
    connected: true,
    cardCount: 5,
    passedThisTrick: false,
    cumulativeScore: 0,
    finishRank: null,
    ...overrides,
  };
}

const c = (id: string, rank: Card['rank'], suit: Card['suit']): Card => ({ id, rank, suit });

function makeState(hand: Card[], table: Card[] | null, overrides: Partial<ClientGameState> = {}): ClientGameState {
  return {
    mode: 'solo',
    roomCode: null,
    roomPhase: 'playing',
    hostSeat: 0,
    viewerSeatIndex: 0,
    suitMode: 'ranked',
    roundNumber: 1,
    phase: 'playing',
    seats: [seat(0), seat(1), seat(2), seat(3)],
    hand,
    currentTurnSeat: 0,
    lastPlayedSeat: table ? 3 : null,
    lastPlayedCombo: table ? evaluateCombo(table, 'ranked') : null,
    collectThreesApplied: false,
    collectedThrees: [],
    starterReason: 'prev_winner',
    starterSeat: 0,
    roundHadBomb: false,
    twoDemoted: false,
    finishOrder: [],
    winnerSeat: null,
    lastActionLabel: null,
    roundSummary: null,
    ...overrides,
  };
}

describe('mustPass', () => {
  const lowHand = [c('3D', 3, 'D'), c('5C', 5, 'C'), c('8H', 8, 'H')];

  it('is true when nothing in hand beats the table', () => {
    expect(mustPass(makeState(lowHand, [c('2S', 15, 'S')]))).toBe(true);
    // A single 8 cannot beat a pair.
    expect(mustPass(makeState(lowHand, [c('KD', 13, 'D'), c('KS', 13, 'S')]))).toBe(true);
  });

  it('is false when some combo can beat the table', () => {
    expect(mustPass(makeState(lowHand, [c('7S', 7, 'S')]))).toBe(false);
  });

  it('never fires on a free turn, on someone else\'s turn, or after finishing', () => {
    expect(mustPass(makeState(lowHand, null))).toBe(false);
    expect(mustPass(makeState(lowHand, [c('2S', 15, 'S')], { currentTurnSeat: 1 }))).toBe(false);
    expect(
      mustPass(
        makeState(lowHand, [c('2S', 15, 'S')], {
          seats: [seat(0, { finishRank: 1, cardCount: 0 }), seat(1), seat(2), seat(3)],
        }),
      ),
    ).toBe(false);
    expect(mustPass(makeState(lowHand, [c('2S', 15, 'S')], { phase: 'round_end' }))).toBe(false);
  });
});
