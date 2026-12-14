import { EmoteChannel } from './emotes';
import type { ClientGameState, EmoteEvent, EmoteRequest, SuitMode } from '@capsa/shared';
import { withEquippedLook } from '../cosmetics/store';
import { isPageHidden, onWake, SocketWatch } from './liveness';
import type { ConnectionStatus, GameTransport, TransportSnapshot } from './types';

interface StoredSession {
  roomCode: string;
  playerToken: string;
  playerName: string;
}

type OutgoingMessage =
  | EmoteRequest<'emote'>
  | { type: 'create_room'; playerName: string; suitMode?: SuitMode }
  | { type: 'join_room'; roomCode: string; playerName: string }
  | { type: 'reconnect_room'; roomCode: string; playerToken: string }
  | { type: 'add_bot'; seatIndex?: number }
  | { type: 'remove_bot'; seatIndex: number }
  | { type: 'set_suit_mode'; suitMode: SuitMode }
  | { type: 'start_game' }
  | { type: 'play_cards'; cardIds: string[] }
  | { type: 'pass_turn' }
  | { type: 'next_round' }
  | { type: 'return_to_waiting' }
  | { type: 'replace_disconnected_with_bot'; seatIndex: number }
  | { type: 'reset_scores' }
  | { type: 'leave_room' };

type IncomingMessage =
  | EmoteEvent<'emote'>
  | {
      type: 'joined';
      roomCode: string;
      seatIndex: number;
      playerToken: string;
      isHost: boolean;
    }
  | { type: 'state'; state: ClientGameState }
  | { type: 'error'; message: string }
  | { type: 'room_closed'; reason: string };

const SESSION_STORAGE_KEY = 'capsa_banting_ws_session';
const BASE_RECONNECT_DELAY_MS = 1000;
const MAX_RECONNECT_DELAY_MS = 15000;
const MAX_RECONNECT_ATTEMPTS = 10;

function getSessionStorage(): Storage | null {
  if (typeof window !== 'undefined' && window.sessionStorage) {
    return window.sessionStorage;
  }
  if (typeof globalThis !== 'undefined' && 'sessionStorage' in globalThis) {
    return (globalThis as { sessionStorage?: Storage }).sessionStorage ?? null;
  }
  return null;
}

function readSession(): StoredSession | null {
  const storage = getSessionStorage();
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(SESSION_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof parsed.roomCode === 'string' &&
      parsed.roomCode &&
      typeof parsed.playerToken === 'string' &&
      parsed.playerToken &&
      typeof parsed.playerName === 'string'
    ) {
      return {
        roomCode: parsed.roomCode,
        playerToken: parsed.playerToken,
        playerName: parsed.playerName,
      };
    }
  } catch {
    // Ignore malformed sessionStorage data.
  }
  return null;
}

function writeSession(session: StoredSession): void {
  const storage = getSessionStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota/security errors.
  }
}

function clearStoredSession(): void {
  const storage = getSessionStorage();
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

function getDefaultWsUrl(): string {
  if (typeof window === 'undefined' || !window.location) {
    return 'ws://localhost:3000/ws';
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

/**
 * WebSocket-backed multiplayer Capsa Banting transport with sessionStorage persistence
 * and exponential-backoff reconnection.
 */
export class WsTransport implements GameTransport {
  readonly emotes = new EmoteChannel((emote, megaGame) => this.send({ type: 'emote', emote, megaGame }));
  private readonly wsUrl: string;
  private readonly listeners = new Set<(snapshot: TransportSnapshot) => void>();

  private socket: WebSocket | null = null;
  private pendingInitialMessage: OutgoingMessage | null = null;
  private activePlayerName = '';
  private savedSession: StoredSession | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private intentionalClose = false;
  private disposed = false;
  private watch: SocketWatch | null = null;
  private readonly stopWake: () => void;

  private snapshot: TransportSnapshot = {
    state: null,
    connectionStatus: 'idle',
    error: null,
  };

  constructor(wsUrl?: string) {
    this.wsUrl = wsUrl ?? getDefaultWsUrl();
    this.stopWake = onWake(() => this.handleWake());
    const existing = readSession();
    if (existing) {
      this.savedSession = existing;
      this.activePlayerName = existing.playerName;
      this.openConnection(
        {
          type: 'reconnect_room',
          roomCode: existing.roomCode,
          playerToken: existing.playerToken,
        },
        'reconnecting',
      );
    }
  }

  getSnapshot(): TransportSnapshot {
    return this.snapshot;
  }

  subscribe(listener: (snapshot: TransportSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    this.disposed = true;
    this.stopWake();
    this.clearReconnectTimer();
    this.closeSocketIntentionally();
    this.listeners.clear();
  }

  startSolo(_playerName: string, _suitMode: SuitMode): void {
    this.setError('Gunakan mode solo lokal untuk bermain tanpa server.');
  }

  createRoom(playerName: string, suitMode: SuitMode): void {
    const trimmed = playerName.trim();
    if (!trimmed) {
      this.setError('Nama pemain tidak boleh kosong.');
      return;
    }

    this.savedSession = null;
    clearStoredSession();
    this.activePlayerName = trimmed;
    this.reconnectAttempts = 0;

    this.openConnection(
      { type: 'create_room', playerName: trimmed, suitMode },
      'connecting',
    );
  }

  joinRoom(roomCode: string, playerName: string): void {
    const trimmedName = playerName.trim();
    const normalizedCode = roomCode.trim().toUpperCase();
    if (!trimmedName) {
      this.setError('Nama pemain tidak boleh kosong.');
      return;
    }
    if (!normalizedCode) {
      this.setError('Kode meja tidak boleh kosong.');
      return;
    }

    this.savedSession = null;
    clearStoredSession();
    this.activePlayerName = trimmedName;
    this.reconnectAttempts = 0;

    this.openConnection(
      { type: 'join_room', roomCode: normalizedCode, playerName: trimmedName },
      'connecting',
    );
  }

  addBot(seatIndex?: number): void {
    this.send(seatIndex !== undefined ? { type: 'add_bot', seatIndex } : { type: 'add_bot' });
  }

  removeBot(seatIndex: number): void {
    this.send({ type: 'remove_bot', seatIndex });
  }

  setSuitMode(suitMode: SuitMode): void {
    this.send({ type: 'set_suit_mode', suitMode });
  }

  startGame(): void {
    this.send({ type: 'start_game' });
  }

  playCards(cardIds: string[]): void {
    this.send({ type: 'play_cards', cardIds });
  }

  passTurn(): void {
    this.send({ type: 'pass_turn' });
  }

  nextRound(): void {
    this.send({ type: 'next_round' });
  }

  returnToWaiting(): void {
    this.send({ type: 'return_to_waiting' });
  }

  replaceDisconnectedWithBot(seatIndex: number): void {
    this.send({ type: 'replace_disconnected_with_bot', seatIndex });
  }

  resetScores(): void {
    this.send({ type: 'reset_scores' });
  }

  leaveRoom(): void {
    this.clearReconnectTimer();
    this.savedSession = null;
    this.pendingInitialMessage = null;
    this.reconnectAttempts = 0;
    clearStoredSession();

    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type: 'leave_room' }));
    }

    this.closeSocketIntentionally();
    this.snapshot = {
      state: null,
      connectionStatus: 'idle',
      error: null,
    };
    this.emit();
  }

  clearError(): void {
    if (this.snapshot.error === null) {
      return;
    }
    this.snapshot = {
      ...this.snapshot,
      error: null,
    };
    this.emit();
  }

  private openConnection(initialMessage: OutgoingMessage, status: ConnectionStatus): void {
    if (this.disposed || typeof WebSocket === 'undefined') {
      return;
    }

    this.clearReconnectTimer();
    this.closeSocketIntentionally();

    this.intentionalClose = false;
    this.pendingInitialMessage = initialMessage;
    this.snapshot = {
      ...this.snapshot,
      connectionStatus: status,
      error: null,
    };
    this.emit();

    const ws = new WebSocket(this.wsUrl);
    this.socket = ws;

    ws.addEventListener('open', () => {
      if (this.socket !== ws || this.disposed) {
        return;
      }
      this.watch?.stop();
      this.watch = new SocketWatch(ws, () => this.handleSocketLost(ws));
      if (this.pendingInitialMessage) {
        // Join/create/reconnect carry the equipped cosmetics so the rest of the table sees them.
        ws.send(JSON.stringify(withEquippedLook(this.pendingInitialMessage)));
        this.pendingInitialMessage = null;
      }
    });

    ws.addEventListener('message', (event) => {
      if (this.socket !== ws || this.disposed) {
        return;
      }
      this.watch?.heard();
      this.handleRawMessage(String(event.data));
    });

    ws.addEventListener('close', () => this.handleSocketLost(ws));

    ws.addEventListener('error', () => {
      // Handled via close event for reconnect / error state transitions.
    });
  }

  /** The socket closed on its own or stopped answering pings: resume the seat if we have one. */
  private handleSocketLost(ws: WebSocket): void {
    if (this.socket !== ws) {
      return;
    }
    this.socket = null;
    this.watch?.stop();
    this.watch = null;
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
      ws.close();
    }
    if (this.intentionalClose || this.disposed) {
      return;
    }

    if (this.savedSession) {
      this.scheduleReconnect();
      return;
    }

    this.pendingInitialMessage = null;
    this.snapshot = {
      ...this.snapshot,
      connectionStatus: 'error',
      error: this.snapshot.error ?? 'Gagal terhubung ke server.',
    };
    this.emit();
  }

  /** Back from the background or the network returned: check the socket now instead of waiting. */
  private handleWake(): void {
    if (this.disposed || !this.savedSession) {
      return;
    }
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.watch?.probe();
      return;
    }
    if (this.socket?.readyState === WebSocket.CONNECTING) {
      return;
    }
    this.reconnectAttempts = 0;
    this.openConnection(
      {
        type: 'reconnect_room',
        roomCode: this.savedSession.roomCode,
        playerToken: this.savedSession.playerToken,
      },
      'reconnecting',
    );
  }

  private handleRawMessage(raw: string): void {
    let parsed: IncomingMessage;
    try {
      parsed = JSON.parse(raw) as IncomingMessage;
    } catch {
      return;
    }

    switch (parsed.type) {
      case 'emote':
        this.emotes.receive(parsed);
        break;
      case 'joined': {
        const session: StoredSession = {
          roomCode: parsed.roomCode,
          playerToken: parsed.playerToken,
          playerName: this.activePlayerName || 'Pemain',
        };
        this.savedSession = session;
        writeSession(session);
        this.reconnectAttempts = 0;
        this.snapshot = {
          ...this.snapshot,
          connectionStatus: 'connected',
          error: null,
        };
        this.emit();
        break;
      }

      case 'state': {
        this.reconnectAttempts = 0;
        this.snapshot = {
          state: parsed.state,
          connectionStatus: 'connected',
          error: null,
        };
        this.emit();
        break;
      }

      case 'error': {
        if (!this.snapshot.state || this.snapshot.connectionStatus === 'reconnecting') {
          // Join / create / reconnect failed; clear stale session and return to idle/error view.
          this.clearReconnectTimer();
          this.savedSession = null;
          clearStoredSession();
          this.closeSocketIntentionally();
          this.snapshot = {
            state: null,
            connectionStatus: 'error',
            error: parsed.message,
          };
        } else {
          this.snapshot = {
            ...this.snapshot,
            error: parsed.message,
          };
        }
        this.emit();
        break;
      }

      case 'room_closed': {
        this.clearReconnectTimer();
        this.savedSession = null;
        clearStoredSession();
        this.closeSocketIntentionally();
        this.snapshot = {
          state: null,
          connectionStatus: 'idle',
          error: parsed.reason,
        };
        this.emit();
        break;
      }
    }
  }

  private scheduleReconnect(): void {
    if (!this.savedSession || this.disposed) {
      return;
    }

    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.savedSession = null;
      clearStoredSession();
      this.snapshot = {
        ...this.snapshot,
        connectionStatus: 'error',
        error: 'Koneksi terputus. Gagal menyambung ulang ke meja.',
      };
      this.emit();
      return;
    }

    const delay = Math.min(
      BASE_RECONNECT_DELAY_MS * 2 ** this.reconnectAttempts,
      MAX_RECONNECT_DELAY_MS,
    );
    // While the page is hidden the phone may have no network at all; keep trying without
    // using up attempts, and the wake handler retries at once when the player returns.
    if (!isPageHidden()) {
      this.reconnectAttempts++;
    }

    this.snapshot = {
      ...this.snapshot,
      connectionStatus: 'reconnecting',
    };
    this.emit();

    const session = this.savedSession;
    this.clearReconnectTimer();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.disposed || !this.savedSession) {
        return;
      }
      this.openConnection(
        {
          type: 'reconnect_room',
          roomCode: session.roomCode,
          playerToken: session.playerToken,
        },
        'reconnecting',
      );
    }, delay);
  }

  private send(msg: OutgoingMessage): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      this.setError('Koneksi ke server belum tersambung.');
      return;
    }
    this.socket.send(JSON.stringify(msg));
  }

  private closeSocketIntentionally(): void {
    this.intentionalClose = true;
    this.watch?.stop();
    this.watch = null;
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private setError(message: string): void {
    this.snapshot = {
      ...this.snapshot,
      error: message,
    };
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }
}
