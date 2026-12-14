import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DominoTableRunner,
  chooseDominoMove,
  createDominoSet,
  handPips,
  isDominoTileId,
  legalDominoMoves,
  passDomino,
  playDomino,
  startDominoRound,
  type DominoPlaced,
  type DominoRound,
  type DominoTile,
} from '../src';

function rngFrom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const tile = (id: string): DominoTile => ({ id, a: Number(id[0]), b: Number(id[2]) });
const placed = (left: number, right: number): DominoPlaced => ({
  id: `${Math.min(left, right)}-${Math.max(left, right)}`,
  left,
  right,
  seatIndex: 9,
});

function makeRound(hands: string[][], board: DominoPlaced[], toAct = 0): DominoRound {
  return {
    players: hands.map((ids, seatIndex) => ({ seatIndex, hand: ids.map(tile), lacks: [] })),
    toAct,
    board,
    openingIndex: 0,
    mustOpenWith: null,
    passes: 0,
    moveNumber: 5,
    last: null,
    result: null,
  };
}

describe('gaple rules', () => {
  it('has 28 unique tiles and validates ids', () => {
    expect(new Set(createDominoSet().map((t) => t.id)).size).toBe(28);
    expect(isDominoTileId('3-5')).toBe(true);
    for (const bad of ['5-3', '7-7', '3-5x', 35, null]) expect(isDominoTileId(bad)).toBe(false);
  });

  it('opens the first round with the highest double', () => {
    for (let seed = 1; seed < 60; seed++) {
      const round = startDominoRound({ seats: [0, 1, 2, 3], rng: rngFrom(seed) });
      const [a, b] = round.mustOpenWith!.split('-').map(Number);
      expect(a).toBe(b);
      expect(a).toBe(6); // all tiles are dealt with four players
      const opener = round.players[round.toAct]!;
      expect(legalDominoMoves(opener.hand, round.board, round.mustOpenWith)).toEqual([{ tileId: '6-6', side: 'right' }]);
      const other = opener.hand.find((t) => t.id !== '6-6')!;
      expect(playDomino(round, round.toAct, { tileId: other.id, side: 'right' }).ok).toBe(false);
    }
  });

  it('turns a tile so that the matching numbers touch', () => {
    const round = makeRound([['2-5', '1-1'], ['0-0']], [placed(5, 3), placed(3, 2)]);
    const left = playDomino(round, 0, { tileId: '2-5', side: 'left' });
    const right = playDomino(round, 0, { tileId: '2-5', side: 'right' });
    if (!left.ok || !right.ok) throw new Error('move refused');
    expect(left.round.board[0]).toMatchObject({ left: 2, right: 5 });
    expect(left.round.openingIndex).toBe(1);
    expect(right.round.board.at(-1)).toMatchObject({ left: 2, right: 5 });
    expect(playDomino(round, 0, { tileId: '1-1', side: 'left' }).ok).toBe(false);
  });

  it('only allows a pass without a matching tile, and remembers what the player lacks', () => {
    const board = [placed(5, 3)];
    expect(passDomino(makeRound([['3-4'], ['1-1']], board), 0).ok).toBe(false);
    const passed = passDomino(makeRound([['1-4', '0-0'], ['3-3', '1-1']], board), 0);
    if (!passed.ok) throw new Error(passed.error);
    expect(passed.round.players[0]!.lacks.sort()).toEqual([3, 5]);
    expect(passed.round.toAct).toBe(1);
  });

  it('ends when a hand is empty and charges the others their pips', () => {
    const result = playDomino(makeRound([['3-4'], ['6-6', '1-2']], [placed(5, 3)]), 0, { tileId: '3-4', side: 'right' });
    if (!result.ok) throw new Error(result.error);
    expect(result.round.result).toEqual({
      winnerSeat: 0,
      blocked: false,
      penalties: [
        { seatIndex: 0, pips: 0 },
        { seatIndex: 1, pips: 15 },
      ],
    });
  });

  it('gives a blocked line to the fewest pips, then the fewest tiles', () => {
    const blocked = playDomino(makeRound([['3-5', '6-6'], ['1-2', '0-1'], ['4-4']], [placed(5, 3)]), 0, { tileId: '3-5', side: 'right' });
    if (!blocked.ok) throw new Error(blocked.error);
    expect(blocked.round.result).toMatchObject({ winnerSeat: 1, blocked: true });
    const tie = playDomino(makeRound([['3-5', '6-6'], ['1-2', '0-1'], ['0-4']], [placed(5, 3)]), 0, { tileId: '3-5', side: 'right' });
    if (!tie.ok) throw new Error(tie.error);
    expect(tie.round.result).toMatchObject({ winnerSeat: 2, blocked: true });
  });

  it('never loses a tile or breaks the line over many rounds, and the bot beats random play', () => {
    let botWins = 0;
    const rounds = 2000;
    // Plain checks: an expect() per tile is slow enough to hit the time limit.
    const check = (ok: boolean, what: string) => {
      if (!ok) throw new Error(what);
    };
    for (let seed = 1; seed <= rounds; seed++) {
      const rng = rngFrom(seed * 7919);
      const seats = [0, 1, 2, 3].slice(0, 2 + (seed % 3));
      let round = startDominoRound({ seats, starterSeat: seed % 2 ? seats[seed % seats.length]! : null, rng });
      const total = round.players.reduce((n, p) => n + p.hand.length, 0);
      for (let step = 0; !round.result; step++) {
        check(step < 200, `seed ${seed}: round never ends`);
        const pos = round.toAct;
        const moves = legalDominoMoves(round.players[pos]!.hand, round.board, round.board.length ? null : round.mustOpenWith);
        const move = pos === 0 ? chooseDominoMove(round, pos, rng) : (moves[Math.floor(rng() * moves.length)] ?? null);
        check((move === null) === (moves.length === 0), `seed ${seed}: bot passed with a legal move`);
        const next = move ? playDomino(round, pos, move) : passDomino(round, pos);
        if (!next.ok) throw new Error(next.error);
        round = next.round;
        for (let i = 1; i < round.board.length; i++) check(round.board[i]!.left === round.board[i - 1]!.right, `seed ${seed}: line broken`);
        check(round.players.reduce((n, p) => n + p.hand.length, 0) + round.board.length === total, `seed ${seed}: tile lost`);
      }
      if (seats.length === 4 && round.result!.winnerSeat === 0) botWins++;
    }
    expect(botWins / (rounds / 3)).toBeGreaterThan(0.28);
  });
});

describe('gaple table', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const extra = { mode: 'online' as const, roomCode: 'ABCDE', hostSeat: 0 };
  function table(bots: number, seed = 5) {
    const runner = new DominoTableRunner({ onChange: () => undefined, botDelayMs: 20, passDelayMs: 20, turnTimeMs: 1000, roundPauseMs: 500, rng: rngFrom(seed) });
    runner.seatPlayer(0, { name: 'Tamsy', isBot: false });
    for (let i = 0; i < bots; i++) runner.addBot();
    return runner;
  }

  it('hides other hands until the round is over', () => {
    const t = table(3);
    expect(t.start()).toBeNull();
    const view = t.view(0, extra);
    expect(view.seats[0]!.tiles).toHaveLength(7);
    expect(view.seats.slice(1).every((s) => s.tiles.length === 0 && s.tileCount > 0)).toBe(true);
    while (t.getPhase() === 'playing') vi.advanceTimersByTime(100);
    const end = t.view(0, extra);
    for (const seat of end.seats) {
      expect(seat.tiles).toHaveLength(seat.tileCount);
      expect(seat.penalty).toBe(seat.seatIndex === end.winnerSeat ? 0 : handPips(seat.tiles));
    }
    t.dispose();
  });

  it('plays a match to the point limit and lets the lowest total win, then starts over', () => {
    const t = table(3);
    t.start();
    for (let i = 0; t.getPhase() !== 'match_end'; i++) {
      expect(i).toBeLessThan(50_000);
      vi.advanceTimersByTime(100);
    }
    const end = t.view(0, extra);
    const scores = end.seats.map((s) => s.score);
    expect(Math.max(...scores)).toBeGreaterThanOrEqual(100);
    expect(end.matchWinners.every((i) => scores[i] === Math.min(...scores))).toBe(true);
    expect(end.seats.reduce((n, s) => n + s.roundsWon, 0)).toBe(end.roundNumber);
    expect(t.start()).toBeNull();
    expect(t.view(0, extra)).toMatchObject({ phase: 'playing', roundNumber: 1, matchNumber: 2 });
    expect(t.view(0, extra).seats.every((s) => s.score === 0)).toBe(true);
    t.dispose();
  });

  it('the winner opens the next round freely', () => {
    const t = table(1, 11);
    t.start();
    while (t.getPhase() === 'playing') vi.advanceTimersByTime(100);
    const winner = t.view(0, extra).winnerSeat;
    if (t.getPhase() === 'round_end') {
      t.nextRound();
      expect(t.view(0, extra)).toMatchObject({ turnSeat: winner, mustOpenWith: null });
    }
    t.dispose();
  });

  it('a bot takes over when a player leaves mid-match, and nobody can sit down until it ends', () => {
    const t = table(1);
    t.seatPlayer(2, { name: 'Rina', isBot: false });
    t.start();
    t.removePlayer(2);
    const seat = t.view(0, extra).seats[2]!;
    expect(seat).toMatchObject({ isEmpty: false, isBot: true });
    expect(seat.name).not.toBe('Rina');
    expect(t.seatPlayer(3, { name: 'Baru', isBot: false })).toBe(false);
    t.dispose();
  });

  it('plays on for a disconnected player without waiting for the turn timer', () => {
    const t = table(1);
    t.start();
    while (t.getPhase() === 'playing' && t.view(0, extra).legal.length === 0) vi.advanceTimersByTime(20);
    const before = t.view(0, extra).moveNumber;
    t.setConnected(0, false);
    vi.advanceTimersByTime(25);
    expect(t.view(0, extra).moveNumber).toBeGreaterThan(before);
    t.dispose();
  });
});
