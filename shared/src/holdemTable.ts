import type { EmoteEvent, EmoteRequest, MegaEmoteState } from './emotes';
import {
  applyHoldemAction,
  getHoldemLegalActions,
  holdemPotTotal,
  startHoldemHand,
  type HoldemAction,
  type HoldemHand,
  type HoldemLegalActions,
  type HoldemStreet,
} from './holdem';
import { chooseHoldemBotAction } from './holdemBot';
import type { CardBackId, FaceSetId, FrameId, PlayerLook } from './cosmetics';
import type { Card } from './types';

/**
 * A Texas Hold'em table: seats, dealer button, the hand loop, bots and turn timers.
 * Used by the server for online rooms and by the browser for solo play, so both play identically.
 */

export const HOLDEM_MAX_SEATS = 6;
export const HOLDEM_STARTING_STACK = 1_000;
export const HOLDEM_SMALL_BLIND = 10;
export const HOLDEM_BIG_BLIND = 20;

export type HoldemTablePhase = 'waiting' | 'playing' | 'between';

export interface HoldemSeatView {
  seatIndex: number;
  isEmpty: boolean;
  name: string;
  isBot: boolean;
  connected: boolean;
  stack: number;
  rebuys: number;
  /** Busted (stack 0) or joined mid-hand: not dealt in. */
  sittingOut: boolean;
  inHand: boolean;
  folded: boolean;
  allIn: boolean;
  streetBet: number;
  lastAction: string | null;
  /** Hole cards: real cards for the viewer / at showdown, `null` for face-down, empty when none. */
  hole: (Card | null)[];
  /** Best hand label, shown at showdown. */
  handLabel: string | null;
  /** Chips won in the last finished hand. */
  won: number;
  /** J-Q-K artwork the player at this seat has equipped (absent = plain). */
  faceSet?: FaceSetId;
  /** Card back design shown on this player's face-down cards (absent = theme default). */
  cardBack?: CardBackId;
  /** Frame around this player's avatar (absent = none). */
  frame?: FrameId;
}

export interface HoldemTableState {
  megaEmote?: MegaEmoteState;
  mode: 'solo' | 'online';
  roomCode: string | null;
  hostSeat: number;
  viewerSeatIndex: number;
  phase: HoldemTablePhase;
  /** False until the host presses start (online waiting room). */
  started: boolean;
  handNumber: number;
  seats: HoldemSeatView[];
  community: Card[];
  street: HoldemStreet | null;
  pot: number;
  currentBet: number;
  button: number | null;
  smallBlind: number;
  bigBlind: number;
  turnSeat: number | null;
  /** Legal actions for the viewer when it is their turn. */
  legal: HoldemLegalActions | null;
  timerRemainingMs: number | null;
  timerLimitMs: number | null;
  startingStack: number;
  /** Message for the waiting/between phases (e.g. "Menunggu pemain"). */
  notice: string | null;
}

interface TableSeat {
  seatIndex: number;
  occupied: boolean;
  name: string;
  isBot: boolean;
  connected: boolean;
  stack: number;
  rebuys: number;
  leaving: boolean;
  won: number;
  look: PlayerLook;
}

export interface HoldemTableOptions {
  seats?: number;
  smallBlind?: number;
  bigBlind?: number;
  startingStack?: number;
  botDelayMs?: number;
  /** 0 disables the human turn timer. */
  turnTimeMs?: number;
  betweenHandsMs?: number;
  showdownPauseMs?: number;
  rng?: () => number;
  onChange: () => void;
}

const BOT_NAMES = ['Bot Ani', 'Bot Bima', 'Bot Citra', 'Bot Dewa', 'Bot Eka', 'Bot Fajar'];

function emptySeat(seatIndex: number): TableSeat {
  return { seatIndex, occupied: false, name: '', isBot: false, connected: false, stack: 0, rebuys: 0, leaving: false, won: 0, look: {} };
}

export class HoldemTableRunner {
  readonly seatCount: number;
  readonly smallBlind: number;
  readonly bigBlind: number;
  readonly startingStack: number;
  private readonly botDelayMs: number;
  private readonly turnTimeMs: number;
  private readonly betweenHandsMs: number;
  private readonly showdownPauseMs: number;
  private readonly rng: () => number;
  private readonly onChange: () => void;

  private seats: TableSeat[];
  private hand: HoldemHand | null = null;
  private phase: HoldemTablePhase = 'waiting';
  private handNumber = 0;
  private button: number | null = null;
  private started = false;
  private notice: string | null = null;

  private stepTimer: ReturnType<typeof setTimeout> | null = null;
  private turnTimer: ReturnType<typeof setTimeout> | null = null;
  private turnDeadline: number | null = null;
  private turnKey: string | null = null;
  private disposed = false;

  constructor(options: HoldemTableOptions) {
    this.seatCount = options.seats ?? HOLDEM_MAX_SEATS;
    this.smallBlind = options.smallBlind ?? HOLDEM_SMALL_BLIND;
    this.bigBlind = options.bigBlind ?? HOLDEM_BIG_BLIND;
    this.startingStack = options.startingStack ?? HOLDEM_STARTING_STACK;
    this.botDelayMs = options.botDelayMs ?? 900;
    this.turnTimeMs = options.turnTimeMs ?? 25_000;
    this.betweenHandsMs = options.betweenHandsMs ?? 2_500;
    this.showdownPauseMs = options.showdownPauseMs ?? 5_000;
    this.rng = options.rng ?? Math.random;
    this.onChange = options.onChange;
    this.seats = Array.from({ length: this.seatCount }, (_, i) => emptySeat(i));
  }

  // ------------------------------------------------------------ seats

  isSeatFree(seatIndex: number): boolean {
    return this.seats[seatIndex]?.occupied === false;
  }

  firstFreeSeat(): number | null {
    return this.seats.find((s) => !s.occupied)?.seatIndex ?? null;
  }

  occupiedHumans(): number {
    return this.seats.filter((s) => s.occupied && !s.isBot && !s.leaving).length;
  }

  seatPlayer(
    seatIndex: number,
    player: { name: string; isBot: boolean; stack?: number; look?: PlayerLook },
  ): boolean {
    const seat = this.seats[seatIndex];
    if (!seat || seat.occupied) return false;
    Object.assign(seat, emptySeat(seatIndex), {
      occupied: true,
      name: player.name,
      isBot: player.isBot,
      connected: true,
      stack: player.stack ?? this.startingStack,
      look: player.isBot ? {} : { ...player.look },
    });
    this.maybeStartHand();
    this.onChange();
    return true;
  }

  addBot(seatIndex?: number): boolean {
    const target = seatIndex ?? this.firstFreeSeat();
    if (target === null) return false;
    const used = new Set(this.seats.filter((s) => s.occupied).map((s) => s.name));
    const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${target + 1}`;
    return this.seatPlayer(target, { name, isBot: true });
  }

  /** Remove a player; if they are in the current hand they fold and leave after it. Returns their stack. */
  removePlayer(seatIndex: number): number {
    const seat = this.seats[seatIndex];
    if (!seat || !seat.occupied) return 0;
    if (this.inHand(seatIndex)) {
      seat.leaving = true;
      seat.connected = false;
      this.scheduleNext();
      this.onChange();
      return 0;
    }
    // A player who already folded this hand keeps whatever is left in front of them.
    const stack = this.stackOf(seatIndex);
    Object.assign(seat, emptySeat(seatIndex));
    this.onChange();
    return stack;
  }

  /** Update the cosmetics shown for a seated human (e.g. after they reconnect with new ones). */
  setLook(seatIndex: number, look: PlayerLook): void {
    const seat = this.seats[seatIndex];
    if (!seat || !seat.occupied || seat.isBot) return;
    seat.look = { ...look };
    this.onChange();
  }

  setConnected(seatIndex: number, connected: boolean): void {
    const seat = this.seats[seatIndex];
    if (!seat || !seat.occupied) return;
    seat.connected = connected;
    if (connected) seat.leaving = false;
    this.scheduleNext();
    this.onChange();
  }

  stackOf(seatIndex: number): number {
    const seat = this.seats[seatIndex];
    if (!seat) return 0;
    const inHand = this.hand?.players.find((p) => p.seatIndex === seatIndex);
    return inHand && !this.hand?.done ? inHand.stack : seat.stack;
  }

  rebuy(seatIndex: number): string | null {
    const seat = this.seats[seatIndex];
    if (!seat || !seat.occupied) return 'Kursi tidak ditemukan.';
    if (this.inHand(seatIndex)) return 'Tunggu tangan ini selesai.';
    if (seat.stack >= this.bigBlind) return 'Chip masih cukup untuk bermain.';
    seat.stack += this.startingStack;
    seat.rebuys++;
    this.maybeStartHand();
    this.onChange();
    return null;
  }

  // ------------------------------------------------------------ flow

  start(): void {
    this.started = true;
    this.maybeStartHand();
    this.onChange();
  }

  getHandNumber(): number {
    return this.handNumber;
  }

  isStarted(): boolean {
    return this.started;
  }

  act(seatIndex: number, action: HoldemAction): string | null {
    const hand = this.hand;
    if (!hand || hand.done || this.phase !== 'playing') return 'Tidak ada tangan yang sedang berjalan.';
    const pos = hand.players.findIndex((p) => p.seatIndex === seatIndex);
    if (pos === -1 || hand.toAct !== pos) return 'Bukan giliran Anda.';
    const result = applyHoldemAction(hand, pos, action);
    if (!result.ok) return result.error;
    this.hand = result.hand;
    this.afterAction();
    return null;
  }

  dispose(): void {
    this.disposed = true;
    this.clearStep();
    this.clearTurn();
  }

  private inHand(seatIndex: number): boolean {
    return (
      this.hand !== null &&
      !this.hand.done &&
      this.hand.players.some((p) => p.seatIndex === seatIndex && !p.folded)
    );
  }

  private eligible(): TableSeat[] {
    return this.seats.filter((s) => s.occupied && !s.leaving && s.stack > 0);
  }

  private maybeStartHand(): void {
    if (!this.started || this.disposed) return;
    if (this.phase === 'playing' && this.hand && !this.hand.done) return;
    if (this.stepTimer) return; // a "next hand" pause is pending
    const players = this.eligible();
    if (players.length < 2) {
      this.phase = 'waiting';
      this.hand = null;
      this.notice = 'Menunggu pemain lain (butuh minimal 2 pemain dengan chip)';
      return;
    }
    this.notice = null;
    // Move the button to the next eligible seat.
    const order = players.map((s) => s.seatIndex);
    const prev = this.button ?? -1;
    this.button = order.find((i) => i > prev) ?? order[0]!;
    for (const seat of this.seats) seat.won = 0;
    this.hand = startHoldemHand({
      seats: players.map((s) => ({ seatIndex: s.seatIndex, name: s.name, stack: s.stack })),
      button: this.button,
      smallBlind: this.smallBlind,
      bigBlind: this.bigBlind,
      rng: this.rng,
    });
    this.handNumber++;
    this.phase = 'playing';
    this.turnKey = null;
    this.afterAction();
  }

  private afterAction(): void {
    const hand = this.hand;
    if (!hand) return;
    if (hand.done) {
      this.finishHand(hand);
      return;
    }
    this.scheduleNext();
    this.onChange();
  }

  /** Arrange whoever acts next: bot / absent player after a short delay, a human with a timer. */
  private scheduleNext(): void {
    const hand = this.hand;
    if (!hand || hand.done || hand.toAct === null || this.phase !== 'playing') return;
    const pos = hand.toAct;
    const player = hand.players[pos]!;
    const seat = this.seats[player.seatIndex]!;
    const key = `${this.handNumber}:${hand.street}:${pos}:${hand.currentBet}:${player.streetBet}`;
    const automatic = seat.isBot || !seat.connected || seat.leaving || !seat.occupied;

    if (automatic) {
      this.clearTurn();
      this.clearStep();
      this.stepTimer = setTimeout(() => {
        this.stepTimer = null;
        this.autoAct(key);
      }, seat.isBot && !seat.leaving ? this.botDelayMs : 300);
      return;
    }
    if (this.turnKey === key && this.turnTimer) return;
    this.clearStep();
    this.clearTurn();
    this.turnKey = key;
    if (this.turnTimeMs > 0) {
      this.turnDeadline = Date.now() + this.turnTimeMs;
      this.turnTimer = setTimeout(() => {
        this.turnTimer = null;
        this.turnDeadline = null;
        this.autoAct(key, true);
      }, this.turnTimeMs);
    }
  }

  private autoAct(expectedKey: string, timedOut = false): void {
    const hand = this.hand;
    if (this.disposed || !hand || hand.done || hand.toAct === null) return;
    const pos = hand.toAct;
    const player = hand.players[pos]!;
    const key = `${this.handNumber}:${hand.street}:${pos}:${hand.currentBet}:${player.streetBet}`;
    if (key !== expectedKey) return;
    const seat = this.seats[player.seatIndex]!;
    let action: HoldemAction;
    if (seat.isBot && !seat.leaving && !timedOut) {
      action = chooseHoldemBotAction(hand, pos, this.rng);
    } else {
      const legal = getHoldemLegalActions(hand, pos);
      action = legal.check ? { type: 'check' } : { type: 'fold' };
    }
    let result = applyHoldemAction(hand, pos, action);
    if (!result.ok) result = applyHoldemAction(hand, pos, { type: 'fold' });
    if (!result.ok) return;
    this.hand = result.hand;
    this.afterAction();
  }

  private finishHand(hand: HoldemHand): void {
    this.clearTurn();
    for (const p of hand.players) {
      const seat = this.seats[p.seatIndex];
      if (!seat || !seat.occupied) continue;
      seat.stack = p.stack;
      seat.won = hand.results.find((r) => r.seatIndex === p.seatIndex)?.won ?? 0;
    }
    this.phase = 'between';
    this.onChange();
    this.clearStep();
    this.stepTimer = setTimeout(
      () => {
        this.stepTimer = null;
        for (const seat of this.seats) {
          if (seat.occupied && seat.leaving) Object.assign(seat, emptySeat(seat.seatIndex));
          // Bots that went broke buy back in so the table keeps going.
          if (seat.occupied && seat.isBot && seat.stack < this.bigBlind) {
            seat.stack += this.startingStack;
            seat.rebuys++;
          }
        }
        this.maybeStartHand();
        this.onChange();
      },
      hand.showdown ? this.showdownPauseMs : this.betweenHandsMs,
    );
  }

  private clearStep(): void {
    if (this.stepTimer) clearTimeout(this.stepTimer);
    this.stepTimer = null;
  }

  private clearTurn(): void {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    this.turnTimer = null;
    this.turnDeadline = null;
    this.turnKey = null;
  }

  // ------------------------------------------------------------ view

  view(viewerSeatIndex: number, extra: { mode: 'solo' | 'online'; roomCode: string | null; hostSeat: number }): HoldemTableState {
    const hand = this.hand;
    const showCards = hand !== null && hand.done && hand.showdown;
    const turnSeat = hand && !hand.done && hand.toAct !== null ? hand.players[hand.toAct]!.seatIndex : null;
    const viewerPos = hand ? hand.players.findIndex((p) => p.seatIndex === viewerSeatIndex) : -1;

    return {
      ...extra,
      viewerSeatIndex,
      phase: this.phase,
      started: this.started,
      handNumber: this.handNumber,
      seats: this.seats.map((seat) => {
        const p = seat.occupied ? hand?.players.find((x) => x.seatIndex === seat.seatIndex) : undefined;
        const result = hand?.results.find((r) => r.seatIndex === seat.seatIndex);
        let hole: (Card | null)[] = [];
        if (p && !p.folded) {
          if (seat.seatIndex === viewerSeatIndex || (showCards && result?.hand)) hole = [...p.hole];
          else hole = [null, null];
        } else if (p && p.folded && seat.seatIndex === viewerSeatIndex) {
          hole = [...p.hole];
        }
        return {
          seatIndex: seat.seatIndex,
          isEmpty: !seat.occupied,
          name: seat.occupied ? seat.name : 'Kursi kosong',
          isBot: seat.isBot,
          connected: seat.connected,
          stack: p && hand && !hand.done ? p.stack : seat.stack,
          rebuys: seat.rebuys,
          sittingOut: seat.occupied && !p,
          inHand: Boolean(p),
          folded: Boolean(p?.folded),
          allIn: Boolean(p?.allIn),
          streetBet: p && hand && !hand.done ? p.streetBet : 0,
          lastAction: p?.lastAction ?? null,
          hole,
          handLabel: showCards && result?.hand ? result.hand.label : null,
          won: seat.won,
          ...(seat.occupied ? seat.look : {}),
        };
      }),
      community: hand ? [...hand.community] : [],
      street: hand ? hand.street : null,
      pot: hand ? holdemPotTotal(hand) : 0,
      currentBet: hand && !hand.done ? hand.currentBet : 0,
      button: this.button,
      smallBlind: this.smallBlind,
      bigBlind: this.bigBlind,
      turnSeat,
      legal: hand && viewerPos !== -1 && turnSeat === viewerSeatIndex ? getHoldemLegalActions(hand, viewerPos) : null,
      timerRemainingMs: this.turnDeadline !== null ? Math.max(0, this.turnDeadline - Date.now()) : null,
      timerLimitMs: this.turnDeadline !== null ? this.turnTimeMs : null,
      startingStack: this.startingStack,
      notice: this.notice,
    };
  }
}

export type HoldemClientMessage =
  | EmoteRequest<'he_emote'>
  | { type: 'he_create'; playerName: string } & PlayerLook
  | { type: 'he_join'; roomCode: string; playerName: string } & PlayerLook
  | { type: 'he_reconnect'; roomCode: string; playerToken: string } & PlayerLook
  | { type: 'he_add_bot'; seatIndex?: number }
  | { type: 'he_remove_bot'; seatIndex: number }
  | { type: 'he_start' }
  | { type: 'he_action'; action: HoldemAction }
  | { type: 'he_rebuy' }
  | { type: 'he_leave' };

export type HoldemServerMessage =
  | EmoteEvent<'he_emote'>
  | { type: 'he_joined'; roomCode: string; seatIndex: number; playerToken: string; isHost: boolean }
  | { type: 'he_state'; state: HoldemTableState }
  | { type: 'he_error'; message: string }
  | { type: 'he_room_closed'; reason: string };
