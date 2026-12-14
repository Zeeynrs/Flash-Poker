import { randomInt, randomUUID } from 'node:crypto';
import type {
  BlackjackAction,
  BlackjackClientMessage,
  DominoClientMessage,
  EmoteEvent,
  EmoteRequest,
  HoldemAction,
  HoldemClientMessage,
  ClientGameState,
  PlayerLook,
  SuitMode,
} from '@capsa/shared';
import { isDominoTileId, isEmoteId, parsePlayerLook } from '@capsa/shared';

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MAX_PLAYER_NAME_LENGTH = 24;

/**
 * Trim, reject empty names, and clamp player nicknames to `MAX_PLAYER_NAME_LENGTH` characters.
 */
export function normalizePlayerName(rawName: string): string | null {
  const normalized = rawName.trim().slice(0, MAX_PLAYER_NAME_LENGTH).trim();
  return normalized.length > 0 ? normalized : null;
}

export type ClientToServerMessage =
  | EmoteRequest<'emote'>
  | ({ type: 'create_room'; playerName: string; suitMode?: SuitMode } & PlayerLook)
  | ({ type: 'join_room'; roomCode: string; playerName: string } & PlayerLook)
  | ({ type: 'reconnect_room'; roomCode: string; playerToken: string } & PlayerLook)
  | { type: 'add_bot'; seatIndex?: number }
  | { type: 'remove_bot'; seatIndex: number }
  | { type: 'set_suit_mode'; suitMode: SuitMode }
  | { type: 'start_game' }
  | { type: 'play_cards'; cardIds: string[] }
  | { type: 'pass_turn' }
  | { type: 'next_round' }
  | { type: 'return_to_waiting' }
  | { type: 'replace_disconnected_with_bot'; seatIndex: number }
  | { type: 'reset_scores' }
  | { type: 'leave_room' };

export type ServerToClientMessage =
  | EmoteEvent<'emote'>
  | {
      type: 'joined';
      roomCode: string;
      seatIndex: number;
      playerToken: string;
      isHost: boolean;
    }
  | { type: 'state'; state: ClientGameState }
  | { type: 'error'; message: string }
  | { type: 'room_closed'; reason: string };

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSuitMode(value: unknown): value is SuitMode {
  return value === 'ranked' || value === 'unranked';
}

function isIntegerNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

/** The look fields of an already-parsed join message, without its other fields. */
export function lookOf(msg: PlayerLook): PlayerLook {
  const look: PlayerLook = {};
  if (msg.faceSet) look.faceSet = msg.faceSet;
  if (msg.cardBack) look.cardBack = msg.cardBack;
  if (msg.frame) look.frame = msg.frame;
  return look;
}

/** Optional equipped cosmetics; unknown values are dropped rather than rejecting the message. */
function withLook(parsed: Record<string, unknown>): PlayerLook {
  return parsePlayerLook(parsed);
}

function parseEmote<T extends string>(type: T, { emote, megaGame }: Record<string, unknown>): EmoteRequest<T> | null {
  if (!isEmoteId(emote)) return null;
  if (megaGame === undefined) return { type, emote };
  if (!isIntegerNumber(megaGame) || megaGame < 1) return null;
  return { type, emote, megaGame };
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/**
 * Safely parse and validate a raw JSON WebSocket payload into a `ClientToServerMessage`.
 */
export function parseClientMessage(raw: string): ClientToServerMessage | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!isPlainRecord(parsed) || typeof parsed.type !== 'string') {
    return null;
  }

  switch (parsed.type) {
    case 'emote':
      return parseEmote(parsed.type, parsed);
    case 'create_room': {
      if (typeof parsed.playerName !== 'string') {
        return null;
      }
      const playerName = normalizePlayerName(parsed.playerName);
      if (!playerName) {
        return null;
      }
      if (parsed.suitMode !== undefined && !isSuitMode(parsed.suitMode)) {
        return null;
      }
      return {
        type: 'create_room',
        playerName,
        ...(parsed.suitMode !== undefined ? { suitMode: parsed.suitMode } : {}),
        ...withLook(parsed),
      };
    }

    case 'join_room': {
      if (typeof parsed.roomCode !== 'string' || typeof parsed.playerName !== 'string') {
        return null;
      }
      const playerName = normalizePlayerName(parsed.playerName);
      if (!playerName) {
        return null;
      }
      return {
        type: 'join_room',
        roomCode: parsed.roomCode,
        playerName,
        ...withLook(parsed),
      };
    }

    case 'reconnect_room': {
      if (typeof parsed.roomCode !== 'string' || typeof parsed.playerToken !== 'string') {
        return null;
      }
      return {
        type: 'reconnect_room',
        roomCode: parsed.roomCode,
        playerToken: parsed.playerToken,
        ...withLook(parsed),
      };
    }

    case 'add_bot': {
      if (parsed.seatIndex !== undefined && !isIntegerNumber(parsed.seatIndex)) {
        return null;
      }
      return parsed.seatIndex !== undefined
        ? { type: 'add_bot', seatIndex: parsed.seatIndex }
        : { type: 'add_bot' };
    }

    case 'remove_bot': {
      if (!isIntegerNumber(parsed.seatIndex)) {
        return null;
      }
      return { type: 'remove_bot', seatIndex: parsed.seatIndex };
    }

    case 'set_suit_mode': {
      if (!isSuitMode(parsed.suitMode)) {
        return null;
      }
      return { type: 'set_suit_mode', suitMode: parsed.suitMode };
    }

    case 'start_game':
      return { type: 'start_game' };

    case 'play_cards': {
      if (!isStringArray(parsed.cardIds)) {
        return null;
      }
      return { type: 'play_cards', cardIds: [...parsed.cardIds] };
    }

    case 'pass_turn':
      return { type: 'pass_turn' };

    case 'next_round':
      return { type: 'next_round' };

    case 'return_to_waiting':
      return { type: 'return_to_waiting' };

    case 'replace_disconnected_with_bot': {
      if (!isIntegerNumber(parsed.seatIndex)) {
        return null;
      }
      return { type: 'replace_disconnected_with_bot', seatIndex: parsed.seatIndex };
    }

    case 'reset_scores':
      return { type: 'reset_scores' };

    case 'leave_room':
      return { type: 'leave_room' };

    default:
      return null;
  }
}

/**
 * Generate a human-friendly room code excluding ambiguous characters (`0`, `O`, `1`, `I`).
 */
export function generateRoomCode(existing: { has(code: string): boolean }, length = 5): string {
  if (!Number.isInteger(length) || length < 1) {
    throw new Error(`Invalid room code length: ${length}`);
  }

  const maxAttempts = 10_000;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let code = '';
    for (let i = 0; i < length; i++) {
      const idx = randomInt(0, ROOM_CODE_ALPHABET.length);
      code += ROOM_CODE_ALPHABET[idx] ?? '';
    }
    if (!existing.has(code)) {
      return code;
    }
  }

  throw new Error('Failed to generate a unique room code.');
}

/**
 * Generate a cryptographically random reconnect token for a seated human player.
 */
export function generatePlayerToken(): string {
  return randomUUID();
}

const BLACKJACK_ACTIONS = new Set(['hit', 'stand', 'double', 'split']);

/**
 * Parse an online Blackjack message (`bj_*`). Returns null for anything malformed.
 */
export function parseBlackjackMessage(raw: string): BlackjackClientMessage | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPlainRecord(parsed) || typeof parsed.type !== 'string') return null;

  switch (parsed.type) {
    case 'bj_emote':
      return parseEmote(parsed.type, parsed);
    case 'bj_create': {
      if (typeof parsed.playerName !== 'string') return null;
      const playerName = normalizePlayerName(parsed.playerName);
      return playerName ? { type: 'bj_create', playerName, ...withLook(parsed) } : null;
    }
    case 'bj_join': {
      if (typeof parsed.roomCode !== 'string' || typeof parsed.playerName !== 'string') return null;
      const playerName = normalizePlayerName(parsed.playerName);
      return playerName ? { type: 'bj_join', roomCode: parsed.roomCode, playerName, ...withLook(parsed) } : null;
    }
    case 'bj_reconnect':
      if (typeof parsed.roomCode !== 'string' || typeof parsed.playerToken !== 'string') return null;
      return {
        type: 'bj_reconnect',
        roomCode: parsed.roomCode,
        playerToken: parsed.playerToken,
        ...withLook(parsed),
      };
    case 'bj_add_bot':
      if (parsed.seatIndex !== undefined && !isIntegerNumber(parsed.seatIndex)) return null;
      return parsed.seatIndex !== undefined
        ? { type: 'bj_add_bot', seatIndex: parsed.seatIndex }
        : { type: 'bj_add_bot' };
    case 'bj_remove_bot':
      return isIntegerNumber(parsed.seatIndex) ? { type: 'bj_remove_bot', seatIndex: parsed.seatIndex } : null;
    case 'bj_start':
      return { type: 'bj_start' };
    case 'bj_bet':
      return isIntegerNumber(parsed.amount) ? { type: 'bj_bet', amount: parsed.amount } : null;
    case 'bj_action':
      return typeof parsed.action === 'string' && BLACKJACK_ACTIONS.has(parsed.action)
        ? { type: 'bj_action', action: parsed.action as BlackjackAction }
        : null;
    case 'bj_rebuy':
      return { type: 'bj_rebuy' };
    case 'bj_leave':
      return { type: 'bj_leave' };
    default:
      return null;
  }
}

export function isBlackjackMessageType(raw: string): boolean {
  return /^\s*\{[^]*"type"\s*:\s*"bj_/.test(raw);
}


function parseHoldemAction(value: unknown): HoldemAction | null {
  if (!isPlainRecord(value) || typeof value.type !== 'string') return null;
  if (value.type === 'fold' || value.type === 'check' || value.type === 'call') return { type: value.type };
  if (value.type === 'raise' && isIntegerNumber(value.to) && value.to > 0) return { type: 'raise', to: value.to };
  return null;
}

/**
 * Parse an online Texas Hold'em message (`he_*`). Returns null for anything malformed.
 */
export function parseHoldemMessage(raw: string): HoldemClientMessage | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPlainRecord(parsed) || typeof parsed.type !== 'string') return null;

  switch (parsed.type) {
    case 'he_emote':
      return parseEmote(parsed.type, parsed);
    case 'he_create': {
      if (typeof parsed.playerName !== 'string') return null;
      const playerName = normalizePlayerName(parsed.playerName);
      return playerName ? { type: 'he_create', playerName, ...withLook(parsed) } : null;
    }
    case 'he_join': {
      if (typeof parsed.roomCode !== 'string' || typeof parsed.playerName !== 'string') return null;
      const playerName = normalizePlayerName(parsed.playerName);
      return playerName ? { type: 'he_join', roomCode: parsed.roomCode, playerName, ...withLook(parsed) } : null;
    }
    case 'he_reconnect':
      if (typeof parsed.roomCode !== 'string' || typeof parsed.playerToken !== 'string') return null;
      return {
        type: 'he_reconnect',
        roomCode: parsed.roomCode,
        playerToken: parsed.playerToken,
        ...withLook(parsed),
      };
    case 'he_add_bot':
      if (parsed.seatIndex !== undefined && !isIntegerNumber(parsed.seatIndex)) return null;
      return parsed.seatIndex !== undefined
        ? { type: 'he_add_bot', seatIndex: parsed.seatIndex }
        : { type: 'he_add_bot' };
    case 'he_remove_bot':
      return isIntegerNumber(parsed.seatIndex) ? { type: 'he_remove_bot', seatIndex: parsed.seatIndex } : null;
    case 'he_start':
      return { type: 'he_start' };
    case 'he_action': {
      const action = parseHoldemAction(parsed.action);
      return action ? { type: 'he_action', action } : null;
    }
    case 'he_rebuy':
      return { type: 'he_rebuy' };
    case 'he_leave':
      return { type: 'he_leave' };
    default:
      return null;
  }
}

export function isHoldemMessageType(raw: string): boolean {
  return /^\s*\{[^]*"type"\s*:\s*"he_/.test(raw);
}

/**
 * Parse an online Gaple message (`do_*`). Returns null for anything malformed.
 */
export function parseDominoMessage(raw: string): DominoClientMessage | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPlainRecord(parsed) || typeof parsed.type !== 'string') return null;

  switch (parsed.type) {
    case 'do_emote':
      return parseEmote(parsed.type, parsed);
    case 'do_create': {
      if (typeof parsed.playerName !== 'string') return null;
      const playerName = normalizePlayerName(parsed.playerName);
      return playerName ? { type: 'do_create', playerName, ...withLook(parsed) } : null;
    }
    case 'do_join': {
      if (typeof parsed.roomCode !== 'string' || typeof parsed.playerName !== 'string') return null;
      const playerName = normalizePlayerName(parsed.playerName);
      return playerName ? { type: 'do_join', roomCode: parsed.roomCode, playerName, ...withLook(parsed) } : null;
    }
    case 'do_reconnect':
      if (typeof parsed.roomCode !== 'string' || typeof parsed.playerToken !== 'string') return null;
      return {
        type: 'do_reconnect',
        roomCode: parsed.roomCode,
        playerToken: parsed.playerToken,
        ...withLook(parsed),
      };
    case 'do_add_bot':
      if (parsed.seatIndex !== undefined && !isIntegerNumber(parsed.seatIndex)) return null;
      return parsed.seatIndex !== undefined
        ? { type: 'do_add_bot', seatIndex: parsed.seatIndex }
        : { type: 'do_add_bot' };
    case 'do_remove_bot':
      return isIntegerNumber(parsed.seatIndex) ? { type: 'do_remove_bot', seatIndex: parsed.seatIndex } : null;
    case 'do_start':
      return { type: 'do_start' };
    case 'do_move': {
      const move = parsed.move;
      if (!isPlainRecord(move) || !isDominoTileId(move.tileId)) return null;
      if (move.side !== 'left' && move.side !== 'right') return null;
      return { type: 'do_move', move: { tileId: move.tileId, side: move.side } };
    }
    case 'do_to_waiting':
      return { type: 'do_to_waiting' };
    case 'do_leave':
      return { type: 'do_leave' };
    default:
      return null;
  }
}

export function isDominoMessageType(raw: string): boolean {
  return /^\s*\{[^]*"type"\s*:\s*"do_/.test(raw);
}
