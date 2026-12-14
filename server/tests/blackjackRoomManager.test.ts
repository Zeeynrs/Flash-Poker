import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BJ_STARTING_STACK,
  formatRankLabel,
  type BlackjackServerMessage,
  type BlackjackTableState,
  type Card,
  type Rank,
  type Suit,
} from '@capsa/shared';
import { BlackjackRoomManager } from '../src/blackjackRoomManager';
import { parseBlackjackMessage } from '../src/protocol';

let serial = 0;
function c(rank: Rank, suit: Suit = 'S'): Card {
  return { id: `${formatRankLabel(rank)}${suit}-t${serial++}`, rank, suit };
}

/** Fixed shoe: the given cards first, then plenty of filler so it never reshuffles. */
function fixedShoe(first: Card[]): () => Card[] {
  return () => [...first, ...Array.from({ length: 120 }, () => c(5, 'D'))];
}

class Harness {
  readonly messages = new Map<string, BlackjackServerMessage[]>();
  readonly manager: BlackjackRoomManager;

  constructor(shoe: Card[] = [], extra: Partial<ConstructorParameters<typeof BlackjackRoomManager>[0]> = {}) {
    this.manager = new BlackjackRoomManager({
      sendToClient: (clientId, message) => {
        const list = this.messages.get(clientId) ?? [];
        list.push(message);
        this.messages.set(clientId, list);
      },
      betTimeMs: 15_000,
      turnTimeMs: 20_000,
      nextRoundMs: 5_000,
      botDelayMs: 100,
      dealerStepMs: 100,
      gracePeriodMs: 60_000,
      shoeFactory: fixedShoe(shoe),
      rng: () => 0,
      ...extra,
    });
  }

  last<T extends BlackjackServerMessage['type']>(clientId: string, type: T) {
    const list = this.messages.get(clientId) ?? [];
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i]!.type === type) return list[i] as Extract<BlackjackServerMessage, { type: T }>;
    }
    return undefined;
  }

  state(clientId: string): BlackjackTableState {
    const msg = this.last(clientId, 'bj_state');
    if (!msg) throw new Error(`no state for ${clientId}`);
    return msg.state;
  }

  error(clientId: string): string | undefined {
    return this.last(clientId, 'bj_error')?.message;
  }
}

describe('BlackjackRoomManager', () => {
  let h: Harness | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    h?.manager.dispose();
    h = null;
    vi.useRealTimers();
  });

  it('runs a solo-human round: bet, play, dealer, settle, next betting round', () => {
    // Player 10+8 = 18, dealer 9 + hole 7 = 16 → draws 10 → bust.
    h = new Harness([c(10), c(9, 'H'), c(8), c(7, 'D'), c(10, 'C')]);
    h.manager.handleMessage('c0', { type: 'bj_create', playerName: 'Tamsy' });
    const joined = h.last('c0', 'bj_joined')!;
    expect(joined.isHost).toBe(true);
    expect(h.state('c0').phase).toBe('waiting');

    h.manager.handleMessage('c0', { type: 'bj_start' });
    expect(h.state('c0').phase).toBe('betting');
    expect(h.state('c0').timerKind).toBe('bet');

    h.manager.handleMessage('c0', { type: 'bj_bet', amount: 100 });
    let s = h.state('c0');
    expect(s.phase).toBe('playing');
    expect(s.turnSeat).toBe(0);
    expect(s.timerKind).toBe('turn');
    expect(s.seats[0]!.stack).toBe(BJ_STARTING_STACK - 100);
    // The hole card is never sent before it is revealed.
    expect(s.dealer).toHaveLength(2);
    expect(s.dealer[1]).toBeNull();
    expect(JSON.stringify(s)).not.toContain('shoe');

    h.manager.handleMessage('c0', { type: 'bj_action', action: 'stand' });
    expect(h.state('c0').phase).toBe('dealer');
    vi.advanceTimersByTime(100); // reveal
    expect(h.state('c0').dealer[1]).not.toBeNull();
    vi.advanceTimersByTime(100); // draw 10 → bust
    vi.advanceTimersByTime(100); // settle
    s = h.state('c0');
    expect(s.phase).toBe('settled');
    expect(s.seats[0]!.hands[0]!.outcome).toBe('win');
    expect(s.seats[0]!.stack).toBe(BJ_STARTING_STACK + 100);

    vi.advanceTimersByTime(5_000);
    expect(h.state('c0').phase).toBe('betting');
    expect(h.state('c0').roundNumber).toBe(1);
  });

  it('auto-stands a human whose turn timer expires and lets bots play by themselves', () => {
    h = new Harness();
    h.manager.handleMessage('c0', { type: 'bj_create', playerName: 'Host' });
    h.manager.handleMessage('c0', { type: 'bj_add_bot' });
    expect(h.state('c0').seats[1]!.isBot).toBe(true);
    h.manager.handleMessage('c0', { type: 'bj_start' });
    // Bot bets right away; the round waits for the human.
    expect(h.state('c0').seats[1]!.pendingBet).not.toBeNull();
    expect(h.state('c0').phase).toBe('betting');

    h.manager.handleMessage('c0', { type: 'bj_bet', amount: 50 });
    expect(h.state('c0').phase).toBe('playing');
    expect(h.state('c0').turnSeat).toBe(0);

    vi.advanceTimersByTime(19_999);
    expect(h.state('c0').turnSeat).toBe(0);
    vi.advanceTimersByTime(1);
    // Human stood automatically; the bot (seat 1) now plays, then the dealer, then settle.
    for (let i = 0; i < 40 && h.state('c0').phase !== 'settled'; i++) vi.advanceTimersByTime(100);
    const s = h.state('c0');
    expect(s.phase).toBe('settled');
    expect(s.seats[0]!.hands[0]!.stood).toBe(true);
    expect(s.seats[1]!.hands.length).toBeGreaterThan(0);
  });

  it('validates bets, host-only actions, and rebuys', () => {
    h = new Harness();
    h.manager.handleMessage('c0', { type: 'bj_create', playerName: 'Host' });
    const code = h.last('c0', 'bj_joined')!.roomCode;
    h.manager.handleMessage('c1', { type: 'bj_join', roomCode: code, playerName: 'Rina' });
    expect(h.last('c1', 'bj_joined')!.seatIndex).toBe(1);

    h.manager.handleMessage('c1', { type: 'bj_start' });
    expect(h.error('c1')).toBe('Hanya host yang bisa melakukan ini.');

    h.manager.handleMessage('c0', { type: 'bj_bet', amount: 50 });
    expect(h.error('c0')).toContain('awal ronde');

    h.manager.handleMessage('c0', { type: 'bj_start' });
    h.manager.handleMessage('c0', { type: 'bj_bet', amount: 5 });
    expect(h.error('c0')).toContain('Taruhan harus');
    h.manager.handleMessage('c0', { type: 'bj_bet', amount: 1_001 });
    expect(h.error('c0')).toContain('Taruhan harus 10–1000');
    // Everything on the table is allowed.
    h.manager.handleMessage('c0', { type: 'bj_bet', amount: 1_000 });
    expect(h.state('c0').seats[0]!.pendingBet).toBe(1_000);

    // Waiting for Rina: no deal yet.
    h.manager.handleMessage('c0', { type: 'bj_bet', amount: 50 });
    expect(h.state('c0').phase).toBe('betting');

    h.manager.handleMessage('c1', { type: 'bj_rebuy' });
    expect(h.error('c1')).toContain('Modal masih cukup');

    h.manager.handleMessage('c1', { type: 'bj_bet', amount: 20 });
    expect(h.state('c0').phase).not.toBe('betting');
  });

  it('deals without a player who did not bet in time', () => {
    h = new Harness();
    h.manager.handleMessage('c0', { type: 'bj_create', playerName: 'Host' });
    const code = h.last('c0', 'bj_joined')!.roomCode;
    h.manager.handleMessage('c1', { type: 'bj_join', roomCode: code, playerName: 'Rina' });
    h.manager.handleMessage('c0', { type: 'bj_start' });
    h.manager.handleMessage('c0', { type: 'bj_bet', amount: 30 });
    vi.advanceTimersByTime(15_000);
    const s = h.state('c1');
    expect(s.phase).not.toBe('betting');
    expect(s.seats[0]!.inRound).toBe(true);
    expect(s.seats[1]!.inRound).toBe(false);
  });

  it('keeps a disconnected seat for the grace period and restores it on reconnect', () => {
    h = new Harness();
    h.manager.handleMessage('c0', { type: 'bj_create', playerName: 'Host' });
    const joined0 = h.last('c0', 'bj_joined')!;
    h.manager.handleMessage('c1', { type: 'bj_join', roomCode: joined0.roomCode, playerName: 'Rina' });
    const joined1 = h.last('c1', 'bj_joined')!;

    h.manager.handleDisconnect('c1');
    expect(h.state('c0').seats[1]!.connected).toBe(false);
    vi.advanceTimersByTime(30_000);

    h.manager.handleMessage('c1b', {
      type: 'bj_reconnect',
      roomCode: joined1.roomCode,
      playerToken: joined1.playerToken,
    });
    expect(h.last('c1b', 'bj_joined')!.seatIndex).toBe(1);
    expect(h.state('c0').seats[1]!.connected).toBe(true);

    // After the grace period a disconnected seat is freed.
    h.manager.handleDisconnect('c1b');
    vi.advanceTimersByTime(60_000);
    expect(h.state('c0').seats[1]!.isEmpty).toBe(true);
  });

  it('closes the room when the last human leaves and moves the host when the host leaves', () => {
    h = new Harness();
    h.manager.handleMessage('c0', { type: 'bj_create', playerName: 'Host' });
    const code = h.last('c0', 'bj_joined')!.roomCode;
    h.manager.handleMessage('c1', { type: 'bj_join', roomCode: code, playerName: 'Rina' });
    h.manager.handleMessage('c0', { type: 'bj_leave' });
    expect(h.state('c1').hostSeat).toBe(1);
    h.manager.handleMessage('c1', { type: 'bj_leave' });
    expect(h.manager.getRoomCount()).toBe(0);
  });
  it('seats at most 3 players and turns a 4th away', () => {
    h = new Harness();
    h.manager.handleMessage('c0', { type: 'bj_create', playerName: 'Host' });
    const code = h.last('c0', 'bj_joined')!.roomCode;
    h.manager.handleMessage('c1', { type: 'bj_join', roomCode: code, playerName: 'Rina' });
    h.manager.handleMessage('c2', { type: 'bj_join', roomCode: code, playerName: 'Doni' });
    expect(h.state('c0').seats).toHaveLength(3);
    expect(h.state('c0').seats.every((s) => !s.isEmpty)).toBe(true);

    h.manager.handleMessage('c3', { type: 'bj_join', roomCode: code, playerName: 'Sari' });
    expect(h.last('c3', 'bj_joined')).toBeUndefined();
    expect(h.error('c3')).toBe('Meja sudah penuh.');
  });
});

describe('parseBlackjackMessage', () => {
  it('accepts valid messages and rejects malformed ones', () => {
    expect(parseBlackjackMessage('{"type":"bj_bet","amount":50}')).toEqual({ type: 'bj_bet', amount: 50 });
    expect(parseBlackjackMessage('{"type":"bj_action","action":"double"}')).toEqual({
      type: 'bj_action',
      action: 'double',
    });
    expect(parseBlackjackMessage('{"type":"bj_action","action":"surrender"}')).toBeNull();
    expect(parseBlackjackMessage('{"type":"bj_bet","amount":"50"}')).toBeNull();
    expect(parseBlackjackMessage('{"type":"bj_create","playerName":"   "}')).toBeNull();
    expect(parseBlackjackMessage('not json')).toBeNull();
  });
});
