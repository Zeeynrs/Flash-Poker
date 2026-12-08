import { beforeEach, describe, expect, it, vi } from 'vitest';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

async function freshStore() {
  vi.resetModules();
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: memoryStorage(),
    sessionStorage: memoryStorage(),
  };
  return import('../src/cosmetics/store');
}

describe('cosmetics store', () => {
  beforeEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it('starts with the free klasik set equipped and no diamonds', async () => {
    const store = await freshStore();
    const s = store.getCosmetics();
    expect(s.diamonds).toBe(0);
    expect(s.owned).toContain('klasik');
    expect(s.equipped.faces).toBe('klasik');
  });

  it('pays each win once, then lets the player buy and equip a skin', async () => {
    const store = await freshStore();
    const awards: number[] = [];
    store.onDiamondAward((a) => awards.push(a.amount));

    for (let i = 0; i < 4; i++) expect(store.awardDiamonds(`win-${i}`, 5, 'test')).toBe(true);
    // The same win key is never paid twice.
    expect(store.awardDiamonds('win-3', 5, 'test')).toBe(false);
    expect(store.getCosmetics().diamonds).toBe(20);
    expect(awards).toHaveLength(4);

    const neon = store.FACE_SETS.find((i) => i.id === 'neon')!;
    expect(store.buyItem(neon)).toBe('Diamond tidak cukup.');

    const kerajaan = store.FACE_SETS.find((i) => i.id === 'kerajaan')!;
    expect(store.buyItem(kerajaan)).toBeNull();
    expect(store.getCosmetics().diamonds).toBe(5);
    expect(store.buyItem(kerajaan)).toBe('Item ini sudah Anda miliki.');

    store.equipFaceSet('kerajaan');
    expect(store.getCosmetics().equipped.faces).toBe('kerajaan');
    // Cannot equip what you do not own.
    store.equipFaceSet('neon');
    expect(store.getCosmetics().equipped.faces).toBe('kerajaan');
  });

  it('keeps purchases across reloads', async () => {
    const store = await freshStore();
    const storage = (globalThis as unknown as { window: { localStorage: Storage } }).window.localStorage;
    store.awardDiamonds('a', 20, 'test');
    store.buyItem(store.FACE_SETS.find((i) => i.id === 'wayang')!);
    store.equipFaceSet('wayang');
    const saved = storage.getItem('flash_poker_cosmetics');

    vi.resetModules();
    (globalThis as unknown as { window: unknown }).window = {
      localStorage: memoryStorage(),
      sessionStorage: memoryStorage(),
    };
    (globalThis as unknown as { window: { localStorage: Storage } }).window.localStorage.setItem(
      'flash_poker_cosmetics',
      saved!,
    );
    const reloaded = await import('../src/cosmetics/store');
    expect(reloaded.getCosmetics()).toMatchObject({ diamonds: 0, equipped: { faces: 'wayang' } });
    expect(reloaded.getCosmetics().owned).toContain('wayang');
  });
});
