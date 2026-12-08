/** J-Q-K artwork sets a player can own and show to others at the table. */
export const FACE_SET_IDS = ['klasik', 'kerajaan', 'wayang', 'hewan', 'neon'] as const;
export type FaceSetId = (typeof FACE_SET_IDS)[number];

/** Card back designs; `klasik` follows the active theme. */
export const CARD_BACK_IDS = ['klasik', 'biru', 'kawung', 'emas', 'galaksi'] as const;
export type CardBackId = (typeof CARD_BACK_IDS)[number];

/** Frames drawn around a player's avatar; `polos` is none. */
export const FRAME_IDS = ['polos', 'emas', 'permata', 'api', 'neon', 'mahkota'] as const;
export type FrameId = (typeof FRAME_IDS)[number];

/** The cosmetics a player shows to the rest of the table. Absent fields mean the plain default. */
export interface PlayerLook {
  faceSet?: FaceSetId;
  cardBack?: CardBackId;
  frame?: FrameId;
}

function oneOf<T extends string>(ids: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (ids as readonly string[]).includes(value);
}

export function isFaceSetId(value: unknown): value is FaceSetId {
  return oneOf(FACE_SET_IDS, value);
}

/** Validate a face set sent by a client; anything unknown is ignored. */
export function parseFaceSet(value: unknown): FaceSetId | undefined {
  return isFaceSetId(value) && value !== 'klasik' ? value : undefined;
}

/** Validate the look fields of a client message; unknown or default values are dropped. */
export function parsePlayerLook(raw: { faceSet?: unknown; cardBack?: unknown; frame?: unknown }): PlayerLook {
  const look: PlayerLook = {};
  const faceSet = parseFaceSet(raw.faceSet);
  if (faceSet) look.faceSet = faceSet;
  if (oneOf(CARD_BACK_IDS, raw.cardBack) && raw.cardBack !== 'klasik') look.cardBack = raw.cardBack;
  if (oneOf(FRAME_IDS, raw.frame) && raw.frame !== 'polos') look.frame = raw.frame;
  return look;
}
