import type { EmoteEvent, EmoteRequest, MegaEmoteState } from './emotes';
import type { BlackjackAction, BlackjackHand } from './blackjack';
import type { CardBackId, FaceSetId, FrameId, PlayerLook } from './cosmetics';
import type { Card } from './types';

/** Online Blackjack table (server authoritative). Everyone gets the same table stack. */

export const BJ_TABLE_SEATS = 3;
export const BJ_STARTING_STACK = 1_000;
export const BJ_MIN_BET = 10;

export type BlackjackTablePhase = 'waiting' | 'betting' | 'playing' | 'dealer' | 'settled';
export type BlackjackTimerKind = 'bet' | 'turn' | 'next';

export interface BlackjackTableSeat {
  seatIndex: number;
  isEmpty: boolean;
  name: string;
  isBot: boolean;
  connected: boolean;
  /** Chips not currently on the table. */
  stack: number;
  /** How many times this seat refilled its stack (shown on the scoreboard). */
  rebuys: number;
  /** Bet placed during the betting phase, or null if not yet. */
  pendingBet: number | null;
  /** True when the seat has hands in the current round. */
  inRound: boolean;
  hands: BlackjackHand[];
  activeHand: number;
  /** J-Q-K artwork the player at this seat has equipped (absent = plain). */
  faceSet?: FaceSetId;
  /** Card back design shown on this player's face-down cards (absent = theme default). */
  cardBack?: CardBackId;
  /** Frame around this player's avatar (absent = none). */
  frame?: FrameId;
}

export interface BlackjackTableState {
  megaEmote?: MegaEmoteState;
  roomCode: string;
  hostSeat: number;
  viewerSeatIndex: number;
  phase: BlackjackTablePhase;
  roundNumber: number;
  seats: BlackjackTableSeat[];
  /** Dealer cards; `null` is the face-down hole card (never sent before it is revealed). */
  dealer: (Card | null)[];
  dealerBlackjack: boolean;
  /** Table seat index whose turn it is. */
  turnSeat: number | null;
  timerKind: BlackjackTimerKind | null;
  timerRemainingMs: number | null;
  timerLimitMs: number | null;
  minBet: number;
  startingStack: number;
}

export type BlackjackClientMessage =
  | EmoteRequest<'bj_emote'>
  | { type: 'bj_create'; playerName: string } & PlayerLook
  | { type: 'bj_join'; roomCode: string; playerName: string } & PlayerLook
  | { type: 'bj_reconnect'; roomCode: string; playerToken: string } & PlayerLook
  | { type: 'bj_add_bot'; seatIndex?: number }
  | { type: 'bj_remove_bot'; seatIndex: number }
  | { type: 'bj_start' }
  | { type: 'bj_bet'; amount: number }
  | { type: 'bj_action'; action: BlackjackAction }
  | { type: 'bj_rebuy' }
  | { type: 'bj_leave' };

export type BlackjackServerMessage =
  | EmoteEvent<'bj_emote'>
  | { type: 'bj_joined'; roomCode: string; seatIndex: number; playerToken: string; isHost: boolean }
  | { type: 'bj_state'; state: BlackjackTableState }
  | { type: 'bj_error'; message: string }
  | { type: 'bj_room_closed'; reason: string };
