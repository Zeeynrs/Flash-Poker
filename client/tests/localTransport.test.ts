import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  chooseBotAction,
  evaluateCombo,
  findAllPlayableCombos,
  type ClientGameState,
} from '@capsa/shared';
import { LocalTransport } from '../src/transport/localTransport';
import type { TransportSnapshot } from '../src/transport/types';

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function findSeedWhereBotOpens(): number {
  for (let seed = 1; seed <= 200; seed++) {
    const t = new LocalTransport({ botDelayMs: 50, rng: createSeededRng(seed) });
    t.startSolo('Tamsy', 'ranked');
    const starter = t.getSnapshot().state?.currentTurnSeat ?? 0;
    t.dispose();
    if (starter !== 0) {
      return seed;
    }
  }
  throw new Error('Could not find a seed where a bot holds 3S');
}

function findSeedWhereHumanOpens(): number {
  for (let seed = 1; seed <= 200; seed++) {
    const t = new LocalTransport({ botDelayMs: 50, rng: createSeededRng(seed) });
    t.startSolo('Tamsy', 'ranked');
    const starter = t.getSnapshot().state?.currentTurnSeat ?? 1;
    t.dispose();
    if (starter === 0) {
      return seed;
    }
  }
  throw new Error('Could not find a seed where human holds 3S');
}

function pickLegalHumanAction(state: ClientGameState): { type: 'play'; cardIds: string[] } | { type: 'pass' } {
  const playable = findAllPlayableCombos(state.hand, state.lastPlayedCombo, state.suitMode);
  if (state.lastPlayedCombo === null) {
    const first = playable[0];
    if (!first) {
      throw new Error('Expected at least one legal combo on free turn');
    }
    return { type: 'play', cardIds: first.cards.map((c) => c.id) };
  }

  const pick = playable[0];
  if (pick) {
    return { type: 'play', cardIds: pick.cards.map((c) => c.id) };
  }
  return { type: 'pass' };
}

describe('LocalTransport', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('starts solo immediately with 1 human at seat 0 and 3 bots without WebSocket or fetch', () => {
    vi.useFakeTimers();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const transport = new LocalTransport({ botDelayMs: 50, rng: createSeededRng(7) });
    const snapshots: TransportSnapshot[] = [];
    const unsubscribe = transport.subscribe((snap) => snapshots.push(snap));

    transport.startSolo('Tamsy', 'unranked');

    const snap = transport.getSnapshot();
    expect(snap.connectionStatus).toBe('offline_solo');
    expect(snap.error).toBeNull();
    expect(snap.state).not.toBeNull();
    expect(snap.state?.mode).toBe('solo');
    expect(snap.state?.roomPhase).toBe('playing');
    expect(snap.state?.phase).toBe('playing');
    expect(snap.state?.suitMode).toBe('unranked');
    expect(snap.state?.viewerSeatIndex).toBe(0);
    expect(snap.state?.roundNumber).toBe(1);
    expect(snap.state?.collectThreesApplied).toBe(true);
    expect(snap.state?.seats).toHaveLength(4);
    expect(snap.state?.seats[0]?.name).toBe('Tamsy');
    expect(snap.state?.seats[0]?.isBot).toBe(false);
    expect(snap.state?.seats[1]?.isBot).toBe(true);
    expect(snap.state?.seats[2]?.isBot).toBe(true);
    expect(snap.state?.seats[3]?.isBot).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(snapshots.length).toBeGreaterThanOrEqual(1);

    unsubscribe();
    transport.dispose();
  });

  it('automatically advances bot turns when a bot opens the round until human turn or round end', () => {
    vi.useFakeTimers();
    const botStartSeed = findSeedWhereBotOpens();

    const transport = new LocalTransport({
      botDelayMs: 25,
      rng: createSeededRng(botStartSeed),
    });

    transport.startSolo('Tamsy', 'ranked');
    const initial = transport.getSnapshot().state!;
    expect(initial.currentTurnSeat).not.toBe(0);

    let guard = 0;
    while (
      transport.getSnapshot().state?.phase === 'playing' &&
      transport.getSnapshot().state?.currentTurnSeat !== 0 &&
      guard < 40
    ) {
      vi.advanceTimersByTime(25);
      guard++;
    }

    const afterBots = transport.getSnapshot().state!;
    expect(afterBots.phase === 'round_end' || afterBots.currentTurnSeat === 0).toBe(true);
    expect(afterBots.lastActionLabel).not.toBeNull();

    transport.dispose();
  });

  it('supports playCards, passTurn, validation errors, and full round completion to nextRound', () => {
    vi.useFakeTimers();
    const humanStartSeed = findSeedWhereHumanOpens();
    const transport = new LocalTransport({
      botDelayMs: 10,
      rng: createSeededRng(humanStartSeed),
    });

    transport.startSolo('Tamsy', 'ranked');
    let state = transport.getSnapshot().state!;
    expect(state.currentTurnSeat).toBe(0);

    // Passing on a free turn produces a clean Indonesian error without changing state
    transport.passTurn();
    expect(transport.getSnapshot().error).toBeTruthy();
    transport.clearError();
    expect(transport.getSnapshot().error).toBeNull();

    // Playing invalid empty selection sets error
    transport.playCards([]);
    expect(transport.getSnapshot().error).toBeTruthy();
    transport.clearError();

    // Play out round 1 completely
    let safety = 0;
    while (transport.getSnapshot().state?.phase === 'playing' && safety < 500) {
      state = transport.getSnapshot().state!;
      if (state.currentTurnSeat === 0) {
        const action = pickLegalHumanAction(state);
        if (action.type === 'play') {
          transport.playCards(action.cardIds);
        } else {
          transport.passTurn();
        }
        expect(transport.getSnapshot().error).toBeNull();
      } else {
        vi.advanceTimersByTime(10);
      }
      safety++;
    }

    const endRound1 = transport.getSnapshot().state!;
    expect(endRound1.phase).toBe('round_end');
    expect(endRound1.roomPhase).toBe('round_end');
    expect(endRound1.roundSummary).not.toBeNull();

    // Start round 2 and verify Collect-3 matches whether round 1 had a bomb
    const round1HadBomb = endRound1.roundHadBomb;
    const round1Winner = endRound1.winnerSeat;
    transport.nextRound();

    const round2 = transport.getSnapshot().state!;
    expect(round2.roundNumber).toBe(2);
    expect(round2.phase).toBe('playing');
    expect(round2.collectThreesApplied).toBe(round1HadBomb);
    if (!round1HadBomb) {
      expect(round2.starterReason).toBe('prev_winner');
      expect(round2.starterSeat).toBe(round1Winner);
    } else {
      expect(round2.starterReason).toBe('3S');
    }

    // Reset scores zeroes cumulativeScore
    transport.resetScores();
    for (const seat of transport.getSnapshot().state!.seats) {
      expect(seat.cumulativeScore).toBe(0);
    }

    transport.dispose();
  });

  it('honors roundHadBomb for Collect-3 on nextRound when a bomb was played', () => {
    vi.useFakeTimers();

    // Find a seed where at least one round naturally produces a bomb, or verify both states across seeds
    let observedBombRound = false;
    for (let seed = 1; seed <= 60 && !observedBombRound; seed++) {
      const transport = new LocalTransport({
        botDelayMs: 5,
        rng: createSeededRng(seed),
      });
      transport.startSolo('Tamsy', 'ranked');

      let safety = 0;
      while (transport.getSnapshot().state?.phase === 'playing' && safety < 400) {
        const st = transport.getSnapshot().state!;
        if (st.currentTurnSeat === 0) {
          // Prefer a bomb if one is playable on human's turn
          const playable = findAllPlayableCombos(st.hand, st.lastPlayedCombo, st.suitMode);
          const bomb = playable.find(
            (c) => c.type === 'four_kind' || c.type === 'straight_flush',
          );
          if (bomb && st.lastPlayedCombo !== null) {
            const combo = evaluateCombo(bomb.cards, st.suitMode);
            if (combo) {
              transport.playCards(bomb.cards.map((c) => c.id));
            }
          } else {
            const action = pickLegalHumanAction(st);
            if (action.type === 'play') {
              transport.playCards(action.cardIds);
            } else {
              transport.passTurn();
            }
          }
        } else {
          vi.advanceTimersByTime(5);
        }
        safety++;
      }

      const endState = transport.getSnapshot().state!;
      if (endState.phase === 'round_end' && endState.roundHadBomb) {
        observedBombRound = true;
        transport.nextRound();
        const next = transport.getSnapshot().state!;
        expect(next.collectThreesApplied).toBe(true);
        expect(next.starterReason).toBe('3S');
      }

      transport.dispose();
    }

    expect(observedBombRound).toBe(true);
    void chooseBotAction;
  });

  it('cleans up all timers and resets state on leaveRoom', () => {
    vi.useFakeTimers();
    const botStartSeed = findSeedWhereBotOpens();
    const transport = new LocalTransport({
      botDelayMs: 50,
      rng: createSeededRng(botStartSeed),
    });

    const listener = vi.fn();
    transport.subscribe(listener);
    transport.startSolo('Tamsy', 'ranked');
    listener.mockClear();

    expect(vi.getTimerCount()).toBeGreaterThan(0);

    transport.leaveRoom();

    expect(vi.getTimerCount()).toBe(0);
    expect(transport.getSnapshot()).toEqual({
      state: null,
      connectionStatus: 'idle',
      error: null,
    });

    // Advancing timers should NOT trigger any state updates after leaveRoom
    listener.mockClear();
    vi.advanceTimersByTime(500);
    expect(listener).not.toHaveBeenCalled();
  });

  it('acts for the human when the turn timer runs out', () => {
    vi.useFakeTimers();
    let humanStartSeed = -1;
    for (let seed = 1; seed <= 200; seed++) {
      const probe = new LocalTransport({ botDelayMs: 50, rng: createSeededRng(seed) });
      probe.startSolo('Tamsy', 'ranked');
      const starter = probe.getSnapshot().state?.currentTurnSeat;
      probe.dispose();
      if (starter === 0) {
        humanStartSeed = seed;
        break;
      }
    }
    expect(humanStartSeed).toBeGreaterThan(0);

    const transport = new LocalTransport({
      botDelayMs: 50,
      turnTimeLimitMs: 1_000,
      rng: createSeededRng(humanStartSeed),
    });
    transport.startSolo('Tamsy', 'ranked');

    const start = transport.getSnapshot().state!;
    expect(start.currentTurnSeat).toBe(0);
    expect(start.turnTimeLimitMs).toBe(1_000);
    expect(start.turnRemainingMs).toBe(1_000);
    const handBefore = start.hand.length;

    vi.advanceTimersByTime(999);
    expect(transport.getSnapshot().state!.currentTurnSeat).toBe(0);

    vi.advanceTimersByTime(1);
    const after = transport.getSnapshot().state!;
    expect(after.lastPlayedSeat).toBe(0);
    expect(after.lastPlayedCombo?.type).toBe('single');
    expect(after.hand.length).toBe(handBefore - 1);
    expect(after.turnRemainingMs).toBeNull();

    transport.dispose();
  });
});
