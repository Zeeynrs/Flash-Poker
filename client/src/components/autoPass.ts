import { useSyncExternalStore } from 'react';
import { listSuggestedCombos, type ClientGameState } from '@capsa/shared';

/** Total time from "nothing beats the table" to the automatic pass. */
export const AUTO_PASS_DELAY_MS = 2_600;
/** When the PASS stamp lands, shortly before the pass is sent. */
export const AUTO_PASS_STAMP_MS = 1_900;

const STORAGE_KEY = 'capsa_auto_pass';

/**
 * True when it is the viewer's turn, there is a combo on the table, and nothing in their hand
 * can beat it — the only legal move is to pass.
 */
export function mustPass(state: ClientGameState): boolean {
  if (state.phase !== 'playing') return false;
  if (state.currentTurnSeat !== state.viewerSeatIndex) return false;
  if (!state.lastPlayedCombo) return false;
  const me = state.seats[state.viewerSeatIndex];
  if (!me || me.finishRank != null || me.passedThisTrick) return false;
  return listSuggestedCombos(state.hand, state.lastPlayedCombo, state.suitMode, state.twoDemoted).length === 0;
}

function read(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

let enabled = typeof window !== 'undefined' ? read() : true;
const listeners = new Set<() => void>();

export function setAutoPassEnabled(next: boolean): void {
  if (next === enabled) return;
  enabled = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off');
  } catch {
    // Ignore storage errors.
  }
  for (const listener of listeners) listener();
}

export function useAutoPassEnabled(): [boolean, (next: boolean) => void] {
  const value = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => enabled,
    () => true,
  );
  return [value, setAutoPassEnabled];
}
