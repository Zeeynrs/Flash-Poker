import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { BlackjackServerMessage } from '@capsa/shared';
import { createAppServer } from '../src/index';

function connect(port: number): Promise<{ ws: WebSocket; next: (type: string) => Promise<BlackjackServerMessage> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const inbox: BlackjackServerMessage[] = [];
    const waiters: Array<{ type: string; resolve: (m: BlackjackServerMessage) => void }> = [];
    ws.on('message', (data) => {
      const msg = JSON.parse(String(data)) as BlackjackServerMessage;
      const i = waiters.findIndex((w) => w.type === msg.type);
      if (i >= 0) waiters.splice(i, 1)[0]!.resolve(msg);
      else inbox.push(msg);
    });
    ws.on('open', () =>
      resolve({
        ws,
        next: (type) =>
          new Promise((res) => {
            const i = inbox.findIndex((m) => m.type === type);
            if (i >= 0) res(inbox.splice(i, 1)[0]!);
            else waiters.push({ type, resolve: res });
          }),
      }),
    );
    ws.on('error', reject);
  });
}

describe('online Blackjack over WebSocket', () => {
  const cleanups: Array<() => Promise<void> | void> = [];
  afterEach(async () => {
    while (cleanups.length) await cleanups.pop()?.();
  });

  it('creates and joins a table, keeps codes apart from Capsa rooms, and rejects bad frames', async () => {
    const app = createAppServer({ port: 0, host: '127.0.0.1', botDelayMs: 10 });
    cleanups.push(() => app.close());
    const { port } = await app.start();

    const host = await connect(port);
    const guest = await connect(port);
    cleanups.push(() => {
      host.ws.close();
      guest.ws.close();
    });

    host.ws.send(JSON.stringify({ type: 'bj_create', playerName: 'Tamsy' }));
    const joined = (await host.next('bj_joined')) as Extract<BlackjackServerMessage, { type: 'bj_joined' }>;
    expect(joined.isHost).toBe(true);
    expect(app.blackjackManager.hasRoom(joined.roomCode)).toBe(true);
    expect(app.roomManager.hasRoom(joined.roomCode)).toBe(false);

    guest.ws.send(JSON.stringify({ type: 'bj_join', roomCode: joined.roomCode.toLowerCase(), playerName: 'Rina' }));
    const guestJoined = (await guest.next('bj_joined')) as Extract<BlackjackServerMessage, { type: 'bj_joined' }>;
    expect(guestJoined.seatIndex).toBe(1);
    const state = (await guest.next('bj_state')) as Extract<BlackjackServerMessage, { type: 'bj_state' }>;
    expect(state.state.seats.filter((s) => !s.isEmpty)).toHaveLength(2);

    guest.ws.send(JSON.stringify({ type: 'bj_bet', amount: 'lots' }));
    const err = await guest.next('bj_error');
    expect(err.type).toBe('bj_error');
  });
});
