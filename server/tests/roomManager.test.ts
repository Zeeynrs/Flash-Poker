import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDeck, formatRankLabel, type Card, type ClientGameState, type Rank, type Suit } from '@capsa/shared';
import type { ServerToClientMessage } from '../src/protocol';
import { RoomManager } from '../src/roomManager';

function card(rank: Rank, suit: Suit): Card {
  return {
    id: `${formatRankLabel(rank)}${suit}`,
    rank,
    suit,
  };
}

function buildFixedDeckFromHands(seatHands: [Card[], Card[], Card[], Card[]]): Card[] {
  const usedIds = new Set<string>();
  for (const hand of seatHands) {
    for (const c of hand) {
      if (usedIds.has(c.id)) {
        throw new Error(`Duplicate card ${c.id}`);
      }
      usedIds.add(c.id);
    }
  }
  const remaining = createDeck().filter((c) => !usedIds.has(c.id));
  const padded = seatHands.map((hand) => {
    const copy = [...hand];
    while (copy.length < 13) {
      const next = remaining.shift();
      if (!next) {
        throw new Error('Insufficient cards');
      }
      copy.push(next);
    }
    return copy;
  });
  return padded.flat();
}

/**
 * Create a deterministic `rng()` function whose Fisher-Yates shuffle on `createDeck()`
 * yields `desiredDeck` in exact order.
 */
function createRngForDeck(desiredDeck: Card[]): () => number {
  const working = createDeck();
  const values: number[] = [];

  for (let i = working.length - 1; i > 0; i--) {
    const target = desiredDeck[i]!;
    const j = working.findIndex((c, idx) => idx <= i && c.id === target.id);
    if (j === -1) {
      throw new Error(`Target card ${target.id} missing while constructing RNG`);
    }
    const tmp = working[i]!;
    working[i] = working[j]!;
    working[j] = tmp;
    values.push((j + 0.5) / (i + 1));
  }

  let cursor = 0;
  return () => {
    const v = values[cursor % values.length]!;
    cursor++;
    return v;
  };
}

class MessageHarness {
  readonly messagesByClient = new Map<string, ServerToClientMessage[]>();
  readonly manager: RoomManager;

  constructor(options?: {
    gracePeriodMs?: number;
    botDelayMs?: number;
    idleTtlMs?: number;
    turnTimeLimitMs?: number;
    roundIntroDelayMs?: number;
    rng?: () => number;
  }) {
    this.manager = new RoomManager({
      sendToClient: (clientId, message) => {
        const list = this.messagesByClient.get(clientId) ?? [];
        list.push(message);
        this.messagesByClient.set(clientId, list);
      },
      gracePeriodMs: options?.gracePeriodMs ?? 60_000,
      botDelayMs: options?.botDelayMs ?? 850,
      idleTtlMs: options?.idleTtlMs ?? 3_600_000,
      turnTimeLimitMs: options?.turnTimeLimitMs ?? 0,
      roundIntroDelayMs: options?.roundIntroDelayMs ?? 0,
      rng: options?.rng,
    });
  }

  messagesFor(clientId: string): ServerToClientMessage[] {
    return this.messagesByClient.get(clientId) ?? [];
  }

  lastMessageOfType<T extends ServerToClientMessage['type']>(
    clientId: string,
    type: T,
  ): Extract<ServerToClientMessage, { type: T }> | undefined {
    const list = this.messagesFor(clientId);
    for (let i = list.length - 1; i >= 0; i--) {
      const msg = list[i];
      if (msg && msg.type === type) {
        return msg as Extract<ServerToClientMessage, { type: T }>;
      }
    }
    return undefined;
  }

  lastState(clientId: string): ClientGameState {
    const msg = this.lastMessageOfType(clientId, 'state');
    if (!msg) {
      throw new Error(`No state message received for ${clientId}`);
    }
    return msg.state;
  }

  lastJoined(clientId: string) {
    const msg = this.lastMessageOfType(clientId, 'joined');
    if (!msg) {
      throw new Error(`No joined message received for ${clientId}`);
    }
    return msg;
  }

  lastError(clientId: string): string | undefined {
    return this.lastMessageOfType(clientId, 'error')?.message;
  }
}

describe('RoomManager', () => {
  let harness: MessageHarness | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    harness?.manager.dispose();
    harness = null;
    vi.useRealTimers();
  });

  describe('waiting room, permissions, and card privacy', () => {
    it('creates room with host at seat 0, allows joining, adding/removing bots, changing suit mode, and rejects non-host control actions', () => {
      harness = new MessageHarness();
      const { manager } = harness;

      manager.handleMessage('c0', { type: 'create_room', playerName: 'Andi', suitMode: 'ranked' });
      const joined0 = harness.lastJoined('c0');
      expect(joined0.seatIndex).toBe(0);
      expect(joined0.isHost).toBe(true);
      expect(joined0.roomCode).toHaveLength(5);

      const waiting0 = harness.lastState('c0');
      expect(waiting0.roomPhase).toBe('waiting');
      expect(waiting0.hostSeat).toBe(0);
      expect(waiting0.suitMode).toBe('ranked');
      expect(waiting0.seats).toHaveLength(4);
      expect(waiting0.seats[0]?.isEmpty).toBe(false);
      expect(waiting0.seats[1]?.isEmpty).toBe(true);

      manager.handleMessage('c1', {
        type: 'join_room',
        roomCode: joined0.roomCode,
        playerName: 'Budi',
      });
      const joined1 = harness.lastJoined('c1');
      expect(joined1.seatIndex).toBe(1);
      expect(joined1.isHost).toBe(false);

      // Non-host cannot add bot, set suit mode, or start game
      manager.handleMessage('c1', { type: 'add_bot' });
      expect(harness.lastError('c1')).toBeTruthy();

      manager.handleMessage('c1', { type: 'set_suit_mode', suitMode: 'unranked' });
      expect(harness.lastState('c0').suitMode).toBe('ranked');

      manager.handleMessage('c1', { type: 'start_game' });
      expect(harness.lastState('c0').roomPhase).toBe('waiting');

      // Host adds 2 bots, tries remove_bot and re-adds, changes suit mode, and starts game
      manager.handleMessage('c0', { type: 'add_bot' });
      manager.handleMessage('c0', { type: 'add_bot' });
      expect(harness.lastState('c0').seats.filter((s) => s.isBot)).toHaveLength(2);

      manager.handleMessage('c0', { type: 'remove_bot', seatIndex: 3 });
      expect(harness.lastState('c0').seats[3]?.isEmpty).toBe(true);

      // Cannot start with fewer than 4 occupied seats
      manager.handleMessage('c0', { type: 'start_game' });
      expect(harness.lastState('c0').roomPhase).toBe('waiting');

      manager.handleMessage('c0', { type: 'add_bot', seatIndex: 3 });
      manager.handleMessage('c0', { type: 'set_suit_mode', suitMode: 'unranked' });
      expect(harness.lastState('c1').suitMode).toBe('unranked');

      manager.handleMessage('c0', { type: 'start_game' });

      const state0 = harness.lastState('c0');
      const state1 = harness.lastState('c1');
      expect(state0.roomPhase).toBe('playing');
      expect(state0.viewerSeatIndex).toBe(0);
      expect(state1.viewerSeatIndex).toBe(1);

      // Strict privacy: neither human receives the other's hand cards anywhere in payload
      const rawState0 = JSON.stringify(state0);
      for (const c of state1.hand) {
        expect(rawState0).not.toContain(`"${c.id}"`);
      }
      const rawState1 = JSON.stringify(state1);
      for (const c of state0.hand) {
        expect(rawState1).not.toContain(`"${c.id}"`);
      }
    });
  });

  describe('disconnect, grace period, temporary bot, and seat reclaim', () => {
    it('activates temporary bot after 60s grace period OR immediately when host requests, and cancels bot timer when human reclaims seat', () => {
      // Deterministic deal:
      // Seat 0 holds 3S (opens Round 1), Seat 1 is second human, Seats 2 & 3 are bots.
      const deck = buildFixedDeckFromHands([
        [card(3, 'S'), card(4, 'D'), card(6, 'D')],
        [card(5, 'D'), card(7, 'D'), card(9, 'D')],
        [card(8, 'D'), card(10, 'D')],
        [card(11, 'D'), card(12, 'D')],
      ]);
      harness = new MessageHarness({
        gracePeriodMs: 60_000,
        botDelayMs: 850,
        rng: createRngForDeck(deck),
      });
      const { manager } = harness;

      manager.handleMessage('c0', { type: 'create_room', playerName: 'Andi' });
      const roomCode = harness.lastJoined('c0').roomCode;
      manager.handleMessage('c1', { type: 'join_room', roomCode, playerName: 'Budi' });
      const token1 = harness.lastJoined('c1').playerToken;
      manager.handleMessage('c0', { type: 'add_bot' });
      manager.handleMessage('c0', { type: 'add_bot' });
      manager.handleMessage('c0', { type: 'start_game' });

      // Seat 0 opens with 4D so turn advances to Seat 1 (Budi)
      expect(harness.lastState('c0').currentTurnSeat).toBe(0);
      manager.handleMessage('c0', { type: 'play_cards', cardIds: ['4D'] });
      expect(harness.lastState('c0').currentTurnSeat).toBe(1);

      // Budi disconnects on his turn
      manager.handleDisconnect('c1');
      const afterDisconnect = harness.lastState('c0');
      expect(afterDisconnect.seats[1]?.connected).toBe(false);
      expect(afterDisconnect.seats[1]?.isBot).toBe(false);
      expect(afterDisconnect.seats[1]?.temporaryBot).toBe(false);

      // Before 60s expires, temporary bot must NOT take over
      vi.advanceTimersByTime(59_000);
      expect(harness.lastState('c0').seats[1]?.isBot).toBe(false);
      expect(harness.lastState('c0').currentTurnSeat).toBe(1);

      // At 60_000 ms, temporary bot takes over Seat 1 and schedules bot turn (850 ms)
      vi.advanceTimersByTime(1_000);
      const afterGrace = harness.lastState('c0');
      expect(afterGrace.seats[1]?.isBot).toBe(true);
      expect(afterGrace.seats[1]?.temporaryBot).toBe(true);
      expect(afterGrace.seats[1]?.connected).toBe(false);
      expect(afterGrace.currentTurnSeat).toBe(1);

      // Now Budi reconnects BEFORE the 850 ms botTurnTimer fires -> bot timer must be cancelled!
      manager.handleMessage('c1-new', {
        type: 'reconnect_room',
        roomCode,
        playerToken: token1,
      });

      const reclaimed = harness.lastState('c1-new');
      expect(reclaimed.seats[1]?.isBot).toBe(false);
      expect(reclaimed.seats[1]?.temporaryBot).toBe(false);
      expect(reclaimed.seats[1]?.connected).toBe(true);
      expect(reclaimed.currentTurnSeat).toBe(1);

      // Advance past botDelayMs — bot must NOT steal Budi's turn
      vi.advanceTimersByTime(1_000);
      expect(harness.lastState('c1-new').currentTurnSeat).toBe(1);

      // Reclaimed Budi can still play his card manually
      const playableCard = reclaimed.hand.find((c) => c.rank > 4);
      expect(playableCard).toBeDefined();
      manager.handleMessage('c1-new', { type: 'play_cards', cardIds: [playableCard!.id] });
      expect(harness.lastState('c1-new').currentTurnSeat).toBe(2);
    });

    it('allows host to immediately replace a disconnected player with a temporary bot', () => {
      const deck = buildFixedDeckFromHands([
        [card(3, 'S'), card(4, 'D')],
        [card(5, 'D'), card(6, 'D')],
        [card(7, 'D')],
        [card(8, 'D')],
      ]);
      harness = new MessageHarness({
        gracePeriodMs: 60_000,
        botDelayMs: 500,
        rng: createRngForDeck(deck),
      });
      const { manager } = harness;

      manager.handleMessage('c0', { type: 'create_room', playerName: 'Andi' });
      const roomCode = harness.lastJoined('c0').roomCode;
      manager.handleMessage('c1', { type: 'join_room', roomCode, playerName: 'Budi' });
      manager.handleMessage('c0', { type: 'add_bot' });
      manager.handleMessage('c0', { type: 'add_bot' });
      manager.handleMessage('c0', { type: 'start_game' });

      manager.handleMessage('c0', { type: 'play_cards', cardIds: ['4D'] });
      manager.handleDisconnect('c1');

      manager.handleMessage('c0', { type: 'replace_disconnected_with_bot', seatIndex: 1 });
      const replaced = harness.lastState('c0');
      expect(replaced.seats[1]?.isBot).toBe(true);
      expect(replaced.seats[1]?.temporaryBot).toBe(true);

      // Bot acts after botDelayMs
      vi.advanceTimersByTime(500);
      expect(harness.lastState('c0').currentTurnSeat).not.toBe(1);
    });
  });

  describe('host migration', () => {
    it('transfers hostSeat to lowest connected human when host leaves or permanently disconnects, and closes room when last human leaves', () => {
      const deck = buildFixedDeckFromHands([
        [card(3, 'S'), card(4, 'D')],
        [card(5, 'D'), card(6, 'D')],
        [card(7, 'D'), card(8, 'D')],
        [card(9, 'D')],
      ]);
      harness = new MessageHarness({
        gracePeriodMs: 60_000,
        botDelayMs: 500,
        rng: createRngForDeck(deck),
      });
      const { manager } = harness;

      manager.handleMessage('c0', { type: 'create_room', playerName: 'Andi' });
      const roomCode = harness.lastJoined('c0').roomCode;
      manager.handleMessage('c1', { type: 'join_room', roomCode, playerName: 'Budi' });
      manager.handleMessage('c2', { type: 'join_room', roomCode, playerName: 'Citra' });
      manager.handleMessage('c0', { type: 'add_bot' });
      manager.handleMessage('c0', { type: 'start_game' });

      // Host (seat 0) disconnects and grace period expires -> host moves to seat 1 (Budi)
      manager.handleDisconnect('c0');
      vi.advanceTimersByTime(60_000);
      expect(harness.lastState('c1').hostSeat).toBe(1);
      expect(harness.lastState('c1').seats[0]?.temporaryBot).toBe(true);

      // New host (seat 1) leaves -> host moves to seat 2 (Citra), seat 1 converts to permanent bot
      manager.handleMessage('c1', { type: 'leave_room' });
      expect(harness.lastState('c2').hostSeat).toBe(2);
      expect(harness.lastState('c2').seats[1]?.isBot).toBe(true);
      expect(harness.lastState('c2').seats[1]?.temporaryBot).toBe(false);

      // Even if seat 0 had a token, seat 2 leaves; wait: seat 0 still has token, so if seat 2 leaves, seat 0 remains with token.
      // Let's also verify full room closure when all humans explicitly leave a waiting room.
      manager.handleMessage('c3', { type: 'create_room', playerName: 'SoloHost' });
      const soloRoomCode = harness.lastJoined('c3').roomCode;
      manager.handleMessage('c3', { type: 'leave_room' });

      manager.handleMessage('c4', {
        type: 'join_room',
        roomCode: soloRoomCode,
        playerName: 'LateJoiner',
      });
      expect(harness.lastError('c4')).toContain('tidak ditemukan');
    });
  });

  describe('between rounds: leave_room, return_to_waiting, reset_scores, and next_round rules', () => {
    it('handles non-bomb round -> next_round starts with prev_winner and return_to_waiting preserves cumulativeScore', () => {
      // Construct a clean non-bomb Round 1 where Seat 0 holds 3S and has all high cards (wait: Seat 0 wins quickly without any bomb)
      const seat0 = [
        card(3, 'S'),
        card(3, 'D'),
        card(3, 'C'),
        card(3, 'H'),
        card(15, 'S'),
        card(15, 'H'),
        card(15, 'C'),
        card(14, 'S'),
        card(14, 'H'),
        card(14, 'C'),
        card(13, 'S'),
        card(13, 'H'),
        card(13, 'C'),
      ];
      const seat1 = [
        card(10, 'C'),
        card(10, 'H'),
        card(10, 'S'),
        card(9, 'C'),
        card(9, 'H'),
        card(11, 'C'),
        card(11, 'H'),
        card(11, 'S'),
        card(8, 'C'),
        card(8, 'H'),
        card(12, 'C'),
        card(12, 'H'),
        card(12, 'S'),
      ];
      const seat2 = [
        card(4, 'D'),
        card(5, 'D'),
        card(6, 'D'),
        card(7, 'D'),
        card(8, 'D'),
        card(9, 'D'),
        card(10, 'D'),
        card(11, 'D'),
        card(12, 'D'),
        card(13, 'D'),
        card(4, 'C'),
        card(4, 'H'),
        card(4, 'S'),
      ];
      const deck = buildFixedDeckFromHands([seat0, seat1, seat2, []]);
      harness = new MessageHarness({
        gracePeriodMs: 60_000,
        botDelayMs: 100,
        rng: createRngForDeck(deck),
      });
      const { manager } = harness;

      manager.handleMessage('c0', { type: 'create_room', playerName: 'Andi' });
      const roomCode = harness.lastJoined('c0').roomCode;
      manager.handleMessage('c1', { type: 'join_room', roomCode, playerName: 'Budi' });
      manager.handleMessage('c2', { type: 'join_room', roomCode, playerName: 'Citra' });
      manager.handleMessage('c0', { type: 'add_bot' });
      manager.handleMessage('c0', { type: 'start_game' });

      // Round 1: Collect-3 strips all four 3s from Seat 0, leaving 9 cards (3x 2, 3x A, 3x K).
      const s0 = harness.lastState('c0');
      expect(s0.collectThreesApplied).toBe(true);
      expect(s0.currentTurnSeat).toBe(0);
      expect(s0.hand).toHaveLength(9);

      // Play Tris K
      manager.handleMessage('c0', { type: 'play_cards', cardIds: ['KC', 'KH', 'KS'] });
      manager.handleMessage('c1', { type: 'pass_turn' });
      manager.handleMessage('c2', { type: 'pass_turn' });
      vi.advanceTimersByTime(100); // Bot 3 passes -> Seat 0 regains control

      // Play Tris A
      manager.handleMessage('c0', { type: 'play_cards', cardIds: ['AC', 'AH', 'AS'] });
      manager.handleMessage('c1', { type: 'pass_turn' });
      manager.handleMessage('c2', { type: 'pass_turn' });
      vi.advanceTimersByTime(100); // Bot 3 passes -> Seat 0 regains control

      // Seat 0 closes out 1st place with Tris 2 -> game continues, Seat 1 gets a free turn!
      manager.handleMessage('c0', { type: 'play_cards', cardIds: ['2C', '2H', '2S'] });
      expect(harness.lastState('c0').roomPhase).toBe('playing');
      expect(harness.lastState('c0').finishOrder).toEqual([0]);
      expect(harness.lastState('c1').currentTurnSeat).toBe(1);

      // Seat 1 clears 13 cards (Full House 10, Full House J, Tris Q) -> 2nd place
      manager.handleMessage('c1', {
        type: 'play_cards',
        cardIds: ['10C', '10H', '10S', '9C', '9H'],
      });
      manager.handleMessage('c2', { type: 'pass_turn' });
      vi.advanceTimersByTime(100); // Bot 3 passes -> Seat 1 regains control

      manager.handleMessage('c1', {
        type: 'play_cards',
        cardIds: ['JC', 'JH', 'JS', '8C', '8H'],
      });
      manager.handleMessage('c2', { type: 'pass_turn' });
      vi.advanceTimersByTime(100); // Bot 3 passes -> Seat 1 regains control

      manager.handleMessage('c1', { type: 'play_cards', cardIds: ['QC', 'QH', 'QS'] });
      expect(harness.lastState('c0').roomPhase).toBe('playing');
      expect(harness.lastState('c0').finishOrder).toEqual([0, 1]);
      expect(harness.lastState('c2').currentTurnSeat).toBe(2);

      // Seat 2 clears 13 cards (SF 4D-8D, SF 9D-KD, Tris 4) -> 3rd place -> round_end!
      manager.handleMessage('c2', {
        type: 'play_cards',
        cardIds: ['4D', '5D', '6D', '7D', '8D'],
      });
      vi.advanceTimersByTime(100); // Bot 3 passes -> Seat 2 regains control

      manager.handleMessage('c2', {
        type: 'play_cards',
        cardIds: ['9D', '10D', 'JD', 'QD', 'KD'],
      });
      vi.advanceTimersByTime(100); // Bot 3 passes -> Seat 2 regains control

      manager.handleMessage('c2', { type: 'play_cards', cardIds: ['4C', '4H', '4S'] });

      const roundEndState = harness.lastState('c0');
      expect(roundEndState.roomPhase).toBe('round_end');
      expect(roundEndState.winnerSeat).toBe(0);
      expect(roundEndState.roundHadBomb).toBe(false);
      const seat0Score = roundEndState.seats[0]!.cumulativeScore;
      const seat1Score = roundEndState.seats[1]!.cumulativeScore;
      expect(seat0Score).toBe(2);
      expect(seat1Score).toBe(1);
      expect(roundEndState.seats[2]!.cumulativeScore).toBe(0);
      expect(roundEndState.seats[3]!.cumulativeScore).toBe(-1);

      // Human seat 2 leaves between rounds -> converts to permanent Bot preserving score
      manager.handleMessage('c2', { type: 'leave_room' });
      const afterLeave = harness.lastState('c0');
      expect(afterLeave.seats[2]?.isBot).toBe(true);
      expect(afterLeave.seats[2]?.temporaryBot).toBe(false);

      // Host returns to waiting room -> cumulative scores preserved on remaining seats
      manager.handleMessage('c0', { type: 'return_to_waiting' });
      const backInWaiting = harness.lastState('c0');
      expect(backInWaiting.roomPhase).toBe('waiting');
      expect(backInWaiting.seats[0]?.cumulativeScore).toBe(seat0Score);
      expect(backInWaiting.seats[1]?.cumulativeScore).toBe(seat1Score);

      // Host removes bot at seat 2 and new friend Dani joins seat 2
      manager.handleMessage('c0', { type: 'remove_bot', seatIndex: 2 });
      manager.handleMessage('c-dani', { type: 'join_room', roomCode, playerName: 'Dani' });
      expect(harness.lastJoined('c-dani').seatIndex).toBe(2);

      // Start Round 2 -> since Round 1 had NO bomb, prev_winner (Seat 0) opens with NO Collect-3
      manager.handleMessage('c0', { type: 'start_game' });
      const round2 = harness.lastState('c0');
      expect(round2.roomPhase).toBe('playing');
      expect(round2.roundNumber).toBe(2);
      expect(round2.collectThreesApplied).toBe(false);
      expect(round2.starterReason).toBe('prev_winner');
      expect(round2.starterSeat).toBe(0);
      expect(round2.currentTurnSeat).toBe(0);
      expect(round2.seats[0]?.cumulativeScore).toBe(seat0Score);
      expect(round2.seats[1]?.cumulativeScore).toBe(seat1Score);
      expect(round2.seats[2]?.cumulativeScore).toBe(0);
    });

    it('triggers Collect-3 automatically on next_round when previous round had a Bomb, and supports reset_scores', () => {
      // Round 1: Seat 0 has 3S + single 2S + 11 cards; Seat 1 has Four-of-a-Kind 4s + high tris/full house to close out!
      // Seat 0 leads 2S, Seat 1 bombs with 4x 4, then Seat 1 empties remaining cards to win with roundHadBomb = true!
      const seat0 = [
        card(3, 'S'),
        card(15, 'S'),
        card(5, 'D'),
        card(5, 'C'),
        card(5, 'H'),
        card(6, 'D'),
        card(6, 'C'),
        card(6, 'H'),
        card(7, 'D'),
        card(7, 'C'),
        card(8, 'D'),
        card(8, 'C'),
        card(8, 'S'),
      ];
      const seat1 = [
        card(4, 'D'),
        card(4, 'C'),
        card(4, 'H'),
        card(4, 'S'),
        card(14, 'D'),
        card(14, 'C'),
        card(14, 'H'),
        card(13, 'D'),
        card(13, 'C'),
        card(13, 'H'),
        card(12, 'D'),
        card(12, 'C'),
        card(12, 'H'),
      ];
      const seat2 = [
        card(9, 'H'),
        card(10, 'H'),
        card(11, 'H'),
        card(10, 'S'),
        card(11, 'S'),
        card(12, 'S'),
        card(13, 'S'),
        card(14, 'S'),
        card(9, 'D'),
        card(9, 'C'),
        card(9, 'S'),
        card(15, 'C'),
        card(15, 'D'),
      ];
      const seat3 = [card(5, 'S')];
      const deck = buildFixedDeckFromHands([seat0, seat1, seat2, seat3]);
      harness = new MessageHarness({
        gracePeriodMs: 60_000,
        botDelayMs: 50,
        rng: createRngForDeck(deck),
      });
      const { manager } = harness;

      manager.handleMessage('c0', { type: 'create_room', playerName: 'Andi' });
      const roomCode = harness.lastJoined('c0').roomCode;
      manager.handleMessage('c1', { type: 'join_room', roomCode, playerName: 'Budi' });
      manager.handleMessage('c2', { type: 'join_room', roomCode, playerName: 'Citra' });
      manager.handleMessage('c3', { type: 'join_room', roomCode, playerName: 'Deni' });
      manager.handleMessage('c0', { type: 'start_game' });

      // Seat 0 leads single 2S
      manager.handleMessage('c0', { type: 'play_cards', cardIds: ['2S'] });
      // Seat 1 bombs with Four-of-a-Kind 4s
      manager.handleMessage('c1', { type: 'play_cards', cardIds: ['4D', '4C', '4H', '4S'] });
      expect(harness.lastState('c1').roundHadBomb).toBe(true);

      // Seats 2, 3, 0 pass -> Seat 1 regains free turn
      manager.handleMessage('c2', { type: 'pass_turn' });
      manager.handleMessage('c3', { type: 'pass_turn' });
      manager.handleMessage('c0', { type: 'pass_turn' });

      // Seat 1 clears remaining 9 cards in 3 Tris plays -> 1st place!
      manager.handleMessage('c1', { type: 'play_cards', cardIds: ['QD', 'QC', 'QH'] });
      manager.handleMessage('c2', { type: 'pass_turn' });
      manager.handleMessage('c3', { type: 'pass_turn' });
      manager.handleMessage('c0', { type: 'pass_turn' });

      manager.handleMessage('c1', { type: 'play_cards', cardIds: ['KD', 'KC', 'KH'] });
      manager.handleMessage('c2', { type: 'pass_turn' });
      manager.handleMessage('c3', { type: 'pass_turn' });
      manager.handleMessage('c0', { type: 'pass_turn' });

      manager.handleMessage('c1', { type: 'play_cards', cardIds: ['AD', 'AC', 'AH'] });
      expect(harness.lastState('c0').roomPhase).toBe('playing');
      expect(harness.lastState('c2').currentTurnSeat).toBe(2);

      // Seat 2 finishes 2nd (Beruntun 9-10-J♥ + Pair 2, SF 10S-AS, Tris 9)
      manager.handleMessage('c2', {
        type: 'play_cards',
        cardIds: ['9H', '10H', 'JH', '2C', '2D'],
      });
      manager.handleMessage('c3', { type: 'pass_turn' });
      manager.handleMessage('c0', { type: 'pass_turn' });

      manager.handleMessage('c2', {
        type: 'play_cards',
        cardIds: ['10S', 'JS', 'QS', 'KS', 'AS'],
      });
      manager.handleMessage('c3', { type: 'pass_turn' });
      manager.handleMessage('c0', { type: 'pass_turn' });

      manager.handleMessage('c2', { type: 'play_cards', cardIds: ['9D', '9C', '9S'] });
      expect(harness.lastState('c0').roomPhase).toBe('playing');
      expect(harness.lastState('c3').currentTurnSeat).toBe(3);

      // Seat 3 plays 5S; Seat 0 beats with 8S, then clears FH 5 and FH 6 to finish 3rd -> round_end!
      manager.handleMessage('c3', { type: 'play_cards', cardIds: ['5S'] });
      manager.handleMessage('c0', { type: 'play_cards', cardIds: ['8S'] });
      manager.handleMessage('c3', { type: 'pass_turn' });

      manager.handleMessage('c0', {
        type: 'play_cards',
        cardIds: ['5D', '5C', '5H', '7D', '7C'],
      });
      manager.handleMessage('c3', { type: 'pass_turn' });

      manager.handleMessage('c0', {
        type: 'play_cards',
        cardIds: ['6D', '6C', '6H', '8D', '8C'],
      });

      const roundEnd = harness.lastState('c0');
      expect(roundEnd.roomPhase).toBe('round_end');
      expect(roundEnd.roundHadBomb).toBe(true);
      expect(roundEnd.winnerSeat).toBe(1);

      // Host calls next_round -> Collect-3 MUST be active again because Round 1 had a Bomb!
      manager.handleMessage('c0', { type: 'next_round' });
      const round2 = harness.lastState('c0');
      expect(round2.roomPhase).toBe('playing');
      expect(round2.roundNumber).toBe(2);
      expect(round2.collectThreesApplied).toBe(true);
      expect(round2.starterReason).toBe('3S');

      // Test reset_scores in round_end -> zeroes both seats and roundSummary before next_round
      // First finish round 2 or verify reset_scores in round_end using another fast check,
      // plus test reset_scores in waiting room.
      manager.handleMessage('c9', { type: 'create_room', playerName: 'Tester' });
      manager.handleMessage('c9', { type: 'reset_scores' });
      expect(harness.lastState('c9').seats.every((s) => s.cumulativeScore === 0)).toBe(true);
    });
  });

  describe('grace-period reconnect, waiting disconnect, idle TTL, and error isolation', () => {
    it('cancels grace timer when player reconnects within 60s and sends turn errors only to offending client', () => {
      const deck = buildFixedDeckFromHands([
        [card(3, 'S'), card(4, 'D'), card(6, 'D')],
        [card(5, 'D'), card(7, 'D')],
        [card(8, 'D')],
        [card(9, 'D')],
      ]);
      harness = new MessageHarness({
        gracePeriodMs: 60_000,
        botDelayMs: 500,
        rng: createRngForDeck(deck),
      });
      const { manager } = harness;

      manager.handleMessage('c0', { type: 'create_room', playerName: 'Andi' });
      const roomCode = harness.lastJoined('c0').roomCode;
      manager.handleMessage('c1', { type: 'join_room', roomCode, playerName: 'Budi' });
      const token1 = harness.lastJoined('c1').playerToken;
      manager.handleMessage('c0', { type: 'add_bot' });
      manager.handleMessage('c0', { type: 'add_bot' });
      manager.handleMessage('c0', { type: 'start_game' });

      // Out-of-turn play by c1 only sends error to c1
      manager.handleMessage('c1', { type: 'play_cards', cardIds: ['5D'] });
      expect(harness.lastError('c1')).toBeTruthy();
      expect(harness.lastError('c0')).toBeUndefined();

      // c1 disconnects and reconnects after 10s (before 60s expires)
      manager.handleDisconnect('c1');
      vi.advanceTimersByTime(10_000);
      manager.handleMessage('c1-re', { type: 'reconnect_room', roomCode, playerToken: token1 });
      expect(harness.lastState('c1-re').seats[1]?.connected).toBe(true);
      expect(harness.lastState('c1-re').seats[1]?.isBot).toBe(false);

      // Even after remaining 60s passes, cancelled grace timer must NOT activate temporaryBot
      vi.advanceTimersByTime(60_000);
      expect(harness.lastState('c1-re').seats[1]?.isBot).toBe(false);
      expect(harness.lastState('c1-re').seats[1]?.temporaryBot).toBe(false);
    });

    it('vacates disconnected waiting seat on grace expiry, migrates host if needed, and closes idle rooms at idleTtlMs', () => {
      harness = new MessageHarness({
        gracePeriodMs: 60_000,
        idleTtlMs: 300_000,
      });
      const { manager } = harness;

      manager.handleMessage('c0', { type: 'create_room', playerName: 'Andi' });
      const roomCode = harness.lastJoined('c0').roomCode;
      manager.handleMessage('c1', { type: 'join_room', roomCode, playerName: 'Budi' });

      // Host disconnects in waiting room and never returns -> after 60s seat 0 vacates and host moves to seat 1
      manager.handleDisconnect('c0');
      vi.advanceTimersByTime(60_000);
      const afterHostExpired = harness.lastState('c1');
      expect(afterHostExpired.seats[0]?.isEmpty).toBe(true);
      expect(afterHostExpired.hostSeat).toBe(1);

      // Idle TTL expires after 300_000 ms of inactivity -> room_closed emitted and room deleted
      vi.advanceTimersByTime(300_000);
      expect(harness.lastMessageOfType('c1', 'room_closed')).toBeDefined();
      expect(manager.getRoomCount()).toBe(0);
    });

    it('resets cumulativeScore on both seats and roundSummary when reset_scores is called in round_end', () => {
      const seat0 = [
        card(3, 'S'),
        card(3, 'D'),
        card(3, 'C'),
        card(3, 'H'),
        card(15, 'S'),
        card(15, 'H'),
        card(15, 'C'),
        card(14, 'S'),
        card(14, 'H'),
        card(14, 'C'),
        card(13, 'S'),
        card(13, 'H'),
        card(13, 'C'),
      ];
      const deck = buildFixedDeckFromHands([seat0, [], [], []]);
      harness = new MessageHarness({
        gracePeriodMs: 60_000,
        botDelayMs: 50,
        rng: createRngForDeck(deck),
      });
      const { manager } = harness;

      manager.handleMessage('c0', { type: 'create_room', playerName: 'Andi' });
      const roomCode = harness.lastJoined('c0').roomCode;
      manager.handleMessage('c1', { type: 'join_room', roomCode, playerName: 'Budi' });
      manager.handleMessage('c0', { type: 'add_bot' });
      manager.handleMessage('c0', { type: 'add_bot' });
      manager.handleMessage('c0', { type: 'start_game' });

      manager.handleMessage('c0', { type: 'play_cards', cardIds: ['KC', 'KH', 'KS'] });
      manager.handleMessage('c1', { type: 'pass_turn' });
      vi.advanceTimersByTime(50);
      vi.advanceTimersByTime(50);

      manager.handleMessage('c0', { type: 'play_cards', cardIds: ['AC', 'AH', 'AS'] });
      manager.handleMessage('c1', { type: 'pass_turn' });
      vi.advanceTimersByTime(50);
      vi.advanceTimersByTime(50);

      manager.handleMessage('c0', { type: 'play_cards', cardIds: ['2C', '2H', '2S'] });
      // Seat 0 finished 1st; convert Seat 1 to Bot so the remaining 3 bots finish the round automatically
      manager.handleMessage('c1', { type: 'leave_room' });
      let guard = 0;
      while (harness.lastState('c0').roomPhase !== 'round_end' && guard < 400) {
        guard++;
        vi.advanceTimersByTime(50);
      }
      expect(harness.lastState('c0').roomPhase).toBe('round_end');
      expect(harness.lastState('c0').seats[0]!.cumulativeScore).toBe(2);

      manager.handleMessage('c0', { type: 'reset_scores' });
      const resetEnd = harness.lastState('c0');
      expect(resetEnd.seats.every((s) => s.cumulativeScore === 0)).toBe(true);
      expect(resetEnd.roundSummary?.results.every((r) => r.cumulativeScore === 0)).toBe(true);

      manager.handleMessage('c0', { type: 'next_round' });
      expect(harness.lastState('c0').seats.every((s) => s.cumulativeScore === 0)).toBe(true);
    });

    it('trims, clamps playerName to 24 characters, and rejects whitespace-only names', () => {
      harness = new MessageHarness();
      const { manager } = harness;

      manager.handleMessage('c-empty', { type: 'create_room', playerName: '   ' });
      expect(harness.lastError('c-empty')).toBe('Nama pemain tidak boleh kosong.');
      expect(manager.getRoomCount()).toBe(0);

      manager.handleMessage('c0', {
        type: 'create_room',
        playerName: `  ${'A'.repeat(35)}  `,
      });
      const roomCode = harness.lastJoined('c0').roomCode;
      expect(harness.lastState('c0').seats[0]?.name).toBe('A'.repeat(24));

      manager.handleMessage('c1', {
        type: 'join_room',
        roomCode,
        playerName: `  ${'B'.repeat(30)}  `,
      });
      expect(harness.lastState('c1').seats[1]?.name).toBe('B'.repeat(24));
    });
  });

  describe('turn timer', () => {
    function startFourHumanGame(h: MessageHarness): string[] {
      const clients = ['c0', 'c1', 'c2', 'c3'];
      h.manager.handleMessage('c0', { type: 'create_room', playerName: 'P0', suitMode: 'ranked' });
      const roomCode = h.lastJoined('c0').roomCode;
      for (const clientId of clients.slice(1)) {
        h.manager.handleMessage(clientId, { type: 'join_room', roomCode, playerName: clientId });
      }
      h.manager.handleMessage('c0', { type: 'start_game' });
      return clients;
    }

    it('reports the remaining time and acts for a human whose time runs out', () => {
      harness = new MessageHarness({ turnTimeLimitMs: 1_000 });
      startFourHumanGame(harness);

      const start = harness.lastState('c0');
      expect(start.roomPhase).toBe('playing');
      expect(start.turnTimeLimitMs).toBe(1_000);
      expect(start.turnRemainingMs).toBe(1_000);
      const leader = start.currentTurnSeat;

      vi.advanceTimersByTime(999);
      expect(harness.lastState('c0').currentTurnSeat).toBe(leader);

      // Free lead times out -> the lowest single card is played for the leader.
      vi.advanceTimersByTime(1);
      const afterLead = harness.lastState('c0');
      expect(afterLead.lastPlayedSeat).toBe(leader);
      expect(afterLead.lastPlayedCombo?.type).toBe('single');
      const responder = afterLead.currentTurnSeat;
      expect(responder).not.toBe(leader);
      expect(afterLead.turnRemainingMs).toBe(1_000);

      // Response times out -> automatic pass.
      vi.advanceTimersByTime(1_000);
      const afterPass = harness.lastState('c0');
      expect(afterPass.seats[responder]?.passedThisTrick).toBe(true);
      expect(afterPass.currentTurnSeat).not.toBe(responder);
    });

    it('restarts the timer after every action', () => {
      harness = new MessageHarness({ turnTimeLimitMs: 1_000 });
      const clients = startFourHumanGame(harness);
      const leader = harness.lastState('c0').currentTurnSeat;

      vi.advanceTimersByTime(600);
      const leaderClient = clients[leader]!;
      const lowest = harness.lastState(leaderClient).hand[0]!;
      harness.manager.handleMessage(leaderClient, { type: 'play_cards', cardIds: [lowest.id] });

      const next = harness.lastState('c0');
      expect(next.currentTurnSeat).not.toBe(leader);
      expect(next.turnRemainingMs).toBe(1_000);

      vi.advanceTimersByTime(600);
      expect(harness.lastState('c0').currentTurnSeat).toBe(next.currentTurnSeat);
    });

    it('does not run a timer when disabled', () => {
      harness = new MessageHarness({ turnTimeLimitMs: 0 });
      startFourHumanGame(harness);
      const start = harness.lastState('c0');
      expect(start.turnTimeLimitMs).toBeNull();
      vi.advanceTimersByTime(120_000);
      expect(harness.lastState('c0').currentTurnSeat).toBe(start.currentTurnSeat);
      expect(harness.lastState('c0').lastPlayedCombo).toBeNull();
    });
  });

  describe('collect-3 round intro', () => {
    it('gives the opening turn extra time for the intro animation, then behaves normally', () => {
      for (let attempt = 0; attempt < 12; attempt++) {
        harness?.manager.dispose();
        harness = new MessageHarness({ botDelayMs: 100, roundIntroDelayMs: 2_000, turnTimeLimitMs: 1_000 });
        const { manager } = harness;
        manager.handleMessage('c0', { type: 'create_room', playerName: 'Host', suitMode: 'ranked' });
        manager.handleMessage('c0', { type: 'add_bot' });
        manager.handleMessage('c0', { type: 'add_bot' });
        manager.handleMessage('c0', { type: 'add_bot' });
        manager.handleMessage('c0', { type: 'start_game' });

        const start = harness.lastState('c0');
        expect(start.collectThreesApplied).toBe(true);

        if (start.currentTurnSeat === 0) {
          // Human opener: the turn timer includes the intro time.
          expect(start.turnRemainingMs).toBe(3_000);
          continue;
        }

        // Bot opener: nothing happens during the intro, then the bot plays.
        vi.advanceTimersByTime(2_050);
        expect(harness.lastState('c0').lastPlayedCombo).toBeNull();
        vi.advanceTimersByTime(60);
        expect(harness.lastState('c0').lastPlayedSeat).toBe(start.currentTurnSeat);
        return;
      }
      throw new Error('Expected a bot to open at least once in 12 deals');
    });
  });
});
