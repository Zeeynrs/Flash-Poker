import { useEffect, useRef, useState } from 'react';
import type { ClientGameState } from '@capsa/shared';
import { playSound } from '../audio/sound';
import { appendHistory, type HistoryEvent } from './moveHistory';

export interface TurnCountdown {
  /** Seat whose turn is being timed, or null when no timer runs. */
  seatIndex: number | null;
  remainingMs: number;
  limitMs: number;
  /** 1 → full time left, 0 → time is up. */
  fraction: number;
}

const NO_COUNTDOWN: TurnCountdown = { seatIndex: null, remainingMs: 0, limitMs: 0, fraction: 0 };

/**
 * Local countdown for the current turn. The transport reports the remaining time when the
 * snapshot was produced; we anchor that to the local clock so server/client clock skew is irrelevant.
 */
export function useTurnCountdown(state: ClientGameState): TurnCountdown {
  const [countdown, setCountdown] = useState<TurnCountdown>(NO_COUNTDOWN);

  useEffect(() => {
    const limit = state.turnTimeLimitMs ?? null;
    const remaining = state.turnRemainingMs ?? null;
    if (state.phase !== 'playing' || limit === null || remaining === null || limit <= 0) {
      setCountdown(NO_COUNTDOWN);
      return;
    }

    const seatIndex = state.currentTurnSeat;
    const deadline = Date.now() + remaining;
    const update = () => {
      const left = Math.max(0, deadline - Date.now());
      // The opening turn of a collect-3 round may carry extra intro time beyond the limit.
      setCountdown({ seatIndex, remainingMs: left, limitMs: limit, fraction: Math.min(1, left / limit) });
    };
    update();
    const interval = window.setInterval(update, 200);
    return () => window.clearInterval(interval);
  }, [state]);

  return countdown;
}

let historyCounter = 0;
const nextHistoryId = () => `h${++historyCounter}`;

/** Running log of plays, passes and finishes, rebuilt from consecutive snapshots. */
export function useMoveHistory(state: ClientGameState): HistoryEvent[] {
  const prevRef = useRef<ClientGameState | null>(null);
  const [history, setHistory] = useState<HistoryEvent[]>([]);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = state;
    if (prev === state) return;
    setHistory((current) => appendHistory(current, prev, state, nextHistoryId));
  }, [state]);

  return history;
}

/** Sound effects for new table events, the start of the viewer's turn and the last seconds. */
export function useGameSounds(
  state: ClientGameState,
  history: readonly HistoryEvent[],
  countdown: TurnCountdown,
): void {
  const lastEventIdRef = useRef<string | null>(null);
  const wasViewerTurnRef = useRef(false);
  const lastTickSecondRef = useRef<number | null>(null);

  useEffect(() => {
    const latest = history[history.length - 1];
    if (!latest || latest.id === lastEventIdRef.current) return;
    const previousId = lastEventIdRef.current;
    lastEventIdRef.current = latest.id;
    if (previousId === null) return;

    const startIndex = history.findIndex((event) => event.id === previousId) + 1;
    const fresh = history.slice(startIndex);
    const kinds = new Set(fresh.map((event) => event.kind));
    if (kinds.has('bomb')) playSound('bomb');
    else if (kinds.has('finish')) playSound('finish');
    else if (kinds.has('play')) playSound('play');
    else if (kinds.has('pass')) playSound('pass');
  }, [history]);

  const isViewerTurn = state.phase === 'playing' && state.currentTurnSeat === state.viewerSeatIndex;
  useEffect(() => {
    if (isViewerTurn && !wasViewerTurnRef.current) {
      window.setTimeout(() => playSound('turn'), 180);
    }
    wasViewerTurnRef.current = isViewerTurn;
  }, [isViewerTurn, state]);

  useEffect(() => {
    if (countdown.seatIndex !== state.viewerSeatIndex || countdown.limitMs === 0) {
      lastTickSecondRef.current = null;
      return;
    }
    const second = Math.ceil(countdown.remainingMs / 1000);
    if (second <= 5 && second > 0 && second !== lastTickSecondRef.current) {
      lastTickSecondRef.current = second;
      playSound('tick');
    }
  }, [countdown, state.viewerSeatIndex]);
}

export function formatSeconds(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
