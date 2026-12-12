import { useSyncExternalStore } from 'react';
import type { CardBackId, FaceSetId, FrameId, PlayerLook } from '@capsa/shared';

/**
 * Diamonds (a reward currency separate from chips) and cosmetic items, stored on this device.
 */

export const DIAMONDS_PER_WIN = 5;

export type FeltId = 'hijau' | 'biru' | 'merah' | 'ungu' | 'hitam';

export interface EquippedItems {
  faces: FaceSetId;
  backs: CardBackId;
  felts: FeltId;
  frames: FrameId;
}

export type ShopCategory = keyof EquippedItems;

export interface ShopItem<C extends ShopCategory = ShopCategory> {
  id: EquippedItems[C];
  category: C;
  name: string;
  description: string;
  price: number;
}

export const FACE_SETS: readonly ShopItem<'faces'>[] = [
  { id: 'klasik', category: 'faces', name: 'Klasik', description: 'Tampilan polos bawaan.', price: 0 },
  { id: 'kerajaan', category: 'faces', name: 'Kerajaan', description: 'Raja, ratu, dan ksatria ala kartu remi.', price: 15 },
  { id: 'hewan', category: 'faces', name: 'Hewan Lucu', description: 'Rubah, kucing, dan singa bermahkota.', price: 20 },
  { id: 'wayang', category: 'faces', name: 'Wayang', description: 'Tokoh wayang dengan ukiran emas dan kain batik.', price: 20 },
  { id: 'neon', category: 'faces', name: 'Neon', description: 'Potret futuristis dengan cahaya neon.', price: 50 },
];

export const CARD_BACKS: readonly ShopItem<'backs'>[] = [
  { id: 'klasik', category: 'backs', name: 'Klasik', description: 'Motif garis bawaan, ikut warna tema.', price: 0 },
  { id: 'biru', category: 'backs', name: 'Biru Berlian', description: 'Anyaman berlian biru tua yang rapi.', price: 10 },
  { id: 'kawung', category: 'backs', name: 'Batik Kawung', description: 'Motif kawung cokelat-krem khas Jawa.', price: 15 },
  { id: 'emas', category: 'backs', name: 'Hitam Emas', description: 'Hitam elegan dengan bingkai dan berlian emas.', price: 20 },
  { id: 'galaksi', category: 'backs', name: 'Galaksi', description: 'Nebula ungu-magenta penuh bintang.', price: 25 },
];

export const FELTS: readonly ShopItem<'felts'>[] = [
  { id: 'hijau', category: 'felts', name: 'Hijau Kasino', description: 'Kain meja bawaan sesuai tema.', price: 0 },
  { id: 'biru', category: 'felts', name: 'Biru Samudra', description: 'Kain biru tua yang tenang.', price: 10 },
  { id: 'merah', category: 'felts', name: 'Merah Marun', description: 'Kain merah marun ala ruang VIP.', price: 10 },
  { id: 'ungu', category: 'felts', name: 'Ungu Royal', description: 'Kain ungu bangsawan.', price: 15 },
  { id: 'hitam', category: 'felts', name: 'Hitam Onyx', description: 'Kain arang gelap yang mewah.', price: 20 },
];

export const FRAMES: readonly ShopItem<'frames'>[] = [
  { id: 'polos', category: 'frames', name: 'Polos', description: 'Tanpa bingkai.', price: 0 },
  { id: 'emas', category: 'frames', name: 'Daun Emas', description: 'Cincin emas dengan untaian daun.', price: 15 },
  { id: 'permata', category: 'frames', name: 'Permata', description: 'Cincin perak bertabur enam permata.', price: 20 },
  { id: 'api', category: 'frames', name: 'Api', description: 'Lidah api yang menyala di sekeliling.', price: 25 },
  { id: 'neon', category: 'frames', name: 'Neon', description: 'Cincin ganda cyan-magenta yang berpendar.', price: 25 },
  { id: 'mahkota', category: 'frames', name: 'Mahkota', description: 'Cincin emas dengan mahkota di atasnya.', price: 40 },
];

export const SHOP_ITEMS: { [C in ShopCategory]: readonly ShopItem<C>[] } = {
  faces: FACE_SETS,
  backs: CARD_BACKS,
  felts: FELTS,
  frames: FRAMES,
};

const CATEGORIES = Object.keys(SHOP_ITEMS) as ShopCategory[];

interface Saved {
  diamonds: number;
  /** Bought items as `category:id`. Free items are always owned. */
  owned: string[];
  equipped: EquippedItems;
}

const STORAGE_KEY = 'flash_poker_cosmetics';
const AWARDED_KEY = 'flash_poker_awarded';
const DEFAULT_EQUIPPED: EquippedItems = { faces: 'klasik', backs: 'klasik', felts: 'hijau', frames: 'polos' };
const DEFAULT: Saved = { diamonds: 0, owned: [], equipped: DEFAULT_EQUIPPED };

const itemKey = (category: ShopCategory, id: string) => `${category}:${id}`;

function findItem(category: ShopCategory, id: unknown): ShopItem | undefined {
  return (SHOP_ITEMS[category] as readonly ShopItem[]).find((item) => item.id === id);
}

function ownsIn(owned: readonly string[], category: ShopCategory, id: string): boolean {
  const item = findItem(category, id);
  return Boolean(item) && (item!.price === 0 || owned.includes(itemKey(category, id)));
}

function load(): Saved {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT;
    const parsed = JSON.parse(raw) as { diamonds?: unknown; owned?: unknown; equipped?: Record<string, unknown> };
    // Older saves listed J-Q-K sets by bare id.
    const owned = Array.isArray(parsed.owned)
      ? parsed.owned.filter((id): id is string => typeof id === 'string').map((id) => (id.includes(':') ? id : itemKey('faces', id)))
      : [];
    const equipped = { ...DEFAULT_EQUIPPED } as Record<ShopCategory, string>;
    for (const category of CATEGORIES) {
      const id = parsed.equipped?.[category];
      if (typeof id === 'string' && ownsIn(owned, category, id)) equipped[category] = id;
    }
    const diamonds = typeof parsed.diamonds === 'number' && parsed.diamonds >= 0 ? Math.floor(parsed.diamonds) : 0;
    return { diamonds, owned, equipped: equipped as unknown as EquippedItems };
  } catch {
    return DEFAULT;
  }
}

let state: Saved = typeof window !== 'undefined' ? load() : DEFAULT;
const listeners = new Set<() => void>();

/** The table felt is a page-wide colour, so it lives on <html data-felt>. */
function applyFelt(felt: FeltId): void {
  if (typeof document === 'undefined') return;
  if (felt === 'hijau') delete document.documentElement.dataset.felt;
  else document.documentElement.dataset.felt = felt;
}
applyFelt(state.equipped.felts);

function commit(next: Saved): void {
  state = next;
  applyFelt(state.equipped.felts);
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

export function useEquippedCardBack(): CardBackId {
  return useCosmetics().equipped.backs;
}

export function useEquippedFrame(): FrameId {
  return useCosmetics().equipped.frames;
}

export function isOwned(item: ShopItem): boolean {
  return ownsIn(state.owned, item.category, item.id);
}

/** Spend diamonds on an item; returns an error message or null on success. */
export function buyItem(item: ShopItem): string | null {
  if (isOwned(item)) return 'Item ini sudah Anda miliki.';
  if (state.diamonds < item.price) return 'Diamond tidak cukup.';
  commit({
    ...state,
    diamonds: state.diamonds - item.price,
    owned: [...state.owned, itemKey(item.category, item.id)],
  });
  return null;
}

/** Put on an owned item (replacing the one in its category). */
export function equipItem(item: ShopItem): void {
  if (!isOwned(item)) return;
  commit({ ...state, equipped: { ...state.equipped, [item.category]: item.id } });
}

export function equipFaceSet(id: FaceSetId): void {
  const item = findItem('faces', id);
  if (item) equipItem(item);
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

type SeatLook = { seatIndex: number } & PlayerLook;

/** Card back for a seat's face-down cards: the viewer's own equipped one, otherwise what that player shows. */
export function seatCardBack(seat: SeatLook | undefined, viewerSeatIndex: number): CardBackId | undefined {
  if (!seat || seat.seatIndex === viewerSeatIndex) return undefined;
  return seat.cardBack ?? 'klasik';
}

/** Avatar frame for a seat: the viewer's own equipped one, otherwise what that player shows. */
export function seatFrame(seat: SeatLook | undefined, viewerSeatIndex: number): FrameId {
  if (!seat) return 'polos';
  if (seat.seatIndex === viewerSeatIndex) return state.equipped.frames;
  return seat.frame ?? 'polos';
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

/** Add the equipped cosmetics to a create/join/reconnect message so other players see them. */
export function withEquippedLook<T extends object>(msg: T): T & PlayerLook {
  const { faces, backs, frames } = state.equipped;
  return {
    ...msg,
    ...(faces !== 'klasik' ? { faceSet: faces } : {}),
    ...(backs !== 'klasik' ? { cardBack: backs } : {}),
    ...(frames !== 'polos' ? { frame: frames } : {}),
  };
}

// ------------------------------------------------------------------ testing (admin panel)

/** Set the diamond balance directly. For testing only; diamonds live on this device anyway. */
export function adminSetDiamonds(value: number): void {
  const diamonds = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  commit({ ...state, diamonds });
}

export function adminAddDiamonds(amount: number): void {
  adminSetDiamonds(state.diamonds + amount);
}

/** Forget every bought item and go back to the free defaults (diamonds are kept). */
export function adminResetItems(): void {
  commit({ ...state, owned: [], equipped: DEFAULT_EQUIPPED });
}

export function formatDiamonds(value: number): string {
  return Math.floor(value).toLocaleString('id-ID');
}
