import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientGameState } from '@capsa/shared';
import { WsTransport } from '../src/transport/wsTransport';

const SESSION_STORAGE_KEY = 'capsa_banting_ws_session';

class MemoryStorage implements Storage {
  private readonly store = new Map<string, string>();

  get length(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }

  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.store.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
}

class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: MockWebSocket[] = [];

  readonly url: string;
  readonly sent: string[] = [];
  readyState: number = MockWebSocket.CONNECTING;
  closeCalls = 0;

  private readonly listeners = new Map<string, Set<(event: unknown) => void>>();

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  addEventListener(type: string, listener: (event: unknown) => void): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.closeCalls++;
    this.readyState = MockWebSocket.CLOSED;
    this.dispatch('close', {});
  }

  emitOpen(): void {
    this.readyState = MockWebSocket.OPEN;
    this.dispatch('open', {});
  }

  emitMessage(payload: unknown): void {
    this.dispatch('message', { data: JSON.stringify(payload) });
  }

  emitDrop(): void {
    this.readyState = MockWebSocket.CLOSED;
    this.dispatch('close', {});
  }

  private dispatch(type: string, event: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }
}

function makeDummyState(roomPhase: 'waiting' | 'playing' = 'waiting'): ClientGameState {
  return {
    mode: 'multiplayer',
    roomCode: 'ABCDE',
    roomPhase,
    hostSeat: 0,
    viewerSeatIndex: 0,
    suitMode: 'ranked',
    roundNumber: 1,
    phase: 'playing',
    seats: [
      {
        seatIndex: 0,
        name: 'Andi',
        isBot: false,
        temporaryBot: false,
        connected: true,
        cardCount: 13,
        passedThisTrick: false,
        cumulativeScore: 0,
      },
      {
        seatIndex: 1,
        name: 'Bot 1',
        isBot: true,
        temporaryBot: false,
        connected: true,
        cardCount: 13,
        passedThisTrick: false,
        cumulativeScore: 0,
      },
      {
        seatIndex: 2,
        name: 'Bot 2',
        isBot: true,
        temporaryBot: false,
        connected: true,
        cardCount: 13,
        passedThisTrick: false,
        cumulativeScore: 0,
      },
      {
        seatIndex: 3,
        name: 'Bot 3',
        isBot: true,
        temporaryBot: false,
        connected: true,
        cardCount: 13,
        passedThisTrick: false,
        cumulativeScore: 0,
      },
    ],
    hand: [],
    currentTurnSeat: 0,
    lastPlayedSeat: null,
    lastPlayedCombo: null,
    collectThreesApplied: false,
    collectedThrees: [],
    starterReason: '3S',
    starterSeat: 0,
    roundHadBomb: false,
    twoDemoted: false,
    finishOrder: [],
    winnerSeat: null,
    lastActionLabel: null,
    roundSummary: null,
  };
}

describe('WsTransport', () => {
  let storage: MemoryStorage;

  beforeEach(() => {
    vi.useFakeTimers();
    MockWebSocket.instances = [];
    storage = new MemoryStorage();
    vi.stubGlobal('WebSocket', MockWebSocket);
    vi.stubGlobal('window', {
      sessionStorage: storage,
      location: { protocol: 'http:', host: 'localhost:3000' },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reconnects using stored session with exponential backoff and gives up cleanly after max attempts', () => {
    storage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        roomCode: 'ABCDE',
        playerToken: 'tok-1',
        playerName: 'Andi',
      }),
    );

    const transport = new WsTransport('ws://localhost:3000/ws');
    expect(transport.getSnapshot().connectionStatus).toBe('reconnecting');
    expect(MockWebSocket.instances).toHaveLength(1);

    // Initial socket opens and sends reconnect_room, then drops unexpectedly
    const firstSocket = MockWebSocket.instances[0]!;
    firstSocket.emitOpen();
    expect(JSON.parse(firstSocket.sent[0]!)).toEqual({
      type: 'reconnect_room',
      roomCode: 'ABCDE',
      playerToken: 'tok-1',
    });
    firstSocket.emitDrop();

    // Expected backoff delays: 1s, 2s, 4s, 8s, 15s (capped) ... up to 10 attempts
    const expectedDelays = [1000, 2000, 4000, 8000, 15000, 15000, 15000, 15000, 15000, 15000];
    for (let i = 0; i < expectedDelays.length; i++) {
      const delay = expectedDelays[i]!;
      vi.advanceTimersByTime(delay - 1);
      expect(MockWebSocket.instances).toHaveLength(i + 1);
      vi.advanceTimersByTime(1);
      expect(MockWebSocket.instances).toHaveLength(i + 2);
      const retrySocket = MockWebSocket.instances[i + 1]!;
      retrySocket.emitOpen();
      expect(JSON.parse(retrySocket.sent[0]!)).toEqual({
        type: 'reconnect_room',
        roomCode: 'ABCDE',
        playerToken: 'tok-1',
      });
      retrySocket.emitDrop();
    }

    // After 10 failed reconnect attempts, transport clears sessionStorage and stops retrying
    expect(storage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    expect(transport.getSnapshot().connectionStatus).toBe('error');
    expect(transport.getSnapshot().error).toBeTruthy();

    vi.advanceTimersByTime(60_000);
    expect(MockWebSocket.instances).toHaveLength(11);
    transport.dispose();
  });

  it('clears sessionStorage when server rejects reconnect with error or sends room_closed', () => {
    storage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        roomCode: 'ABCDE',
        playerToken: 'expired-token',
        playerName: 'Andi',
      }),
    );

    const transport1 = new WsTransport('ws://localhost:3000/ws');
    const ws1 = MockWebSocket.instances[0]!;
    ws1.emitOpen();
    ws1.emitMessage({ type: 'error', message: 'Meja tidak ditemukan atau sudah ditutup.' });

    expect(storage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    expect(transport1.getSnapshot()).toEqual({
      state: null,
      connectionStatus: 'error',
      error: 'Meja tidak ditemukan atau sudah ditutup.',
    });
    expect(vi.getTimerCount()).toBe(0);
    transport1.dispose();

    // Now verify room_closed clears sessionStorage after an active session
    const transport2 = new WsTransport('ws://localhost:3000/ws');
    transport2.createRoom('Budi', 'ranked');
    const ws2 = MockWebSocket.instances[1]!;
    ws2.emitOpen();
    ws2.emitMessage({
      type: 'joined',
      roomCode: 'XYZ12',
      seatIndex: 0,
      playerToken: 'tok-xyz',
      isHost: true,
    });
    ws2.emitMessage({ type: 'state', state: makeDummyState('waiting') });

    expect(storage.getItem(SESSION_STORAGE_KEY)).not.toBeNull();

    ws2.emitMessage({ type: 'room_closed', reason: 'Meja ditutup karena tidak ada aktivitas.' });
    expect(storage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    expect(transport2.getSnapshot()).toEqual({
      state: null,
      connectionStatus: 'idle',
      error: 'Meja ditutup karena tidak ada aktivitas.',
    });
    transport2.dispose();
  });

  it('leaveRoom cancels pending reconnect timers, clears sessionStorage, and stops further sockets', () => {
    storage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        roomCode: 'ABCDE',
        playerToken: 'tok-cancel',
        playerName: 'Citra',
      }),
    );

    const transport = new WsTransport('ws://localhost:3000/ws');
    const ws1 = MockWebSocket.instances[0]!;
    ws1.emitDrop();

    expect(transport.getSnapshot().connectionStatus).toBe('reconnecting');
    expect(vi.getTimerCount()).toBe(1);

    transport.leaveRoom();

    expect(vi.getTimerCount()).toBe(0);
    expect(storage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    expect(transport.getSnapshot()).toEqual({
      state: null,
      connectionStatus: 'idle',
      error: null,
    });

    // Advancing timers must not spawn another reconnect attempt
    vi.advanceTimersByTime(30_000);
    expect(MockWebSocket.instances).toHaveLength(1);
    transport.dispose();
  });

  function joinedTransport(): { transport: WsTransport; socket: MockWebSocket } {
    const transport = new WsTransport('ws://localhost:3000/ws');
    transport.createRoom('Andi', 'ranked');
    const socket = MockWebSocket.instances.at(-1)!;
    socket.emitOpen();
    socket.emitMessage({ type: 'joined', roomCode: 'ABCDE', seatIndex: 0, playerToken: 'tok-1', isHost: true });
    socket.emitMessage({ type: 'state', state: makeDummyState('playing') });
    return { transport, socket };
  }

  it('pings the server and reconnects when a silently dead socket stops answering', () => {
    const { transport, socket } = joinedTransport();

    vi.advanceTimersByTime(20_000);
    expect(socket.sent.at(-1)).toBe('{"type":"ping"}');
    vi.advanceTimersByTime(8_000);
    expect(socket.closeCalls).toBe(1);
    expect(transport.getSnapshot().connectionStatus).toBe('reconnecting');

    vi.advanceTimersByTime(1_000);
    const retry = MockWebSocket.instances.at(-1)!;
    expect(retry).not.toBe(socket);
    retry.emitOpen();
    expect(JSON.parse(retry.sent[0]!)).toMatchObject({ type: 'reconnect_room', roomCode: 'ABCDE', playerToken: 'tok-1' });
    transport.dispose();
  });

  it('keeps a socket that answers its pings', () => {
    const { transport, socket } = joinedTransport();
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(20_000);
      socket.emitMessage({ type: 'pong' });
    }
    expect(socket.closeCalls).toBe(0);
    expect(MockWebSocket.instances.at(-1)).toBe(socket);
    expect(transport.getSnapshot().connectionStatus).toBe('connected');
    transport.dispose();
  });

  it('reconnects at once when the page becomes visible again instead of waiting out the backoff', () => {
    const docListeners = new Map<string, () => void>();
    const winListeners = new Map<string, () => void>();
    const doc = {
      visibilityState: 'hidden',
      addEventListener: (type: string, cb: () => void) => docListeners.set(type, cb),
      removeEventListener: (type: string) => docListeners.delete(type),
    };
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', {
      sessionStorage: storage,
      location: { protocol: 'http:', host: 'localhost:3000' },
      addEventListener: (type: string, cb: () => void) => winListeners.set(type, cb),
      removeEventListener: (type: string) => winListeners.delete(type),
    });

    const { transport, socket } = joinedTransport();
    // Phone locked: the socket dies and every retry fails while hidden, without using up attempts.
    socket.emitDrop();
    for (let i = 0; i < 15; i++) {
      vi.advanceTimersByTime(15_000);
      MockWebSocket.instances.at(-1)!.emitDrop();
    }
    expect(storage.getItem(SESSION_STORAGE_KEY)).not.toBeNull();
    const before = MockWebSocket.instances.length;

    doc.visibilityState = 'visible';
    docListeners.get('visibilitychange')!();
    expect(MockWebSocket.instances.length).toBe(before + 1);
    const resumed = MockWebSocket.instances.at(-1)!;
    resumed.emitOpen();
    expect(JSON.parse(resumed.sent[0]!)).toMatchObject({ type: 'reconnect_room', roomCode: 'ABCDE' });
    transport.dispose();
    expect(docListeners.size).toBe(0);
  });
});
