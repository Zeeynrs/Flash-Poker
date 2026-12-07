import type { NetworkInterfaceInfo } from 'node:os';
import { describe, expect, it } from 'vitest';
import {
  MAX_PLAYER_NAME_LENGTH,
  ROOM_CODE_ALPHABET,
  generatePlayerToken,
  generateRoomCode,
  normalizePlayerName,
  parseClientMessage,
  type ClientToServerMessage,
} from '../src/protocol';
import { getLanUrls } from '../src/network';

describe('server protocol helpers', () => {
  describe('generateRoomCode', () => {
    it('generates 5-character codes excluding 0, O, 1, and I', () => {
      const existing = new Set<string>();
      for (let i = 0; i < 200; i++) {
        const code = generateRoomCode(existing);
        expect(code).toHaveLength(5);
        expect(code).not.toMatch(/[0O1I]/);
        for (const ch of code) {
          expect(ROOM_CODE_ALPHABET.includes(ch)).toBe(true);
        }
        expect(existing.has(code)).toBe(false);
        existing.add(code);
      }
    });

    it('avoids collisions against an existing room code set', () => {
      const alphabetChars = ROOM_CODE_ALPHABET.split('');
      const lastChar = alphabetChars[alphabetChars.length - 1]!;
      const existing = new Set(alphabetChars.slice(0, -1));

      const code = generateRoomCode(existing, 1);
      expect(code).toBe(lastChar);
    });
  });

  describe('generatePlayerToken', () => {
    it('generates non-empty unique tokens', () => {
      const tokens = new Set<string>();
      for (let i = 0; i < 50; i++) {
        const token = generatePlayerToken();
        expect(typeof token).toBe('string');
        expect(token.length).toBeGreaterThanOrEqual(16);
        expect(tokens.has(token)).toBe(false);
        tokens.add(token);
      }
    });
  });

  describe('parseClientMessage', () => {
    it('parses all valid client-to-server message variants and strips unexpected fields', () => {
      const samples: ClientToServerMessage[] = [
        { type: 'create_room', playerName: 'Andi', suitMode: 'unranked' },
        { type: 'create_room', playerName: 'Budi' },
        { type: 'join_room', roomCode: 'ABCD2', playerName: 'Citra' },
        { type: 'reconnect_room', roomCode: 'ABCD2', playerToken: 'tok-123' },
        { type: 'add_bot' },
        { type: 'add_bot', seatIndex: 2 },
        { type: 'remove_bot', seatIndex: 3 },
        { type: 'set_suit_mode', suitMode: 'ranked' },
        { type: 'start_game' },
        { type: 'play_cards', cardIds: ['4D', '4C'] },
        { type: 'pass_turn' },
        { type: 'next_round' },
        { type: 'return_to_waiting' },
        { type: 'replace_disconnected_with_bot', seatIndex: 1 },
        { type: 'reset_scores' },
        { type: 'leave_room' },
      ];

      for (const msg of samples) {
        const parsed = parseClientMessage(JSON.stringify({ ...msg, extraNoise: 'ignore-me' }));
        expect(parsed).toEqual(msg);
      }
    });

    it('returns null for malformed JSON, unknown message types, and invalid field types', () => {
      const invalidInputs = [
        'not-json{',
        'null',
        '[]',
        '"hello"',
        '{}',
        JSON.stringify({ type: 'unknown_action' }),
        JSON.stringify({ type: 'create_room', playerName: 123 }),
        JSON.stringify({ type: 'create_room', playerName: '   ' }),
        JSON.stringify({ type: 'create_room', playerName: 'Andi', suitMode: 'weird' }),
        JSON.stringify({ type: 'join_room', roomCode: 'ABCD2' }),
        JSON.stringify({ type: 'join_room', roomCode: 'ABCD2', playerName: '\t\n  ' }),
        JSON.stringify({ type: 'reconnect_room', roomCode: 123, playerToken: 'abc' }),
        JSON.stringify({ type: 'add_bot', seatIndex: '1' }),
        JSON.stringify({ type: 'add_bot', seatIndex: 1.5 }),
        JSON.stringify({ type: 'remove_bot' }),
        JSON.stringify({ type: 'set_suit_mode', suitMode: 'classic' }),
        JSON.stringify({ type: 'play_cards', cardIds: [123] }),
        JSON.stringify({ type: 'play_cards', cardIds: '3S' }),
        JSON.stringify({ type: 'replace_disconnected_with_bot', seatIndex: '2' }),
      ];

      for (const raw of invalidInputs) {
        expect(parseClientMessage(raw)).toBeNull();
      }
    });

    it('trims and clamps playerName to MAX_PLAYER_NAME_LENGTH (24)', () => {
      const longName = `   ${'Abcdefghij'.repeat(4)}   `;
      const parsedCreate = parseClientMessage(
        JSON.stringify({ type: 'create_room', playerName: longName }),
      );
      expect(parsedCreate).toEqual({
        type: 'create_room',
        playerName: 'Abcdefghij'.repeat(2) + 'Abcd',
      });
      expect(
        parsedCreate?.type === 'create_room' ? parsedCreate.playerName.length : 0,
      ).toBe(MAX_PLAYER_NAME_LENGTH);

      const parsedJoin = parseClientMessage(
        JSON.stringify({ type: 'join_room', roomCode: 'ABCD2', playerName: '  Budi  ' }),
      );
      expect(parsedJoin).toEqual({
        type: 'join_room',
        roomCode: 'ABCD2',
        playerName: 'Budi',
      });

      expect(normalizePlayerName('   ')).toBeNull();
      expect(normalizePlayerName('  Sari  ')).toBe('Sari');
      expect(normalizePlayerName('X'.repeat(40))).toBe('X'.repeat(24));
    });
  });

  describe('getLanUrls', () => {
    it('extracts non-internal IPv4 interface addresses formatted as http://<ip>:<port>', () => {
      const fakeInterfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = {
        lo: [
          {
            address: '127.0.0.1',
            netmask: '255.0.0.0',
            family: 'IPv4',
            mac: '00:00:00:00:00:00',
            internal: true,
            cidr: '127.0.0.1/8',
          },
        ],
        wlan0: [
          {
            address: 'fe80::1',
            netmask: 'ffff:ffff:ffff:ffff::',
            family: 'IPv6',
            mac: 'aa:bb:cc:dd:ee:ff',
            internal: false,
            scopeid: 2,
            cidr: 'fe80::1/64',
          },
          {
            address: '192.168.1.42',
            netmask: '255.255.255.0',
            family: 'IPv4',
            mac: 'aa:bb:cc:dd:ee:ff',
            internal: false,
            cidr: '192.168.1.42/24',
          },
        ],
        eth0: [
          {
            address: '10.0.0.15',
            netmask: '255.255.255.0',
            family: 'IPv4',
            mac: '11:22:33:44:55:66',
            internal: false,
            cidr: '10.0.0.15/24',
          },
          {
            address: '192.168.1.42',
            netmask: '255.255.255.0',
            family: 'IPv4',
            mac: '11:22:33:44:55:66',
            internal: false,
            cidr: '192.168.1.42/24',
          },
        ],
      };

      expect(getLanUrls(3000, fakeInterfaces)).toEqual([
        'http://192.168.1.42:3000',
        'http://10.0.0.15:3000',
      ]);
    });
  });
});
