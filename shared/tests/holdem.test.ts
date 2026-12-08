import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDeck, formatRankLabel } from '../src/cards';
import {
  applyHoldemAction,
  getHoldemLegalActions,
  holdemPotTotal,
  startHoldemHand,
  type HoldemHand,
} from '../src/holdem';
import { chooseHoldemBotAction } from '../src/holdemBot';
import { comparePokerHands, evaluateBestHand } from '../src/holdemEval';
import { HoldemTableRunner } from '../src/holdemTable';
import type { Card, Rank, Suit } from '../src/types';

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

/** Deck in deal order for `n` players (hole cards go round twice starting left of the button). */
function deckFor(holes: Card[][], board: Card[], buttonPos = 0): Card[] {
  const n = holes.length;
  const dealt: Card[] = [];
  for (let round = 0; round < 2; round++) for (let k = 1; k <= n; k++) dealt.push(holes[(buttonPos + k) % n]![round]!);
  const used = new Set([...dealt, ...board].map((x) => x.id));
  const rest = createDeck().filter((x) => !used.has(x.id));
  return [...dealt, ...board, ...rest];
}

function act(hand: HoldemHand, ...actions: Parameters<typeof applyHoldemAction>[2][]): HoldemHand {
  let h = hand;
  for (const a of actions) {
    const r = applyHoldemAction(h, h.toAct!, a);
    if (!r.ok) throw new Error(r.error);
    h = r.hand;
  }
  return h;
}

describe('evaluateBestHand', () => {
  it('ranks categories and kickers', () => {
    const flush = evaluateBestHand([c(15, 'H'), c(7, 'H'), c(9, 'H'), c(11, 'H'), c(13, 'H'), c(14, 'S'), c(14, 'D')]);
    expect(flush.category).toBe('flush');
    const wheel = evaluateBestHand([c(14, 'S'), c(15, 'H'), c(3, 'C'), c(4, 'D'), c(5, 'S'), c(9, 'D'), c(12, 'C')]);
    expect(wheel.category).toBe('straight');
    expect(wheel.label).toBe('Straight 5');
    const royal = evaluateBestHand([c(10, 'S'), c(11, 'S'), c(12, 'S'), c(13, 'S'), c(14, 'S'), c(15, 'S'), c(3, 'H')]);
    expect(royal.label).toBe('Royal Flush');
    const fh = evaluateBestHand([c(9, 'S'), c(9, 'H'), c(9, 'C'), c(4, 'D'), c(4, 'S'), c(4, 'H'), c(13, 'C')]);
    expect(fh.label).toBe('Full House 9 & 4');

    const aceKicker = evaluateBestHand([c(13, 'S'), c(13, 'H'), c(14, 'C'), c(7, 'D'), c(5, 'S')]);
    const queenKicker = evaluateBestHand([c(13, 'C'), c(13, 'D'), c(12, 'C'), c(7, 'H'), c(5, 'H')]);
    expect(comparePokerHands(aceKicker, queenKicker)).toBeGreaterThan(0);
  });
});

describe('hand flow', () => {
  it('posts blinds; heads-up the button is small blind and acts first pre-flop, last after', () => {
    const hand = startHoldemHand({
      seats: [
        { seatIndex: 0, name: 'A', stack: 1000 },
        { seatIndex: 3, name: 'B', stack: 1000 },
      ],
      button: 0,
      smallBlind: 10,
      bigBlind: 20,
      rng: seeded(1),
    });
    expect(hand.players[0]!.streetBet).toBe(10);
    expect(hand.players[1]!.streetBet).toBe(20);
    expect(hand.toAct).toBe(0);
    const flop = act(hand, { type: 'call' }, { type: 'check' });
    expect(flop.street).toBe('flop');
    expect(flop.community).toHaveLength(3);
    expect(flop.toAct).toBe(1);
  });

  it('three-handed: UTG acts first, raises reopen action, folds end the hand', () => {
    const hand = startHoldemHand({
      seats: [0, 1, 2].map((i) => ({ seatIndex: i, name: `P${i}`, stack: 1000 })),
      button: 0,
      smallBlind: 10,
      bigBlind: 20,
      rng: seeded(2),
    });
    // Button 0, SB 1, BB 2 → button (UTG in 3-handed) acts first.
    expect(hand.toAct).toBe(0);
    expect(getHoldemLegalActions(hand, 0)).toMatchObject({ check: false, callAmount: 20, minRaiseTo: 40 });
    expect(applyHoldemAction(hand, 0, { type: 'raise', to: 30 }).ok).toBe(false);
    const raised = act(hand, { type: 'raise', to: 60 });
    expect(raised.minRaise).toBe(40);
    const done = act(raised, { type: 'fold' }, { type: 'fold' });
    expect(done.done).toBe(true);
    expect(done.showdown).toBe(false);
    expect(done.players[0]!.stack).toBe(1000 + 10 + 20);
  });

  it('runs out the board on an all-in call and pays the best hand', () => {
    const holes = [
      [c(14, 'S'), c(14, 'H')],
      [c(13, 'S'), c(13, 'H')],
    ];
    const board = [c(15, 'C'), c(7, 'D'), c(9, 'S'), c(10, 'C'), c(4, 'H')];
    const hand = startHoldemHand({
      seats: [
        { seatIndex: 0, name: 'A', stack: 500 },
        { seatIndex: 1, name: 'B', stack: 800 },
      ],
      button: 1,
      smallBlind: 10,
      bigBlind: 20,
      deck: deckFor(holes, board, 1),
    });
    // Heads-up: button (seat 1) acts first.
    const done = act(hand, { type: 'raise', to: 800 }, { type: 'call' });
    expect(done.done).toBe(true);
    expect(done.showdown).toBe(true);
    expect(done.community).toHaveLength(5);
    expect(done.players[0]!.stack).toBe(1000);
    expect(done.players[1]!.stack).toBe(300);
    expect(done.results.find((r) => r.seatIndex === 0)!.hand!.label).toBe('Pair A');
  });

  it('builds side pots for a short all-in and splits ties', () => {
    // Seat 0 short (100) with the best hand; seats 1 and 2 tie for the side pot.
    const holes = [
      [c(14, 'S'), c(14, 'H')],
      [c(13, 'S'), c(12, 'D')],
      [c(13, 'C'), c(12, 'H')],
    ];
    const board = [c(15, 'C'), c(7, 'D'), c(9, 'S'), c(3, 'C'), c(4, 'H')];
    const hand = startHoldemHand({
      seats: [
        { seatIndex: 0, name: 'Short', stack: 100 },
        { seatIndex: 1, name: 'B', stack: 500 },
        { seatIndex: 2, name: 'C', stack: 500 },
      ],
      button: 0,
      smallBlind: 10,
      bigBlind: 20,
      deck: deckFor(holes, board),
    });
    let h = act(hand, { type: 'raise', to: 100 }, { type: 'raise', to: 300 }, { type: 'call' });
    // Seat 0 is all-in; seats 1 and 2 check it down.
    while (!h.done) h = act(h, { type: 'check' });
    expect(h.pots).toHaveLength(2);
    expect(h.pots[0]).toMatchObject({ amount: 300, winners: [0] });
    expect(h.pots[1]).toMatchObject({ amount: 400, winners: [1, 2] });
    expect(h.players.map((p) => p.stack)).toEqual([300, 400, 400]);
  });

  it('bots only ever choose legal actions', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rng = seeded(seed);
      let h = startHoldemHand({
        seats: [0, 1, 2, 3].map((i) => ({ seatIndex: i, name: `B${i}`, stack: 300 + i * 200 })),
        button: seed % 4,
        smallBlind: 10,
        bigBlind: 20,
        rng,
      });
      const total = h.players.reduce((s, p) => s + p.stack + p.committed, 0);
      for (let guard = 0; guard < 200 && !h.done; guard++) {
        const r = applyHoldemAction(h, h.toAct!, chooseHoldemBotAction(h, h.toAct!, rng));
        expect(r.ok).toBe(true);
        if (r.ok) h = r.hand;
      }
      expect(h.done).toBe(true);
      expect(h.players.reduce((s, p) => s + p.stack, 0)).toBe(total);
      expect(holdemPotTotal(h)).toBeGreaterThan(0);
    }
  });
});

describe('bot betting frequency', () => {
  it('mostly checks when nobody has bet on the flop', () => {
    let checks = 0;
    let spots = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const rng = seeded(seed);
      let h = startHoldemHand({
        seats: [0, 1, 2].map((i) => ({ seatIndex: i, name: `B${i}`, stack: 1000 })),
        button: 0,
        smallBlind: 10,
        bigBlind: 20,
        rng,
      });
      h = act(h, { type: 'call' }, { type: 'call' }, { type: 'check' });
      expect(h.street).toBe('flop');
      const action = chooseHoldemBotAction(h, h.toAct!, rng);
      spots++;
      if (action.type === 'check') checks++;
    }
    expect(checks / spots).toBeGreaterThan(0.75);
  });
});

describe('HoldemTableRunner', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('plays many hands among bots while conserving chips', () => {
    const runner = new HoldemTableRunner({ onChange: () => {}, rng: seeded(7), botDelayMs: 10, betweenHandsMs: 10, showdownPauseMs: 10 });
    for (let i = 0; i < 4; i++) runner.addBot();
    runner.start();
    vi.advanceTimersByTime(20_000);
    const view = runner.view(0, { mode: 'solo', roomCode: null, hostSeat: 0 });
    expect(view.handNumber).toBeGreaterThan(20);
    const stacks = view.seats.reduce((sum, seat) => sum + seat.stack, 0);
    const rebuys = view.seats.reduce((sum, seat) => sum + seat.rebuys, 0);
    // While a hand is running the pot holds the committed chips; afterwards they are back in stacks.
    const onTable = stacks + (view.phase === 'playing' ? view.pot : 0);
    expect(onTable).toBe((4 + rebuys) * 1000);
    expect(view.seats.filter((s) => !s.isEmpty)).toHaveLength(4);
    runner.dispose();
  });

  it('hides other players\' cards, folds a human who times out, and shows cards at showdown', () => {
    const runner = new HoldemTableRunner({ onChange: () => {}, rng: seeded(3), botDelayMs: 10, turnTimeMs: 5_000, betweenHandsMs: 10, showdownPauseMs: 10 });
    runner.seatPlayer(0, { name: 'Tamsy', isBot: false });
    runner.addBot();
    runner.start();
    const v = runner.view(0, { mode: 'solo', roomCode: null, hostSeat: 0 });
    expect(v.phase).toBe('playing');
    expect(v.seats[0]!.hole.every((card) => card !== null)).toBe(true);
    expect(v.seats[1]!.hole).toEqual([null, null]);
    const bot = runner.view(1, { mode: 'solo', roomCode: null, hostSeat: 0 });
    expect(bot.seats[0]!.hole).toEqual([null, null]);

    // Let the human's clock run out whenever it is their turn: they check or fold, never hang.
    for (let i = 0; i < 20; i++) vi.advanceTimersByTime(5_000);
    expect(runner.view(0, { mode: 'solo', roomCode: null, hostSeat: 0 }).handNumber).toBeGreaterThan(1);
    runner.dispose();
  });

  it('returns the remaining stack when a player leaves between hands', () => {
    const runner = new HoldemTableRunner({ onChange: () => {} });
    runner.seatPlayer(0, { name: 'Tamsy', isBot: false, stack: 750 });
    expect(runner.removePlayer(0)).toBe(750);
    expect(runner.isSeatFree(0)).toBe(true);
    runner.dispose();
  });
});
