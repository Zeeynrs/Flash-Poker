import {
  applyPass,
  applyPlay,
  chooseBotAction,
  chooseTimeoutAction,
  createRoundState,
  DEFAULT_TURN_TIME_LIMIT_MS,
  toClientGameState,
  type RoundState,
  type SuitMode,
} from '@capsa/shared';
import type { GameTransport, TransportSnapshot } from './types';

export interface LocalTransportOptions {
  botDelayMs?: number;
  /** Per-turn limit for the human seat in ms; `0` disables the turn timer. */
  turnTimeLimitMs?: number;
  /** Extra wait on the opening turn of a round that collected the 3s (intro animation). */
  roundIntroDelayMs?: number;
  rng?: () => number;
}

const DEFAULT_BOT_DELAY_MS = 850;
const HUMAN_SEAT = 0;

/**
 * Pure in-memory single-player Capsa Banting transport running 1 human against 3 bots.
 */
export class LocalTransport implements GameTransport {
  private readonly botDelayMs: number;
  private readonly turnTimeLimitMs: number;
  private readonly roundIntroDelayMs: number;
  private pendingIntroMs = 0;
  private readonly rng?: () => number;
  private readonly listeners = new Set<(snapshot: TransportSnapshot) => void>();

  private roundState: RoundState | null = null;
  private suitMode: SuitMode = 'ranked';
  private playerName = 'Pemain';
  private lastWinnerSeat: number | null = null;
  private lastRoundHadBomb = false;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private turnTimer: ReturnType<typeof setTimeout> | null = null;
  private turnDeadline: number | null = null;
  private disposed = false;

  private snapshot: TransportSnapshot = {
    state: null,
    connectionStatus: 'idle',
    error: null,
  };

  constructor(options: LocalTransportOptions = {}) {
    this.botDelayMs = options.botDelayMs ?? DEFAULT_BOT_DELAY_MS;
    this.turnTimeLimitMs = Math.max(0, options.turnTimeLimitMs ?? DEFAULT_TURN_TIME_LIMIT_MS);
    this.roundIntroDelayMs = Math.max(0, options.roundIntroDelayMs ?? 0);
    this.rng = options.rng;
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
    this.clearBotTimer();
    this.clearTurnTimer();
    this.roundState = null;
    this.lastWinnerSeat = null;
    this.lastRoundHadBomb = false;
    this.snapshot = {
      state: null,
      connectionStatus: 'idle',
      error: null,
    };
    this.listeners.clear();
  }

  startSolo(playerName: string, suitMode: SuitMode): void {
    if (this.disposed) {
      return;
    }

    this.clearBotTimer();
    this.clearTurnTimer();
    this.playerName = playerName.trim() || 'Pemain';
    this.suitMode = suitMode;
    this.lastWinnerSeat = null;
    this.lastRoundHadBomb = false;

    this.roundState = createRoundState({
      roundNumber: 1,
      suitMode: this.suitMode,
      seatConfigs: [
        { name: this.playerName, isBot: false, connected: true, cumulativeScore: 0 },
        { name: 'Bot 1', isBot: true, connected: true, cumulativeScore: 0 },
        { name: 'Bot 2', isBot: true, connected: true, cumulativeScore: 0 },
        { name: 'Bot 3', isBot: true, connected: true, cumulativeScore: 0 },
      ],
      shouldCollectThrees: true,
      ...(this.rng ? { rng: this.rng } : {}),
    });

    this.pendingIntroMs = this.roundState.collectThreesApplied ? this.roundIntroDelayMs : 0;
    this.updateSnapshot(null);
    this.scheduleBotTurnIfNeeded();
  }

  createRoom(_playerName: string, _suitMode: SuitMode): void {
    this.setError('Transport lokal hanya mendukung mode solo.');
  }

  joinRoom(_roomCode: string, _playerName: string): void {
    this.setError('Transport lokal hanya mendukung mode solo.');
  }

  addBot(_seatIndex?: number): void {
    // No-op in solo mode; bots are fixed at seats 1-3.
  }

  removeBot(_seatIndex: number): void {
    // No-op in solo mode.
  }

  setSuitMode(suitMode: SuitMode): void {
    this.suitMode = suitMode;
  }

  startGame(): void {
    // Solo starts immediately via startSolo.
  }

  playCards(cardIds: string[]): void {
    if (!this.roundState || this.roundState.phase !== 'playing') {
      this.setError('Permainan tidak sedang berlangsung.');
      return;
    }

    const result = applyPlay(this.roundState, HUMAN_SEAT, cardIds);
    if (!result.ok) {
      this.setError(result.error);
      return;
    }

    this.applyUpdatedRoundState(result.state);
  }

  passTurn(): void {
    if (!this.roundState || this.roundState.phase !== 'playing') {
      this.setError('Permainan tidak sedang berlangsung.');
      return;
    }

    const result = applyPass(this.roundState, HUMAN_SEAT);
    if (!result.ok) {
      this.setError(result.error);
      return;
    }

    this.applyUpdatedRoundState(result.state);
  }

  nextRound(): void {
    if (!this.roundState || this.roundState.phase !== 'round_end') {
      this.setError('Ronde belum selesai.');
      return;
    }

    this.clearBotTimer();
    this.clearTurnTimer();
    const nextRoundNumber = this.roundState.roundNumber + 1;
    const shouldCollectThrees = this.lastRoundHadBomb;
    const forcedStarterSeat = this.lastWinnerSeat ?? HUMAN_SEAT;

    this.roundState = createRoundState({
      roundNumber: nextRoundNumber,
      suitMode: this.suitMode,
      seatConfigs: this.roundState.seats.map((seat) => ({
        name: seat.name,
        isBot: seat.isBot,
        connected: seat.connected,
        cumulativeScore: seat.cumulativeScore,
      })),
      shouldCollectThrees,
      forcedStarterSeat,
      ...(this.rng ? { rng: this.rng } : {}),
    });

    this.pendingIntroMs = this.roundState.collectThreesApplied ? this.roundIntroDelayMs : 0;
    this.updateSnapshot(null);
    this.scheduleBotTurnIfNeeded();
  }

  returnToWaiting(): void {
    this.leaveRoom();
  }

  replaceDisconnectedWithBot(_seatIndex: number): void {
    // No-op in solo mode.
  }

  resetScores(): void {
    if (!this.roundState) {
      return;
    }

    this.roundState = {
      ...this.roundState,
      seats: this.roundState.seats.map((seat) => ({
        ...seat,
        cumulativeScore: 0,
      })),
      roundSummary: this.roundState.roundSummary
        ? {
            ...this.roundState.roundSummary,
            results: this.roundState.roundSummary.results.map((result) => ({
              ...result,
              cumulativeScore: 0,
            })),
          }
        : null,
    };

    this.updateSnapshot(null);
  }

  leaveRoom(): void {
    this.clearBotTimer();
    this.clearTurnTimer();
    this.roundState = null;
    this.lastWinnerSeat = null;
    this.lastRoundHadBomb = false;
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

  private applyUpdatedRoundState(nextState: RoundState): void {
    this.roundState = nextState;
    // Every applied action starts a fresh turn, even when control returns to the human.
    this.clearTurnTimer();

    if (nextState.phase === 'round_end') {
      this.clearBotTimer();
      this.lastWinnerSeat = nextState.winnerSeat;
      this.lastRoundHadBomb = nextState.roundHadBomb;
      this.updateSnapshot(null);
      return;
    }

    this.updateSnapshot(null);
    this.scheduleBotTurnIfNeeded();
  }

  private scheduleBotTurnIfNeeded(): void {
    if (this.disposed || !this.roundState || this.roundState.phase !== 'playing') {
      return;
    }

    const turnSeat = this.roundState.currentTurnSeat;
    const seat = this.roundState.seats[turnSeat];
    if (!seat || !seat.isBot) {
      return;
    }

    this.clearBotTimer();
    const introMs = this.pendingIntroMs;
    this.pendingIntroMs = 0;
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      this.executeBotTurn(turnSeat);
    }, this.botDelayMs + introMs);
  }

  private executeBotTurn(seatIndex: number): void {
    if (
      this.disposed ||
      !this.roundState ||
      this.roundState.phase !== 'playing' ||
      this.roundState.currentTurnSeat !== seatIndex
    ) {
      return;
    }

    const seat = this.roundState.seats[seatIndex];
    if (!seat || !seat.isBot) {
      return;
    }

    const action = chooseBotAction(this.roundState, seatIndex);
    if (action.type === 'play') {
      const playResult = applyPlay(this.roundState, seatIndex, action.cardIds);
      if (playResult.ok) {
        this.applyUpdatedRoundState(playResult.state);
        return;
      }
    }

    const passResult = applyPass(this.roundState, seatIndex);
    if (passResult.ok) {
      this.applyUpdatedRoundState(passResult.state);
    }
  }

  private syncTurnTimer(): void {
    const round = this.roundState;
    const needsTimer =
      !this.disposed &&
      this.turnTimeLimitMs > 0 &&
      round !== null &&
      round.phase === 'playing' &&
      round.currentTurnSeat === HUMAN_SEAT;
    if (!needsTimer) {
      this.clearTurnTimer();
      return;
    }
    if (this.turnTimer !== null) {
      return;
    }
    const durationMs = this.turnTimeLimitMs + this.pendingIntroMs;
    this.pendingIntroMs = 0;
    this.turnDeadline = Date.now() + durationMs;
    this.turnTimer = setTimeout(() => {
      this.turnTimer = null;
      this.turnDeadline = null;
      this.executeTimeout();
    }, durationMs);
  }

  private executeTimeout(): void {
    if (
      this.disposed ||
      !this.roundState ||
      this.roundState.phase !== 'playing' ||
      this.roundState.currentTurnSeat !== HUMAN_SEAT
    ) {
      return;
    }
    const action = chooseTimeoutAction(this.roundState, HUMAN_SEAT);
    if (action.type === 'play') {
      const playResult = applyPlay(this.roundState, HUMAN_SEAT, action.cardIds);
      if (playResult.ok) {
        this.applyUpdatedRoundState(playResult.state);
        return;
      }
    }
    const passResult = applyPass(this.roundState, HUMAN_SEAT);
    if (passResult.ok) {
      this.applyUpdatedRoundState(passResult.state);
    }
  }

  private clearTurnTimer(): void {
    if (this.turnTimer !== null) {
      clearTimeout(this.turnTimer);
      this.turnTimer = null;
    }
    this.turnDeadline = null;
  }

  private clearBotTimer(): void {
    if (this.botTimer !== null) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
  }

  private updateSnapshot(error: string | null): void {
    this.syncTurnTimer();
    const clientState = this.roundState
      ? toClientGameState(this.roundState, HUMAN_SEAT, {
          mode: 'solo',
          roomCode: null,
          roomPhase: this.roundState.phase === 'round_end' ? 'round_end' : 'playing',
          hostSeat: HUMAN_SEAT,
          turnTimer:
            this.turnDeadline !== null
              ? { limitMs: this.turnTimeLimitMs, remainingMs: this.turnDeadline - Date.now() }
              : null,
        })
      : null;

    this.snapshot = {
      state: clientState,
      connectionStatus: clientState ? 'offline_solo' : 'idle',
      error,
    };
    this.emit();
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
