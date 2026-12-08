import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HoldemServerMessage, HoldemTableState } from '@capsa/shared';
import { HoldemRoomManager } from '../src/holdemRoomManager';
import { parseHoldemMessage } from '../src/protocol';

class Harness {
  readonly messages = new Map<string, HoldemServerMessage[]>();
  readonly manager = new HoldemRoomManager({
    sendToClient: (clientId, message) => {
      const list = this.messages.get(clientId) ?? [];
      list.push(message);
      this.messages.set(clientId, list);
    },
    botDelayMs: 50,
    turnTimeMs: 5_000,
    betweenHandsMs: 50,
    showdownPauseMs: 50,
    rng: (() => {
      let s = 9;
      return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 0x100000000;
      };
    })(),
  });

  last<T extends HoldemServerMessage['type']>(clientId: string, type: T) {
    const list = this.messages.get(clientId) ?? [];
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i]!.type === type) return list[i] as Extract<HoldemServerMessage, { type: T }>;
    }
    return undefined;
  }

  state(clientId: string): HoldemTableState {
    return this.last(clientId, 'he_state')!.state;
  }
}

describe('HoldemRoomManager', () => {
  let h: Harness;
  beforeEach(() => {
    vi.useFakeTimers();
    h = new Harness();
  });
  afterEach(() => {
    h.manager.dispose();
    vi.useRealTimers();
  });

  it('creates a room, seats players and bots, and starts dealing after the host starts', () => {
    h.manager.handleMessage('c0', { type: 'he_create', playerName: 'Tamsy' });
    const joined = h.last('c0', 'he_joined')!;
    expect(joined.isHost).toBe(true);
    h.manager.handleMessage('c1', { type: 'he_join', roomCode: joined.roomCode, playerName: 'Rina' });
    expect(h.last('c1', 'he_joined')!.seatIndex).toBe(1);
    h.manager.handleMessage('c0', { type: 'he_add_bot' });
    expect(h.state('c0').started).toBe(false);

    h.manager.handleMessage('c1', { type: 'he_start' });
    expect(h.last('c1', 'he_error')!.message).toBe('Hanya host yang bisa melakukan ini.');

    h.manager.handleMessage('c0', { type: 'he_start' });
    const s0 = h.state('c0');
    const s1 = h.state('c1');
    expect(s0.phase).toBe('playing');
    expect(s0.seats.filter((s) => s.inHand)).toHaveLength(3);
    // Each player sees only their own hole cards.
    expect(s0.seats[0]!.hole.every((card) => card !== null)).toBe(true);
    expect(s0.seats[1]!.hole).toEqual([null, null]);
    expect(s1.seats[0]!.hole).toEqual([null, null]);
    expect(s1.seats[1]!.hole.every((card) => card !== null)).toBe(true);
  });

  it('rejects out-of-turn actions and keeps the table moving with timeouts', () => {
    h.manager.handleMessage('c0', { type: 'he_create', playerName: 'Tamsy' });
    const code = h.last('c0', 'he_joined')!.roomCode;
    h.manager.handleMessage('c1', { type: 'he_join', roomCode: code, playerName: 'Rina' });
    h.manager.handleMessage('c0', { type: 'he_start' });
    const turn = h.state('c0').turnSeat!;
    const idle = turn === 0 ? 'c1' : 'c0';
    h.manager.handleMessage(idle, { type: 'he_action', action: { type: 'fold' } });
    expect(h.last(idle, 'he_error')!.message).toBe('Bukan giliran Anda.');

    const handBefore = h.state('c0').handNumber;
    for (let i = 0; i < 12; i++) vi.advanceTimersByTime(5_000);
    expect(h.state('c0').handNumber).toBeGreaterThan(handBefore);
  });

  it('moves the host and closes the room when everyone leaves', () => {
    h.manager.handleMessage('c0', { type: 'he_create', playerName: 'Tamsy' });
    const code = h.last('c0', 'he_joined')!.roomCode;
    h.manager.handleMessage('c1', { type: 'he_join', roomCode: code, playerName: 'Rina' });
    h.manager.handleMessage('c0', { type: 'he_leave' });
    expect(h.state('c1').hostSeat).toBe(1);
    h.manager.handleMessage('c1', { type: 'he_leave' });
    expect(h.manager.getRoomCount()).toBe(0);
  });

  it('restores a seat on reconnect within the grace period', () => {
    h.manager.handleMessage('c0', { type: 'he_create', playerName: 'Tamsy' });
    const joined = h.last('c0', 'he_joined')!;
    h.manager.handleMessage('c1', { type: 'he_join', roomCode: joined.roomCode, playerName: 'Rina' });
    h.manager.handleDisconnect('c0');
    expect(h.state('c1').seats[0]!.connected).toBe(false);
    h.manager.handleMessage('c0b', { type: 'he_reconnect', roomCode: joined.roomCode, playerToken: joined.playerToken });
    expect(h.last('c0b', 'he_joined')!.seatIndex).toBe(0);
    expect(h.state('c1').seats[0]!.connected).toBe(true);
  });
});

describe('parseHoldemMessage', () => {
  it('validates actions', () => {
    expect(parseHoldemMessage('{"type":"he_action","action":{"type":"raise","to":120}}')).toEqual({
      type: 'he_action',
      action: { type: 'raise', to: 120 },
    });
    expect(parseHoldemMessage('{"type":"he_action","action":{"type":"raise"}}')).toBeNull();
    expect(parseHoldemMessage('{"type":"he_action","action":{"type":"allin"}}')).toBeNull();
    expect(parseHoldemMessage('{"type":"he_join","roomCode":"ABCDE","playerName":""}')).toBeNull();
  });
});
