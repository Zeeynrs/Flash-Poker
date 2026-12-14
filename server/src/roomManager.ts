import { megaEmoteState, relayEmote } from './emotes';
import {
  applyPass,
  applyPlay,
  chooseBotAction,
  chooseTimeoutAction,
  createRoundState,
  DEFAULT_TURN_TIME_LIMIT_MS,
  toClientGameState,
  type ClientGameState,
  type PlayerLook,
  type RoomPhase,
  type RoundState,
  type SuitMode,
} from '@capsa/shared';
import {
  generatePlayerToken,
  generateRoomCode,
  lookOf,
  normalizePlayerName,
  type ClientToServerMessage,
  type ServerToClientMessage,
} from './protocol';

const SEAT_COUNT = 4;
/** How long a dropped player keeps their seat (phones lock, switch apps, change networks). */
const DEFAULT_GRACE_PERIOD_MS = 180_000;
const DEFAULT_BOT_DELAY_MS = 850;
const DEFAULT_IDLE_TTL_MS = 3_600_000;

export interface RoomManagerOptions {
  sendToClient: (clientId: string, message: ServerToClientMessage) => void;
  gracePeriodMs?: number;
  botDelayMs?: number;
  idleTtlMs?: number;
  /** Per-turn limit for human seats in ms; `0` disables the turn timer. */
  turnTimeLimitMs?: number;
  /** Extra wait on the opening turn of a round that collected the 3s (client intro animation). */
  roundIntroDelayMs?: number;
  /** Lets Capsa and Blackjack rooms share one code namespace. */
  isCodeTakenElsewhere?: (code: string) => boolean;
  rng?: () => number;
}

interface RoomSeat {
  seatIndex: number;
  occupied: boolean;
  name: string;
  isBot: boolean;
  temporaryBot: boolean;
  connected: boolean;
  clientId: string | null;
  playerToken: string | null;
  cumulativeScore: number;
  graceTimer: ReturnType<typeof setTimeout> | null;
  /** Cosmetics this player shows to the table; kept while a temporary bot covers for them. */
  look: PlayerLook;
}

interface Room {
  roomCode: string;
  roomPhase: RoomPhase;
  suitMode: SuitMode;
  hostSeat: number;
  roundNumber: number;
  roundState: RoundState | null;
  lastWinnerSeat: number | null;
  lastRoundHadBomb: boolean;
  seats: RoomSeat[];
  botTurnTimer: ReturnType<typeof setTimeout> | null;
  botTurnSeat: number | null;
  idleTimer: ReturnType<typeof setTimeout> | null;
  turnTimer: ReturnType<typeof setTimeout> | null;
  turnTimerSeat: number | null;
  turnDeadline: number | null;
  /** Intro time still owed to the opening turn of the current round. */
  pendingIntroMs: number;
}

function createEmptySeat(seatIndex: number): RoomSeat {
  return {
    seatIndex,
    occupied: false,
    name: '',
    isBot: false,
    temporaryBot: false,
    connected: false,
    clientId: null,
    playerToken: null,
    cumulativeScore: 0,
    graceTimer: null,
    look: {},
  };
}

function makeConvertedBotName(previousName: string, seatIndex: number): string {
  const trimmed = previousName.trim();
  if (!trimmed) {
    return `Bot ${seatIndex + 1}`;
  }
  return trimmed.endsWith('(Bot)') ? trimmed : `${trimmed} (Bot)`;
}

function pickNextBotName(seats: readonly RoomSeat[]): string {
  const usedNames = new Set(seats.filter((s) => s.occupied).map((s) => s.name));
  for (let n = 1; n <= SEAT_COUNT; n++) {
    const candidate = `Bot ${n}`;
    if (!usedNames.has(candidate)) {
      return candidate;
    }
  }
  return `Bot ${SEAT_COUNT + 1}`;
}

/**
 * Authoritative in-memory room store and Capsa Banting multiplayer game coordinator.
 */
export class RoomManager {
  private readonly sendToClient: (clientId: string, message: ServerToClientMessage) => void;
  private readonly gracePeriodMs: number;
  private readonly botDelayMs: number;
  private readonly idleTtlMs: number;
  private readonly turnTimeLimitMs: number;
  private readonly roundIntroDelayMs: number;
  private readonly isCodeTakenElsewhere: (code: string) => boolean;
  private readonly rng?: () => number;

  private readonly rooms = new Map<string, Room>();
  private readonly clientToRoom = new Map<string, { roomCode: string; seatIndex: number }>();

  constructor(options: RoomManagerOptions) {
    this.sendToClient = options.sendToClient;
    this.gracePeriodMs = options.gracePeriodMs ?? DEFAULT_GRACE_PERIOD_MS;
    this.botDelayMs = options.botDelayMs ?? DEFAULT_BOT_DELAY_MS;
    this.idleTtlMs = options.idleTtlMs ?? DEFAULT_IDLE_TTL_MS;
    this.turnTimeLimitMs = Math.max(0, options.turnTimeLimitMs ?? DEFAULT_TURN_TIME_LIMIT_MS);
    this.roundIntroDelayMs = Math.max(0, options.roundIntroDelayMs ?? 0);
    this.isCodeTakenElsewhere = options.isCodeTakenElsewhere ?? (() => false);
    this.rng = options.rng;
  }

  /**
   * Handle a validated client-to-server protocol message for `clientId`.
   */
  handleMessage(clientId: string, msg: ClientToServerMessage): void {
    switch (msg.type) {
      case 'emote': {
        const ctx = this.requireRoomContext(clientId);
        if (!ctx || ctx.room.roomPhase === 'waiting') return;
        relayEmote(clientId, ctx.room.seats, ctx.seatIndex, ctx.room.roundNumber, msg, this.sendToClient);
        return;
      }
      case 'create_room':
        this.handleCreateRoom(clientId, msg.playerName, msg.suitMode, lookOf(msg));
        return;
      case 'join_room':
        this.handleJoinRoom(clientId, msg.roomCode, msg.playerName, lookOf(msg));
        return;
      case 'reconnect_room':
        this.handleReconnectRoom(clientId, msg.roomCode, msg.playerToken, lookOf(msg));
        return;
      case 'add_bot':
        this.handleAddBot(clientId, msg.seatIndex);
        return;
      case 'remove_bot':
        this.handleRemoveBot(clientId, msg.seatIndex);
        return;
      case 'set_suit_mode':
        this.handleSetSuitMode(clientId, msg.suitMode);
        return;
      case 'start_game':
        this.handleStartGame(clientId);
        return;
      case 'play_cards':
        this.handlePlayCards(clientId, msg.cardIds);
        return;
      case 'pass_turn':
        this.handlePassTurn(clientId);
        return;
      case 'next_round':
        this.handleNextRound(clientId);
        return;
      case 'return_to_waiting':
        this.handleReturnToWaiting(clientId);
        return;
      case 'replace_disconnected_with_bot':
        this.handleReplaceDisconnectedWithBot(clientId, msg.seatIndex);
        return;
      case 'reset_scores':
        this.handleResetScores(clientId);
        return;
      case 'leave_room':
        this.handleLeaveRoom(clientId);
        return;
    }
  }

  /**
   * Handle an unexpected client socket disconnect, starting the grace period before bot takeover.
   */
  handleDisconnect(clientId: string): void {
    const binding = this.clientToRoom.get(clientId);
    if (!binding) {
      return;
    }
    this.clientToRoom.delete(clientId);

    const room = this.rooms.get(binding.roomCode);
    const seat = room?.seats[binding.seatIndex];
    if (!room || !seat || !seat.occupied || seat.clientId !== clientId) {
      return;
    }

    seat.clientId = null;
    seat.connected = false;
    this.syncRoundSeat(room, seat);
    this.broadcastState(room);

    this.clearSeatGraceTimer(seat);
    seat.graceTimer = setTimeout(() => {
      seat.graceTimer = null;
      this.onGracePeriodExpired(room.roomCode, seat.seatIndex);
    }, this.gracePeriodMs);
  }

  /**
   * Clear all rooms and active timers for clean server or test shutdown.
   */
  dispose(): void {
    for (const room of [...this.rooms.values()]) {
      this.closeRoom(room, 'Server dihentikan.', false);
    }
    this.rooms.clear();
    this.clientToRoom.clear();
  }

  hasRoom(code: string): boolean {
    return this.rooms.has(code);
  }

  getRoomCount(): number {
    return this.rooms.size;
  }

  private handleCreateRoom(clientId: string, playerName: string, suitMode?: SuitMode, look: PlayerLook = {}): void {
    if (this.clientToRoom.has(clientId)) {
      this.sendError(clientId, 'Anda sudah berada di sebuah meja.');
      return;
    }

    const trimmedName = normalizePlayerName(playerName);
    if (!trimmedName) {
      this.sendError(clientId, 'Nama pemain tidak boleh kosong.');
      return;
    }

    const roomCode = generateRoomCode({
      has: (code: string) => this.rooms.has(code) || this.isCodeTakenElsewhere(code),
    });
    const playerToken = generatePlayerToken();
    const seats = Array.from({ length: SEAT_COUNT }, (_, idx) => createEmptySeat(idx));
    const hostSeat = seats[0]!;
    hostSeat.occupied = true;
    hostSeat.name = trimmedName;
    hostSeat.connected = true;
    hostSeat.clientId = clientId;
    hostSeat.playerToken = playerToken;
    hostSeat.look = look;

    const room: Room = {
      roomCode,
      roomPhase: 'waiting',
      suitMode: suitMode ?? 'ranked',
      hostSeat: 0,
      roundNumber: 0,
      roundState: null,
      lastWinnerSeat: null,
      lastRoundHadBomb: false,
      seats,
      botTurnTimer: null,
      botTurnSeat: null,
      idleTimer: null,
      turnTimer: null,
      turnTimerSeat: null,
      turnDeadline: null,
      pendingIntroMs: 0,
    };

    this.rooms.set(roomCode, room);
    this.clientToRoom.set(clientId, { roomCode, seatIndex: 0 });
    this.resetIdleTimer(room);

    this.sendToClient(clientId, {
      type: 'joined',
      roomCode,
      seatIndex: 0,
      playerToken,
      isHost: true,
    });
    this.broadcastState(room);
  }

  private handleJoinRoom(clientId: string, rawRoomCode: string, playerName: string, look: PlayerLook = {}): void {
    if (this.clientToRoom.has(clientId)) {
      this.sendError(clientId, 'Anda sudah berada di sebuah meja.');
      return;
    }

    const trimmedName = normalizePlayerName(playerName);
    if (!trimmedName) {
      this.sendError(clientId, 'Nama pemain tidak boleh kosong.');
      return;
    }

    const roomCode = rawRoomCode.trim().toUpperCase();
    const room = this.rooms.get(roomCode);
    if (!room) {
      this.sendError(clientId, 'Meja tidak ditemukan.');
      return;
    }

    if (room.roomPhase !== 'waiting') {
      this.sendError(clientId, 'Permainan sedang berlangsung. Tidak bisa bergabung sebagai pemain baru.');
      return;
    }

    const emptySeat = room.seats.find((s) => !s.occupied);
    if (!emptySeat) {
      this.sendError(clientId, 'Meja sudah penuh.');
      return;
    }

    const playerToken = generatePlayerToken();
    emptySeat.occupied = true;
    emptySeat.name = trimmedName;
    emptySeat.isBot = false;
    emptySeat.temporaryBot = false;
    emptySeat.connected = true;
    emptySeat.clientId = clientId;
    emptySeat.playerToken = playerToken;
    emptySeat.cumulativeScore = 0;
    emptySeat.look = look;

    this.clientToRoom.set(clientId, { roomCode, seatIndex: emptySeat.seatIndex });
    this.resetIdleTimer(room);

    this.sendToClient(clientId, {
      type: 'joined',
      roomCode,
      seatIndex: emptySeat.seatIndex,
      playerToken,
      isHost: emptySeat.seatIndex === room.hostSeat,
    });
    this.broadcastState(room);
  }

  private handleReconnectRoom(
    clientId: string,
    rawRoomCode: string,
    playerToken: string,
    look: PlayerLook = {},
  ): void {
    const roomCode = rawRoomCode.trim().toUpperCase();
    const room = this.rooms.get(roomCode);
    if (!room) {
      this.sendError(clientId, 'Meja tidak ditemukan atau sudah ditutup.');
      return;
    }

    const seat = room.seats.find((s) => s.occupied && s.playerToken === playerToken);
    if (!seat) {
      this.sendError(clientId, 'Token pemain tidak valid untuk meja ini.');
      return;
    }

    const existingBinding = this.clientToRoom.get(clientId);
    if (
      existingBinding &&
      (existingBinding.roomCode !== roomCode || existingBinding.seatIndex !== seat.seatIndex)
    ) {
      this.sendError(clientId, 'Koneksi ini sudah terhubung ke kursi lain.');
      return;
    }

    if (seat.clientId && seat.clientId !== clientId) {
      this.clientToRoom.delete(seat.clientId);
    }

    this.clearSeatGraceTimer(seat);

    if (room.botTurnSeat === seat.seatIndex) {
      this.clearBotTurnTimer(room);
    }

    seat.clientId = clientId;
    seat.connected = true;
    seat.isBot = false;
    seat.temporaryBot = false;
    seat.look = look;

    // If host privilege was sitting on a disconnected temporary bot, promote the active human.
    const currentHost = room.seats[room.hostSeat];
    if (!currentHost || !currentHost.occupied || currentHost.isBot) {
      room.hostSeat = seat.seatIndex;
    }

    this.syncRoundSeat(room, seat);
    this.clientToRoom.set(clientId, { roomCode, seatIndex: seat.seatIndex });
    this.resetIdleTimer(room);

    this.sendToClient(clientId, {
      type: 'joined',
      roomCode,
      seatIndex: seat.seatIndex,
      playerToken,
      isHost: seat.seatIndex === room.hostSeat,
    });
    this.broadcastState(room);
  }

  private handleAddBot(clientId: string, seatIndex?: number): void {
    const ctx = this.requireHostContext(clientId, 'Hanya host yang dapat menambah bot.');
    if (!ctx) return;
    const { room } = ctx;

    if (room.roomPhase !== 'waiting') {
      this.sendError(clientId, 'Bot hanya dapat ditambah saat di ruang tunggu.');
      return;
    }

    let targetSeat: RoomSeat | undefined;
    if (seatIndex !== undefined) {
      if (!this.isValidSeatIndex(seatIndex)) {
        this.sendError(clientId, 'Kursi tidak valid.');
        return;
      }
      const candidate = room.seats[seatIndex];
      if (!candidate || candidate.occupied) {
        this.sendError(clientId, 'Kursi sudah terisi.');
        return;
      }
      targetSeat = candidate;
    } else {
      targetSeat = room.seats.find((s) => !s.occupied);
      if (!targetSeat) {
        this.sendError(clientId, 'Semua kursi sudah terisi.');
        return;
      }
    }

    targetSeat.occupied = true;
    targetSeat.name = pickNextBotName(room.seats);
    targetSeat.isBot = true;
    targetSeat.temporaryBot = false;
    targetSeat.connected = true;
    targetSeat.clientId = null;
    targetSeat.playerToken = null;
    targetSeat.cumulativeScore = 0;
    targetSeat.look = {};

    this.resetIdleTimer(room);
    this.broadcastState(room);
  }

  private handleRemoveBot(clientId: string, seatIndex: number): void {
    const ctx = this.requireHostContext(clientId, 'Hanya host yang dapat menghapus bot.');
    if (!ctx) return;
    const { room } = ctx;

    if (room.roomPhase !== 'waiting') {
      this.sendError(clientId, 'Bot hanya dapat dihapus saat di ruang tunggu.');
      return;
    }
    if (!this.isValidSeatIndex(seatIndex)) {
      this.sendError(clientId, 'Kursi tidak valid.');
      return;
    }

    const targetSeat = room.seats[seatIndex];
    if (!targetSeat || !targetSeat.occupied || !targetSeat.isBot) {
      this.sendError(clientId, 'Kursi tersebut bukan bot.');
      return;
    }

    this.vacateSeat(targetSeat);
    this.resetIdleTimer(room);
    this.broadcastState(room);
  }

  private handleSetSuitMode(clientId: string, suitMode: SuitMode): void {
    const ctx = this.requireHostContext(clientId, 'Hanya host yang dapat mengubah mode kembang.');
    if (!ctx) return;
    const { room } = ctx;

    if (room.roomPhase !== 'waiting') {
      this.sendError(clientId, 'Mode kembang hanya dapat diubah di ruang tunggu.');
      return;
    }

    room.suitMode = suitMode;
    this.resetIdleTimer(room);
    this.broadcastState(room);
  }

  private handleStartGame(clientId: string): void {
    const ctx = this.requireHostContext(clientId, 'Hanya host yang dapat memulai permainan.');
    if (!ctx) return;
    const { room } = ctx;

    if (room.roomPhase !== 'waiting') {
      this.sendError(clientId, 'Permainan sudah dimulai.');
      return;
    }
    if (room.seats.some((s) => !s.occupied)) {
      this.sendError(clientId, 'Semua 4 kursi harus terisi sebelum memulai permainan.');
      return;
    }

    this.startNewRound(room);
  }

  private handlePlayCards(clientId: string, cardIds: string[]): void {
    const ctx = this.requireRoomContext(clientId);
    if (!ctx) return;
    const { room, seatIndex: senderSeat } = ctx;

    if (room.roomPhase !== 'playing' || !room.roundState) {
      this.sendError(clientId, 'Permainan tidak sedang berlangsung.');
      return;
    }

    const result = applyPlay(room.roundState, senderSeat, cardIds);
    if (!result.ok) {
      this.sendError(clientId, result.error);
      return;
    }

    room.roundState = result.state;
    this.resetIdleTimer(room);
    this.afterRoundStateUpdated(room);
  }

  private handlePassTurn(clientId: string): void {
    const ctx = this.requireRoomContext(clientId);
    if (!ctx) return;
    const { room, seatIndex: senderSeat } = ctx;

    if (room.roomPhase !== 'playing' || !room.roundState) {
      this.sendError(clientId, 'Permainan tidak sedang berlangsung.');
      return;
    }

    const result = applyPass(room.roundState, senderSeat);
    if (!result.ok) {
      this.sendError(clientId, result.error);
      return;
    }

    room.roundState = result.state;
    this.resetIdleTimer(room);
    this.afterRoundStateUpdated(room);
  }

  private handleNextRound(clientId: string): void {
    const ctx = this.requireHostContext(clientId, 'Hanya host yang dapat memulai ronde berikutnya.');
    if (!ctx) return;
    const { room } = ctx;

    if (room.roomPhase !== 'round_end' || !room.roundState) {
      this.sendError(clientId, 'Ronde belum selesai.');
      return;
    }

    this.startNewRound(room);
  }

  private handleReturnToWaiting(clientId: string): void {
    const ctx = this.requireHostContext(clientId, 'Hanya host yang dapat mengatur ulang meja.');
    if (!ctx) return;
    const { room } = ctx;

    if (room.roomPhase !== 'round_end') {
      this.sendError(clientId, 'Hanya dapat kembali ke ruang tunggu setelah ronde selesai.');
      return;
    }

    this.clearBotTurnTimer(room);
    room.roomPhase = 'waiting';
    room.roundState = null;

    this.resetIdleTimer(room);
    this.broadcastState(room);
  }

  private handleReplaceDisconnectedWithBot(clientId: string, seatIndex: number): void {
    const ctx = this.requireHostContext(
      clientId,
      'Hanya host yang dapat mengganti pemain terputus dengan bot.',
    );
    if (!ctx) return;
    const { room } = ctx;

    if (room.roomPhase !== 'playing' && room.roomPhase !== 'round_end') {
      this.sendError(clientId, 'Aksi ini hanya berlaku selama permainan berlangsung.');
      return;
    }
    if (!this.isValidSeatIndex(seatIndex)) {
      this.sendError(clientId, 'Kursi tidak valid.');
      return;
    }

    const targetSeat = room.seats[seatIndex];
    if (!targetSeat || !targetSeat.occupied || targetSeat.isBot || targetSeat.connected) {
      this.sendError(clientId, 'Kursi tersebut tidak dalam kondisi terputus.');
      return;
    }

    this.activateTemporaryBot(room, targetSeat);
    this.resetIdleTimer(room);
    this.broadcastState(room);

    if (room.roomPhase === 'playing' && room.roundState?.currentTurnSeat === targetSeat.seatIndex) {
      this.scheduleBotTurnIfNeeded(room);
    }
  }

  private handleResetScores(clientId: string): void {
    const ctx = this.requireHostContext(clientId, 'Hanya host yang dapat mereset skor.');
    if (!ctx) return;
    const { room } = ctx;

    if (room.roomPhase !== 'waiting' && room.roomPhase !== 'round_end') {
      this.sendError(clientId, 'Skor hanya dapat direset di ruang tunggu atau setelah ronde selesai.');
      return;
    }

    for (const seat of room.seats) {
      seat.cumulativeScore = 0;
    }

    if (room.roundState) {
      room.roundState = {
        ...room.roundState,
        seats: room.roundState.seats.map((s) => ({ ...s, cumulativeScore: 0 })),
        roundSummary: room.roundState.roundSummary
          ? {
              ...room.roundState.roundSummary,
              results: room.roundState.roundSummary.results.map((r) => ({
                ...r,
                cumulativeScore: 0,
              })),
            }
          : null,
      };
    }

    this.resetIdleTimer(room);
    this.broadcastState(room);
  }

  private handleLeaveRoom(clientId: string): void {
    const ctx = this.requireRoomContext(clientId);
    if (!ctx) return;
    const { room, seatIndex } = ctx;

    this.clientToRoom.delete(clientId);
    const seat = room.seats[seatIndex]!;
    this.clearSeatGraceTimer(seat);

    if (room.botTurnSeat === seatIndex) {
      this.clearBotTurnTimer(room);
    }

    if (room.roomPhase === 'waiting') {
      this.vacateSeat(seat);
    } else {
      seat.isBot = true;
      seat.temporaryBot = false;
      seat.connected = true;
      seat.clientId = null;
      seat.playerToken = null;
      seat.name = makeConvertedBotName(seat.name, seatIndex);
      seat.look = {};
      this.syncRoundSeat(room, seat);
    }

    if (!this.migrateHostOrClose(room, 'Semua pemain telah meninggalkan meja.', seatIndex === room.hostSeat)) {
      return;
    }

    this.resetIdleTimer(room);
    this.broadcastState(room);

    if (room.roomPhase === 'playing' && room.roundState?.currentTurnSeat === seatIndex) {
      this.scheduleBotTurnIfNeeded(room);
    }
  }

  private onGracePeriodExpired(roomCode: string, seatIndex: number): void {
    const room = this.rooms.get(roomCode);
    const seat = room?.seats[seatIndex];
    if (!room || !seat || !seat.occupied || seat.connected || seat.isBot) {
      return;
    }

    if (room.roomPhase === 'waiting') {
      this.vacateSeat(seat);
      if (!this.migrateHostOrClose(room, 'Meja ditutup karena semua pemain terputus.', seatIndex === room.hostSeat)) {
        return;
      }
      this.broadcastState(room);
      return;
    }

    this.activateTemporaryBot(room, seat);
    if (seatIndex === room.hostSeat) {
      const nextHost = this.selectNextHostSeat(room);
      if (nextHost !== null) {
        room.hostSeat = nextHost;
      }
    }

    this.broadcastState(room);
    if (room.roomPhase === 'playing' && room.roundState?.currentTurnSeat === seatIndex) {
      this.scheduleBotTurnIfNeeded(room);
    }
  }

  private activateTemporaryBot(room: Room, seat: RoomSeat): void {
    this.clearSeatGraceTimer(seat);
    seat.isBot = true;
    seat.temporaryBot = true;
    seat.connected = false;
    this.syncRoundSeat(room, seat);
  }

  private startNewRound(room: Room): void {
    this.clearBotTurnTimer(room);

    const nextRoundNumber = room.roundNumber + 1;
    const isFirstRound = room.roundNumber === 0;
    const shouldCollectThrees = isFirstRound ? true : room.lastRoundHadBomb;
    const forcedStarterSeat = isFirstRound ? undefined : (room.lastWinnerSeat ?? 0);

    room.roundNumber = nextRoundNumber;
    room.roundState = createRoundState({
      roundNumber: nextRoundNumber,
      suitMode: room.suitMode,
      seatConfigs: room.seats.map((seat) => ({
        name: seat.name,
        isBot: seat.isBot,
        connected: seat.connected,
        cumulativeScore: seat.cumulativeScore,
        temporaryBot: seat.temporaryBot,
      })),
      shouldCollectThrees,
      ...(forcedStarterSeat !== undefined ? { forcedStarterSeat } : {}),
      ...(this.rng ? { rng: this.rng } : {}),
    });
    room.roomPhase = 'playing';
    room.pendingIntroMs = room.roundState.collectThreesApplied ? this.roundIntroDelayMs : 0;

    this.resetIdleTimer(room);
    this.clearTurnTimer(room);
    this.broadcastState(room);
    this.scheduleBotTurnIfNeeded(room);
  }

  private afterRoundStateUpdated(room: Room): void {
    if (!room.roundState) {
      return;
    }

    // Every applied action starts a fresh turn (even when control returns to the same seat).
    this.clearTurnTimer(room);

    if (room.roundState.phase === 'round_end') {
      this.clearBotTurnTimer(room);
      for (const roundSeat of room.roundState.seats) {
        const roomSeat = room.seats[roundSeat.seatIndex];
        if (roomSeat) {
          roomSeat.cumulativeScore = roundSeat.cumulativeScore;
        }
      }
      room.roomPhase = 'round_end';
      room.lastWinnerSeat = room.roundState.winnerSeat;
      room.lastRoundHadBomb = room.roundState.roundHadBomb;
      this.broadcastState(room);
      return;
    }

    this.broadcastState(room);
    this.scheduleBotTurnIfNeeded(room);
  }

  private scheduleBotTurnIfNeeded(room: Room): void {
    if (room.roomPhase !== 'playing' || !room.roundState || room.roundState.phase !== 'playing') {
      return;
    }

    const turnSeatIndex = room.roundState.currentTurnSeat;
    const turnSeat = room.seats[turnSeatIndex];
    if (!turnSeat || !turnSeat.occupied || !turnSeat.isBot) {
      return;
    }

    if (room.botTurnTimer !== null) {
      if (room.botTurnSeat === turnSeatIndex) {
        return;
      }
      this.clearBotTurnTimer(room);
    }

    const introMs = room.pendingIntroMs;
    room.pendingIntroMs = 0;
    room.botTurnSeat = turnSeatIndex;
    room.botTurnTimer = setTimeout(() => {
      room.botTurnTimer = null;
      room.botTurnSeat = null;
      this.executeBotTurn(room.roomCode, turnSeatIndex);
    }, this.botDelayMs + introMs);
  }

  private executeBotTurn(roomCode: string, seatIndex: number): void {
    const room = this.rooms.get(roomCode);
    const seat = room?.seats[seatIndex];
    if (
      !room ||
      !seat ||
      room.roomPhase !== 'playing' ||
      !room.roundState ||
      room.roundState.phase !== 'playing' ||
      room.roundState.currentTurnSeat !== seatIndex ||
      !seat.isBot
    ) {
      return;
    }

    const action = chooseBotAction(room.roundState, seatIndex);
    if (action.type === 'play') {
      const playRes = applyPlay(room.roundState, seatIndex, action.cardIds);
      if (playRes.ok) {
        room.roundState = playRes.state;
        this.afterRoundStateUpdated(room);
        return;
      }
    }

    const passRes = applyPass(room.roundState, seatIndex);
    if (passRes.ok) {
      room.roundState = passRes.state;
      this.afterRoundStateUpdated(room);
    }
  }

  private onTurnTimeout(roomCode: string, seatIndex: number): void {
    const room = this.rooms.get(roomCode);
    const seat = room?.seats[seatIndex];
    if (
      !room ||
      !seat ||
      room.roomPhase !== 'playing' ||
      !room.roundState ||
      room.roundState.phase !== 'playing' ||
      room.roundState.currentTurnSeat !== seatIndex ||
      seat.isBot
    ) {
      return;
    }

    const action = chooseTimeoutAction(room.roundState, seatIndex);
    if (action.type === 'play') {
      const playRes = applyPlay(room.roundState, seatIndex, action.cardIds);
      if (playRes.ok) {
        room.roundState = playRes.state;
        this.afterRoundStateUpdated(room);
        return;
      }
    }

    const passRes = applyPass(room.roundState, seatIndex);
    if (passRes.ok) {
      room.roundState = passRes.state;
      this.afterRoundStateUpdated(room);
    }
  }

  /**
   * Keep the human turn timer in step with the room: start one for a human seat whose turn
   * has no timer yet, and drop it when the round stops or the turn belongs to a bot.
   */
  private syncTurnTimer(room: Room): void {
    const round = room.roundState;
    const turnSeatIndex = round?.currentTurnSeat ?? null;
    const turnSeat = turnSeatIndex !== null ? room.seats[turnSeatIndex] : undefined;
    const needsTimer =
      this.turnTimeLimitMs > 0 &&
      room.roomPhase === 'playing' &&
      round !== null &&
      round.phase === 'playing' &&
      turnSeat !== undefined &&
      turnSeat.occupied &&
      !turnSeat.isBot;

    if (!needsTimer || turnSeatIndex === null) {
      this.clearTurnTimer(room);
      return;
    }
    if (room.turnTimer !== null && room.turnTimerSeat === turnSeatIndex) {
      return;
    }

    this.clearTurnTimer(room);
    const durationMs = this.turnTimeLimitMs + room.pendingIntroMs;
    room.pendingIntroMs = 0;
    room.turnTimerSeat = turnSeatIndex;
    room.turnDeadline = Date.now() + durationMs;
    room.turnTimer = setTimeout(() => {
      room.turnTimer = null;
      room.turnTimerSeat = null;
      room.turnDeadline = null;
      this.onTurnTimeout(room.roomCode, turnSeatIndex);
    }, durationMs);
  }

  private clearTurnTimer(room: Room): void {
    if (room.turnTimer !== null) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    room.turnTimerSeat = null;
    room.turnDeadline = null;
  }

  private migrateHostOrClose(room: Room, emptyReason: string, forceMigrate: boolean): boolean {
    const remainingHumanSeats = room.seats.filter((s) => s.occupied && s.playerToken !== null);
    if (remainingHumanSeats.length === 0) {
      this.closeRoom(room, emptyReason);
      return false;
    }

    const currentHost = room.seats[room.hostSeat];
    if (forceMigrate || !currentHost || !currentHost.occupied || currentHost.playerToken === null) {
      const nextHost = this.selectNextHostSeat(room);
      if (nextHost !== null) {
        room.hostSeat = nextHost;
      }
    }
    return true;
  }

  private selectNextHostSeat(room: Room): number | null {
    const connectedHuman = room.seats.find(
      (s) => s.occupied && !s.isBot && s.connected && s.playerToken !== null,
    );
    if (connectedHuman) {
      return connectedHuman.seatIndex;
    }

    const tokenHolder = room.seats.find((s) => s.occupied && s.playerToken !== null);
    return tokenHolder ? tokenHolder.seatIndex : null;
  }

  private closeRoom(room: Room, reason: string, notifyClients = true): void {
    this.clearBotTurnTimer(room);
    this.clearTurnTimer(room);
    this.clearIdleTimer(room);

    for (const seat of room.seats) {
      this.clearSeatGraceTimer(seat);
      if (seat.clientId !== null) {
        this.clientToRoom.delete(seat.clientId);
        if (notifyClients) {
          this.sendToClient(seat.clientId, { type: 'room_closed', reason });
        }
        seat.clientId = null;
      }
    }

    this.rooms.delete(room.roomCode);
  }

  private syncRoundSeat(room: Room, seat: RoomSeat): void {
    if (!room.roundState) {
      return;
    }
    const target = room.roundState.seats[seat.seatIndex];
    if (!target) {
      return;
    }
    target.name = seat.name;
    target.isBot = seat.isBot;
    target.temporaryBot = seat.temporaryBot;
    target.connected = seat.connected;
    target.cumulativeScore = seat.cumulativeScore;
  }

  private buildClientGameState(room: Room, viewerSeatIndex: number): ClientGameState {
    const state = this.buildBaseGameState(room, viewerSeatIndex);
    return {
      ...state,
      megaEmote: megaEmoteState(room.seats[viewerSeatIndex]!, room.roundNumber),
      seats: state.seats.map((snapshot) => {
        const seat = room.seats[snapshot.seatIndex];
        return seat?.occupied ? { ...snapshot, ...seat.look } : snapshot;
      }),
    };
  }

  private buildBaseGameState(room: Room, viewerSeatIndex: number): ClientGameState {
    if (room.roomPhase !== 'waiting' && room.roundState) {
      const timerActive =
        room.turnDeadline !== null && room.turnTimerSeat === room.roundState.currentTurnSeat;
      return toClientGameState(room.roundState, viewerSeatIndex, {
        mode: 'multiplayer',
        roomCode: room.roomCode,
        roomPhase: room.roomPhase,
        hostSeat: room.hostSeat,
        turnTimer: timerActive
          ? { limitMs: this.turnTimeLimitMs, remainingMs: room.turnDeadline! - Date.now() }
          : null,
      });
    }

    return {
      mode: 'multiplayer',
      roomCode: room.roomCode,
      roomPhase: 'waiting',
      hostSeat: room.hostSeat,
      viewerSeatIndex,
      suitMode: room.suitMode,
      roundNumber: room.roundNumber,
      phase: 'playing',
      seats: room.seats.map((seat) => ({
        seatIndex: seat.seatIndex,
        name: seat.occupied ? seat.name : 'Kursi Kosong',
        isBot: seat.isBot,
        temporaryBot: seat.temporaryBot,
        connected: seat.connected,
        cardCount: 0,
        passedThisTrick: false,
        cumulativeScore: seat.cumulativeScore,
        isEmpty: !seat.occupied,
        finishRank: null,
      })),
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

  private broadcastState(room: Room): void {
    this.syncTurnTimer(room);
    for (const seat of room.seats) {
      if (seat.occupied && seat.connected && seat.clientId !== null) {
        this.sendToClient(seat.clientId, {
          type: 'state',
          state: this.buildClientGameState(room, seat.seatIndex),
        });
      }
    }
  }

  private requireRoomContext(clientId: string): { room: Room; seatIndex: number } | null {
    const binding = this.clientToRoom.get(clientId);
    if (!binding) {
      this.sendError(clientId, 'Anda belum bergabung ke meja mana pun.');
      return null;
    }
    const room = this.rooms.get(binding.roomCode);
    if (!room) {
      this.clientToRoom.delete(clientId);
      this.sendError(clientId, 'Meja sudah tidak tersedia.');
      return null;
    }
    return { room, seatIndex: binding.seatIndex };
  }

  private requireHostContext(
    clientId: string,
    errorMessage: string,
  ): { room: Room; seatIndex: number } | null {
    const ctx = this.requireRoomContext(clientId);
    if (!ctx) {
      return null;
    }
    if (ctx.seatIndex !== ctx.room.hostSeat) {
      this.sendError(clientId, errorMessage);
      return null;
    }
    return ctx;
  }

  private isValidSeatIndex(seatIndex: number): boolean {
    return Number.isInteger(seatIndex) && seatIndex >= 0 && seatIndex < SEAT_COUNT;
  }

  private vacateSeat(seat: RoomSeat): void {
    this.clearSeatGraceTimer(seat);
    seat.occupied = false;
    seat.name = '';
    seat.isBot = false;
    seat.temporaryBot = false;
    seat.connected = false;
    seat.clientId = null;
    seat.playerToken = null;
    seat.cumulativeScore = 0;
    seat.look = {};
  }

  private clearSeatGraceTimer(seat: RoomSeat): void {
    if (seat.graceTimer !== null) {
      clearTimeout(seat.graceTimer);
      seat.graceTimer = null;
    }
  }

  private clearBotTurnTimer(room: Room): void {
    if (room.botTurnTimer !== null) {
      clearTimeout(room.botTurnTimer);
      room.botTurnTimer = null;
    }
    room.botTurnSeat = null;
  }

  private clearIdleTimer(room: Room): void {
    if (room.idleTimer !== null) {
      clearTimeout(room.idleTimer);
      room.idleTimer = null;
    }
  }

  private resetIdleTimer(room: Room): void {
    this.clearIdleTimer(room);
    room.idleTimer = setTimeout(() => {
      room.idleTimer = null;
      const existing = this.rooms.get(room.roomCode);
      if (existing) {
        this.closeRoom(existing, 'Meja ditutup karena tidak ada aktivitas.');
      }
    }, this.idleTtlMs);
  }

  private sendError(clientId: string, message: string): void {
    this.sendToClient(clientId, { type: 'error', message });
  }
}
