import type { ClientGameState, Combo } from '@capsa/shared';

export type SeatDirection = 'bottom' | 'left' | 'top' | 'right';

export interface ThrownCardTransform {
  offsetX: number;
  offsetY: number;
  rotateDeg: number;
  fromX: number;
  fromY: number;
  fromRotateDeg: number;
}

export interface TrickPileEntry {
  key: string;
  roundNumber: number;
  playIndex: number;
  seatIndex: number | null;
  combo: Combo;
}

const MAX_PILE_LAYERS = 4;

/**
 * Resolve clockwise table direction relative to the local viewer seat.
 */
export function getRelativeSeatDirection(
  seatIndex: number | null,
  viewerSeatIndex: number,
): SeatDirection {
  if (seatIndex === null) {
    return 'bottom';
  }
  const rel = ((seatIndex - viewerSeatIndex) % 4 + 4) % 4;
  if (rel === 0) return 'bottom';
  if (rel === 1) return 'left';
  if (rel === 2) return 'top';
  return 'right';
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Deterministic value in [-1, 1] for a given seed + channel.
 */
function seededSigned(seed: string, channel: string): number {
  const h = hashString(`${seed}:${channel}`);
  return (h / 0xffffffff) * 2 - 1;
}

function withMinMagnitude(value: number, minAbs: number): number {
  if (Math.abs(value) >= minAbs) {
    return value;
  }
  return value >= 0 ? minAbs : -minAbs;
}

/**
 * Compute deterministic messy throw offsets, tilt, and flying-in origin for a table card.
 */
export function getCardScatterTransform(
  cardId: string,
  playIndex: number,
  cardIndex: number,
  totalCards: number,
  direction: SeatDirection,
  isTopPlay: boolean,
): ThrownCardTransform {
  const seed = `${playIndex}:${cardIndex}:${totalCards}:${cardId}`;

  const rawRot = seededSigned(seed, 'rot');
  const rawX = seededSigned(seed, 'x');
  const rawY = seededSigned(seed, 'y');

  const rotateDeg = isTopPlay
    ? Number(withMinMagnitude(rawRot * 11, 2.8).toFixed(1))
    : Number(withMinMagnitude(rawRot * 21, 5.5).toFixed(1));

  let dirBiasX = 0;
  let dirBiasY = 0;
  let fromX = 0;
  let fromY = 0;

  switch (direction) {
    case 'bottom':
      dirBiasY = isTopPlay ? 2 : 6;
      fromX = Math.round(rawX * 24);
      fromY = 76;
      break;
    case 'left':
      dirBiasX = isTopPlay ? -2 : -10;
      fromX = -115;
      fromY = Math.round(rawY * 22);
      break;
    case 'top':
      dirBiasY = isTopPlay ? -2 : -8;
      fromX = Math.round(rawX * 24);
      fromY = -72;
      break;
    case 'right':
      dirBiasX = isTopPlay ? 2 : 10;
      fromX = 115;
      fromY = Math.round(rawY * 22);
      break;
  }

  const spreadBias = totalCards > 1 ? (cardIndex - (totalCards - 1) / 2) * 1.5 : 0;
  const offsetX = Math.round((isTopPlay ? rawX * 4 : rawX * 16) + dirBiasX);
  const offsetY = Math.round((isTopPlay ? rawY * 7 : rawY * 11) + dirBiasY + Math.abs(spreadBias));
  const fromRotateDeg = Number((rotateDeg + rawRot * 16).toFixed(1));

  return {
    offsetX,
    offsetY,
    rotateDeg,
    fromX,
    fromY,
    fromRotateDeg,
  };
}

export function getPlayKey(
  roundNumber: number,
  lastPlayedSeat: number | null,
  combo: Combo | null,
): string | null {
  if (!combo) {
    return null;
  }
  const cardIds = combo.cards.map((c) => c.id).join(',');
  return `${roundNumber}:${lastPlayedSeat ?? 'x'}:${combo.type}:${cardIds}`;
}

/**
 * Maintain a messy visual pile of plays within the current trick.
 */
export function updateTrickPile(
  prevPile: readonly TrickPileEntry[],
  state: ClientGameState,
): TrickPileEntry[] {
  const playKey = getPlayKey(state.roundNumber, state.lastPlayedSeat, state.lastPlayedCombo);
  if (!playKey || !state.lastPlayedCombo) {
    return prevPile.length === 0 ? (prevPile as TrickPileEntry[]) : [];
  }

  const lastEntry = prevPile[prevPile.length - 1];
  if (lastEntry && lastEntry.key === playKey) {
    return prevPile as TrickPileEntry[];
  }

  const sameRoundPile = prevPile.filter((entry) => entry.roundNumber === state.roundNumber);
  const nextPlayIndex =
    sameRoundPile.length > 0 ? sameRoundPile[sameRoundPile.length - 1]!.playIndex + 1 : 0;

  const nextPile = [
    ...sameRoundPile,
    {
      key: playKey,
      roundNumber: state.roundNumber,
      playIndex: nextPlayIndex,
      seatIndex: state.lastPlayedSeat,
      combo: state.lastPlayedCombo,
    },
  ];

  if (nextPile.length > MAX_PILE_LAYERS) {
    return nextPile.slice(nextPile.length - MAX_PILE_LAYERS);
  }

  return nextPile;
}
