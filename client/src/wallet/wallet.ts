import { useSyncExternalStore } from 'react';

/**
 * Play-money chip wallet for solo games, stored on this device only.
 * Chips cannot be bought or cashed out; an empty wallet can be refilled for free.
 */

const STORAGE_KEY = 'flash_poker_chips';
export const STARTING_CHIPS = 1_000;
/** Refill is offered when the balance drops below this. */
export const REFILL_THRESHOLD = 50;

function readStored(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return STARTING_CHIPS;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? Math.floor(value) : STARTING_CHIPS;
  } catch {
    return STARTING_CHIPS;
  }
}

let balance = typeof window !== 'undefined' ? readStored() : STARTING_CHIPS;
const listeners = new Set<() => void>();

function persist(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(balance));
  } catch {
    // Storage unavailable: the balance still works for this visit.
  }
  for (const listener of listeners) listener();
}

export function getChips(): number {
  return balance;
}

/** Take `amount` chips; returns false (and changes nothing) if the balance is too low. */
export function spendChips(amount: number): boolean {
  const value = Math.floor(amount);
  if (value <= 0) return true;
  if (value > balance) return false;
  balance -= value;
  persist();
  return true;
}

export function addChips(amount: number): void {
  const value = Math.floor(amount);
  if (value <= 0) return;
  balance += value;
  persist();
}

/** Chips currently sitting at a solo Hold'em table (they still belong to the player). */
function chipsAtSoloTable(): number {
  try {
    const value = Number(window.localStorage.getItem('flash_poker_holdem_escrow'));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

export function canRefill(): boolean {
  return balance + chipsAtSoloTable() < REFILL_THRESHOLD;
}

export function refillChips(): void {
  if (!canRefill()) return;
  balance += STARTING_CHIPS;
  persist();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useChips(): number {
  return useSyncExternalStore(subscribe, getChips, () => STARTING_CHIPS);
}

export function formatChips(value: number): string {
  return Math.floor(value).toLocaleString('id-ID');
}
