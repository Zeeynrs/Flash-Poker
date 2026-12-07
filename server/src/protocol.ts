import { randomInt, randomUUID } from 'node:crypto';
import type { ClientGameState, SuitMode } from '@capsa/shared';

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
  | { type: 'create_room'; playerName: string; suitMode?: SuitMode }
  | { type: 'join_room'; roomCode: string; playerName: string }
  | { type: 'reconnect_room'; roomCode: string; playerToken: string }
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
      return parsed.suitMode !== undefined
        ? { type: 'create_room', playerName, suitMode: parsed.suitMode }
        : { type: 'create_room', playerName };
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
export function generateRoomCode(existing: ReadonlySet<string>, length = 5): string {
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
