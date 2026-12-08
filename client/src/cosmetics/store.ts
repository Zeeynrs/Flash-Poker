import { useSyncExternalStore } from 'react';
import type { FaceSetId } from './FaceArt';

/**
 * Diamonds (a reward currency separate from chips) and cosmetic items, stored on this device.
 */

export const DIAMONDS_PER_WIN = 5;

export type ShopCategory = 'faces';

export interface ShopItem {
  id: FaceSetId;
  category: ShopCategory;
  name: string;
  description: string;
  price: number;
}

export const FACE_SETS: readonly ShopItem[] = [
  { id: 'klasik', category: 'faces', name: 'Klasik', description: 'Tampilan polos bawaan.', price: 0 },
  { id: 'kerajaan', category: 'faces', name: 'Kerajaan', description: 'Raja, ratu, dan ksatria ala kartu remi.', price: 15 },
  { id: 'hewan', category: 'faces', name: 'Hewan Lucu', description: 'Rubah, kucing, dan singa bermahkota.', price: 20 },
  { id: 'wayang', category: 'faces', name: 'Wayang', description: 'Siluet wayang dengan motif batik parang.', price: 20 },
  { id: 'neon', category: 'faces', name: 'Neon', description: 'Lampu neon synthwave yang menyala.', price: 50 },
];

interface Saved {
  diamonds: number;
  owned: string[];
  equipped: { faces: FaceSetId };
}

const STORAGE_KEY = 'flash_poker_cosmetics';
const AWARDED_KEY = 'flash_poker_awarded';
const DEFAULT: Saved = { diamonds: 0, owned: ['klasik'], equipped: { faces: 'klasik' } };

function isFaceSet(value: unknown): value is FaceSetId {
  return FACE_SETS.some((item) => item.id === value);
}

function load(): Saved {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT, owned: [...DEFAULT.owned] };
    const parsed = JSON.parse(raw) as Partial<Saved>;
    const owned = Array.isArray(parsed.owned) ? parsed.owned.filter((id) => typeof id === 'string') : [];
    if (!owned.includes('klasik')) owned.push('klasik');
    const faces = parsed.equipped?.faces;
    return {
      diamonds: Number.isFinite(parsed.diamonds) && parsed.diamonds! >= 0 ? Math.floor(parsed.diamonds!) : 0,
      owned,
      equipped: { faces: isFaceSet(faces) && owned.includes(faces) ? faces : 'klasik' },
    };
  } catch {
    return { ...DEFAULT, owned: [...DEFAULT.owned] };
  }
}

let state: Saved = typeof window !== 'undefined' ? load() : DEFAULT;
const listeners = new Set<() => void>();

function commit(next: Saved): void {
  state = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage unavailable: keep it for this visit.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getCosmetics(): Saved {
  return state;
}

export function useCosmetics(): Saved {
  return useSyncExternalStore(subscribe, getCosmetics, () => DEFAULT);
}

export function useEquippedFaceSet(): FaceSetId {
  return useCosmetics().equipped.faces;
}

export function isOwned(id: string): boolean {
  return state.owned.includes(id);
}

/** Spend diamonds on an item; returns an error message or null on success. */
export function buyItem(item: ShopItem): string | null {
  if (isOwned(item.id)) return 'Item ini sudah Anda miliki.';
  if (state.diamonds < item.price) return 'Diamond tidak cukup.';
  commit({ ...state, diamonds: state.diamonds - item.price, owned: [...state.owned, item.id] });
  return null;
}

export function equipFaceSet(id: FaceSetId): void {
  if (!isOwned(id)) return;
  commit({ ...state, equipped: { ...state.equipped, faces: id } });
}

// ------------------------------------------------------------------ earning

export interface DiamondAward {
  amount: number;
  reason: string;
}

const awardListeners = new Set<(award: DiamondAward) => void>();

export function onDiamondAward(listener: (award: DiamondAward) => void): () => void {
  awardListeners.add(listener);
  return () => awardListeners.delete(listener);
}

function readAwarded(): string[] {
  try {
    const raw = window.sessionStorage.getItem(AWARDED_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Give diamonds for a win identified by `key`. The same key is only paid once per browser tab, so
 * re-mounting or refreshing on a results screen cannot pay the same win twice.
 */
export function awardDiamonds(key: string, amount: number, reason: string): boolean {
  if (amount <= 0) return false;
  const awarded = readAwarded();
  if (awarded.includes(key)) return false;
  awarded.push(key);
  try {
    window.sessionStorage.setItem(AWARDED_KEY, JSON.stringify(awarded.slice(-300)));
  } catch {
    // Ignore storage errors.
  }
  commit({ ...state, diamonds: state.diamonds + amount });
  for (const listener of awardListeners) listener({ amount, reason });
  return true;
}

/** Short stable hash used to build award keys from game data. */
export function hashKey(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Which J-Q-K skin to draw a seat's cards with: the viewer's own cards use their equipped skin
 * (undefined = PlayingCard default), everyone else's use the skin that player shows to the table.
 */
export function seatFaceSet(
  seat: { seatIndex: number; faceSet?: FaceSetId } | undefined,
  viewerSeatIndex: number,
): FaceSetId | undefined {
  if (!seat || seat.seatIndex === viewerSeatIndex) return undefined;
  return seat.faceSet ?? 'klasik';
}

/** Add the equipped J-Q-K skin to a create/join/reconnect message so other players see it. */
export function withEquippedFaceSet<T extends object>(msg: T): T | (T & { faceSet: FaceSetId }) {
  const faceSet = state.equipped.faces;
  return faceSet === 'klasik' ? msg : { ...msg, faceSet };
}

export function formatDiamonds(value: number): string {
  return Math.floor(value).toLocaleString('id-ID');
}
