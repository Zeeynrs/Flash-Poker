import type { DominoPlaced, DominoSide, DominoTile } from '@capsa/shared';

/*
 * Where every tile of the line goes on the table. The unit is half a tile: a tile is 2 × 1, a
 * double lies across the line. From the opening tile the right arm runs right, then turns down and
 * back; the left arm runs left, then turns up and back, so the two arms never meet.
 */

export interface TilePosition {
  id: string;
  /** Centre of the tile. */
  x: number;
  y: number;
  horizontal: boolean;
  /** Number on the left (horizontal) or top (vertical) half, and on the other one. */
  first: number;
  second: number;
}

export interface Bounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface Link {
  id: string;
  /** Number touching the previous tile, and the number that stays open. */
  back: number;
  forward: number;
}

/** Lay one arm of the line: `dir` is its first horizontal direction, `turn` the way it bends (1 = down). */
function layArm(links: readonly Link[], start: number, dir: 1 | -1, turn: 1 | -1, halfWidth: number): TilePosition[] {
  const out: TilePosition[] = [];
  let cursor = start;
  let y = 0;
  let d: 1 | -1 = dir;
  let justTurned = false;
  for (const { id, back, forward } of links) {
    const double = back === forward;
    const along = (positive: boolean) => (positive ? { first: back, second: forward } : { first: forward, second: back });
    if (justTurned && double) {
      // Across the corner tile above (or below) it.
      const column = cursor + d * 0.5;
      out.push({ id, x: column, y, horizontal: true, first: back, second: forward });
      cursor = column + d;
    } else if (double) {
      // May stick out one unit past the edge; the tile after it turns.
      out.push({ id, x: cursor + d * 0.5, y, horizontal: false, first: back, second: forward });
      cursor += d;
    } else if (d * cursor + 2 <= halfWidth) {
      out.push({ id, x: cursor + d, y, horizontal: true, ...along(d === 1) });
      cursor += d * 2;
    } else {
      const column = cursor + d * 0.5;
      out.push({ id, x: column, y: y + turn * 0.5, horizontal: false, ...along(turn === 1) });
      y += turn * 2;
      d = d === 1 ? -1 : 1;
      cursor = column - d * 0.5;
      justTurned = true;
      continue;
    }
    justTurned = false;
  }
  return out;
}

export function layoutDominoes(board: readonly DominoPlaced[], openingIndex: number, halfWidth: number): TilePosition[] {
  const opening = board[openingIndex];
  if (!opening) return [];
  const double = opening.left === opening.right;
  const half = double ? 0.5 : 1;
  const rightArm = board.slice(openingIndex + 1).map((t) => ({ id: t.id, back: t.left, forward: t.right }));
  const leftArm = board
    .slice(0, openingIndex)
    .reverse()
    .map((t) => ({ id: t.id, back: t.right, forward: t.left }));
  return [
    ...layArm(leftArm, -half, -1, -1, halfWidth).reverse(),
    { id: opening.id, x: 0, y: 0, horizontal: !double, first: opening.left, second: opening.right },
    ...layArm(rightArm, half, 1, 1, halfWidth),
  ];
}

export function boundsOf(tiles: readonly TilePosition[]): Bounds {
  const b: Bounds = { left: 0, right: 0, top: 0, bottom: 0 };
  for (const t of tiles) {
    const w = t.horizontal ? 1 : 0.5;
    const h = t.horizontal ? 0.5 : 1;
    b.left = Math.min(b.left, t.x - w);
    b.right = Math.max(b.right, t.x + w);
    b.top = Math.min(b.top, t.y - h);
    b.bottom = Math.max(b.bottom, t.y + h);
  }
  return b;
}

/** Where `tile` would lie if it were added to one end of the line. */
export function previewTile(
  board: readonly DominoPlaced[],
  openingIndex: number,
  halfWidth: number,
  tile: DominoTile,
  side: DominoSide,
): TilePosition | null {
  let next: DominoPlaced[];
  let opening = openingIndex;
  if (board.length === 0) {
    next = [{ id: tile.id, left: tile.a, right: tile.b, seatIndex: -1 }];
    opening = 0;
  } else if (side === 'left') {
    const end = board[0]!.left;
    next = [{ id: tile.id, left: tile.a === end ? tile.b : tile.a, right: end, seatIndex: -1 }, ...board];
    opening++;
  } else {
    const end = board[board.length - 1]!.right;
    next = [...board, { id: tile.id, left: end, right: tile.a === end ? tile.b : tile.a, seatIndex: -1 }];
  }
  return layoutDominoes(next, opening, halfWidth).find((t) => t.id === tile.id) ?? null;
}

/** A typical long line, used to decide how wide the rows should be for a given table. */
const SAMPLE: DominoPlaced[] = Array.from({ length: 24 }, (_, i) =>
  i % 5 === 2 ? { id: `s${i}`, left: 1, right: 1, seatIndex: 0 } : { id: `s${i}`, left: 1, right: 2, seatIndex: 0 },
);

/** Row width (from the centre, in units) that keeps the tiles largest once the line gets long. */
export function bestHalfWidth(width: number, height: number): number {
  let best = { half: 6, scale: 0 };
  for (let half = 3; half <= 14; half++) {
    const b = boundsOf(layoutDominoes(SAMPLE, 12, half));
    const scale = Math.min(width / (b.right - b.left), height / (b.bottom - b.top));
    if (scale > best.scale) best = { half, scale };
  }
  return best.half;
}

export interface BoardFit {
  halfWidth: number;
  /** Pixels per unit. */
  unit: number;
  /** Unit position that should sit in the middle of the board area. */
  centerX: number;
  centerY: number;
}

/** Fit the line, plus room for one more tile at each end, into the board area. */
export function fitBoard(
  board: readonly DominoPlaced[],
  openingIndex: number,
  width: number,
  height: number,
  maxUnit: number,
): BoardFit {
  const halfWidth = bestHalfWidth(width, height);
  let tiles = layoutDominoes(board, openingIndex, halfWidth);
  if (board.length > 0) {
    const first = board[0]!.left;
    const last = board[board.length - 1]!.right;
    const grown: DominoPlaced[] = [
      { id: 'next-left', left: first + 1, right: first, seatIndex: -1 },
      ...board,
      { id: 'next-right', left: last, right: last + 1, seatIndex: -1 },
    ];
    tiles = layoutDominoes(grown, openingIndex + 1, halfWidth);
  }
  const b = boundsOf(tiles);
  const unit = Math.min(maxUnit, width / Math.max(1, b.right - b.left), height / Math.max(1, b.bottom - b.top));
  return { halfWidth, unit, centerX: (b.left + b.right) / 2, centerY: (b.top + b.bottom) / 2 };
}
