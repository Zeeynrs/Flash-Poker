import { useSyncExternalStore } from 'react';

export type SoundKind =
  | 'play'
  | 'bomb'
  | 'pass'
  | 'turn'
  | 'finish'
  | 'tick'
  | 'select'
  | 'flick'
  | 'sweep'
  | 'domino'
  | 'chips'
  | 'win'
  | 'bigwin';

const STORAGE_KEY = 'capsa_banting_sound';

function readStoredEnabled(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

let enabled = typeof window !== 'undefined' ? readStoredEnabled() : true;
const listeners = new Set<() => void>();
let ctx: AudioContext | null = null;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isSoundEnabled(): boolean {
  return enabled;
}

export function setSoundEnabled(next: boolean): void {
  if (next === enabled) return;
  enabled = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off');
  } catch {
    // Ignore storage errors.
  }
  for (const listener of listeners) listener();
}

export function useSoundEnabled(): [boolean, (next: boolean) => void] {
  const value = useSyncExternalStore(subscribe, isSoundEnabled, () => true);
  return [value, setSoundEnabled];
}

/** Create/resume the AudioContext from a user gesture so later sounds are allowed to play. */
export function unlockAudio(): void {
  if (typeof window === 'undefined') return;
  const AudioCtor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return;
  if (!ctx) {
    try {
      ctx = new AudioCtor();
    } catch {
      ctx = null;
      return;
    }
  }
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => undefined);
  }
}

function tone(
  audio: AudioContext,
  start: number,
  freq: number,
  duration: number,
  volume: number,
  type: OscillatorType = 'sine',
  endFreq?: number,
): void {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
  }
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(audio.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

function noise(audio: AudioContext, start: number, duration: number, volume: number, cutoff: number): void {
  const length = Math.max(1, Math.floor(audio.sampleRate * duration));
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  }
  const src = audio.createBufferSource();
  src.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  const gain = audio.createGain();
  gain.gain.value = volume;
  src.connect(filter).connect(gain).connect(audio.destination);
  src.start(start);
}

/** Play a short synthesized effect; silently does nothing when muted or audio is unavailable. */
export function playSound(kind: SoundKind): void {
  if (!enabled || !ctx || ctx.state !== 'running') return;
  const audio = ctx;
  const t = audio.currentTime + 0.01;
  switch (kind) {
    case 'select':
      tone(audio, t, 1800, 0.03, 0.04, 'triangle');
      break;
    case 'play':
      noise(audio, t, 0.07, 0.35, 2400);
      tone(audio, t, 150, 0.14, 0.35, 'sine', 60);
      break;
    case 'bomb':
      noise(audio, t, 0.3, 0.5, 1200);
      tone(audio, t, 90, 0.4, 0.5, 'sine', 35);
      tone(audio, t + 0.05, 220, 0.25, 0.12, 'sawtooth', 80);
      break;
    case 'pass':
      tone(audio, t, 520, 0.09, 0.08, 'sine');
      tone(audio, t + 0.09, 390, 0.12, 0.07, 'sine');
      break;
    case 'turn':
      tone(audio, t, 660, 0.12, 0.12, 'triangle');
      tone(audio, t + 0.11, 880, 0.18, 0.12, 'triangle');
      break;
    case 'finish':
      [523, 659, 784, 1046].forEach((f, i) => tone(audio, t + i * 0.09, f, 0.2, 0.12, 'triangle'));
      break;
    case 'flick':
      noise(audio, t, 0.05, 0.22, 5200);
      tone(audio, t, 420, 0.06, 0.08, 'triangle', 260);
      break;
    case 'sweep':
      noise(audio, t, 0.28, 0.18, 1800);
      tone(audio, t, 300, 0.3, 0.05, 'sine', 900);
      break;
    case 'tick':
      tone(audio, t, 1000, 0.04, 0.05, 'square');
      break;
    case 'domino':
      // A tile clacked down on the table.
      noise(audio, t, 0.035, 0.4, 3400);
      tone(audio, t, 620, 0.05, 0.16, 'triangle', 240);
      tone(audio, t + 0.045, 480, 0.04, 0.07, 'triangle', 210);
      break;
    case 'chips':
      // A handful of chips clinking together.
      for (let i = 0; i < 9; i++) {
        tone(audio, t + 0.1 + i * 0.06, 2600 + ((i * 613) % 1500), 0.05, 0.045, 'triangle');
        noise(audio, t + 0.1 + i * 0.06, 0.02, 0.07, 6500);
      }
      break;
    case 'win':
      // Rising arpeggio, a held major chord and a sprinkle of coin chimes.
      [523, 659, 784, 1046].forEach((f, i) => tone(audio, t + i * 0.08, f, 0.18, 0.13, 'triangle'));
      [1046, 1318, 1568].forEach((f) => tone(audio, t + 0.34, f, 0.6, 0.06, 'triangle'));
      [2093, 2637, 3136, 2637, 3520].forEach((f, i) => tone(audio, t + 0.42 + i * 0.07, f, 0.09, 0.03, 'sine'));
      break;
    case 'bigwin':
      // Two-step fanfare ending on a bright chord, with a shimmer of falling coins.
      [392, 523, 659, 784].forEach((f, i) => tone(audio, t + i * 0.07, f, 0.16, 0.12, 'triangle'));
      [523, 659, 784, 1046].forEach((f, i) => tone(audio, t + 0.36 + i * 0.08, f, 0.2, 0.13, 'triangle'));
      [1046, 1318, 1568, 2093].forEach((f) => tone(audio, t + 0.7, f, 0.9, 0.05, 'triangle'));
      noise(audio, t + 0.7, 0.8, 0.05, 7000);
      for (let i = 0; i < 8; i++) tone(audio, t + 0.75 + i * 0.08, 2400 + ((i * 377) % 1400), 0.08, 0.03, 'sine');
      break;
  }
}
