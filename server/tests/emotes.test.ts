import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMOTE_COOLDOWN_MS } from '@capsa/shared';
import { BlackjackRoomManager } from '../src/blackjackRoomManager';
import { DominoRoomManager } from '../src/dominoRoomManager';
import { HoldemRoomManager } from '../src/holdemRoomManager';
import { RoomManager } from '../src/roomManager';
import { parseBlackjackMessage, parseClientMessage, parseDominoMessage, parseHoldemMessage } from '../src/protocol';

const games = [
  { prefix: '', parse: parseClientMessage },
  { prefix: 'bj_', parse: parseBlackjackMessage },
  { prefix: 'he_', parse: parseHoldemMessage },
  { prefix: 'do_', parse: parseDominoMessage },
];

afterEach(() => vi.useRealTimers());

describe.each(games)('$prefix emote', ({ prefix, parse }) => {
  const type = prefix + 'emote';

  it('only allows preset IDs and strips sender and room overrides', () => {
    for (const emote of ['arbitrary text', 'constructor', '__proto__', null, [], 1]) {
      expect(parse(JSON.stringify({ type, emote }))).toBeNull();
    }
    for (const megaGame of [false, '1', 0, -1, 0.5, null]) {
      expect(parse(JSON.stringify({ type, emote: 'star', megaGame }))).toBeNull();
    }
    const request = { type, emote: 'tease' };
    expect(parse(JSON.stringify({ ...request, seatIndex: 3, roomCode: 'TABLE' }))).toEqual(request);
  });

  function setup() {
    vi.useFakeTimers();
    const sendToClient = vi.fn();
    let seed = 31;
    const options = {
      sendToClient,
      rng: () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32,
      botDelayMs: 5000,
      turnTimeMs: 5000,
      turnTimeLimitMs: 5000,
    };
    const manager =
      prefix === 'bj_'
        ? new BlackjackRoomManager(options)
        : prefix === 'he_'
          ? new HoldemRoomManager(options)
          : prefix === 'do_'
            ? new DominoRoomManager(options)
            : new RoomManager(options);

    function send(client: string, action: string, fields = {}) {
      const raw = JSON.stringify({ type: prefix + action, ...fields });
      if (manager instanceof RoomManager) manager.handleMessage(client, parseClientMessage(raw)!);
      else if (manager instanceof HoldemRoomManager) manager.handleMessage(client, parseHoldemMessage(raw)!);
      else if (manager instanceof DominoRoomManager) manager.handleMessage(client, parseDominoMessage(raw)!);
      else manager.handleMessage(client, parseBlackjackMessage(raw)!);
    }

    send('host', prefix ? 'create' : 'create_room', { playerName: 'A' });
    const { roomCode } = sendToClient.mock.calls[0]![1];
    send('other', prefix ? 'create' : 'create_room', { playerName: 'B' });
    send('guest', prefix ? 'join' : 'join_room', { roomCode, playerName: 'C' });
    const { playerToken } = sendToClient.mock.calls.find(
      ([id, msg]) => id === 'guest' && msg.type === prefix + 'joined',
    )![1];
    sendToClient.mockClear();
    send('guest', 'emote', { emote: 'star' });
    expect(sendToClient).not.toHaveBeenCalled();
    if (!prefix) {
      send('host', 'add_bot');
      send('host', 'add_bot');
    }
    send('host', prefix ? 'start' : 'start_game');
    const latestState = (client: string) =>
      sendToClient.mock.calls.filter(([id, msg]) => id === client && msg.type === prefix + 'state').at(-1)![1].state;
    return { manager, sendToClient, send, roomCode, playerToken, latestState };
  }

  it('relays to connected players at this table without resending game state or resetting the seat limit', () => {
    const { manager, sendToClient, send, roomCode, playerToken } = setup();
    try {
      sendToClient.mockClear();
      send('guest', 'emote', { emote: 'cry', seatIndex: 0 });
      send('guest', 'emote', { emote: 'laugh' });
      const event = { type, seatIndex: 1, emote: 'cry' };
      expect(sendToClient.mock.calls).toEqual([
        ['host', event],
        ['guest', event],
      ]);
      manager.handleDisconnect('guest');
      sendToClient.mockClear();
      send('host', 'emote', { emote: 'rage' });
      expect(sendToClient.mock.calls).toEqual([['host', { type, seatIndex: 0, emote: 'rage' }]]);
      send('new', prefix ? 'reconnect' : 'reconnect_room', { playerToken, roomCode });
      sendToClient.mockClear();
      vi.advanceTimersByTime(EMOTE_COOLDOWN_MS - 1);
      send('new', 'emote', { emote: 'cry' });
      expect(sendToClient).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      send('new', 'emote', { emote: 'cry' });
      expect(sendToClient.mock.calls).toEqual([
        ['host', event],
        ['new', event],
      ]);
    } finally {
      manager.dispose();
    }
  });

  it('allows one Mega per player across emote choices, retries and reconnects', () => {
    const { manager, sendToClient, send, roomCode, playerToken, latestState } = setup();
    try {
      expect(latestState('guest').megaEmote).toEqual({ game: 1, used: false });
      sendToClient.mockClear();
      send('guest', 'emote', { emote: 'star', megaGame: 2 });
      send('guest', 'emote', { emote: 'laugh', megaGame: 1, seatIndex: 0 });
      send('guest', 'emote', { emote: 'rage', megaGame: 1 });
      send('host', 'emote', { emote: 'cool', megaGame: 1 });
      const guest = { type, seatIndex: 1, emote: 'laugh', megaGame: 1 };
      const host = { type, seatIndex: 0, emote: 'cool', megaGame: 1 };
      expect(sendToClient.mock.calls).toEqual([
        ['host', guest],
        ['guest', guest],
        ['host', host],
        ['guest', host],
      ]);
      manager.handleDisconnect('guest');
      send('new', prefix ? 'reconnect' : 'reconnect_room', { playerToken, roomCode });
      expect(latestState('new').megaEmote).toEqual({ game: 1, used: true });
      vi.advanceTimersByTime(EMOTE_COOLDOWN_MS + 1);
      sendToClient.mockClear();
      send('new', 'emote', { emote: 'tease', megaGame: 1 });
      expect(sendToClient).not.toHaveBeenCalled();
      send('new', 'emote', { emote: 'tease' });
      expect(sendToClient).toHaveBeenCalledTimes(2);
    } finally {
      manager.dispose();
    }
  });

  it('renews the allowance only on the next game and rejects late requests', () => {
    const { manager, sendToClient, send, latestState } = setup();
    try {
      send('guest', 'emote', { emote: 'star', megaGame: 1 });
      if (prefix === 'bj_') {
        send('guest', 'bet', { amount: 10 });
        send('host', 'bet', { amount: 10 });
        expect(latestState('guest').megaEmote).toEqual({ game: 1, used: true });
      }
      // Let the real table timers play through a round, hand or entire Gaple match.
      for (let step = 0; step < 1000; step++) {
        const state = latestState('guest');
        if (state.megaEmote.game === 2) break;
        if (!prefix && state.roomPhase === 'round_end') send('host', 'next_round');
        else if (prefix === 'do_' && state.phase === 'match_end') send('host', 'start');
        else vi.advanceTimersToNextTimer();
      }
      expect(latestState('guest').megaEmote).toEqual({ game: 2, used: false });
      if (prefix === 'do_') expect(latestState('guest').matchNumber).toBe(2);
      sendToClient.mockClear();
      send('guest', 'emote', { emote: 'rage', megaGame: 1 });
      expect(sendToClient).not.toHaveBeenCalled();
      send('guest', 'emote', { emote: 'star', megaGame: 2 });
      expect(sendToClient).toHaveBeenCalledTimes(2);
    } finally {
      manager.dispose();
    }
  });
});
