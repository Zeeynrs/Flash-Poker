/**
 * Gaple (Indonesian block dominoes): rules of one round.
 *
 * - Double-six set (28 tiles), 2–4 players, 7 tiles each; leftover tiles stay out of the game.
 * - A player must place a matching tile if they have one, otherwise they pass.
 * - The round ends when a hand is empty, or when nobody can move ("gaple"): fewest pips then wins.
 * - Everyone except the winner gets the pips left in their hand as penalty points.
 */

export interface DominoTile {
  /** `low-high`, e.g. `3-5`; a double ("balak") is `4-4`. */
  id: string;
  a: number;
  b: number;
}

export type DominoSide = 'left' | 'right';

/** A tile on the table, turned so that `left` and `right` read along the line. */
export interface DominoPlaced {
  id: string;
  left: number;
  right: number;
  seatIndex: number;
}

export interface DominoMove {
  tileId: string;
  side: DominoSide;
}

export interface DominoPlayer {
  seatIndex: number;
  hand: DominoTile[];
  /** Numbers this player showed they do not have by passing (public knowledge). */
  lacks: number[];
}

export interface DominoLastAction {
  seatIndex: number;
  type: 'play' | 'pass';
  tileId: string | null;
}

export interface DominoRoundResult {
  winnerSeat: number;
  /** True when the line was closed and nobody could move. */
  blocked: boolean;
  penalties: { seatIndex: number; pips: number }[];
}

export interface DominoRound {
  players: DominoPlayer[];
  /** Position in `players` of whoever moves next. */
  toAct: number;
  board: DominoPlaced[];
  /** Index in `board` of the opening tile, so the drawing can stay anchored to it. */
  openingIndex: number;
  /** Tile the opening player has to start with (first round of a match), or null. */
  mustOpenWith: string | null;
  passes: number;
  /** Counts every play and pass. */
  moveNumber: number;
  last: DominoLastAction | null;
  result: DominoRoundResult | null;
}

export const DOMINO_HAND_SIZE = 7;
export const DOMINO_MAX_PIP = 6;

export function createDominoSet(): DominoTile[] {
  const tiles: DominoTile[] = [];
  for (let a = 0; a <= DOMINO_MAX_PIP; a++) {
    for (let b = a; b <= DOMINO_MAX_PIP; b++) tiles.push({ id: `${a}-${b}`, a, b });
  }
  return tiles;
}

export function isDominoTileId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-6]-[0-6]$/.test(value) && value[0]! <= value[2]!;
}

export const isDouble = (tile: DominoTile): boolean => tile.a === tile.b;
export const tilePips = (tile: DominoTile): number => tile.a + tile.b;
export const handPips = (hand: readonly DominoTile[]): number => hand.reduce((sum, t) => sum + tilePips(t), 0);

/** Tiles ordered for display: by low number, then high. */
export function sortDominoes(hand: readonly DominoTile[]): DominoTile[] {
  return [...hand].sort((x, y) => x.a - y.a || x.b - y.b);
}

export function boardEnds(board: readonly DominoPlaced[]): { left: number; right: number } | null {
  if (board.length === 0) return null;
  return { left: board[0]!.left, right: board[board.length - 1]!.right };
}

/** All placements for `hand`. When both ends show the same number the choice is the same, so only `right` is listed. */
export function legalDominoMoves(
  hand: readonly DominoTile[],
  board: readonly DominoPlaced[],
  mustOpenWith: string | null = null,
): DominoMove[] {
  const ends = boardEnds(board);
  if (!ends) {
    return hand.filter((t) => mustOpenWith === null || t.id === mustOpenWith).map((t) => ({ tileId: t.id, side: 'right' }));
  }
  const moves: DominoMove[] = [];
  for (const tile of hand) {
    if (tile.a === ends.right || tile.b === ends.right) moves.push({ tileId: tile.id, side: 'right' });
    if (ends.left !== ends.right && (tile.a === ends.left || tile.b === ends.left)) {
      moves.push({ tileId: tile.id, side: 'left' });
    }
  }
  return moves;
}

function deal(rng: () => number, players: number): DominoTile[][] {
  // Five or more doubles in one hand is a misdeal, as at most real tables.
  for (let attempt = 0; ; attempt++) {
    const set = createDominoSet();
    for (let i = set.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [set[i], set[j]] = [set[j]!, set[i]!];
    }
    const hands = Array.from({ length: players }, (_, p) => set.slice(p * DOMINO_HAND_SIZE, (p + 1) * DOMINO_HAND_SIZE));
    if (attempt >= 20 || hands.every((hand) => hand.filter(isDouble).length < 5)) return hands;
  }
}

/** The opening tile of a match: the highest double dealt, or the heaviest tile if nobody has a double. */
function openingTile(hands: readonly DominoTile[][]): { pos: number; tileId: string } {
  let best: { pos: number; tile: DominoTile } | null = null;
  const rank = (t: DominoTile) => (isDouble(t) ? 100 : 0) + tilePips(t) * 2 + t.b / 10;
  hands.forEach((hand, pos) => {
    for (const tile of hand) if (!best || rank(tile) > rank(best.tile)) best = { pos, tile };
  });
  const found = best as { pos: number; tile: DominoTile } | null;
  return { pos: found!.pos, tileId: found!.tile.id };
}

/**
 * Deal a round. Without `starterSeat` (first round) the highest double opens and must be played;
 * otherwise that seat opens with any tile.
 */
export function startDominoRound(options: {
  seats: readonly number[];
  starterSeat?: number | null;
  rng?: () => number;
}): DominoRound {
  const { seats, starterSeat = null, rng = Math.random } = options;
  if (seats.length < 2 || seats.length > 4) throw new Error('Gaple dimainkan 2 sampai 4 pemain.');
  const hands = deal(rng, seats.length);
  const starter = starterSeat === null ? -1 : seats.indexOf(starterSeat);
  const opening = starter === -1 ? openingTile(hands) : null;
  return {
    players: seats.map((seatIndex, i) => ({ seatIndex, hand: sortDominoes(hands[i]!), lacks: [] })),
    toAct: opening ? opening.pos : starter,
    board: [],
    openingIndex: 0,
    mustOpenWith: opening?.tileId ?? null,
    passes: 0,
    moveNumber: 0,
    last: null,
    result: null,
  };
}

export type DominoOutcome = { ok: true; round: DominoRound } | { ok: false; error: string };

function finish(round: DominoRound, winnerPos: number, blocked: boolean): DominoRound {
  return {
    ...round,
    result: {
      winnerSeat: round.players[winnerPos]!.seatIndex,
      blocked,
      penalties: round.players.map((p, i) => ({ seatIndex: p.seatIndex, pips: i === winnerPos ? 0 : handPips(p.hand) })),
    },
  };
}

/** Fewest pips wins a closed line; ties go to fewer tiles, then to whoever would have moved first. */
function blockedWinner(round: DominoRound): number {
  const n = round.players.length;
  const order = Array.from({ length: n }, (_, k) => (round.toAct + k) % n);
  return order.reduce((best, pos) => {
    const a = round.players[pos]!.hand;
    const b = round.players[best]!.hand;
    const diff = handPips(a) - handPips(b) || a.length - b.length;
    return diff < 0 ? pos : best;
  });
}

export function playDomino(round: DominoRound, pos: number, move: DominoMove): DominoOutcome {
  if (round.result) return { ok: false, error: 'Ronde sudah selesai.' };
  if (round.toAct !== pos) return { ok: false, error: 'Bukan giliran Anda.' };
  const player = round.players[pos]!;
  const tile = player.hand.find((t) => t.id === move.tileId);
  if (!tile) return { ok: false, error: 'Kartu itu tidak ada di tangan Anda.' };
  if (round.board.length === 0 && round.mustOpenWith !== null && tile.id !== round.mustOpenWith) {
    return { ok: false, error: `Ronde pertama dibuka dengan ${round.mustOpenWith.replace('-', '|')}.` };
  }

  const ends = boardEnds(round.board);
  let board: DominoPlaced[];
  let openingIndex = round.openingIndex;
  if (!ends) {
    board = [{ id: tile.id, left: tile.a, right: tile.b, seatIndex: player.seatIndex }];
    openingIndex = 0;
  } else {
    const end = ends[move.side];
    if (tile.a !== end && tile.b !== end) return { ok: false, error: 'Kartu itu tidak cocok dengan ujung yang dipilih.' };
    const other = tile.a === end ? tile.b : tile.a;
    if (move.side === 'left') {
      board = [{ id: tile.id, left: other, right: end, seatIndex: player.seatIndex }, ...round.board];
      openingIndex++;
    } else {
      board = [...round.board, { id: tile.id, left: end, right: other, seatIndex: player.seatIndex }];
    }
  }

  const players = round.players.map((p, i) => (i === pos ? { ...p, hand: p.hand.filter((t) => t.id !== tile.id) } : p));
  const next: DominoRound = {
    ...round,
    players,
    board,
    openingIndex,
    toAct: (pos + 1) % players.length,
    passes: 0,
    moveNumber: round.moveNumber + 1,
    last: { seatIndex: player.seatIndex, type: 'play', tileId: tile.id },
  };
  if (players[pos]!.hand.length === 0) return { ok: true, round: finish(next, pos, false) };
  if (players.every((p) => legalDominoMoves(p.hand, board).length === 0)) {
    return { ok: true, round: finish(next, blockedWinner(next), true) };
  }
  return { ok: true, round: next };
}

export function passDomino(round: DominoRound, pos: number): DominoOutcome {
  if (round.result) return { ok: false, error: 'Ronde sudah selesai.' };
  if (round.toAct !== pos) return { ok: false, error: 'Bukan giliran Anda.' };
  const player = round.players[pos]!;
  const ends = boardEnds(round.board);
  if (!ends || legalDominoMoves(player.hand, round.board).length > 0) {
    return { ok: false, error: 'Masih ada kartu yang bisa dipasang.' };
  }
  return {
    ok: true,
    round: {
      ...round,
      players: round.players.map((p, i) =>
        i === pos ? { ...p, lacks: [...new Set([...p.lacks, ends.left, ends.right])] } : p,
      ),
      toAct: (pos + 1) % round.players.length,
      passes: round.passes + 1,
      moveNumber: round.moveNumber + 1,
      last: { seatIndex: player.seatIndex, type: 'pass', tileId: null },
    },
  };
}
