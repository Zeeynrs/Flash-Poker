import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import type { ClientToServerMessage, ServerToClientMessage } from '../src/protocol';
import { createAppServer } from '../src/index';

class WsTestClient {
  readonly ws: WebSocket;
  readonly messages: ServerToClientMessage[] = [];
  private readonly waiters: Array<{
    predicate: (msg: ServerToClientMessage) => boolean;
    resolve: (msg: ServerToClientMessage) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }> = [];
  private closedResolve: (() => void) | null = null;
  readonly closed: Promise<void>;

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.closed = new Promise((resolve) => {
      this.closedResolve = resolve;
    });

    this.ws.on('message', (data) => {
      const text = typeof data === 'string' ? data : data.toString('utf8');
      const parsed = JSON.parse(text) as ServerToClientMessage;
      this.messages.push(parsed);

      for (let i = this.waiters.length - 1; i >= 0; i--) {
        const waiter = this.waiters[i]!;
        if (waiter.predicate(parsed)) {
          clearTimeout(waiter.timer);
          this.waiters.splice(i, 1);
          waiter.resolve(parsed);
        }
      }
    });

    this.ws.on('close', () => {
      for (const waiter of this.waiters.splice(0)) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error('WebSocket closed before expected message arrived.'));
      }
      this.closedResolve?.();
    });
  }

  async open(): Promise<void> {
    if (this.ws.readyState === WebSocket.OPEN) {
      return;
    }
    await new Promise<void>((resolve, reject) => {
      this.ws.once('open', () => resolve());
      this.ws.once('error', (err) => reject(err));
    });
  }

  send(msg: ClientToServerMessage): void {
    this.ws.send(JSON.stringify(msg));
  }

  sendRaw(raw: string): void {
    this.ws.send(raw);
  }

  waitForMessage<T extends ServerToClientMessage['type']>(
    type: T,
    predicate?: (msg: Extract<ServerToClientMessage, { type: T }>) => boolean,
    timeoutMs = 2_000,
  ): Promise<Extract<ServerToClientMessage, { type: T }>> {
    const match = (msg: ServerToClientMessage): msg is Extract<ServerToClientMessage, { type: T }> => {
      if (msg.type !== type) {
        return false;
      }
      return predicate ? predicate(msg as Extract<ServerToClientMessage, { type: T }>) : true;
    };

    const existing = this.messages.find(match);
    if (existing) {
      return Promise.resolve(existing);
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.findIndex((w) => w.timer === timer);
        if (idx !== -1) {
          this.waiters.splice(idx, 1);
        }
        reject(new Error(`Timed out waiting for message type "${type}".`));
      }, timeoutMs);

      this.waiters.push({
        predicate: match,
        resolve: (msg) => resolve(msg as Extract<ServerToClientMessage, { type: T }>),
        reject,
        timer,
      });
    });
  }
}

function encodeMaskedTextFrame(text: string): Buffer {
  const payload = Buffer.from(text, 'utf8');
  if (payload.length >= 126) {
    throw new Error('Test helper only supports frames shorter than 126 bytes.');
  }
  const maskKey = crypto.randomBytes(4);
  const frame = Buffer.alloc(2 + 4 + payload.length);
  frame[0] = 0x81;
  frame[1] = 0x80 | payload.length;
  maskKey.copy(frame, 2);
  for (let i = 0; i < payload.length; i++) {
    frame[6 + i] = payload[i]! ^ maskKey[i % 4]!;
  }
  return frame;
}

function rawHttpGet(port: number, rawPath: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: rawPath,
        method: 'GET',
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

describe('HTTP + WebSocket server integration', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      await fn?.();
    }
  });

  it('serves health, network-info, 404 for unknown /api/*, and runs a 2-human + 2-bot game over WebSocket without leaking cards', async () => {
    const app = createAppServer({ port: 0, host: '127.0.0.1', botDelayMs: 10 });
    cleanups.push(() => app.close());

    const { port, lanUrls } = await app.start();
    expect(port).toBeGreaterThan(0);
    expect(Array.isArray(lanUrls)).toBe(true);

    const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ ok: true });

    const networkRes = await fetch(`http://127.0.0.1:${port}/api/network-info`);
    expect(networkRes.status).toBe(200);
    expect(await networkRes.json()).toEqual({ port, lanUrls });

    const unknownApiRes = await fetch(`http://127.0.0.1:${port}/api/does-not-exist`);
    expect(unknownApiRes.status).toBe(404);
    const unknownBody = (await unknownApiRes.json()) as { error?: string };
    expect(typeof unknownBody.error).toBe('string');

    const client1 = new WsTestClient(`ws://127.0.0.1:${port}/ws`);
    const client2 = new WsTestClient(`ws://127.0.0.1:${port}/ws`);
    await Promise.all([client1.open(), client2.open()]);

    // Invalid frames produce an error response without dropping the socket
    client1.sendRaw('{not-valid-json');
    const errorMsg = await client1.waitForMessage('error');
    expect(errorMsg.message.length).toBeGreaterThan(0);

    client1.send({ type: 'create_room', playerName: 'Budi' });
    const joined1 = await client1.waitForMessage('joined');
    expect(joined1.seatIndex).toBe(0);
    expect(joined1.isHost).toBe(true);
    expect(joined1.roomCode.length).toBeGreaterThan(0);

    client2.send({ type: 'join_room', roomCode: joined1.roomCode, playerName: 'Sari' });
    const joined2 = await client2.waitForMessage('joined');
    expect(joined2.seatIndex).toBe(1);
    expect(joined2.isHost).toBe(false);
    expect(joined2.roomCode).toBe(joined1.roomCode);

    client1.send({ type: 'add_bot' });
    client1.send({ type: 'add_bot' });
    await client1.waitForMessage(
      'state',
      (msg) => msg.state.seats.filter((s) => !s.isEmpty).length === 4,
    );

    client1.send({ type: 'start_game' });

    const [playing1, playing2] = await Promise.all([
      client1.waitForMessage('state', (msg) => msg.state.roomPhase === 'playing'),
      client2.waitForMessage('state', (msg) => msg.state.roomPhase === 'playing'),
    ]);

    expect(playing1.state.viewerSeatIndex).toBe(0);
    expect(playing2.state.viewerSeatIndex).toBe(1);
    expect(playing1.state.seats).toHaveLength(4);
    expect(playing2.state.seats).toHaveLength(4);

    // Each client only receives its own hand, matching its seat cardCount
    expect(playing1.state.hand).toHaveLength(playing1.state.seats[0]!.cardCount);
    expect(playing2.state.hand).toHaveLength(playing2.state.seats[1]!.cardCount);
    expect(playing1.state.hand.length).toBeGreaterThanOrEqual(9);
    expect(playing2.state.hand.length).toBeGreaterThanOrEqual(9);

    // Zero leaked opponent cards
    const p1Ids = new Set(playing1.state.hand.map((c) => c.id));
    const p2Ids = new Set(playing2.state.hand.map((c) => c.id));
    for (const id of p1Ids) {
      expect(p2Ids.has(id)).toBe(false);
    }
    for (const seat of playing1.state.seats) {
      expect('hand' in seat).toBe(false);
    }
    for (const seat of playing2.state.seats) {
      expect('hand' in seat).toBe(false);
    }

    // Clean shutdown closes active WebSockets and disposes rooms
    await app.close();
    await Promise.all([client1.closed, client2.closed]);
    expect(app.roomManager.getRoomCount()).toBe(0);
  });

  it('serves static files with MIME types, SPA fallback, and path traversal protection', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'capsa-static-'));
    cleanups.push(() => fs.rmSync(tempDir, { recursive: true, force: true }));

    fs.mkdirSync(path.join(tempDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tempDir, 'index.html'), '<!doctype html><html><body>Capsa</body></html>');
    fs.writeFileSync(path.join(tempDir, 'assets', 'app.js'), 'console.log("ok");');
    fs.writeFileSync(path.join(tempDir, 'style.css'), 'body { color: black; }');

    const app = createAppServer({ port: 0, host: '127.0.0.1', staticDir: tempDir });
    cleanups.push(() => app.close());

    const { port } = await app.start();

    const indexRes = await fetch(`http://127.0.0.1:${port}/`);
    expect(indexRes.status).toBe(200);
    expect(indexRes.headers.get('content-type')).toContain('text/html');
    expect(await indexRes.text()).toContain('Capsa');

    const jsRes = await fetch(`http://127.0.0.1:${port}/assets/app.js`);
    expect(jsRes.status).toBe(200);
    expect(jsRes.headers.get('content-type')).toContain('javascript');
    expect(await jsRes.text()).toContain('console.log("ok")');

    const cssRes = await fetch(`http://127.0.0.1:${port}/style.css`);
    expect(cssRes.status).toBe(200);
    expect(cssRes.headers.get('content-type')).toContain('text/css');

    // SPA fallback for client-side routes
    const spaRes = await fetch(`http://127.0.0.1:${port}/room/ABCDE`);
    expect(spaRes.status).toBe(200);
    expect(spaRes.headers.get('content-type')).toContain('text/html');
    expect(await spaRes.text()).toContain('Capsa');

    // Path traversal attempt using raw HTTP path (without URL client normalization)
    const traversalRes = await rawHttpGet(port, '/../package.json');
    expect([403, 404]).toContain(traversalRes.status);
    expect(traversalRes.body).not.toContain('capsa-banting');
  });

  it('terminates unresponsive sockets on ping/pong timeout, marks seat disconnected, and enforces maxPayload', async () => {
    const app = createAppServer({
      port: 0,
      host: '127.0.0.1',
      heartbeatIntervalMs: 40,
      gracePeriodMs: 60_000,
    });
    cleanups.push(() => app.close());

    const { port } = await app.start();

    // Normal WebSocket client replies to ping frames automatically and stays connected
    const normalClient = new WsTestClient(`ws://127.0.0.1:${port}/ws`);
    await normalClient.open();
    normalClient.send({ type: 'create_room', playerName: 'Andi' });
    const joined = await normalClient.waitForMessage('joined');

    // Silent raw TCP WebSocket client performs Upgrade and joins, but never answers ping frames
    const silentSocket = net.connect({ host: '127.0.0.1', port });
    const silentClosed = new Promise<void>((resolve) => {
      silentSocket.once('close', () => resolve());
    });
    cleanups.push(() => {
      if (!silentSocket.destroyed) {
        silentSocket.destroy();
      }
    });

    await new Promise<void>((resolve, reject) => {
      let handshake = '';
      const onData = (chunk: Buffer) => {
        handshake += chunk.toString('latin1');
        if (handshake.includes('\r\n\r\n')) {
          silentSocket.off('data', onData);
          silentSocket.resume();
          if (!handshake.startsWith('HTTP/1.1 101')) {
            reject(new Error(`Unexpected handshake: ${handshake}`));
            return;
          }
          resolve();
        }
      };
      silentSocket.on('data', onData);
      silentSocket.once('error', reject);
      const wsKey = crypto.randomBytes(16).toString('base64');
      silentSocket.write(
        `GET /ws HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${wsKey}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
      );
    });

    silentSocket.write(
      encodeMaskedTextFrame(
        JSON.stringify({
          type: 'join_room',
          roomCode: joined.roomCode,
          playerName: 'SilentPlayer',
        }),
      ),
    );

    const joinedState = await normalClient.waitForMessage(
      'state',
      (msg) => msg.state.seats[1]?.isEmpty === false && msg.state.seats[1]?.connected === true,
    );
    expect(joinedState.state.seats[1]?.name).toBe('SilentPlayer');

    // Heartbeat should terminate silentSocket and trigger handleDisconnect (marking seat 1 disconnected)
    const [disconnectedState] = await Promise.all([
      normalClient.waitForMessage(
        'state',
        (msg) => msg.state.seats[1]?.isEmpty === false && msg.state.seats[1]?.connected === false,
      ),
      silentClosed,
    ]);
    expect(disconnectedState.state.seats[1]?.isBot).toBe(false);
    expect(disconnectedState.state.seats[1]?.connected).toBe(false);

    // Normal client survives well past multiple heartbeat intervals
    await new Promise((resolve) => setTimeout(resolve, 140));
    expect(normalClient.ws.readyState).toBe(WebSocket.OPEN);

    // Oversized payload (> 16 KB) is rejected cleanly via WebSocket maxPayload without affecting normalClient
    const oversizedClient = new WsTestClient(`ws://127.0.0.1:${port}/ws`);
    oversizedClient.ws.on('error', () => {
      // Expected when ws closes connection due to maxPayload limit.
    });
    await oversizedClient.open();
    oversizedClient.sendRaw(
      JSON.stringify({ type: 'create_room', playerName: 'X'.repeat(20 * 1024) }),
    );
    await oversizedClient.closed;
    expect(normalClient.ws.readyState).toBe(WebSocket.OPEN);
  });

  it('answers app-level pings and survives a message that throws inside a room manager', async () => {
    const app = createAppServer({ port: 0, host: '127.0.0.1', heartbeatIntervalMs: 0 });
    cleanups.push(() => app.close());
    const { port } = await app.start();

    const client = new WsTestClient(`ws://127.0.0.1:${port}/ws`);
    await client.open();
    client.sendRaw('{"type":"ping"}');
    await client.waitForMessage('pong' as ServerToClientMessage['type']);

    const original = app.roomManager.handleMessage.bind(app.roomManager);
    app.roomManager.handleMessage = () => {
      throw new Error('boom');
    };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    client.send({ type: 'create_room', playerName: 'Andi' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();

    app.roomManager.handleMessage = original;
    client.send({ type: 'create_room', playerName: 'Andi' });
    await client.waitForMessage('joined');
  });
});
