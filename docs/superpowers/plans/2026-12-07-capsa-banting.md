# Capsa Banting Lokal & Multiplayer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a cross-platform (PC, tablet, phone) 4-player Capsa Banting web game supporting Solo vs Bot in-browser, local Wi-Fi multiplayer via room codes + QR code, and online multiplayer over WebSockets.

**Architecture:** An npm-workspaces TypeScript monorepo with three packages: `shared/` (pure rules engine, deck/combo evaluators, deterministic game state machine, and Bot AI), `server/` (authoritative Node.js HTTP + `ws` WebSocket room server with 60s disconnect grace, `playerToken` reclaim, and LAN IP discovery), and `client/` (React + Vite responsive UI with a Classic Green Felt theme and unified `GameTransport` switching seamlessly between local Solo execution and WebSocket multiplayer).

**Tech Stack:** TypeScript, Node.js v22+, npm Workspaces, `ws`, React 19, Vite, CSS Modules, `qrcode`, `tsx`, `vitest`.

**Spec:** `/home/tamsy/Projects/capsa-banting/docs/superpowers/specs/2026-12-07-capsa-banting-design.md`

## Global Constraints

- 4 players per table, 1 standard 52-card deck without Jokers (13 cards dealt per player), first player to empty their hand wins the round.
- Rank order strictly `3 < 4 < 5 < 6 < 7 < 8 < 9 < 10 < J < Q < K < A < 2`.
- Two selectable `SuitMode` rulesets: `'ranked'` (`♦ < ♣ < ♥ < ♠`, default) and `'unranked'` (equal suits: Single/Pair/Straight/Straight Flush tie on same rank and cannot beat each other; Flush compares card ranks descending).
- Straight valid strictly from `3-4-5-6-7` (lowest) up to `J-Q-K-A-2` (highest); `A-2-3-4-5`, `2-3-4-5-6`, and other wrap-around straights are invalid.
- Pure 4-card Four of a Kind (no `+1` kicker): plays on free turn, beats lower Four of a Kind, and bombs single `2` only (cannot beat Straight/Flush/Full House or Pair `2`). Straight Flush beats Four of a Kind and bombs single `2`.
- Collect-`3` & `3♠` starter rule: on Round 1 and on the round immediately following any round where a player was bombed (single `2` cut by Four of a Kind or Straight Flush), all `3`s are collected/discarded before play begins and the `3♠` holder starts with a free turn; otherwise `3`s remain playable and the previous round winner starts with a free turn.
- Authoritative server: opponent card identities must never be sent to any client during `playing`.
- Solo mode runs 100% client-side in the browser without WebSocket or PWA/Service Worker infrastructure.
- Responsive UI: Classic Green Felt theme (`#1f6b47` / `#0c2c1d` with `#5c3a21` border), 1-row 13-card fan on desktop/tablet landscape, 2-row thumb-friendly card layout on portrait phones.
- Git commits use simple, concise Indonesian messages per user global rule (e.g., `"inisialisasi workspace dan model kartu"`).

## Review Focus

- **Collect-`3` initial hand count vs `×3` penalty:** When `3`s are collected at the start of Round 1 or post-bomb round, a player may start with 9–13 cards; penalty `×3` must trigger based on `hasPlayedAnyCard === false` (not `hand.length === 13`), and `3♠` starter must be captured *before* stripping `3`s from hands. (Pinned in Task 3)
- **Bomb trigger flag precision:** Playing Four of a Kind or Straight Flush on a free turn or to beat a lower Four of a Kind / 5-card hand is a normal play; `roundHadBomb` must become `true` ONLY when Four of a Kind or Straight Flush cuts a single `2`. (Pinned in Task 3)
- **Unranked vs Ranked Flush comparison:** In `'unranked'` mode, `A-9-7-5-3♦` must beat `K-Q-J-10-8♠`, whereas in `'ranked'` mode `♠` beats `♦`. (Pinned in Task 2)
- **Reclaiming a Bot-replaced seat after 60s grace period:** When a disconnected player reconnects with their `playerToken` after the 60s grace period auto-switched their seat to a temporary Bot, the seat must revert to human control, preserve their score, and cancel any pending Bot action for that turn. (Pinned in Task 5)
- **Solo mode offline/no-server resilience:** Launching Solo vs Bot in the client must never block on WebSocket or `/api/network-info` failures. (Pinned in Task 7)

---

### Task 1: Workspace Initialization & Shared Card Model

**Files:**
- Create: `.gitignore`
- Create: `package.json`
- Create: `tsconfig.base.json`
- Create: `vitest.config.ts`
- Create: `shared/package.json`
- Create: `shared/tsconfig.json`
- Create: `shared/src/types.ts`
- Create: `shared/src/cards.ts`
- Create: `shared/src/index.ts`
- Test: `shared/tests/cards.test.ts`

**Interfaces:**
- Produces in `shared/src/types.ts`:
  - `Suit = 'D' | 'C' | 'H' | 'S'`
  - `Rank = 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15` (`11=J, 12=Q, 13=K, 14=A, 15=2`)
  - `Card = { id: string; rank: Rank; suit: Suit }` (e.g. `id: "3S"`)
  - `SuitMode = 'ranked' | 'unranked'`
  - `ComboType = 'single' | 'pair' | 'tris' | 'straight' | 'flush' | 'full_house' | 'four_kind' | 'straight_flush'`
  - `Combo = { type: ComboType; cards: Card[]; primaryRank: Rank; primarySuit: Suit; tieBreakerRanks: Rank[] }`
  - `RoundPhase = 'playing' | 'round_end'`
  - `RoomPhase = 'waiting' | 'playing' | 'round_end'`
  - `SeatSnapshot`, `RoundEndPlayerResult`, `RoundEndSummary`, `ClientGameState`, `RoomConfig`
- Produces in `shared/src/cards.ts`:
  - `RANK_VALUE_MAP`, `SUIT_STRENGTH_MAP`, `CARD_3_SPADE_ID = '3S'`
  - `createDeck(): Card[]`
  - `shuffleDeck(deck: Card[], rng?: () => number): Card[]`
  - `sortCardsByRank(cards: Card[]): Card[]`
  - `sortCardsBySuit(cards: Card[]): Card[]`
  - `formatRankLabel(rank: Rank): string`
  - `formatSuitSymbol(suit: Suit): string`
  - `formatCardLabel(card: Card): string`

- [ ] **Step 1: Initialize git repo and workspace configuration files**

Create `.gitignore` (ignoring `node_modules`, `dist`, `.superpowers`, `*.tsbuildinfo`), root `package.json` (`"private": true`, `"type": "module"`, `"workspaces": ["shared", "server", "client"]`, scripts `dev`, `build`, `start`, `test`, `typecheck`), `tsconfig.base.json` (strict TS, ES2022, bundler/node module resolution), `vitest.config.ts`, `shared/package.json` (`"name": "@capsa/shared"`, `"type": "module"`, exports pointing to `./src/index.ts`), and `shared/tsconfig.json`.

- [ ] **Step 2: Write the failing test `shared/tests/cards.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import {
  CARD_3_SPADE_ID,
  createDeck,
  formatCardLabel,
  shuffleDeck,
  sortCardsByRank,
  sortCardsBySuit,
} from '../src/cards';

describe('cards model', () => {
  it('creates 52 unique cards without jokers', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck.map((c) => c.id)).size).toBe(52);
    expect(deck.some((c) => c.id === CARD_3_SPADE_ID)).toBe(true);
  });

  it('sorts by rank ascending (3..A..2) then suit (D<C<H<S)', () => {
    const unsorted = [
      { id: '2D', rank: 15, suit: 'D' },
      { id: '3S', rank: 3, suit: 'S' },
      { id: '3D', rank: 3, suit: 'D' },
      { id: 'AC', rank: 14, suit: 'C' },
    ] as const;
    expect(sortCardsByRank([...unsorted]).map((c) => c.id)).toEqual(['3D', '3S', 'AC', '2D']);
  });

  it('sorts by suit (D<C<H<S) then rank ascending', () => {
    const unsorted = [
      { id: '2D', rank: 15, suit: 'D' },
      { id: '3S', rank: 3, suit: 'S' },
      { id: '5D', rank: 5, suit: 'D' },
    ] as const;
    expect(sortCardsBySuit([...unsorted]).map((c) => c.id)).toEqual(['5D', '2D', '3S']);
  });

  it('shuffles without losing or duplicating cards and formats labels', () => {
    const deck = createDeck();
    const shuffled = shuffleDeck(deck, () => 0.42);
    expect(shuffled).toHaveLength(52);
    expect(new Set(shuffled.map((c) => c.id)).size).toBe(52);
    expect(formatCardLabel({ id: '3S', rank: 3, suit: 'S' })).toBe('3♠');
    expect(formatCardLabel({ id: '15H', rank: 15, suit: 'H' })).toBe('2♥');
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm install && npm test -- shared/tests/cards.test.ts`
Expected: FAIL because `shared/src/cards.ts` does not exist yet.

- [ ] **Step 4: Implement `shared/src/types.ts`, `shared/src/cards.ts`, and `shared/src/index.ts`**

Define all shared types in `shared/src/types.ts` and implement `createDeck`, `shuffleDeck` (Fisher-Yates), `sortCardsByRank`, `sortCardsBySuit`, and label helpers in `shared/src/cards.ts`. Export everything from `shared/src/index.ts`.

- [ ] **Step 5: Run test to verify it passes**

Run: `npm test -- shared/tests/cards.test.ts`
Expected: PASS (4/4 tests)

- [ ] **Step 6: Commit**

```bash
git init
git add .gitignore package.json tsconfig.base.json vitest.config.ts docs/ shared/
git commit -m "inisialisasi workspace dan model kartu"
```

---

### Task 2: Combination Evaluator & Comparator (`shared/src/combos.ts`)

**Files:**
- Create: `shared/src/combos.ts`
- Modify: `shared/src/index.ts`
- Test: `shared/tests/combos.test.ts`

**Interfaces:**
- Consumes: `Card`, `Combo`, `ComboType`, `Rank`, `Suit`, `SuitMode`, `SUIT_STRENGTH_MAP`, `formatRankLabel`, `formatSuitSymbol`
- Produces in `shared/src/combos.ts`:
  - `FIVE_CARD_STRENGTH: Record<'straight' | 'flush' | 'full_house' | 'straight_flush', number>`
  - `evaluateCombo(cards: Card[], suitMode: SuitMode): Combo | null`
  - `canBeatCombo(candidate: Combo, tableCombo: Combo, suitMode: SuitMode): boolean`
  - `isBombCut(candidate: Combo, tableCombo: Combo): boolean`
  - `describeCombo(combo: Combo): string`

- [ ] **Step 1: Write the failing test `shared/tests/combos.test.ts`**

Test all combination types and edge cases:
- Single, Pair, Tris evaluation and tie-breaking in `'ranked'` vs `'unranked'` (`7♠` beats `7♦` in `'ranked'`, returns `false` in `'unranked'`).
- Straight validation: `3-4-5-6-7` valid, `10-J-Q-K-A` valid, `J-Q-K-A-2` valid (highest Straight), `A-2-3-4-5` returns `null`, `2-3-4-5-6` returns `null`, `Q-K-A-2-3` returns `null`. Straight tie-breaking `'ranked'` vs `'unranked'`.
- Flush comparison: `'ranked'` compares suit first (`A-9-7-5-3♠` beats `2-K-Q-J-9♦`? Wait: `♠ > ♦`, so yes! `♠` beats `♦` in `'ranked'`), while `'unranked'` compares ranks descending (`2-K-Q-J-9♦` beats `A-9-7-5-3♠` in `'unranked'`; identical ranks `K-Q-J-9-4♦` vs `K-Q-J-9-4♠` returns `false`).
- Full House compares tris rank (`8-8-8-2-2` beats `7-7-7-A-A`).
- Straight Flush beats Straight, Flush, Full House, and Four of a Kind; two Straight Flushes compare straight rank first, then suit only if `'ranked'`.
- Pure 4-card Four of a Kind: 4 cards of same rank evaluates to `'four_kind'` (5 cards with 4+1 kicker returns `null`), beats lower `'four_kind'`, bombs single `2` (`2♦/♣/♥/♠`), returns `false` against Pair `2` and against Straight/Flush/Full House; `isBombCut` returns `true` ONLY when `four_kind` or `straight_flush` beats a single `2`, and `false` when played against `four_kind` or 5-card combos.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- shared/tests/combos.test.ts`
Expected: FAIL because `shared/src/combos.ts` does not exist.

- [ ] **Step 3: Implement `shared/src/combos.ts` and re-export in `shared/src/index.ts`**

Implement `evaluateCombo` checking lengths 1, 2, 3, 4 (pure four of a kind), and 5 (`straight_flush`, `four_kind` rejected, `full_house`, `flush`, `straight`). Implement `canBeatCombo` and `isBombCut` strictly adhering to `'ranked'` vs `'unranked'` and bomb rules. Implement Indonesian labels in `describeCombo` (e.g. `"Pair 9"`, `"Tris K"`, `"Straight 2"`, `"Flush ♠"`, `"Full House 8"`, `"Bom 4×K"`, `"Straight Flush A"`).

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- shared/tests/combos.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add shared/src/combos.ts shared/src/index.ts shared/tests/combos.test.ts
git commit -m "tambah evaluator kombinasi capsa banting"
```

---

### Task 3: Deterministic Round State Machine (`shared/src/gameEngine.ts`)

**Files:**
- Create: `shared/src/gameEngine.ts`
- Modify: `shared/src/index.ts`
- Test: `shared/tests/gameEngine.test.ts`

**Interfaces:**
- Consumes: `Card`, `Combo`, `SuitMode`, `ClientGameState`, `RoundEndSummary`, `SeatSnapshot`, `createDeck`, `shuffleDeck`, `sortCardsByRank`, `evaluateCombo`, `canBeatCombo`, `isBombCut`, `CARD_3_SPADE_ID`
- Produces in `shared/src/gameEngine.ts`:
  - `RoundSeatInternal = { seatIndex: number; name: string; isBot: boolean; connected: boolean; hand: Card[]; initialHandCount: number; hasPlayedAnyCard: boolean; passedThisTrick: boolean; cumulativeScore: number }`
  - `RoundState = { roundNumber: number; suitMode: SuitMode; phase: 'playing' | 'round_end'; seats: RoundSeatInternal[]; currentTurnSeat: number; lastPlayedSeat: number | null; lastPlayedCombo: Combo | null; collectThreesApplied: boolean; collectedThrees: { seatIndex: number; cards: Card[] }[]; starterReason: '3S' | 'prev_winner'; starterSeat: number; roundHadBomb: boolean; winnerSeat: number | null; lastActionLabel: string | null; roundSummary: RoundEndSummary | null }`
  - `createRoundState(params: { roundNumber: number; suitMode: SuitMode; seatConfigs: Array<{ name: string; isBot: boolean; connected: boolean; cumulativeScore: number }>; shouldCollectThrees: boolean; forcedStarterSeat?: number; fixedDeck?: Card[]; rng?: () => number }): RoundState`
  - `applyPlay(state: RoundState, seatIndex: number, cardIds: string[]): { ok: true; state: RoundState; bombed: boolean } | { ok: false; error: string }`
  - `applyPass(state: RoundState, seatIndex: number): { ok: true; state: RoundState } | { ok: false; error: string }`
  - `calculateRoundPenalties(seats: RoundSeatInternal[], winnerSeat: number): RoundEndSummary`
  - `toClientGameState(state: RoundState, viewerSeatIndex: number, extra: { roomCode: string | null; roomPhase: 'waiting' | 'playing' | 'round_end'; hostSeat: number; mode: 'solo' | 'multiplayer' }): ClientGameState`

- [ ] **Step 1: Write the failing test `shared/tests/gameEngine.test.ts`**

Test:
- Round 1 (`shouldCollectThrees: true`): deals 13 cards each from a fixed deck, finds the `3♠` holder *before* stripping `3`s, strips all rank-`3` cards into `collectedThrees`, sets `currentTurnSeat` to the former `3♠` holder, and allows that player to open with any valid combo (since `3♠` was collected).
- Non-bomb subsequent round (`shouldCollectThrees: false`, `forcedStarterSeat: 2`): keeps all `3`s in players' hands (`initialHandCount === 13`), `3`s are playable, and seat 2 opens with a free turn.
- Pass lock & trick reset: if seat 0 plays, seats 1 and 2 pass, seat 3 plays, seats 0 and 1 (or 2, which is already locked) pass -> when everyone else has passed (`passedThisTrick` or all 3 other seats passed since `lastPlayedSeat`), `lastPlayedCombo` clears to `null` and `passedThisTrick` resets to `false` on all seats, giving `lastPlayedSeat` a free turn. Cannot pass on a free turn (`lastPlayedCombo === null`).
- Bomb flag precision: playing `four_kind` on a free turn sets `roundHadBomb: false`; playing `four_kind` or `straight_flush` against a single `2` sets `roundHadBomb: true` and `bombed: true`.
- Penalty calculation with collected `3`s: if seat 1 started with 11 cards (after 2 `3`s were collected) and `hasPlayedAnyCard === false`, penalty is `11 * 3 = 33`; if seat 2 played once and has 10 cards left, `10 * 2 = 20`; if seat 3 has 5 cards left, `5 * 1 = 5`; winner seat 0 gets `+58` added to `cumulativeScore`.
- `toClientGameState`: viewer sees only their own `hand` and never sees any opponent's `Card[]`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- shared/tests/gameEngine.test.ts`
Expected: FAIL because `shared/src/gameEngine.ts` does not exist.

- [ ] **Step 3: Implement `shared/src/gameEngine.ts` and export in `shared/src/index.ts`**

Implement `createRoundState`, `applyPlay`, `applyPass`, `calculateRoundPenalties`, and `toClientGameState` cleanly with immutable state updates so both browser and server stay bug-free.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- shared/tests/gameEngine.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add shared/src/gameEngine.ts shared/src/index.ts shared/tests/gameEngine.test.ts
git commit -m "tambah mesin ronde dan skor capsa banting"
```

---

### Task 4: Casual-Smart Bot AI (`shared/src/bot.ts`)

**Files:**
- Create: `shared/src/bot.ts`
- Modify: `shared/src/index.ts`
- Test: `shared/tests/bot.test.ts`

**Interfaces:**
- Consumes: `Card`, `Combo`, `RoundState`, `SuitMode`, `evaluateCombo`, `canBeatCombo`, `applyPlay`, `applyPass`
- Produces in `shared/src/bot.ts`:
  - `BotAction = { type: 'play'; cardIds: string[] } | { type: 'pass' }`
  - `findAllPlayableCombos(hand: Card[], tableCombo: Combo | null, suitMode: SuitMode): Combo[]`
  - `chooseBotAction(state: RoundState, seatIndex: number): BotAction`

- [ ] **Step 1: Write the failing test `shared/tests/bot.test.ts`**

Test:
- Free turn: bot prefers releasing a valid 5-card combo or low Pair/Tris before burning a `2` or splitting a Four of a Kind.
- Response turn: bot selects the lowest valid beating combo, passes when it only has weak non-beating cards, and bombs a single `2` when an opponent has `<= 3` cards or when bombing is its only way to stay in / control.
- Defensive play when an opponent has `<= 2` cards: on a free turn or single response, avoids handing an easy low single if a higher card/combo can win/block.
- Full 4-bot simulation stress test: run 20 complete rounds (with alternating `ranked`/`unranked` modes and Collect-`3` triggers) using `chooseBotAction` -> `applyPlay` / `applyPass`; every single round must finish in `'round_end'` with 0 illegal move errors and zero-sum penalties.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- shared/tests/bot.test.ts`
Expected: FAIL because `shared/src/bot.ts` does not exist.

- [ ] **Step 3: Implement `shared/src/bot.ts` and export in `shared/src/index.ts`**

Implement efficient combo enumeration (`findAllPlayableCombos` checking singles, pairs, tris, 4-of-a-kind, and 5-card subsets/candidates) and casual-smart scoring heuristic in `chooseBotAction`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- shared/tests/bot.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add shared/src/bot.ts shared/src/index.ts shared/tests/bot.test.ts
git commit -m "tambah ai bot capsa banting"
```

---

### Task 5: Server Protocol, LAN Discovery, & Authoritative Room Manager

**Files:**
- Create: `server/package.json`
- Create: `server/tsconfig.json`
- Create: `server/src/protocol.ts`
- Create: `server/src/network.ts`
- Create: `server/src/roomManager.ts`
- Test: `server/tests/protocol.test.ts`
- Test: `server/tests/roomManager.test.ts`

**Interfaces:**
- Consumes from `@capsa/shared`: `SuitMode`, `ClientGameState`, `createRoundState`, `applyPlay`, `applyPass`, `toClientGameState`, `chooseBotAction`, `RoundState`
- Produces in `server/src/protocol.ts`:
  - `ClientToServerMessage` union (`create_room`, `join_room`, `reconnect_room`, `add_bot`, `remove_bot`, `set_suit_mode`, `start_game`, `play_cards`, `pass_turn`, `next_round`, `return_to_waiting`, `replace_disconnected_with_bot`, `reset_scores`, `leave_room`)
  - `ServerToClientMessage` union (`joined`, `state`, `error`, `room_closed`)
  - `generateRoomCode(existing: Set<string>): string` (5 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` — no `0/O/1/I`)
  - `generatePlayerToken(): string`
- Produces in `server/src/network.ts`:
  - `getLanUrls(port: number): string[]`
- Produces in `server/src/roomManager.ts`:
  - `RoomManager` class with configurable `gracePeriodMs` (default `60_000`), `botDelayMs` (default `850`), `idleTtlMs` (default `3_600_000`), and `sendToClient` callback hook for clean testing and WebSocket binding.

- [ ] **Step 1: Set up `server/package.json` (`ws`, `@types/ws`, `tsx`, `@capsa/shared`) and `server/tsconfig.json`**

- [ ] **Step 2: Write the failing tests `server/tests/protocol.test.ts` and `server/tests/roomManager.test.ts`**

Test:
- `generateRoomCode` excludes `0`, `O`, `1`, `I` and avoids collisions.
- `RoomManager` lifecycle:
  - Create room (host at seat 0), join human players, add/remove bots, host `setSuitMode`, reject non-host calling `startGame` or `addBot`.
  - Start round -> every human client receives `state` containing ONLY their own hand (never opponents' cards).
  - Disconnect mid-round (`playing`): seat shows `connected: false`, grace timer (`60_000` ms using `vi.useFakeTimers()`) runs; host can click `replace_disconnected_with_bot` immediately OR after 60s a temporary Bot takes over (`temporaryBot: true`) and plays the turn.
  - Reclaim seat: original player sends `reconnect_room` with `roomCode + playerToken` *after* the temporary Bot took over -> `isBot` reverts to `false`, `temporaryBot` clears, pending bot turn timer for that seat is cancelled, cumulative score is preserved, and player can play their next turn.
  - Host migration: if host disconnects permanently or leaves, host transfers to next active human seat.
  - Between rounds (`round_end`): human leaving converts seat to Bot (`cumulativeScore` preserved or reset for new bot); host `return_to_waiting` transitions room back to `'waiting'` preserving `cumulativeScore` so a new friend can join replacing a Bot for Round 2; `next_round` applies Collect-`3` automatically if `roundHadBomb` was `true` and gives `prev_winner` the opening turn if `roundHadBomb` was `false`.

- [ ] **Step 3: Run tests to verify they fail**

Run: `npm install && npm test -- server/tests/`
Expected: FAIL because `protocol.ts`, `network.ts`, and `roomManager.ts` do not exist yet.

- [ ] **Step 4: Implement `server/src/protocol.ts`, `server/src/network.ts`, and `server/src/roomManager.ts`**

Implement typed message parsing/validation, LAN IPv4 discovery, and `RoomManager` with proper timer cleanup on room deletion, seat reclaim, and shutdown.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test -- server/tests/`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add server/
git commit -m "tambah manajemen ruangan dan protokol server"
```

---

### Task 6: HTTP + WebSocket Server & Integration Smoke Test

**Files:**
- Create: `server/src/index.ts`
- Test: `server/tests/wsServer.test.ts`

**Interfaces:**
- Consumes: `RoomManager`, `getLanUrls`, `ClientToServerMessage`
- Produces in `server/src/index.ts`:
  - `createAppServer(options?: { port?: number; host?: string; staticDir?: string; gracePeriodMs?: number; botDelayMs?: number }): { server: http.Server; wss: WebSocketServer; roomManager: RoomManager; start(): Promise<{ port: number; lanUrls: string[] }>; close(): Promise<void> }`
  - Endpoints: `GET /api/health` -> `{ ok: true }`, `GET /api/network-info` -> `{ port, lanUrls }`, static file serving with SPA fallback (`index.html`) when `staticDir` exists, and `ws` upgrade on `/ws`.
  - Auto-starts listening on `process.env.PORT || 3000` and `0.0.0.0` when invoked as entrypoint, logging LAN URLs to console.

- [ ] **Step 1: Write the failing test `server/tests/wsServer.test.ts`**

Spin up `createAppServer({ port: 0, botDelayMs: 10 })` on an ephemeral port, test `GET /api/health` and `GET /api/network-info`, connect two real `WebSocket` clients, create a room, join with room code, add 2 bots, start game, verify both clients receive filtered states with 0 leaked opponent cards, and test clean shutdown.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- server/tests/wsServer.test.ts`
Expected: FAIL because `server/src/index.ts` does not exist.

- [ ] **Step 3: Implement `server/src/index.ts`**

Ensure `createAppServer` checks `import.meta.url === pathToFileURL(process.argv[1]).href` (or helper check) before auto-listening so tests can import cleanly.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- server/tests/wsServer.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/src/index.ts server/tests/wsServer.test.ts
git commit -m "tambah server http dan websocket"
```

---

### Task 7: Client Scaffold, Unified Transport, Lobby & Waiting Room

**Files:**
- Create: `client/package.json`
- Create: `client/tsconfig.json`
- Create: `client/vite.config.ts`
- Create: `client/index.html`
- Create: `client/src/styles/tokens.css`
- Create: `client/src/styles/global.css`
- Create: `client/src/transport/types.ts`
- Create: `client/src/transport/localTransport.ts`
- Create: `client/src/transport/wsTransport.ts`
- Create: `client/src/components/LobbyScreen.tsx`
- Create: `client/src/components/LobbyScreen.module.css`
- Create: `client/src/components/WaitingRoom.tsx`
- Create: `client/src/components/WaitingRoom.module.css`
- Test: `client/tests/localTransport.test.ts`

**Interfaces:**
- Consumes: `@capsa/shared` (`ClientGameState`, `SuitMode`, `createRoundState`, `applyPlay`, `applyPass`, `chooseBotAction`, `toClientGameState`), `qrcode`
- Produces in `client/src/transport/types.ts`:
  - `ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'offline_solo' | 'error'`
  - `GameTransport` interface covering all state & actions (`startSolo`, `createRoom`, `joinRoom`, `addBot`, `removeBot`, `setSuitMode`, `startGame`, `playCards`, `passTurn`, `nextRound`, `returnToWaiting`, `replaceDisconnectedWithBot`, `resetScores`, `leaveRoom`).

- [ ] **Step 1: Scaffold `client/package.json` (`react`, `react-dom`, `qrcode`, `@types/qrcode`, `vite`, `@vitejs/plugin-react`, `@capsa/shared`) and `vite.config.ts` (proxying `/api` and `/ws` to `http://localhost:3000`)**

- [ ] **Step 2: Write the failing test `client/tests/localTransport.test.ts`**

Test `LocalTransport`:
- `startSolo('Tamsy', 'unranked')` immediately transitions to `'playing'` with 1 human at seat 0 and 3 bots at seats 1–3, `connectionStatus === 'offline_solo'`, without touching `window.WebSocket` or `fetch`.
- If a bot opens the round (e.g. bot held `3♠`), `LocalTransport` advances bot turns automatically until it reaches human seat 0's turn or round end.
- `playCards`, `passTurn`, `nextRound` (honoring `roundHadBomb` for Collect-`3`), and `leaveRoom` clean up all timers.

- [ ] **Step 3: Run test to verify it fails**

Run: `npm install && npm test -- client/tests/localTransport.test.ts`
Expected: FAIL because `client/src/transport/localTransport.ts` does not exist.

- [ ] **Step 4: Implement `tokens.css`, `global.css`, `localTransport.ts`, `wsTransport.ts`, `LobbyScreen.tsx`, and `WaitingRoom.tsx`**

- Classic Green Felt tokens: `--felt-radial: radial-gradient(circle at center, #1f6b47 0%, #12422b 75%, #0c2c1d 100%)`, `--wood-rim: #5c3a21`, `--gold-accent: #eab308`, `--card-bg: #ffffff`, `--card-red: #dc2626`, `--card-black: #111827`.
- `LobbyScreen`: nickname input saved in `localStorage`, suit mode toggle (`Pakai Urutan Kembang` / `Tanpa Urutan Kembang`), buttons **Main Solo (vs Bot)**, **Buat Meja**, and **Gabung Meja** (auto-pre-fills `?room=CODE` from URL query string).
- `WaitingRoom`: displays 4 seats, add/remove Bot buttons (host), suit mode toggle (host), room code with copy button, and LAN join URL + QR Code (fetched gracefully from `/api/network-info`, falling back to `window.location.origin` when deployed online).
- `wsTransport.ts`: stores `{ roomCode, playerToken, playerName }` in `sessionStorage`, auto-reconnects on unexpected socket close with exponential backoff.

- [ ] **Step 5: Run test & typecheck to verify they pass**

Run: `npm test -- client/tests/localTransport.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add client/
git commit -m "tambah transport client, lobi, dan ruang tunggu"
```

---

### Task 8: Responsive Game Table, Playing Cards, & Round Summary UI

**Files:**
- Create: `client/src/components/PlayingCard.tsx`
- Create: `client/src/components/PlayingCard.module.css`
- Create: `client/src/components/GameTable.tsx`
- Create: `client/src/components/GameTable.module.css`
- Create: `client/src/components/RoundSummaryModal.tsx`
- Create: `client/src/components/RoundSummaryModal.module.css`
- Create: `client/src/App.tsx`
- Create: `client/src/main.tsx`

**Interfaces:**
- Consumes: `GameTransport`, `@capsa/shared` (`evaluateCombo`, `canBeatCombo`, `describeCombo`, `sortCardsByRank`, `sortCardsBySuit`, `formatRankLabel`, `formatSuitSymbol`, `ClientGameState`, `RoundEndSummary`)

- [ ] **Step 1: Implement `PlayingCard.tsx` & `PlayingCard.module.css`**

High-contrast white card with clear corner rank + suit symbol, center suit emblem, red (`♦ ♥`) vs dark (`♣ ♠`) styling, selected state (`translateY(-12px)` + gold border/glow), and compact card back graphic for opponent card counts.

- [ ] **Step 2: Implement `GameTable.tsx` & `GameTable.module.css`**

- Desktop/Tablet landscape (`min-width: 768px` and landscape): 1-row card fan at bottom, 3 opponents positioned left, top, right with name, Bot/Human badge, remaining card count, active turn gold glow, `PASS` badge, and `"Terputus..."` indicator + host `"Ganti Bot"` button when a human drops.
- Mobile portrait (`max-width: 767px` portrait): 13 cards automatically arranged into **2 clean rows** for thumb-friendly tapping without mis-taps; 3 opponents summarized in a compact top bar; action buttons (**Urutkan**, **Pass**, **Banting**) anchored in the bottom thumb zone.
- Top HUD: Room code badge (multiplayer), Suit Mode badge (`Urut Kembang` / `Angka Saja`), Round number, scoreboard toggle, and Leave button.
- Collect-`3` banner at round start showing collected `3`s and `3♠` starter announcement.
- Live selection validation: computes `evaluateCombo(selectedCards, suitMode)` & `canBeatCombo(...)` so **Banting** is enabled only when valid and displays the combo label (e.g., `Banting (Pair 9)`, `Banting (Bom 4×K)`). **Urutkan** toggles between `Angka` and `Kembang`.

- [ ] **Step 3: Implement `RoundSummaryModal.tsx`, `App.tsx`, and `main.tsx`**

- `RoundSummaryModal`: displays winner banner, each player's remaining cards, multiplier (`×1`/`×2`/`×3`), round delta, cumulative score, and actions: **Ronde Berikutnya** (host/solo), **Atur Meja** (host multiplayer, returns to Waiting Room preserving scores), **Reset Skor** (host), and **Kembali ke Lobi**.
- `App.tsx`: wires `LobbyScreen`, `WaitingRoom`, `GameTable`, connection banner (`Menyambung ulang...`), and `?room=` deep-link prefill.

- [ ] **Step 4: Verify TypeScript compilation and Vite production build**

Run: `npm run typecheck && npm run build`
Expected: Both exit 0 with `client/dist/` and `server/dist/` built cleanly.

- [ ] **Step 5: Commit**

```bash
git add client/src/
git commit -m "tambah tampilan meja capsa banting responsif"
```

---

### Task 9: Production Integration Verification & `README.md`

**Files:**
- Create: `README.md`
- Modify: `package.json` (ensure `dev`, `build`, `start`, `test`, `typecheck` scripts work smoothly together)

- [ ] **Step 1: Write `README.md`**

Document concisely in Indonesian:
- Cara menjalankan development mode (`npm run dev`).
- Cara main lokal 1 Wi-Fi / hotspot (`npm run build && npm start`, buka alamat LAN atau scan QR code di HP).
- Cara main beda jaringan (deploy ke hosting Node.js/WebSocket seperti Railway/Render/Fly.io atau pakai Cloudflare Tunnel `cloudflared tunnel --url http://localhost:3000`).
- Ringkasan aturan Capsa Banting yang diimplementasikan.

- [ ] **Step 2: Run full test suite, typecheck, and build**

Run: `npm test && npm run typecheck && npm run build`
Expected: All tests across `shared/`, `server/`, `client/` pass with 0 failures, typecheck passes, and build succeeds.

- [ ] **Step 3: Smoke-test production server serving built client**

Run a quick Node verification command starting `node server/dist/index.js` on an ephemeral port (`PORT=4123`), fetching `http://localhost:4123/` (200 OK HTML) and `http://localhost:4123/api/network-info` (200 OK JSON with `lanUrls`), then stopping the test server.

- [ ] **Step 4: Final Commit**

```bash
git add README.md package.json
git commit -m "tambah panduan jalan lokal dan online"
```

---

## Self-Review Checklist (Verified)

1. **Spec Coverage:** Every requirement in `2026-12-07-capsa-banting-design.md` maps to a task: 52-card deck & suit modes (Tasks 1–2), Straight `3..J-Q-K-A-2` without `A-2-3-4-5` (Task 2), pure 4-card Four of a Kind & single-`2` Bomb rules (Task 2), Collect-`3` & `3♠` starter on Round 1 + post-Bomb rounds + `×1/×2/×3` scoring (Task 3), Bot AI (Task 4), Authoritative room server + 60s grace + `playerToken` reclaim + `waiting <-> playing <-> round_end` + LAN QR discovery (Tasks 5–6), Offline Solo + WebSocket client + Classic Green Felt responsive PC/Mobile 2-row UI (Tasks 7–8), build & LAN/deploy guide (Task 9).
2. **Type & Interface Consistency:** `SuitMode` (`'ranked' | 'unranked'`), `CARD_3_SPADE_ID`, `evaluateCombo`, `canBeatCombo`, `isBombCut`, `createRoundState`, `applyPlay`, `applyPass`, `toClientGameState`, `chooseBotAction`, and `GameTransport` signatures align across all 9 tasks.
3. **Review Focus Coverage:** All 5 edge cases in Review Focus have explicit test pins in Tasks 2, 3, 5, and 7.
