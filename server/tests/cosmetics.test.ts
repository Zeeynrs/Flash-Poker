import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlackjackServerMessage, ClientGameState, HoldemServerMessage } from '@capsa/shared';
import { BlackjackRoomManager } from '../src/blackjackRoomManager';
import { HoldemRoomManager } from '../src/holdemRoomManager';
import {
  parseBlackjackMessage,
  parseClientMessage,
  parseHoldemMessage,
  type ServerToClientMessage,
} from '../src/protocol';
import { RoomManager } from '../src/roomManager';

/** Records every message per client and returns the latest one of a type. */
function inbox<M extends { type: string }>() {
  const byClient = new Map<string, M[]>();
  return {
    send: (clientId: string, message: M) => {
      byClient.set(clientId, [...(byClient.get(clientId) ?? []), message]);
    },
    last<T extends M['type']>(clientId: string, type: T): Extract<M, { type: T }> {
      const list = byClient.get(clientId) ?? [];
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i]!.type === type) return list[i] as Extract<M, { type: T }>;
      }
      throw new Error(`no ${type} for ${clientId}`);
    },
  };
}

describe('equipped J-Q-K skins at online tables', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('accepts known skins in join messages and drops unknown or plain ones', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'create_room', playerName: 'A', faceSet: 'neon' }))).toEqual({
      type: 'create_room',
      playerName: 'A',
      faceSet: 'neon',
    });
    expect(parseClientMessage(JSON.stringify({ type: 'join_room', roomCode: 'X', playerName: 'A', faceSet: 'hack' }))).toEqual({
      type: 'join_room',
      roomCode: 'X',
      playerName: 'A',
    });
    expect(parseBlackjackMessage(JSON.stringify({ type: 'bj_create', playerName: 'A', faceSet: 'klasik' }))).toEqual({
      type: 'bj_create',
      playerName: 'A',
    });
    expect(
      parseHoldemMessage(JSON.stringify({ type: 'he_reconnect', roomCode: 'X', playerToken: 't', faceSet: 'wayang' })),
    ).toEqual({ type: 'he_reconnect', roomCode: 'X', playerToken: 't', faceSet: 'wayang' });
    expect(
      parseBlackjackMessage(
        JSON.stringify({ type: 'bj_join', roomCode: 'X', playerName: 'A', cardBack: 'galaksi', frame: 'api' }),
      ),
    ).toEqual({ type: 'bj_join', roomCode: 'X', playerName: 'A', cardBack: 'galaksi', frame: 'api' });
    expect(
      parseClientMessage(JSON.stringify({ type: 'create_room', playerName: 'A', cardBack: 'emas2', frame: 'polos' })),
    ).toEqual({ type: 'create_room', playerName: 'A' });
  });

  it('Capsa: other players see each seat’s skin in the waiting room and during play', () => {
    const box = inbox<ServerToClientMessage>();
    const manager = new RoomManager({ sendToClient: box.send, botDelayMs: 1_000, turnTimeLimitMs: 0 });
    manager.handleMessage('a', { type: 'create_room', playerName: 'Ani', faceSet: 'neon', cardBack: 'kawung', frame: 'neon' });
    const code = box.last('a', 'joined').roomCode;
    manager.handleMessage('b', { type: 'join_room', roomCode: code, playerName: 'Budi', faceSet: 'hewan' });
    manager.handleMessage('a', { type: 'add_bot' });
    manager.handleMessage('a', { type: 'add_bot' });

    const seatsSeenByB = (): ClientGameState['seats'] => box.last('b', 'state').state.seats;
    expect(seatsSeenByB().map((s) => s.faceSet)).toEqual(['neon', 'hewan', undefined, undefined]);
    expect(seatsSeenByB()[0]).toMatchObject({ cardBack: 'kawung', frame: 'neon' });

    manager.handleMessage('a', { type: 'start_game' });
    expect(box.last('b', 'state').state.roomPhase).toBe('playing');
    expect(seatsSeenByB().map((s) => s.faceSet)).toEqual(['neon', 'hewan', undefined, undefined]);

    // Reconnecting with a different skin updates what the table sees.
    const token = box.last('a', 'joined').playerToken;
    manager.handleDisconnect('a');
    manager.handleMessage('a2', { type: 'reconnect_room', roomCode: code, playerToken: token, faceSet: 'wayang' });
    expect(seatsSeenByB()[0]!.faceSet).toBe('wayang');
    // Reconnecting without the old back/frame removes them.
    expect(seatsSeenByB()[0]!.cardBack).toBeUndefined();
    manager.dispose();
  });

  it('Blackjack: seats carry their owner’s skin, bots none', () => {
    const box = inbox<BlackjackServerMessage>();
    const manager = new BlackjackRoomManager({ sendToClient: box.send });
    manager.handleMessage('a', { type: 'bj_create', playerName: 'Ani', faceSet: 'kerajaan' });
    const code = box.last('a', 'bj_joined').roomCode;
    manager.handleMessage('b', { type: 'bj_join', roomCode: code, playerName: 'Budi' });
    manager.handleMessage('a', { type: 'bj_add_bot' });
    const seats = box.last('b', 'bj_state').state.seats;
    expect(seats.map((s) => s.faceSet)).toEqual(['kerajaan', undefined, undefined, undefined]);
    manager.dispose();
  });

  it('Hold’em: seats carry their owner’s skin and it follows a reconnect', () => {
    const box = inbox<HoldemServerMessage>();
    const manager = new HoldemRoomManager({ sendToClient: box.send });
    manager.handleMessage('a', { type: 'he_create', playerName: 'Ani' });
    const { roomCode, playerToken } = box.last('a', 'he_joined');
    manager.handleMessage('b', { type: 'he_join', roomCode, playerName: 'Budi', faceSet: 'neon' });
    let seats = box.last('a', 'he_state').state.seats;
    expect(seats[0]!.faceSet).toBeUndefined();
    expect(seats[1]!.faceSet).toBe('neon');

    manager.handleMessage('a2', { type: 'he_reconnect', roomCode, playerToken, faceSet: 'hewan' });
    seats = box.last('b', 'he_state').state.seats;
    expect(seats[0]!.faceSet).toBe('hewan');
    manager.dispose();
  });
});
