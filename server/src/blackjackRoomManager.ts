import { megaEmoteState, relayEmote } from './emotes';
import {
  applyBlackjackAction,
  BJ_MIN_BET,
  BJ_STARTING_STACK,
  BJ_TABLE_SEATS,
  blackjackBasicStrategy,
  blackjackNeedsReshuffle,
  createBlackjackShoe,
  dealerStep,
  getBlackjackOptions,
  startBlackjackRound,
  type BlackjackAction,
  type BlackjackClientMessage,
  type BlackjackRound,
  type BlackjackServerMessage,
  type BlackjackTablePhase,
  type BlackjackTableState,
  type BlackjackTimerKind,
  type Card,
  type PlayerLook,
} from '@capsa/shared';
import { generatePlayerToken, generateRoomCode, lookOf, normalizePlayerName } from './protocol';

/** How long a dropped player keeps their seat (phones lock, switch apps, change networks). */
const DEFAULT_GRACE_PERIOD_MS = 180_000;
const DEFAULT_BET_TIME_MS = 15_000;
const DEFAULT_TURN_TIME_MS = 20_000;
const DEFAULT_NEXT_ROUND_MS = 5_000;
const DEFAULT_BOT_DELAY_MS = 900;
const DEFAULT_DEALER_STEP_MS = 700;
const DEFAULT_IDLE_TTL_MS = 3_600_000;
const BOT_BETS = [10, 25, 50, 100] as const;
const BOT_NAMES = ['Bot Ani', 'Bot Bima', 'Bot Citra', 'Bot Dewa'];

export interface BlackjackRoomManagerOptions {
  sendToClient: (clientId: string, message: BlackjackServerMessage) => void;
  /** Lets Capsa and Blackjack rooms share one code namespace. */
  isCodeTakenElsewhere?: (code: string) => boolean;
  gracePeriodMs?: number;
  betTimeMs?: number;
  turnTimeMs?: number;
  nextRoundMs?: number;
  botDelayMs?: number;
  dealerStepMs?: number;
  idleTtlMs?: number;
  /** Deterministic shoes for tests. */
  shoeFactory?: () => Card[];
  rng?: () => number;
}

interface BjSeat {
  seatIndex: number;
  occupied: boolean;
  name: string;
  isBot: boolean;
  connected: boolean;
  clientId: string | null;
  playerToken: string | null;
  stack: number;
  rebuys: number;
  /** Leaves (or disconnected past grace) while in a round: vacate once the round settles. */
  leaving: boolean;
  graceTimer: ReturnType<typeof setTimeout> | null;
  /** Cosmetics this player shows to the table. */
  look: PlayerLook;
}

interface BjRoom {
  code: string;
  hostSeat: number;
  phase: BlackjackTablePhase;
  roundNumber: number;
  seats: BjSeat[];
  shoe: Card[];
  round: BlackjackRound | null;
  /** round.seats position → table seat index. */
  roundSeatMap: number[];
  pendingBets: Map<number, number>;
  timer: ReturnType<typeof setTimeout> | null;
  timerKind: BlackjackTimerKind | null;
  timerDeadline: number | null;
  timerLimit: number | null;
  stepTimer: ReturnType<typeof setTimeout> | null;
  idleTimer: ReturnType<typeof setTimeout> | null;
  /** Identifies the turn the running turn timer belongs to, so unrelated events don't reset it. */
  turnKey: string | null;
}

// The deal increments roundNumber. Bets already belong to that upcoming round.
function blackjackGame(room: BjRoom): number {
  return room.phase === 'betting' ? room.roundNumber + 1 : room.roundNumber;
}

function emptySeat(seatIndex: number): BjSeat {
  return {
    seatIndex,
    occupied: false,
    name: '',
    isBot: false,
    connected: false,
    clientId: null,
    playerToken: null,
    stack: 0,
    rebuys: 0,
    leaving: false,
    graceTimer: null,
    look: {},
  };
}

/**
 * Authoritative online Blackjack tables: up to BJ_TABLE_SEATS (3) seats (humans and bots) against a dealer bot.
 * Rounds loop betting → playing → dealer → settled → betting while anyone is seated.
 */
export class BlackjackRoomManager {
  private readonly send: (clientId: string, message: BlackjackServerMessage) => void;
  private readonly isCodeTakenElsewhere: (code: string) => boolean;
  private readonly gracePeriodMs: number;
  private readonly betTimeMs: number;
  private readonly turnTimeMs: number;
  private readonly nextRoundMs: number;
  private readonly botDelayMs: number;
  private readonly dealerStepMs: number;
  private readonly idleTtlMs: number;
  private readonly shoeFactory: () => Card[];
  private readonly rng: () => number;

  private readonly rooms = new Map<string, BjRoom>();
  private readonly clientToRoom = new Map<string, { code: string; seatIndex: number }>();

  constructor(options: BlackjackRoomManagerOptions) {
    this.send = options.sendToClient;
    this.isCodeTakenElsewhere = options.isCodeTakenElsewhere ?? (() => false);
    this.gracePeriodMs = options.gracePeriodMs ?? DEFAULT_GRACE_PERIOD_MS;
    this.betTimeMs = options.betTimeMs ?? DEFAULT_BET_TIME_MS;
    this.turnTimeMs = options.turnTimeMs ?? DEFAULT_TURN_TIME_MS;
    this.nextRoundMs = options.nextRoundMs ?? DEFAULT_NEXT_ROUND_MS;
    this.botDelayMs = options.botDelayMs ?? DEFAULT_BOT_DELAY_MS;
    this.dealerStepMs = options.dealerStepMs ?? DEFAULT_DEALER_STEP_MS;
    this.idleTtlMs = options.idleTtlMs ?? DEFAULT_IDLE_TTL_MS;
    this.rng = options.rng ?? Math.random;
    this.shoeFactory = options.shoeFactory ?? (() => createBlackjackShoe(this.rng));
  }

  hasRoom(code: string): boolean {
    return this.rooms.has(code);
  }

  getRoomCount(): number {
    return this.rooms.size;
  }

  dispose(): void {
    for (const room of [...this.rooms.values()]) this.closeRoom(room, 'Server dihentikan.', false);
    this.clientToRoom.clear();
  }

  handleMessage(clientId: string, msg: BlackjackClientMessage): void {
    switch (msg.type) {
      case 'bj_emote': {
        const ctx = this.requireSeat(clientId);
        if (!ctx || ctx.room.phase === 'waiting') return;
        relayEmote(clientId, ctx.room.seats, ctx.seat.seatIndex, blackjackGame(ctx.room), msg, this.send);
        return;
      }
      case 'bj_create':
        return this.handleCreate(clientId, msg.playerName, lookOf(msg));
      case 'bj_join':
        return this.handleJoin(clientId, msg.roomCode, msg.playerName, lookOf(msg));
      case 'bj_reconnect':
        return this.handleReconnect(clientId, msg.roomCode, msg.playerToken, lookOf(msg));
      case 'bj_add_bot':
        return this.handleAddBot(clientId, msg.seatIndex);
      case 'bj_remove_bot':
        return this.handleRemoveBot(clientId, msg.seatIndex);
      case 'bj_start':
        return this.handleStart(clientId);
      case 'bj_bet':
        return this.handleBet(clientId, msg.amount);
      case 'bj_action':
        return this.handleAction(clientId, msg.action);
      case 'bj_rebuy':
        return this.handleRebuy(clientId);
      case 'bj_leave':
        return this.handleLeave(clientId);
    }
  }

  handleDisconnect(clientId: string): void {
    const binding = this.clientToRoom.get(clientId);
    if (!binding) return;
    this.clientToRoom.delete(clientId);
    const room = this.rooms.get(binding.code);
    const seat = room?.seats[binding.seatIndex];
    if (!room || !seat || seat.clientId !== clientId) return;

    seat.connected = false;
    seat.clientId = null;
    this.clearGrace(seat);
    seat.graceTimer = setTimeout(() => {
      seat.graceTimer = null;
      this.removeHuman(room, seat);
    }, this.gracePeriodMs);

    // A disconnected player never blocks the table.
    this.afterChange(room);
  }

  // ---------------------------------------------------------------- handlers

  private handleCreate(clientId: string, rawName: string, look: PlayerLook): void {
    if (this.clientToRoom.has(clientId)) return this.error(clientId, 'Anda sudah berada di sebuah meja.');
    const name = normalizePlayerName(rawName);
    if (!name) return this.error(clientId, 'Nama pemain tidak boleh kosong.');

    const code = generateRoomCode({ has: (c: string) => this.rooms.has(c) || this.isCodeTakenElsewhere(c) });
    const seats = Array.from({ length: BJ_TABLE_SEATS }, (_, i) => emptySeat(i));
    const room: BjRoom = {
      code,
      hostSeat: 0,
      phase: 'waiting',
      roundNumber: 0,
      seats,
      shoe: this.shoeFactory(),
      round: null,
      roundSeatMap: [],
      pendingBets: new Map(),
      timer: null,
      timerKind: null,
      timerDeadline: null,
      timerLimit: null,
      stepTimer: null,
      idleTimer: null,
      turnKey: null,
    };
    this.rooms.set(code, room);
    const token = this.seatHuman(room, seats[0]!, clientId, name, look);
    this.send(clientId, { type: 'bj_joined', roomCode: code, seatIndex: 0, playerToken: token, isHost: true });
    this.touch(room);
    this.broadcast(room);
  }

  private handleJoin(clientId: string, rawCode: string, rawName: string, look: PlayerLook): void {
    if (this.clientToRoom.has(clientId)) return this.error(clientId, 'Anda sudah berada di sebuah meja.');
    const name = normalizePlayerName(rawName);
    if (!name) return this.error(clientId, 'Nama pemain tidak boleh kosong.');
    const room = this.rooms.get(rawCode.trim().toUpperCase());
    if (!room) return this.error(clientId, 'Meja Blackjack tidak ditemukan.');
    const seat = room.seats.find((s) => !s.occupied);
    if (!seat) return this.error(clientId, 'Meja sudah penuh.');

    const token = this.seatHuman(room, seat, clientId, name, look);
    this.send(clientId, {
      type: 'bj_joined',
      roomCode: room.code,
      seatIndex: seat.seatIndex,
      playerToken: token,
      isHost: room.hostSeat === seat.seatIndex,
    });
    this.touch(room);
    this.broadcast(room);
  }

  private handleReconnect(clientId: string, rawCode: string, token: string, look: PlayerLook): void {
    const room = this.rooms.get(rawCode.trim().toUpperCase());
    const seat = room?.seats.find((s) => s.occupied && !s.isBot && s.playerToken === token);
    if (!room || !seat) return this.error(clientId, 'Sesi meja sudah berakhir.');
    if (seat.clientId) this.clientToRoom.delete(seat.clientId);
    this.clearGrace(seat);
    seat.clientId = clientId;
    seat.connected = true;
    seat.leaving = false;
    seat.look = look;
    this.clientToRoom.set(clientId, { code: room.code, seatIndex: seat.seatIndex });
    this.send(clientId, {
      type: 'bj_joined',
      roomCode: room.code,
      seatIndex: seat.seatIndex,
      playerToken: token,
      isHost: room.hostSeat === seat.seatIndex,
    });
    this.touch(room);
    this.broadcast(room);
  }

  private handleAddBot(clientId: string, seatIndex?: number): void {
    const ctx = this.requireHost(clientId);
    if (!ctx) return;
    const { room } = ctx;
    if (room.phase !== 'waiting' && room.phase !== 'betting') {
      return this.error(clientId, 'Bot hanya bisa ditambah di antara ronde.');
    }
    const seat =
      seatIndex !== undefined ? room.seats[seatIndex] : room.seats.find((s) => !s.occupied);
    if (!seat || seat.occupied) return this.error(clientId, 'Kursi tidak tersedia.');
    const used = new Set(room.seats.filter((s) => s.occupied).map((s) => s.name));
    seat.occupied = true;
    seat.isBot = true;
    seat.connected = true;
    seat.name = BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${seat.seatIndex + 1}`;
    seat.look = {};
    seat.stack = BJ_STARTING_STACK;
    seat.rebuys = 0;
    if (room.phase === 'betting') this.placeBotBet(room, seat);
    this.touch(room);
    this.afterChange(room);
  }

  private handleRemoveBot(clientId: string, seatIndex: number): void {
    const ctx = this.requireHost(clientId);
    if (!ctx) return;
    const { room } = ctx;
    const seat = room.seats[seatIndex];
    if (!seat || !seat.occupied || !seat.isBot) return this.error(clientId, 'Kursi itu bukan bot.');
    if (this.isInRound(room, seat.seatIndex)) {
      seat.leaving = true;
    } else {
      room.pendingBets.delete(seat.seatIndex);
      this.vacate(seat);
    }
    this.afterChange(room);
  }

  private handleStart(clientId: string): void {
    const ctx = this.requireHost(clientId);
    if (!ctx) return;
    if (ctx.room.phase !== 'waiting') return;
    this.enterBetting(ctx.room);
  }

  private handleBet(clientId: string, rawAmount: number): void {
    const ctx = this.requireSeat(clientId);
    if (!ctx) return;
    const { room, seat } = ctx;
    if (room.phase !== 'betting') return this.error(clientId, 'Taruhan hanya bisa dipasang di awal ronde.');
    const amount = Math.floor(rawAmount);
    // No table maximum: a player may bet everything in front of them.
    if (!Number.isFinite(amount) || amount < BJ_MIN_BET || amount > seat.stack) {
      return this.error(clientId, `Taruhan harus ${BJ_MIN_BET}–${seat.stack} chip.`);
    }
    room.pendingBets.set(seat.seatIndex, amount);
    this.touch(room);
    if (this.allBetsIn(room)) {
      this.deal(room);
      return;
    }
    this.broadcast(room);
  }

  private handleAction(clientId: string, action: BlackjackAction): void {
    const ctx = this.requireSeat(clientId);
    if (!ctx) return;
    const { room, seat } = ctx;
    this.touch(room);
    this.applyAction(room, seat, action, clientId);
  }

  private handleRebuy(clientId: string): void {
    const ctx = this.requireSeat(clientId);
    if (!ctx) return;
    const { room, seat } = ctx;
    if (this.isInRound(room, seat.seatIndex)) return this.error(clientId, 'Tunggu ronde selesai dulu.');
    if (seat.stack >= BJ_MIN_BET) return this.error(clientId, 'Modal masih cukup untuk bertaruh.');
    seat.stack = BJ_STARTING_STACK;
    seat.rebuys++;
    this.touch(room);
    this.broadcast(room);
  }

  private handleLeave(clientId: string): void {
    const binding = this.clientToRoom.get(clientId);
    if (!binding) return;
    this.clientToRoom.delete(clientId);
    const room = this.rooms.get(binding.code);
    const seat = room?.seats[binding.seatIndex];
    if (!room || !seat) return;
    seat.clientId = null;
    seat.connected = false;
    this.removeHuman(room, seat);
  }

  // ---------------------------------------------------------------- game flow

  private enterBetting(room: BjRoom): void {
    this.clearTimer(room);
    this.clearStep(room);
    room.phase = 'betting';
    room.round = null;
    room.roundSeatMap = [];
    room.pendingBets.clear();
    for (const seat of room.seats) {
      if (seat.occupied && seat.isBot) this.placeBotBet(room, seat);
    }
    this.startTimer(room, 'bet', this.betTimeMs, () => this.onBetTimeout(room));
    if (this.allBetsIn(room) && this.humanBettors(room).length > 0) {
      this.deal(room);
      return;
    }
    this.broadcast(room);
  }

  private placeBotBet(room: BjRoom, seat: BjSeat): void {
    if (seat.stack < BJ_MIN_BET) {
      seat.stack = BJ_STARTING_STACK;
      seat.rebuys++;
    }
    const options = BOT_BETS.filter((b) => b <= seat.stack);
    const pick = options[Math.floor(this.rng() * options.length)] ?? BJ_MIN_BET;
    room.pendingBets.set(seat.seatIndex, pick);
  }

  /** Humans who are expected to bet: connected, seated, not leaving, able to bet. */
  private humanBettors(room: BjRoom): BjSeat[] {
    return room.seats.filter(
      (s) => s.occupied && !s.isBot && s.connected && !s.leaving && s.stack >= BJ_MIN_BET,
    );
  }

  private allBetsIn(room: BjRoom): boolean {
    return this.humanBettors(room).every((s) => room.pendingBets.has(s.seatIndex));
  }

  private onBetTimeout(room: BjRoom): void {
    if (room.phase !== 'betting') return;
    const anyHumanBet = [...room.pendingBets.keys()].some((i) => !room.seats[i]?.isBot);
    if (anyHumanBet) {
      this.deal(room);
      return;
    }
    // Nobody at the table bet: wait for players instead of dealing to bots alone.
    this.enterBetting(room);
  }

  private deal(room: BjRoom): void {
    this.clearTimer(room);
    const bets = room.seats
      .filter((s) => s.occupied && room.pendingBets.has(s.seatIndex))
      .map((s) => {
        const amount = Math.min(room.pendingBets.get(s.seatIndex)!, s.stack);
        s.stack -= amount;
        return { seatIndex: s.seatIndex, name: s.name, bet: amount };
      })
      .filter((b) => b.bet >= BJ_MIN_BET);
    room.pendingBets.clear();
    if (bets.length === 0) {
      this.enterBetting(room);
      return;
    }
    if (blackjackNeedsReshuffle(room.shoe)) room.shoe = this.shoeFactory();
    room.roundNumber++;
    room.round = startBlackjackRound(room.shoe, bets);
    room.shoe = room.round.shoe;
    room.roundSeatMap = bets.map((b) => b.seatIndex);
    // afterChange refines this to 'dealer' / 'settled' when the deal already decided the round.
    room.phase = 'playing';
    room.turnKey = null;
    this.afterChange(room);
  }

  private applyAction(room: BjRoom, seat: BjSeat, action: BlackjackAction, clientId?: string): void {
    const round = room.round;
    if (!round || room.phase !== 'playing') {
      if (clientId) this.error(clientId, 'Bukan saat untuk beraksi.');
      return;
    }
    const pos = room.roundSeatMap.indexOf(seat.seatIndex);
    if (pos === -1 || round.turn !== pos) {
      if (clientId) this.error(clientId, 'Bukan giliran Anda.');
      return;
    }
    const roundSeat = round.seats[pos]!;
    const hand = roundSeat.hands[roundSeat.activeHand]!;
    if ((action === 'double' || action === 'split') && seat.stack < hand.bet) {
      if (clientId) this.error(clientId, 'Modal tidak cukup.');
      return;
    }
    const result = applyBlackjackAction(round, pos, action);
    if (!result.ok) {
      if (clientId) this.error(clientId, result.error);
      return;
    }
    seat.stack -= result.extraBet;
    room.round = result.round;
    room.shoe = result.round.shoe;
    this.afterChange(room);
  }

  /** Sync the room phase with the round and schedule whoever acts next. */
  private afterChange(room: BjRoom): void {
    const round = room.round;
    if (room.phase === 'betting' && this.allBetsIn(room) && room.pendingBets.size > 0 && this.humanBettors(room).length > 0) {
      this.deal(room);
      return;
    }
    if (!round || room.phase === 'waiting' || room.phase === 'betting') {
      this.broadcast(room);
      return;
    }

    if (round.phase === 'player_turns') {
      room.phase = 'playing';
      const tableSeat = room.seats[room.roundSeatMap[round.turn!]!]!;
      const automatic = tableSeat.isBot || !tableSeat.connected || tableSeat.leaving || !tableSeat.occupied;
      const key = `${round.turn}:${round.seats[round.turn!]!.activeHand}:${round.seats[round.turn!]!.hands.map((h) => h.cards.length).join(',')}`;
      if (automatic) {
        this.clearTimer(room);
        this.scheduleStep(room, tableSeat.isBot ? this.botDelayMs : 300, () => this.autoPlay(room, key));
      } else if (!(room.timerKind === 'turn' && room.turnKey === key)) {
        this.clearStep(room);
        room.turnKey = key;
        this.startTimer(room, 'turn', this.turnTimeMs, () => {
          const current = room.round;
          if (!current || room.phase !== 'playing') return;
          const pos = room.roundSeatMap.indexOf(tableSeat.seatIndex);
          if (current.turn === pos) this.applyAction(room, tableSeat, 'stand');
        });
      }
    } else if (round.phase === 'dealer_turn') {
      room.phase = 'dealer';
      this.clearTimer(room);
      this.scheduleStep(room, this.dealerStepMs, () => {
        if (!room.round || room.round.phase !== 'dealer_turn') return;
        room.round = dealerStep(room.round);
        room.shoe = room.round.shoe;
        this.afterChange(room);
      });
    } else if (room.phase !== 'settled') {
      this.settle(room);
      return;
    }
    this.broadcast(room);
  }

  private autoPlay(room: BjRoom, expectedKey: string): void {
    const round = room.round;
    if (!round || room.phase !== 'playing' || round.turn === null) return;
    const pos = round.turn;
    const roundSeat = round.seats[pos]!;
    const key = `${pos}:${roundSeat.activeHand}:${roundSeat.hands.map((h) => h.cards.length).join(',')}`;
    if (key !== expectedKey) return;
    const tableSeat = room.seats[room.roundSeatMap[pos]!]!;
    let action: BlackjackAction = 'stand';
    if (tableSeat.isBot && tableSeat.occupied && !tableSeat.leaving) {
      const hand = roundSeat.hands[roundSeat.activeHand]!;
      const options = getBlackjackOptions(round, pos);
      const affordable = tableSeat.stack >= hand.bet;
      action = blackjackBasicStrategy(hand.cards, round.dealer[0]!, {
        canDouble: options.double && affordable,
        canSplit: options.split && affordable,
      });
      if (!options[action]) action = options.hit ? 'hit' : 'stand';
    }
    this.applyAction(room, tableSeat, action);
  }

  private settle(room: BjRoom): void {
    const round = room.round;
    if (!round) return;
    round.seats.forEach((roundSeat, pos) => {
      const seat = room.seats[room.roundSeatMap[pos]!];
      if (!seat) return;
      const payout = roundSeat.hands.reduce((sum, hand) => sum + hand.payout, 0);
      seat.stack += payout;
    });
    room.phase = 'settled';
    this.clearStep(room);
    this.startTimer(room, 'next', this.nextRoundMs, () => this.afterSettledPause(room));
    this.broadcast(room);
  }

  private afterSettledPause(room: BjRoom): void {
    for (const seat of room.seats) {
      if (seat.occupied && seat.leaving) this.vacate(seat);
    }
    if (!this.hasHumans(room)) {
      this.closeRoom(room, 'Meja ditutup karena tidak ada pemain.');
      return;
    }
    this.migrateHostIfNeeded(room);
    this.enterBetting(room);
  }

  // ---------------------------------------------------------------- seats

  private seatHuman(
    room: BjRoom,
    seat: BjSeat,
    clientId: string,
    name: string,
    look: PlayerLook,
  ): string {
    const token = generatePlayerToken();
    seat.occupied = true;
    seat.isBot = false;
    seat.connected = true;
    seat.clientId = clientId;
    seat.playerToken = token;
    seat.name = name;
    seat.stack = BJ_STARTING_STACK;
    seat.rebuys = 0;
    seat.leaving = false;
    seat.look = look;
    this.clientToRoom.set(clientId, { code: room.code, seatIndex: seat.seatIndex });
    return token;
  }

  private removeHuman(room: BjRoom, seat: BjSeat): void {
    if (this.rooms.get(room.code) !== room) return;
    this.clearGrace(seat);
    room.pendingBets.delete(seat.seatIndex);
    if (this.isInRound(room, seat.seatIndex)) {
      seat.leaving = true;
    } else {
      this.vacate(seat);
    }
    if (!this.hasHumans(room)) {
      this.closeRoom(room, 'Meja ditutup karena semua pemain keluar.');
      return;
    }
    this.migrateHostIfNeeded(room);
    this.afterChange(room);
  }

  private vacate(seat: BjSeat): void {
    this.clearGrace(seat);
    if (seat.clientId) this.clientToRoom.delete(seat.clientId);
    Object.assign(seat, emptySeat(seat.seatIndex));
  }

  private hasHumans(room: BjRoom): boolean {
    return room.seats.some((s) => s.occupied && !s.isBot && !s.leaving);
  }

  private migrateHostIfNeeded(room: BjRoom): void {
    const host = room.seats[room.hostSeat];
    if (host && host.occupied && !host.isBot && !host.leaving) return;
    const next =
      room.seats.find((s) => s.occupied && !s.isBot && !s.leaving && s.connected) ??
      room.seats.find((s) => s.occupied && !s.isBot && !s.leaving);
    if (next) room.hostSeat = next.seatIndex;
  }

  private isInRound(room: BjRoom, seatIndex: number): boolean {
    return room.round !== null && room.phase !== 'settled' && room.roundSeatMap.includes(seatIndex);
  }

  // ---------------------------------------------------------------- timers

  private startTimer(room: BjRoom, kind: BlackjackTimerKind, ms: number, onFire: () => void): void {
    this.clearTimer(room);
    room.timerKind = kind;
    room.timerLimit = ms;
    room.timerDeadline = Date.now() + ms;
    room.timer = setTimeout(() => {
      room.timer = null;
      room.timerKind = null;
      room.timerDeadline = null;
      room.timerLimit = null;
      if (this.rooms.get(room.code) === room) onFire();
    }, ms);
  }

  private clearTimer(room: BjRoom): void {
    if (room.timer) clearTimeout(room.timer);
    room.timer = null;
    room.timerKind = null;
    room.timerDeadline = null;
    room.timerLimit = null;
  }

  private scheduleStep(room: BjRoom, ms: number, fn: () => void): void {
    this.clearStep(room);
    room.stepTimer = setTimeout(() => {
      room.stepTimer = null;
      if (this.rooms.get(room.code) === room) fn();
    }, ms);
  }

  private clearStep(room: BjRoom): void {
    if (room.stepTimer) clearTimeout(room.stepTimer);
    room.stepTimer = null;
  }

  private clearGrace(seat: BjSeat): void {
    if (seat.graceTimer) clearTimeout(seat.graceTimer);
    seat.graceTimer = null;
  }

  private touch(room: BjRoom): void {
    if (room.idleTimer) clearTimeout(room.idleTimer);
    room.idleTimer = setTimeout(() => {
      room.idleTimer = null;
      if (this.rooms.get(room.code) === room) this.closeRoom(room, 'Meja ditutup karena tidak ada aktivitas.');
    }, this.idleTtlMs);
  }

  private closeRoom(room: BjRoom, reason: string, notify = true): void {
    this.clearTimer(room);
    this.clearStep(room);
    if (room.idleTimer) clearTimeout(room.idleTimer);
    room.idleTimer = null;
    for (const seat of room.seats) {
      this.clearGrace(seat);
      if (seat.clientId) {
        this.clientToRoom.delete(seat.clientId);
        if (notify) this.send(seat.clientId, { type: 'bj_room_closed', reason });
      }
    }
    this.rooms.delete(room.code);
  }

  // ---------------------------------------------------------------- views

  private buildState(room: BjRoom, viewerSeatIndex: number): BlackjackTableState {
    const round = room.round;
    const showRound = round !== null && room.phase !== 'waiting' && room.phase !== 'betting';
    const dealer: BlackjackTableState['dealer'] = showRound
      ? round!.dealer.map((card, i) => (i === 1 && !round!.holeRevealed ? null : card))
      : [];
    return {
      roomCode: room.code,
      hostSeat: room.hostSeat,
      viewerSeatIndex,
      phase: room.phase,
      megaEmote: megaEmoteState(room.seats[viewerSeatIndex]!, blackjackGame(room)),
      roundNumber: room.roundNumber,
      seats: room.seats.map((seat) => {
        const pos = showRound ? room.roundSeatMap.indexOf(seat.seatIndex) : -1;
        const roundSeat = pos >= 0 ? round!.seats[pos] : undefined;
        return {
          seatIndex: seat.seatIndex,
          isEmpty: !seat.occupied,
          name: seat.occupied ? seat.name : 'Kursi kosong',
          isBot: seat.isBot,
          connected: seat.connected,
          stack: seat.stack,
          rebuys: seat.rebuys,
          pendingBet: room.pendingBets.get(seat.seatIndex) ?? null,
          inRound: Boolean(roundSeat),
          hands: roundSeat ? roundSeat.hands.map((h) => ({ ...h, cards: [...h.cards] })) : [],
          activeHand: roundSeat?.activeHand ?? 0,
          ...(seat.occupied ? seat.look : {}),
        };
      }),
      dealer,
      dealerBlackjack: showRound && round!.holeRevealed ? round!.dealerBlackjack : false,
      turnSeat:
        showRound && round!.phase === 'player_turns' && round!.turn !== null
          ? (room.roundSeatMap[round!.turn] ?? null)
          : null,
      timerKind: room.timerKind,
      timerRemainingMs: room.timerDeadline !== null ? Math.max(0, room.timerDeadline - Date.now()) : null,
      timerLimitMs: room.timerLimit,
      minBet: BJ_MIN_BET,
      startingStack: BJ_STARTING_STACK,
    };
  }

  private broadcast(room: BjRoom): void {
    for (const seat of room.seats) {
      if (seat.occupied && seat.connected && seat.clientId) {
        this.send(seat.clientId, { type: 'bj_state', state: this.buildState(room, seat.seatIndex) });
      }
    }
  }

  // ---------------------------------------------------------------- guards

  private requireSeat(clientId: string): { room: BjRoom; seat: BjSeat } | null {
    const binding = this.clientToRoom.get(clientId);
    const room = binding ? this.rooms.get(binding.code) : undefined;
    const seat = room && binding ? room.seats[binding.seatIndex] : undefined;
    if (!room || !seat || !seat.occupied) {
      this.error(clientId, 'Anda belum duduk di meja Blackjack.');
      return null;
    }
    return { room, seat };
  }

  private requireHost(clientId: string): { room: BjRoom; seat: BjSeat } | null {
    const ctx = this.requireSeat(clientId);
    if (!ctx) return null;
    if (ctx.room.hostSeat !== ctx.seat.seatIndex) {
      this.error(clientId, 'Hanya host yang bisa melakukan ini.');
      return null;
    }
    return ctx;
  }

  private error(clientId: string, message: string): void {
    this.send(clientId, { type: 'bj_error', message });
  }
}
