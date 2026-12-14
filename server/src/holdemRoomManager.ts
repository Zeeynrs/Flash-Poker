import { megaEmoteState, relayEmote } from './emotes';
import {
  HoldemTableRunner,
  type PlayerLook,
  type HoldemClientMessage,
  type HoldemServerMessage,
} from '@capsa/shared';
import { generatePlayerToken, generateRoomCode, lookOf, normalizePlayerName } from './protocol';

/** How long a dropped player keeps their seat (phones lock, switch apps, change networks). */
const DEFAULT_GRACE_PERIOD_MS = 180_000;
const DEFAULT_IDLE_TTL_MS = 3_600_000;

export interface HoldemRoomManagerOptions {
  sendToClient: (clientId: string, message: HoldemServerMessage) => void;
  isCodeTakenElsewhere?: (code: string) => boolean;
  gracePeriodMs?: number;
  idleTtlMs?: number;
  botDelayMs?: number;
  turnTimeMs?: number;
  betweenHandsMs?: number;
  showdownPauseMs?: number;
  rng?: () => number;
}

interface HumanSeat {
  clientId: string | null;
  token: string;
  graceTimer: ReturnType<typeof setTimeout> | null;
}

interface HoldemRoom {
  code: string;
  runner: HoldemTableRunner;
  hostSeat: number;
  humans: Map<number, HumanSeat>;
  idleTimer: ReturnType<typeof setTimeout> | null;
  closed: boolean;
}

/**
 * Online Texas Hold'em rooms. The game itself runs in the shared `HoldemTableRunner`;
 * this class handles codes, connections, reconnects and the host.
 */
export class HoldemRoomManager {
  private readonly send: (clientId: string, message: HoldemServerMessage) => void;
  private readonly isCodeTakenElsewhere: (code: string) => boolean;
  private readonly gracePeriodMs: number;
  private readonly idleTtlMs: number;
  private readonly runnerOptions: {
    botDelayMs?: number;
    turnTimeMs?: number;
    betweenHandsMs?: number;
    showdownPauseMs?: number;
    rng?: () => number;
  };
  private readonly rooms = new Map<string, HoldemRoom>();
  private readonly clientToRoom = new Map<string, { code: string; seatIndex: number }>();

  constructor(options: HoldemRoomManagerOptions) {
    this.send = options.sendToClient;
    this.isCodeTakenElsewhere = options.isCodeTakenElsewhere ?? (() => false);
    this.gracePeriodMs = options.gracePeriodMs ?? DEFAULT_GRACE_PERIOD_MS;
    this.idleTtlMs = options.idleTtlMs ?? DEFAULT_IDLE_TTL_MS;
    this.runnerOptions = {
      ...(options.botDelayMs !== undefined ? { botDelayMs: options.botDelayMs } : {}),
      ...(options.turnTimeMs !== undefined ? { turnTimeMs: options.turnTimeMs } : {}),
      ...(options.betweenHandsMs !== undefined ? { betweenHandsMs: options.betweenHandsMs } : {}),
      ...(options.showdownPauseMs !== undefined ? { showdownPauseMs: options.showdownPauseMs } : {}),
      ...(options.rng ? { rng: options.rng } : {}),
    };
  }

  hasRoom(code: string): boolean {
    return this.rooms.has(code);
  }

  getRoomCount(): number {
    return this.rooms.size;
  }

  dispose(): void {
    for (const room of [...this.rooms.values()]) this.closeRoom(room, 'Server dihentikan.', false);
  }

  handleMessage(clientId: string, msg: HoldemClientMessage): void {
    switch (msg.type) {
      case 'he_emote': {
        const ctx = this.requireSeat(clientId);
        if (!ctx || !ctx.room.runner.isStarted()) return;
        relayEmote(clientId, ctx.room.humans, ctx.seatIndex, ctx.room.runner.getHandNumber(), msg, this.send);
        return;
      }
      case 'he_create':
        return this.handleCreate(clientId, msg.playerName, lookOf(msg));
      case 'he_join':
        return this.handleJoin(clientId, msg.roomCode, msg.playerName, lookOf(msg));
      case 'he_reconnect':
        return this.handleReconnect(clientId, msg.roomCode, msg.playerToken, lookOf(msg));
      case 'he_add_bot': {
        const ctx = this.requireHost(clientId);
        if (!ctx) return;
        if (!ctx.room.runner.addBot(msg.seatIndex)) this.error(clientId, 'Kursi tidak tersedia.');
        this.touch(ctx.room);
        return;
      }
      case 'he_remove_bot': {
        const ctx = this.requireHost(clientId);
        if (!ctx) return;
        if (ctx.room.humans.has(msg.seatIndex) || ctx.room.runner.isSeatFree(msg.seatIndex)) {
          this.error(clientId, 'Kursi itu bukan bot.');
          return;
        }
        ctx.room.runner.removePlayer(msg.seatIndex);
        this.touch(ctx.room);
        return;
      }
      case 'he_start': {
        const ctx = this.requireHost(clientId);
        if (!ctx) return;
        ctx.room.runner.start();
        this.touch(ctx.room);
        return;
      }
      case 'he_action': {
        const ctx = this.requireSeat(clientId);
        if (!ctx) return;
        const err = ctx.room.runner.act(ctx.seatIndex, msg.action);
        if (err) this.error(clientId, err);
        this.touch(ctx.room);
        return;
      }
      case 'he_rebuy': {
        const ctx = this.requireSeat(clientId);
        if (!ctx) return;
        const err = ctx.room.runner.rebuy(ctx.seatIndex);
        if (err) this.error(clientId, err);
        this.touch(ctx.room);
        return;
      }
      case 'he_leave':
        return this.handleLeave(clientId);
    }
  }

  handleDisconnect(clientId: string): void {
    const binding = this.clientToRoom.get(clientId);
    if (!binding) return;
    this.clientToRoom.delete(clientId);
    const room = this.rooms.get(binding.code);
    const human = room?.humans.get(binding.seatIndex);
    if (!room || !human || human.clientId !== clientId) return;
    human.clientId = null;
    this.clearGrace(human);
    human.graceTimer = setTimeout(() => {
      human.graceTimer = null;
      this.dropHuman(room, binding.seatIndex);
    }, this.gracePeriodMs);
    room.runner.setConnected(binding.seatIndex, false);
  }

  // ------------------------------------------------------------------

  private handleCreate(clientId: string, rawName: string, look: PlayerLook): void {
    if (this.clientToRoom.has(clientId)) return this.error(clientId, 'Anda sudah berada di sebuah meja.');
    const name = normalizePlayerName(rawName);
    if (!name) return this.error(clientId, 'Nama pemain tidak boleh kosong.');
    const code = generateRoomCode({ has: (c: string) => this.rooms.has(c) || this.isCodeTakenElsewhere(c) });
    const room: HoldemRoom = {
      code,
      hostSeat: 0,
      humans: new Map(),
      idleTimer: null,
      closed: false,
      runner: undefined as unknown as HoldemTableRunner,
    };
    room.runner = new HoldemTableRunner({ ...this.runnerOptions, onChange: () => this.broadcast(room) });
    this.rooms.set(code, room);
    this.seatHuman(room, 0, clientId, name, look);
    this.touch(room);
  }

  private handleJoin(clientId: string, rawCode: string, rawName: string, look: PlayerLook): void {
    if (this.clientToRoom.has(clientId)) return this.error(clientId, 'Anda sudah berada di sebuah meja.');
    const name = normalizePlayerName(rawName);
    if (!name) return this.error(clientId, 'Nama pemain tidak boleh kosong.');
    const room = this.rooms.get(rawCode.trim().toUpperCase());
    if (!room) return this.error(clientId, "Meja Texas Hold'em tidak ditemukan.");
    const seatIndex = room.runner.firstFreeSeat();
    if (seatIndex === null) return this.error(clientId, 'Meja sudah penuh.');
    this.seatHuman(room, seatIndex, clientId, name, look);
    this.touch(room);
  }

  private handleReconnect(clientId: string, rawCode: string, token: string, look: PlayerLook): void {
    const room = this.rooms.get(rawCode.trim().toUpperCase());
    const entry = room ? [...room.humans.entries()].find(([, h]) => h.token === token) : undefined;
    if (!room || !entry) return this.error(clientId, 'Sesi meja sudah berakhir.');
    const [seatIndex, human] = entry;
    if (human.clientId) this.clientToRoom.delete(human.clientId);
    this.clearGrace(human);
    human.clientId = clientId;
    this.clientToRoom.set(clientId, { code: room.code, seatIndex });
    this.send(clientId, {
      type: 'he_joined',
      roomCode: room.code,
      seatIndex,
      playerToken: token,
      isHost: room.hostSeat === seatIndex,
    });
    room.runner.setLook(seatIndex, look);
    room.runner.setConnected(seatIndex, true);
    this.touch(room);
  }

  private handleLeave(clientId: string): void {
    const binding = this.clientToRoom.get(clientId);
    if (!binding) return;
    this.clientToRoom.delete(clientId);
    const room = this.rooms.get(binding.code);
    const human = room?.humans.get(binding.seatIndex);
    if (!room || !human) return;
    human.clientId = null;
    this.dropHuman(room, binding.seatIndex);
  }

  private seatHuman(
    room: HoldemRoom,
    seatIndex: number,
    clientId: string,
    name: string,
    look: PlayerLook,
  ): void {
    const token = generatePlayerToken();
    room.humans.set(seatIndex, { clientId, token, graceTimer: null });
    this.clientToRoom.set(clientId, { code: room.code, seatIndex });
    this.send(clientId, {
      type: 'he_joined',
      roomCode: room.code,
      seatIndex,
      playerToken: token,
      isHost: room.hostSeat === seatIndex,
    });
    room.runner.seatPlayer(seatIndex, { name, isBot: false, look });
  }

  private dropHuman(room: HoldemRoom, seatIndex: number): void {
    if (room.closed) return;
    const human = room.humans.get(seatIndex);
    if (human) this.clearGrace(human);
    room.humans.delete(seatIndex);
    if (room.humans.size === 0) {
      this.closeRoom(room, 'Meja ditutup karena semua pemain keluar.');
      return;
    }
    if (room.hostSeat === seatIndex) {
      room.hostSeat =
        [...room.humans.entries()].find(([, h]) => h.clientId !== null)?.[0] ?? [...room.humans.keys()][0]!;
    }
    room.runner.removePlayer(seatIndex);
  }

  private closeRoom(room: HoldemRoom, reason: string, notify = true): void {
    room.closed = true;
    room.runner.dispose();
    if (room.idleTimer) clearTimeout(room.idleTimer);
    for (const human of room.humans.values()) {
      this.clearGrace(human);
      if (human.clientId) {
        this.clientToRoom.delete(human.clientId);
        if (notify) this.send(human.clientId, { type: 'he_room_closed', reason });
      }
    }
    this.rooms.delete(room.code);
  }

  private broadcast(room: HoldemRoom): void {
    if (room.closed) return;
    for (const [seatIndex, human] of room.humans) {
      if (!human.clientId) continue;
      this.send(human.clientId, {
        type: 'he_state',
        state: {
          ...room.runner.view(seatIndex, { mode: 'online', roomCode: room.code, hostSeat: room.hostSeat }),
          megaEmote: megaEmoteState(human, room.runner.getHandNumber()),
        },
      });
    }
  }

  private touch(room: HoldemRoom): void {
    if (room.idleTimer) clearTimeout(room.idleTimer);
    room.idleTimer = setTimeout(() => {
      if (!room.closed) this.closeRoom(room, 'Meja ditutup karena tidak ada aktivitas.');
    }, this.idleTtlMs);
  }

  private clearGrace(human: HumanSeat): void {
    if (human.graceTimer) clearTimeout(human.graceTimer);
    human.graceTimer = null;
  }

  private requireSeat(clientId: string): { room: HoldemRoom; seatIndex: number } | null {
    const binding = this.clientToRoom.get(clientId);
    const room = binding ? this.rooms.get(binding.code) : undefined;
    if (!binding || !room || !room.humans.has(binding.seatIndex)) {
      this.error(clientId, "Anda belum duduk di meja Texas Hold'em.");
      return null;
    }
    return { room, seatIndex: binding.seatIndex };
  }

  private requireHost(clientId: string): { room: HoldemRoom; seatIndex: number } | null {
    const ctx = this.requireSeat(clientId);
    if (!ctx) return null;
    if (ctx.room.hostSeat !== ctx.seatIndex) {
      this.error(clientId, 'Hanya host yang bisa melakukan ini.');
      return null;
    }
    return ctx;
  }

  private error(clientId: string, message: string): void {
    this.send(clientId, { type: 'he_error', message });
  }
}
