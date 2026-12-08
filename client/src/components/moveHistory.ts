import { describeCombo, type ClientGameState } from '@capsa/shared';
import { getPlayKey } from './thrownPile';

export type HistoryEventKind = 'round' | 'play' | 'bomb' | 'pass' | 'finish' | 'control';

export interface HistoryEvent {
  id: string;
  kind: HistoryEventKind;
  seatIndex: number | null;
  /** Short text such as "Pair 7", "Pass" or "Juara 1". */
  text: string;
}

const MAX_EVENTS = 40;

function isBombPlay(state: ClientGameState): boolean {
  const combo = state.lastPlayedCombo;
  if (!combo || state.twoDemoted) return false;
  return combo.type === 'four_kind' || combo.type === 'straight_flush';
}

/**
 * Work out what happened between two consecutive snapshots. Transports emit one snapshot per
 * action, so the difference is at most one play or pass (plus any trick reset it caused).
 */
export function deriveHistoryEvents(
  prev: ClientGameState | null,
  next: ClientGameState,
): { reset: boolean; events: Omit<HistoryEvent, 'id'>[] } {
  if (!prev || prev.roundNumber !== next.roundNumber) {
    const starter = next.seats[next.starterSeat]?.name ?? 'Pemain';
    return {
      reset: true,
      events: [
        {
          kind: 'round',
          seatIndex: next.starterSeat,
          text: `Ronde ${next.roundNumber} dimulai — ${starter} jalan duluan`,
        },
      ],
    };
  }

  const events: Omit<HistoryEvent, 'id'>[] = [];
  const prevKey = getPlayKey(prev.roundNumber, prev.lastPlayedSeat, prev.lastPlayedCombo);
  const nextKey = getPlayKey(next.roundNumber, next.lastPlayedSeat, next.lastPlayedCombo);

  if (nextKey && nextKey !== prevKey && next.lastPlayedCombo && next.lastPlayedSeat !== null) {
    events.push({
      kind: isBombPlay(next) ? 'bomb' : 'play',
      seatIndex: next.lastPlayedSeat,
      text: describeCombo(next.lastPlayedCombo, next.twoDemoted),
    });
  }

  const passedSeats = new Set<number>();
  for (const seat of next.seats) {
    const before = prev.seats[seat.seatIndex];
    if (before && !before.passedThisTrick && seat.passedThisTrick) {
      passedSeats.add(seat.seatIndex);
    }
  }

  const newFinishers = next.finishOrder.slice(prev.finishOrder.length);
  const trickCleared = prev.lastPlayedCombo !== null && next.lastPlayedCombo === null;

  // The last pass of a trick clears every pass flag at once, so infer it from whose turn it was.
  if (trickCleared && newFinishers.length === 0 && !passedSeats.has(prev.currentTurnSeat)) {
    passedSeats.add(prev.currentTurnSeat);
  }

  for (const seatIndex of [...passedSeats].sort((a, b) => a - b)) {
    events.push({ kind: 'pass', seatIndex, text: 'Pass' });
  }

  newFinishers.forEach((seatIndex, offset) => {
    events.push({
      kind: 'finish',
      seatIndex,
      text: `Habis kartu — Juara ${prev.finishOrder.length + offset + 1}`,
    });
  });

  if (trickCleared && next.phase === 'playing') {
    const name = next.seats[next.currentTurnSeat]?.name ?? 'Pemain';
    events.push({
      kind: 'control',
      seatIndex: next.currentTurnSeat,
      text: `${name} bebas main kombinasi apa saja`,
    });
  }

  return { reset: false, events };
}

export function appendHistory(
  history: readonly HistoryEvent[],
  prev: ClientGameState | null,
  next: ClientGameState,
  makeId: () => string,
): HistoryEvent[] {
  const { reset, events } = deriveHistoryEvents(prev, next);
  if (!reset && events.length === 0) {
    return history as HistoryEvent[];
  }
  const withIds = events.map((event) => ({ ...event, id: makeId() }));
  const merged = reset ? withIds : [...history, ...withIds];
  return merged.length > MAX_EVENTS ? merged.slice(merged.length - MAX_EVENTS) : merged;
}

/**
 * Latest action of each seat in the current trick, for speech bubbles next to avatars.
 */
export function latestTrickActionBySeat(history: readonly HistoryEvent[]): Map<number, HistoryEvent> {
  const result = new Map<number, HistoryEvent>();
  for (let i = history.length - 1; i >= 0; i--) {
    const event = history[i]!;
    if (event.kind === 'control' || event.kind === 'round') break;
    if (event.seatIndex !== null && !result.has(event.seatIndex)) {
      result.set(event.seatIndex, event);
    }
  }
  return result;
}
