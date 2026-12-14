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
    const request = { type, emote: 'tease' };
    expect(parse(JSON.stringify({ ...request, seatIndex: 3, roomCode: 'TABLE' }))).toEqual(request);
  });

  it('relays to connected players at this table without resending game state or resetting the seat limit', () => {
    vi.useFakeTimers();
    const sendToClient = vi.fn();
    const options = { sendToClient, botDelayMs: 60_000 };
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

    try {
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
});
