import { useSyncExternalStore } from 'react';

export type ThemeId = 'klasik' | 'malam' | 'cerah';

export interface ThemeInfo {
  id: ThemeId;
  name: string;
  description: string;
  /** Browser UI colour (address bar on phones). */
  metaColor: string;
}

export const THEMES: readonly ThemeInfo[] = [
  {
    id: 'klasik',
    name: 'Felt Klasik',
    description: 'Meja oval felt hijau berbingkai kayu, aksen emas.',
    metaColor: '#0a1f15',
  },
  {
    id: 'malam',
    name: 'Kasino Malam',
    description: 'Gelap dan modern, aksen amber, panel info samping.',
    metaColor: '#0c0f14',
  },
  {
    id: 'cerah',
    name: 'Santai Cerah',
    description: 'Terang dan kasual, garis tebal, tombol besar.',
    metaColor: '#dff0ea',
  },
];

export const DEFAULT_THEME: ThemeId = 'klasik';
const STORAGE_KEY = 'capsa_banting_theme';

export function isThemeId(value: unknown): value is ThemeId {
  return value === 'klasik' || value === 'malam' || value === 'cerah';
}

function readStoredTheme(): ThemeId {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isThemeId(stored) ? stored : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

function applyTheme(theme: ThemeId): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  const info = THEMES.find((t) => t.id === theme);
  if (meta && info) meta.setAttribute('content', info.metaColor);
}

let currentTheme: ThemeId = typeof window !== 'undefined' ? readStoredTheme() : DEFAULT_THEME;
const listeners = new Set<() => void>();

if (typeof window !== 'undefined') {
  applyTheme(currentTheme);
}

export function getTheme(): ThemeId {
  return currentTheme;
}

export function setTheme(theme: ThemeId): void {
  if (theme === currentTheme) return;
  currentTheme = theme;
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Storage may be unavailable (private mode); the theme still applies for this visit.
  }
  applyTheme(theme);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTheme(): [ThemeId, (theme: ThemeId) => void] {
  const theme = useSyncExternalStore(subscribe, getTheme, () => DEFAULT_THEME);
  return [theme, setTheme];
}
