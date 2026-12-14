import type { EmoteEvent, EmoteRequest, MegaEmoteState } from './emotes';
import {
  legalDominoMoves,
  passDomino,
  playDomino,
  startDominoRound,
  type DominoLastAction,
  type DominoMove,
  type DominoPlaced,
  type DominoRound,
  type DominoTile,
} from './domino';
import { chooseDominoMove } from './dominoBot';
import type { FrameId, PlayerLook } from './cosmetics';

/**
 * A Gaple table: seats, rounds, penalty points, bots and turn timers. A match runs until somebody
 * reaches the point limit; the lowest total wins. Used by the server for online rooms and by the
 * browser for solo play, so both play identically.
 */

export const DOMINO_SEATS = 4;
export const DOMINO_POINT_LIMIT = 100;

/** waiting: before the host starts · playing · round_end: short pause · match_end: final standings. */
export type DominoTablePhase = 'waiting' | 'playing' | 'round_end' | 'match_end';

export interface DominoSeatView {
  seatIndex: number;
  isEmpty: boolean;
  name: string;
  isBot: boolean;
  connected: boolean;
  tileCount: number;
  /** The viewer's own tiles; everyone's remaining tiles once the round is over; otherwise empty. */
  tiles: DominoTile[];
  /** Penalty points collected this match (low is good). */
  score: number;
  roundsWon: number;
  /** Points added by the round that just ended, else null. */
  penalty: number | null;
  frame?: FrameId;
}

export interface DominoTableState {
  megaEmote?: MegaEmoteState;
  mode: 'solo' | 'online';
  roomCode: string | null;
  hostSeat: number;
  viewerSeatIndex: number;
  phase: DominoTablePhase;
  roundNumber: number;
  /** Increases with every match at this table. */
  matchNumber: number;
  pointLimit: number;
  seats: DominoSeatView[];
  board: DominoPlaced[];
  openingIndex: number;
  mustOpenWith: string | null;
  turnSeat: number | null;
  /** The viewer's placements when it is their turn; empty = they pass automatically. */
  legal: DominoMove[];
  moveNumber: number;
  last: DominoLastAction | null;
  winnerSeat: number | null;
  blocked: boolean;
  /** Seats with the lowest total once the match is over. */
  matchWinners: number[];
  timerRemainingMs: number | null;
  timerLimitMs: number | null;
  nextRoundInMs: number | null;
}

interface TableSeat {
  seatIndex: number;
  occupied: boolean;
  name: string;
  isBot: boolean;
  connected: boolean;
  score: number;
  roundsWon: number;
  look: PlayerLook;
}

export interface DominoTableOptions {
  pointLimit?: number;
  botDelayMs?: number;
  /** How long "lewat" shows before a player without a matching tile is passed. */
  passDelayMs?: number;
  /** 0 disables the human turn timer. */
  turnTimeMs?: number;
  roundPauseMs?: number;
  rng?: () => number;
  onChange: () => void;
}

const BOT_NAMES = ['Bot Ani', 'Bot Bima', 'Bot Citra', 'Bot Dewa', 'Bot Eka'];

function emptySeat(seatIndex: number): TableSeat {
  return { seatIndex, occupied: false, name: '', isBot: false, connected: false, score: 0, roundsWon: 0, look: {} };
}

export class DominoTableRunner {
  private readonly pointLimit: number;
  private readonly botDelayMs: number;
  private readonly passDelayMs: number;
  private readonly turnTimeMs: number;
  private readonly roundPauseMs: number;
  private readonly rng: () => number;
  private readonly onChange: () => void;

  private readonly seats: TableSeat[] = Array.from({ length: DOMINO_SEATS }, (_, i) => emptySeat(i));
  private round: DominoRound | null = null;
  private phase: DominoTablePhase = 'waiting';
  private roundNumber = 0;
  private matchNumber = 0;

  private stepTimer: ReturnType<typeof setTimeout> | null = null;
  private turnTimer: ReturnType<typeof setTimeout> | null = null;
  private turnDeadline: number | null = null;
  private turnKey: string | null = null;
  private pauseDeadline: number | null = null;
  private disposed = false;

  constructor(options: DominoTableOptions) {
    this.pointLimit = options.pointLimit ?? DOMINO_POINT_LIMIT;
    this.botDelayMs = options.botDelayMs ?? 1_100;
    this.passDelayMs = options.passDelayMs ?? 1_100;
    this.turnTimeMs = options.turnTimeMs ?? 25_000;
    this.roundPauseMs = options.roundPauseMs ?? 8_000;
    this.rng = options.rng ?? Math.random;
    this.onChange = options.onChange;
  }

  // ------------------------------------------------------------ seats

  getMatchNumber(): number {
    return this.matchNumber;
  }

  getPhase(): DominoTablePhase {
    return this.phase;
  }

  /** New players can only sit down between matches. */
  canJoin(): boolean {
    return this.phase === 'waiting' || this.phase === 'match_end';
  }

  isSeatFree(seatIndex: number): boolean {
    return this.seats[seatIndex]?.occupied === false;
  }

  firstFreeSeat(): number | null {
    return this.seats.find((s) => !s.occupied)?.seatIndex ?? null;
  }

  seatPlayer(seatIndex: number, player: { name: string; isBot: boolean; look?: PlayerLook }): boolean {
    const seat = this.seats[seatIndex];
    if (!seat || seat.occupied || !this.canJoin()) return false;
    // The final standings would show a newcomer with zero points as the winner.
    if (this.phase === 'match_end') this.clearMatch();
    Object.assign(seat, emptySeat(seatIndex), {
      occupied: true,
      name: player.name,
      isBot: player.isBot,
      connected: true,
      look: player.isBot ? {} : { ...player.look },
    });
    this.onChange();
    return true;
  }

  addBot(seatIndex?: number): boolean {
    const target = seatIndex ?? this.firstFreeSeat();
    if (target === null) return false;
    return this.seatPlayer(target, { name: this.freeBotName(), isBot: true });
  }

  /** Remove a player. During a match a bot takes over their tiles and points, so the others can finish. */
  removePlayer(seatIndex: number): void {
    const seat = this.seats[seatIndex];
    if (!seat || !seat.occupied) return;
    if (this.canJoin()) {
      Object.assign(seat, emptySeat(seatIndex));
      if (this.phase === 'match_end') this.clearMatch();
    } else if (!seat.isBot) {
      Object.assign(seat, { name: this.freeBotName(), isBot: true, connected: true, look: {} });
      this.scheduleNext();
    }
    this.onChange();
  }

  setLook(seatIndex: number, look: PlayerLook): void {
    const seat = this.seats[seatIndex];
    if (!seat || !seat.occupied || seat.isBot) return;
    seat.look = { ...look };
    this.onChange();
  }

  setConnected(seatIndex: number, connected: boolean): void {
    const seat = this.seats[seatIndex];
    if (!seat || !seat.occupied || seat.connected === connected) return;
    seat.connected = connected;
    this.scheduleNext();
    this.onChange();
  }

  private freeBotName(): string {
    const used = new Set(this.seats.filter((s) => s.occupied).map((s) => s.name));
    return BOT_NAMES.find((n) => !used.has(n)) ?? 'Bot';
  }

  // ------------------------------------------------------------ flow

  /** Start a match, or the next one after the final standings. Returns an error message or null. */
  start(): string | null {
    if (!this.canJoin()) return 'Permainan sudah berjalan.';
    if (this.seats.filter((s) => s.occupied).length < 2) return 'Butuh minimal 2 pemain.';
    for (const seat of this.seats) Object.assign(seat, { score: 0, roundsWon: 0 });
    this.roundNumber = 0;
    this.matchNumber++;
    this.dealRound(null);
    return null;
  }

  /** Skip the pause between rounds (solo play). */
  nextRound(): void {
    if (this.phase === 'round_end') this.dealRound(this.round?.result?.winnerSeat ?? null);
  }

  /** Back to the waiting room after a match, e.g. to change bots or let friends in. */
  returnToWaiting(): string | null {
    if (this.phase !== 'match_end') return 'Tunggu permainan ini selesai.';
    this.clearMatch();
    this.onChange();
    return null;
  }

  play(seatIndex: number, move: DominoMove): string | null {
    const round = this.round;
    if (!round || this.phase !== 'playing') return 'Tidak ada ronde yang sedang berjalan.';
    const pos = round.players.findIndex((p) => p.seatIndex === seatIndex);
    if (pos === -1) return 'Anda tidak ikut ronde ini.';
    const result = playDomino(round, pos, move);
    if (!result.ok) return result.error;
    this.advance(result.round);
    return null;
  }

  dispose(): void {
    this.disposed = true;
    this.clearStep();
    this.clearTurn();
  }

  private clearMatch(): void {
    this.clearStep();
    this.clearTurn();
    this.phase = 'waiting';
    this.round = null;
    this.roundNumber = 0;
    for (const seat of this.seats) Object.assign(seat, { score: 0, roundsWon: 0 });
  }

  private dealRound(starterSeat: number | null): void {
    if (this.disposed) return;
    this.clearStep();
    this.clearTurn();
    this.roundNumber++;
    this.phase = 'playing';
    this.round = startDominoRound({
      seats: this.seats.filter((s) => s.occupied).map((s) => s.seatIndex),
      starterSeat,
      rng: this.rng,
    });
    this.scheduleNext();
    this.onChange();
  }

  private advance(round: DominoRound): void {
    this.round = round;
    this.clearStep();
    this.clearTurn();
    if (round.result) this.finishRound(round);
    else this.scheduleNext();
    this.onChange();
  }

  private finishRound(round: DominoRound): void {
    const result = round.result!;
    for (const { seatIndex, pips } of result.penalties) this.seats[seatIndex]!.score += pips;
    this.seats[result.winnerSeat]!.roundsWon++;
    if (this.seats.some((s) => s.occupied && s.score >= this.pointLimit)) {
      this.phase = 'match_end';
      return;
    }
    this.phase = 'round_end';
    this.pauseDeadline = Date.now() + this.roundPauseMs;
    this.stepTimer = setTimeout(() => {
      this.stepTimer = null;
      this.nextRound();
    }, this.roundPauseMs);
  }

  /** Arrange whoever moves next: a bot, absent player or forced pass after a delay, a human with a timer. */
  private scheduleNext(): void {
    const round = this.round;
    if (this.disposed || !round || round.result || this.phase !== 'playing') return;
    const player = round.players[round.toAct]!;
    const seat = this.seats[player.seatIndex]!;
    const mustPass = round.board.length > 0 && legalDominoMoves(player.hand, round.board).length === 0;
    const automatic = seat.isBot || !seat.connected || mustPass;
    const key = `${this.matchNumber}:${this.roundNumber}:${round.moveNumber}:${automatic ? 'auto' : 'human'}`;
    if (this.turnKey === key) return;
    this.clearStep();
    this.clearTurn();
    this.turnKey = key;

    if (automatic) {
      this.stepTimer = setTimeout(() => {
        this.stepTimer = null;
        this.autoMove();
      }, mustPass ? this.passDelayMs : this.botDelayMs);
      return;
    }
    if (this.turnTimeMs > 0) {
      this.turnDeadline = Date.now() + this.turnTimeMs;
      this.turnTimer = setTimeout(() => this.autoMove(), this.turnTimeMs);
    }
  }

  private autoMove(): void {
    const round = this.round;
    if (this.disposed || !round || round.result || this.phase !== 'playing') return;
    const move = chooseDominoMove(round, round.toAct, this.rng);
    const result = move ? playDomino(round, round.toAct, move) : passDomino(round, round.toAct);
    if (result.ok) this.advance(result.round);
  }

  private clearStep(): void {
    if (this.stepTimer) clearTimeout(this.stepTimer);
    this.stepTimer = null;
    this.pauseDeadline = null;
  }

  private clearTurn(): void {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    this.turnTimer = null;
    this.turnDeadline = null;
    this.turnKey = null;
  }

  // ------------------------------------------------------------ view

  view(viewerSeatIndex: number, extra: { mode: 'solo' | 'online'; roomCode: string | null; hostSeat: number }): DominoTableState {
    const round = this.round;
    const over = round !== null && round.result !== null;
    const turnSeat = round && !over ? round.players[round.toAct]!.seatIndex : null;
    const lowest = Math.min(...this.seats.filter((s) => s.occupied).map((s) => s.score));
    return {
      ...extra,
      viewerSeatIndex,
      phase: this.phase,
      roundNumber: this.roundNumber,
      matchNumber: this.matchNumber,
      pointLimit: this.pointLimit,
      seats: this.seats.map((seat) => {
        const player = round?.players.find((p) => p.seatIndex === seat.seatIndex);
        return {
          seatIndex: seat.seatIndex,
          isEmpty: !seat.occupied,
          name: seat.occupied ? seat.name : 'Kursi kosong',
          isBot: seat.isBot,
          connected: seat.connected,
          tileCount: player?.hand.length ?? 0,
          tiles: player && (over || seat.seatIndex === viewerSeatIndex) ? [...player.hand] : [],
          score: seat.score,
          roundsWon: seat.roundsWon,
          penalty: round?.result?.penalties.find((p) => p.seatIndex === seat.seatIndex)?.pips ?? null,
          ...(seat.look.frame ? { frame: seat.look.frame } : {}),
        };
      }),
      board: round ? [...round.board] : [],
      openingIndex: round?.openingIndex ?? 0,
      mustOpenWith: round && round.board.length === 0 ? round.mustOpenWith : null,
      turnSeat,
      legal:
        round && turnSeat === viewerSeatIndex
          ? legalDominoMoves(round.players[round.toAct]!.hand, round.board, round.board.length === 0 ? round.mustOpenWith : null)
          : [],
      moveNumber: round?.moveNumber ?? 0,
      last: round?.last ?? null,
      winnerSeat: round?.result?.winnerSeat ?? null,
      blocked: round?.result?.blocked ?? false,
      matchWinners:
        this.phase === 'match_end' ? this.seats.filter((s) => s.occupied && s.score === lowest).map((s) => s.seatIndex) : [],
      timerRemainingMs: this.turnDeadline !== null ? Math.max(0, this.turnDeadline - Date.now()) : null,
      timerLimitMs: this.turnDeadline !== null ? this.turnTimeMs : null,
      nextRoundInMs: this.pauseDeadline !== null ? Math.max(0, this.pauseDeadline - Date.now()) : null,
    };
  }
}

export type DominoClientMessage =
  | EmoteRequest<'do_emote'>
  | ({ type: 'do_create'; playerName: string } & PlayerLook)
  | ({ type: 'do_join'; roomCode: string; playerName: string } & PlayerLook)
  | ({ type: 'do_reconnect'; roomCode: string; playerToken: string } & PlayerLook)
  | { type: 'do_add_bot'; seatIndex?: number }
  | { type: 'do_remove_bot'; seatIndex: number }
  | { type: 'do_start' }
  | { type: 'do_move'; move: DominoMove }
  | { type: 'do_to_waiting' }
  | { type: 'do_leave' };

export type DominoServerMessage =
  | EmoteEvent<'do_emote'>
  | { type: 'do_joined'; roomCode: string; seatIndex: number; playerToken: string; isHost: boolean }
  | { type: 'do_state'; state: DominoTableState }
  | { type: 'do_error'; message: string }
  | { type: 'do_room_closed'; reason: string };
