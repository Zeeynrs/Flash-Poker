export const EMOTES = {
  laugh: 'WKWK',
  smug: 'Segitu?',
  rage: 'Panas?',
  cry: 'Nangis?',
  sleep: 'Lama!',
  cool: 'EZ!',
  tease: 'Kena!',
  star: 'GG!',
} as const;

export type EmoteId = keyof typeof EMOTES;
export const EMOTE_COOLDOWN_MS = 3000;

export function isEmoteId(value: unknown): value is EmoteId {
  return typeof value === 'string' && Object.hasOwn(EMOTES, value);
}

/** Viewer-only status, restored with the table snapshot on reconnect. */
export interface MegaEmoteState {
  game: number;
  used: boolean;
}

/** Only Mega requests include the game number, so late packets cannot spend the next game's use. */
export type EmoteRequest<T extends string> = { type: T; emote: EmoteId; megaGame?: number };
export type EmoteEvent<T extends string = string> = EmoteRequest<T> & { seatIndex: number };
