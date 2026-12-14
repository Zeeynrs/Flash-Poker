import type { EmoteEvent } from '@capsa/shared';
import { EmoteChannel } from './emotes';
import { withEquippedLook } from '../cosmetics/store';
import { isPageHidden, onWake, SocketWatch } from './liveness';
import type { ConnectionStatus } from './types';

/** Snapshot of an online table (Blackjack, Hold'em, ...). */
export interface RoomSnapshot<S> {
  state: S | null;
  connectionStatus: ConnectionStatus;
  error: string | null;
}

type OutgoingMessage = { type: string } & Record<string, unknown>;

type IncomingMessage<S> =
  | EmoteEvent
  | { type: string; roomCode: string; seatIndex: number; playerToken: string; isHost: boolean }
  | { type: string; state: S }
  | { type: string; message: string }
  | { type: string; reason: string };

interface StoredSession {
  roomCode: string;
  playerToken: string;
}

const BASE_RECONNECT_DELAY_MS = 1000;
const MAX_RECONNECT_DELAY_MS = 15000;
const MAX_RECONNECT_ATTEMPTS = 10;

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export function readRoomSession(sessionKey: string): StoredSession | null {
  try {
    const raw = storage()?.getItem(sessionKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    return typeof parsed.roomCode === 'string' && typeof parsed.playerToken === 'string'
      ? { roomCode: parsed.roomCode, playerToken: parsed.playerToken }
      : null;
  } catch {
    return null;
  }
}

function writeSession(sessionKey: string, session: StoredSession | null): void {
  try {
    if (session) storage()?.setItem(sessionKey, JSON.stringify(session));
    else storage()?.removeItem(sessionKey);
  } catch {
    // Ignore storage errors.
  }
}

function defaultUrl(): string {
  if (typeof window === 'undefined') return 'ws://localhost:3000/ws';
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

/**
 * WebSocket transport for one kind of online table. Messages are prefixed (`bj_`, `he_`), each
 * game keeps its own socket and session, and a seat is resumed after a refresh or dropped connection.
 */
export class RoomTransport<S> {
  readonly emotes = new EmoteChannel((emote, megaGame) => this.send({ type: `${this.prefix}_emote`, emote, megaGame }));
  private readonly url: string;
  private readonly listeners = new Set<(snapshot: RoomSnapshot<S>) => void>();
  private socket: WebSocket | null = null;
  private pending: OutgoingMessage | null = null;
  private session: StoredSession | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private attempts = 0;
  private intentionalClose = false;
  private disposed = false;
  private watch: SocketWatch | null = null;
  private readonly stopWake: () => void;
  private snapshot: RoomSnapshot<S> = { state: null, connectionStatus: 'idle', error: null };

  constructor(
    private readonly prefix: string,
    private readonly sessionKey: string,
    url?: string,
  ) {
    this.url = url ?? defaultUrl();
    this.stopWake = onWake(() => this.handleWake());
    const existing = readRoomSession(sessionKey);
    if (existing) {
      this.session = existing;
      this.open({ type: `${prefix}_reconnect`, ...existing }, 'reconnecting');
    }
  }

  getSnapshot(): RoomSnapshot<S> {
    return this.snapshot;
  }

  subscribe(listener: (snapshot: RoomSnapshot<S>) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  dispose(): void {
    this.disposed = true;
    this.stopWake();
    this.clearReconnect();
    this.closeSocket();
    this.listeners.clear();
  }

  createRoom(playerName: string): void {
    this.open({ type: `${this.prefix}_create`, playerName }, 'connecting');
  }

  joinRoom(roomCode: string, playerName: string): void {
    this.open({ type: `${this.prefix}_join`, roomCode: roomCode.trim().toUpperCase(), playerName }, 'connecting');
  }

  leave(): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type: `${this.prefix}_leave` }));
    }
    this.session = null;
    writeSession(this.sessionKey, null);
    this.clearReconnect();
    this.closeSocket();
    this.update({ state: null, connectionStatus: 'idle', error: null });
  }

  clearError(): void {
    if (this.snapshot.error !== null) this.update({ ...this.snapshot, error: null });
  }

  private open(first: OutgoingMessage, status: ConnectionStatus): void {
    if (this.disposed || typeof WebSocket === 'undefined') return;
    this.clearReconnect();
    this.closeSocket();
    this.intentionalClose = false;
    this.pending = first;
    this.update({ ...this.snapshot, connectionStatus: status, error: null });

    const ws = new WebSocket(this.url);
    this.socket = ws;
    ws.addEventListener('open', () => {
      if (this.socket !== ws) return;
      this.watch?.stop();
      this.watch = new SocketWatch(ws, () => this.handleSocketLost(ws));
      // Join/create/reconnect carry the equipped cosmetics so the rest of the table sees them.
      if (this.pending) ws.send(JSON.stringify(withEquippedLook(this.pending)));
      this.pending = null;
    });
    ws.addEventListener('message', (event) => {
      if (this.socket !== ws) return;
      this.watch?.heard();
      this.handle(String(event.data));
    });
    ws.addEventListener('close', () => this.handleSocketLost(ws));
  }

  /** The socket closed on its own or stopped answering pings: resume the seat if we have one. */
  private handleSocketLost(ws: WebSocket): void {
    if (this.socket !== ws) return;
    this.socket = null;
    this.watch?.stop();
    this.watch = null;
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close();
    if (this.intentionalClose || this.disposed) return;
    if (this.session) {
      this.scheduleReconnect();
      return;
    }
    this.update({
      ...this.snapshot,
      connectionStatus: 'error',
      error: this.snapshot.error ?? 'Gagal terhubung ke server.',
    });
  }

  /** Back from the background or the network returned: check the socket now instead of waiting. */
  private handleWake(): void {
    if (this.disposed || !this.session) return;
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.watch?.probe();
      return;
    }
    if (this.socket?.readyState === WebSocket.CONNECTING) return;
    this.attempts = 0;
    this.open({ type: `${this.prefix}_reconnect`, ...this.session }, 'reconnecting');
  }

  private handle(raw: string): void {
    let msg: IncomingMessage<S>;
    try {
      msg = JSON.parse(raw) as IncomingMessage<S>;
    } catch {
      return;
    }
    if (!msg.type.startsWith(`${this.prefix}_`)) return;
    const kind = msg.type.slice(this.prefix.length + 1);
    switch (kind) {
      case 'emote':
        this.emotes.receive(msg as EmoteEvent);
        break;
      case 'joined': {
        const joined = msg as { roomCode: string; playerToken: string };
        this.session = { roomCode: joined.roomCode, playerToken: joined.playerToken };
        writeSession(this.sessionKey, this.session);
        this.attempts = 0;
        this.update({ ...this.snapshot, connectionStatus: 'connected', error: null });
        break;
      }
      case 'state':
        this.attempts = 0;
        this.update({ state: (msg as { state: S }).state, connectionStatus: 'connected', error: null });
        break;
      case 'error': {
        const message = (msg as { message: string }).message;
        if (!this.snapshot.state || this.snapshot.connectionStatus === 'reconnecting') {
          this.session = null;
          writeSession(this.sessionKey, null);
          this.clearReconnect();
          this.closeSocket();
          this.update({ state: null, connectionStatus: 'error', error: message });
        } else {
          this.update({ ...this.snapshot, error: message });
        }
        break;
      }
      case 'room_closed':
        this.session = null;
        writeSession(this.sessionKey, null);
        this.clearReconnect();
        this.closeSocket();
        this.update({ state: null, connectionStatus: 'idle', error: (msg as { reason: string }).reason });
        break;
    }
  }

  private scheduleReconnect(): void {
    if (!this.session || this.disposed) return;
    if (this.attempts >= MAX_RECONNECT_ATTEMPTS) {
      this.session = null;
      writeSession(this.sessionKey, null);
      this.update({
        ...this.snapshot,
        connectionStatus: 'error',
        error: 'Koneksi terputus. Gagal menyambung ulang ke meja.',
      });
      return;
    }
    const delay = Math.min(BASE_RECONNECT_DELAY_MS * 2 ** this.attempts, MAX_RECONNECT_DELAY_MS);
    // While hidden the phone may have no network; don't use up attempts (wake retries at once).
    if (!isPageHidden()) this.attempts++;
    this.update({ ...this.snapshot, connectionStatus: 'reconnecting' });
    const session = this.session;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.disposed && this.session) this.open({ type: `${this.prefix}_reconnect`, ...session }, 'reconnecting');
    }, delay);
  }

  protected send(msg: OutgoingMessage): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      this.update({ ...this.snapshot, error: 'Koneksi ke server belum tersambung.' });
      return;
    }
    this.socket.send(JSON.stringify(msg));
  }

  private closeSocket(): void {
    this.intentionalClose = true;
    this.watch?.stop();
    this.watch = null;
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
  }

  private clearReconnect(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private update(next: RoomSnapshot<S>): void {
    this.snapshot = next;
    for (const listener of this.listeners) listener(next);
  }
}
