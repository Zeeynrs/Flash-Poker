import { describe, expect, it } from 'vitest';
import { evaluateCombo, type Card, type ClientGameState, type SeatSnapshot } from '@capsa/shared';
import {
  appendHistory,
  deriveHistoryEvents,
  latestTrickActionBySeat,
  type HistoryEvent,
} from '../src/components/moveHistory';

function seat(seatIndex: number, overrides: Partial<SeatSnapshot> = {}): SeatSnapshot {
  return {
    seatIndex,
    name: ['Tamsy', 'Bot 1', 'Rina', 'Bot 3'][seatIndex]!,
    isBot: seatIndex % 2 === 1,
    temporaryBot: false,
    connected: true,
    cardCount: 10,
    passedThisTrick: false,
    cumulativeScore: 0,
    finishRank: null,
    ...overrides,
  };
}

function makeState(overrides: Partial<ClientGameState> = {}): ClientGameState {
  return {
    mode: 'solo',
    roomCode: null,
    roomPhase: 'playing',
    hostSeat: 0,
    viewerSeatIndex: 0,
    suitMode: 'ranked',
    roundNumber: 3,
    phase: 'playing',
    seats: [seat(0), seat(1), seat(2), seat(3)],
    hand: [],
    currentTurnSeat: 1,
    lastPlayedSeat: null,
    lastPlayedCombo: null,
    collectThreesApplied: false,
    collectedThrees: [],
    starterReason: 'prev_winner',
    starterSeat: 1,
    roundHadBomb: false,
    twoDemoted: false,
    finishOrder: [],
    winnerSeat: null,
    lastActionLabel: null,
    roundSummary: null,
    ...overrides,
  };
}

const sevens: Card[] = [
  { id: '7D', rank: 7, suit: 'D' },
  { id: '7C', rank: 7, suit: 'C' },
];
const pairSeven = evaluateCombo(sevens, 'ranked')!;

describe('deriveHistoryEvents', () => {
  it('starts a fresh log on a new round', () => {
    const result = deriveHistoryEvents(null, makeState());
    expect(result.reset).toBe(true);
    expect(result.events).toEqual([
      { kind: 'round', seatIndex: 1, text: 'Ronde 3 dimulai — Bot 1 jalan duluan' },
    ]);
  });

  it('records a play with the combo name', () => {
    const prev = makeState({ currentTurnSeat: 2 });
    const next = makeState({ currentTurnSeat: 3, lastPlayedSeat: 2, lastPlayedCombo: pairSeven });
    const { events } = deriveHistoryEvents(prev, next);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: 'play', seatIndex: 2 });
    expect(events[0]!.text).toContain('7');
  });

  it('records a pass from the pass flag', () => {
    const prev = makeState({ currentTurnSeat: 3, lastPlayedSeat: 2, lastPlayedCombo: pairSeven });
    const next = makeState({
      currentTurnSeat: 0,
      lastPlayedSeat: 2,
      lastPlayedCombo: pairSeven,
      seats: [seat(0), seat(1), seat(2), seat(3, { passedThisTrick: true })],
    });
    expect(deriveHistoryEvents(prev, next).events).toEqual([
      { kind: 'pass', seatIndex: 3, text: 'Pass' },
    ]);
  });

  it('infers the final pass of a trick and who takes control', () => {
    const prev = makeState({
      currentTurnSeat: 1,
      lastPlayedSeat: 2,
      lastPlayedCombo: pairSeven,
      seats: [seat(0, { passedThisTrick: true }), seat(1), seat(2), seat(3, { passedThisTrick: true })],
    });
    const next = makeState({ currentTurnSeat: 2, lastPlayedSeat: null, lastPlayedCombo: null });
    expect(deriveHistoryEvents(prev, next).events).toEqual([
      { kind: 'pass', seatIndex: 1, text: 'Pass' },
      { kind: 'control', seatIndex: 2, text: 'Rina bebas main kombinasi apa saja' },
    ]);
  });

  it('records a player finishing and the free turn after it', () => {
    const prev = makeState({ currentTurnSeat: 2, lastPlayedSeat: 1, lastPlayedCombo: pairSeven });
    const next = makeState({
      currentTurnSeat: 3,
      lastPlayedSeat: null,
      lastPlayedCombo: null,
      finishOrder: [2],
      seats: [seat(0), seat(1), seat(2, { cardCount: 0, finishRank: 1 }), seat(3)],
    });
    expect(deriveHistoryEvents(prev, next).events).toEqual([
      { kind: 'finish', seatIndex: 2, text: 'Habis kartu — Juara 1' },
      { kind: 'control', seatIndex: 3, text: 'Bot 3 bebas main kombinasi apa saja' },
    ]);
  });

  it('ignores snapshots where nothing happened', () => {
    const state = makeState({ lastPlayedSeat: 2, lastPlayedCombo: pairSeven });
    expect(deriveHistoryEvents(state, { ...state }).events).toEqual([]);
  });
});

describe('history helpers', () => {
  it('appends with ids and resets on a new round', () => {
    let counter = 0;
    const makeId = () => `e${++counter}`;
    const s1 = makeState();
    let history = appendHistory([], null, s1, makeId);
    const s2 = makeState({ currentTurnSeat: 2, lastPlayedSeat: 1, lastPlayedCombo: pairSeven });
    history = appendHistory(history, s1, s2, makeId);
    expect(history.map((e) => e.id)).toEqual(['e1', 'e2']);

    const s3 = makeState({ roundNumber: 4, starterSeat: 0 });
    history = appendHistory(history, s2, s3, makeId);
    expect(history).toHaveLength(1);
    expect(history[0]!.kind).toBe('round');
  });

  it('returns each seat latest action in the current trick only', () => {
    const history: HistoryEvent[] = [
      { id: '1', kind: 'play', seatIndex: 1, text: 'Pair 5' },
      { id: '2', kind: 'control', seatIndex: 1, text: 'Bot 1 bebas' },
      { id: '3', kind: 'play', seatIndex: 1, text: 'Pair 6' },
      { id: '4', kind: 'play', seatIndex: 2, text: 'Pair 7' },
      { id: '5', kind: 'pass', seatIndex: 3, text: 'Pass' },
    ];
    const map = latestTrickActionBySeat(history);
    expect(map.get(1)?.text).toBe('Pair 6');
    expect(map.get(2)?.text).toBe('Pair 7');
    expect(map.get(3)?.text).toBe('Pass');
    expect(map.has(0)).toBe(false);
  });
});
