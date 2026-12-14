import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DominoServerMessage, DominoTableState } from '@capsa/shared';
import { DominoRoomManager } from '../src/dominoRoomManager';
import { isDominoMessageType, parseDominoMessage } from '../src/protocol';

class Harness {
  readonly messages = new Map<string, DominoServerMessage[]>();
  readonly manager = new DominoRoomManager({
    sendToClient: (clientId, message) => {
      const list = this.messages.get(clientId) ?? [];
      list.push(message);
      this.messages.set(clientId, list);
    },
    botDelayMs: 30,
    turnTimeMs: 2_000,
    roundPauseMs: 200,
    gracePeriodMs: 5_000,
  });

  last<T extends DominoServerMessage['type']>(clientId: string, type: T) {
    return this.messages.get(clientId)?.filter((m) => m.type === type).at(-1) as
      | Extract<DominoServerMessage, { type: T }>
      | undefined;
  }

  state(clientId: string): DominoTableState {
    return this.last(clientId, 'do_state')!.state;
  }
}

describe('DominoRoomManager', () => {
  let h: Harness;
  let roomCode: string;
  beforeEach(() => {
    vi.useFakeTimers();
    h = new Harness();
    h.manager.handleMessage('c0', { type: 'do_create', playerName: 'Tamsy' });
    roomCode = h.last('c0', 'do_joined')!.roomCode;
    h.manager.handleMessage('c1', { type: 'do_join', roomCode, playerName: 'Rina' });
  });
  afterEach(() => {
    h.manager.dispose();
    vi.useRealTimers();
  });

  it('only lets the host add bots and start, and refuses latecomers', () => {
    h.manager.handleMessage('c1', { type: 'do_start' });
    expect(h.last('c1', 'do_error')!.message).toContain('host');
    h.manager.handleMessage('c0', { type: 'do_add_bot' });
    h.manager.handleMessage('c0', { type: 'do_start' });
    expect(h.state('c1')).toMatchObject({ phase: 'playing', viewerSeatIndex: 1 });
    expect(h.state('c1').seats[1]!.tiles).toHaveLength(7);
    expect(h.state('c1').seats[0]!.tiles).toHaveLength(0);
    h.manager.handleMessage('c2', { type: 'do_join', roomCode, playerName: 'Telat' });
    expect(h.last('c2', 'do_error')!.message).toContain('sedang berjalan');
    h.manager.handleMessage('c0', { type: 'do_remove_bot', seatIndex: 2 });
    expect(h.state('c0').seats[2]!.isEmpty).toBe(false);
  });

  it('rejects a move out of turn and accepts one from the player to act', () => {
    h.manager.handleMessage('c0', { type: 'do_start' });
    const turn = h.state('c0').turnSeat!;
    const active = `c${turn}`;
    const other = `c${1 - turn}`;
    h.manager.handleMessage(other, { type: 'do_move', move: { tileId: h.state(other).seats[1 - turn]!.tiles[0]!.id, side: 'right' } });
    expect(h.last(other, 'do_error')!.message).toBe('Bukan giliran Anda.');
    h.manager.handleMessage(active, { type: 'do_move', move: h.state(active).legal[0]! });
    expect(h.state(other).board).toHaveLength(1);
  });

  it('keeps the seat for a reconnect and hands it to a bot after the grace period', () => {
    h.manager.handleMessage('c0', { type: 'do_start' });
    const token = h.last('c1', 'do_joined')!.playerToken;
    h.manager.handleDisconnect('c1');
    expect(h.state('c0').seats[1]!.connected).toBe(false);
    h.manager.handleMessage('c9', { type: 'do_reconnect', roomCode, playerToken: token });
    expect(h.state('c9').viewerSeatIndex).toBe(1);
    expect(h.state('c0').seats[1]!.connected).toBe(true);
    h.manager.handleDisconnect('c9');
    vi.advanceTimersByTime(5_100);
    expect(h.state('c0').seats[1]!.isBot).toBe(true);
  });

  it('hands the host role over and closes when everyone has left', () => {
    h.manager.handleMessage('c0', { type: 'do_leave' });
    expect(h.state('c1')).toMatchObject({ hostSeat: 1, phase: 'waiting' });
    h.manager.handleMessage('c1', { type: 'do_leave' });
    expect(h.manager.getRoomCount()).toBe(0);
  });
});

describe('Gaple protocol', () => {
  it('parses valid moves and rejects malformed ones', () => {
    const parse = (value: unknown) => parseDominoMessage(JSON.stringify(value));
    expect(isDominoMessageType('{"type":"do_start"}')).toBe(true);
    expect(isDominoMessageType('{"type":"he_start"}')).toBe(false);
    expect(parse({ type: 'do_move', move: { tileId: '2-5', side: 'left' } })).toEqual({
      type: 'do_move',
      move: { tileId: '2-5', side: 'left' },
    });
    expect(parse({ type: 'do_move', move: { tileId: '5-2', side: 'left' } })).toBeNull();
    expect(parse({ type: 'do_move', move: { tileId: '2-5', side: 'atas' } })).toBeNull();
    expect(parse({ type: 'do_move' })).toBeNull();
    expect(parse({ type: 'do_create', playerName: '   ' })).toBeNull();
  });
});
