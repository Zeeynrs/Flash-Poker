import type { MegaEmoteState } from './emotes';
import type { CardBackId, FaceSetId, FrameId } from './cosmetics';

export type Suit = 'D' | 'C' | 'H' | 'S';

/**
 * Card rank ordered by Capsa Banting strength:
 * 3..10, 11=J, 12=Q, 13=K, 14=A, 15=2.
 */
export type Rank = 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15;

export interface Card {
  /** Canonical identifier in `<rankLabel><suit>` format (e.g. `'3S'`, `'10H'`, `'JD'`, `'2H'`). */
  id: string;
  rank: Rank;
  suit: Suit;
}

export type SuitMode = 'ranked' | 'unranked';

export type ComboType =
  | 'single'
  | 'pair'
  | 'tris'
  | 'straight_3'
  | 'full_house'
  | 'straight_flush_pair'
  | 'four_kind'
  | 'straight_flush';

export interface Combo {
  type: ComboType;
  cards: Card[];
  primaryRank: Rank;
  primarySuit: Suit;
  tieBreakerRanks: Rank[];
  /** Relative sequence order for circular 5-card Straight Flush runs (5..17). */
  sequenceOrder?: number;
  /** True when a 5-card Straight Flush bridges rank `2` and rank `3`. */
  connectsTwoAndThree?: boolean;
}

export type RoundPhase = 'playing' | 'round_end';

export type RoomPhase = 'waiting' | 'playing' | 'round_end';

export interface SeatSnapshot {
  seatIndex: number;
  name: string;
  isBot: boolean;
  temporaryBot: boolean;
  connected: boolean;
  cardCount: number;
  passedThisTrick: boolean;
  cumulativeScore: number;
  isEmpty?: boolean;
  finishRank?: 1 | 2 | 3 | 4 | null;
  /** Set when the round ended because a single 2 was bombed. */
  bombRole?: BombRole | null;
  /** J-Q-K artwork the player at this seat has equipped (absent = plain). */
  faceSet?: FaceSetId;
  /** Card back design shown on this player's face-down cards (absent = theme default). */
  cardBack?: CardBackId;
  /** Frame around this player's avatar (absent = none). */
  frame?: FrameId;
}

export type BombRole = 'bomber' | 'bombed';

export interface RoundEndPlayerResult {
  seatIndex: number;
  name: string;
  isBot: boolean;
  /** Finishing place; null for players without a place in a round that ended by a bomb. */
  finishRank: 1 | 2 | 3 | 4 | null;
  bombRole?: BombRole | null;
  remainingCards: Card[];
  remainingCount: number;
  multiplier: 0 | 1 | 2 | 3;
  roundDelta: number;
  cumulativeScore: number;
}

export interface RoundEndSummary {
  roundNumber: number;
  winnerSeat: number;
  winnerName: string;
  roundHadBomb: boolean;
  /** Present when the round ended immediately because `bombedSeat`'s single 2 was bombed. */
  bombEnd?: { bomberSeat: number; bombedSeat: number } | null;
  results: RoundEndPlayerResult[];
}

export interface ClientGameState {
  megaEmote?: MegaEmoteState;
  mode: 'solo' | 'multiplayer';
  roomCode: string | null;
  roomPhase: RoomPhase;
  hostSeat: number;
  viewerSeatIndex: number;
  suitMode: SuitMode;
  roundNumber: number;
  phase: RoundPhase;
  seats: SeatSnapshot[];
  hand: Card[];
  currentTurnSeat: number;
  lastPlayedSeat: number | null;
  lastPlayedCombo: Combo | null;
  collectThreesApplied: boolean;
  collectedThrees: { seatIndex: number; cards: Card[] }[];
  starterReason: '3S' | 'prev_winner';
  starterSeat: number;
  roundHadBomb: boolean;
  twoDemoted: boolean;
  finishOrder: number[];
  winnerSeat: number | null;
  lastActionLabel: string | null;
  roundSummary: RoundEndSummary | null;
  /** Per-turn time limit (ms) while a turn timer runs for `currentTurnSeat`, else null/absent. */
  turnTimeLimitMs?: number | null;
  /** Remaining time (ms) of the current turn at the moment this snapshot was produced. */
  turnRemainingMs?: number | null;
}

export interface RoomConfig {
  suitMode: SuitMode;
}
