/** J-Q-K artwork sets a player can own and show to others at the table. */
export const FACE_SET_IDS = ['klasik', 'kerajaan', 'wayang', 'hewan', 'neon'] as const;

export type FaceSetId = (typeof FACE_SET_IDS)[number];

export function isFaceSetId(value: unknown): value is FaceSetId {
  return typeof value === 'string' && (FACE_SET_IDS as readonly string[]).includes(value);
}

/** Validate a face set sent by a client; anything unknown is ignored. */
export function parseFaceSet(value: unknown): FaceSetId | undefined {
  return isFaceSetId(value) && value !== 'klasik' ? value : undefined;
}
