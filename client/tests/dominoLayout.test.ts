import { describe, expect, it } from 'vitest';
import { legalDominoMoves, playDomino, passDomino, startDominoRound } from '@capsa/shared';
import { boundsOf, fitBoard, layoutDominoes, previewTile, type TilePosition } from '../src/components/domino/dominoLayout';

const box = (t: TilePosition) => boundsOf([t]);

/** Real extents of one tile (boundsOf always includes the origin). */
function rect(t: TilePosition) {
  const w = t.horizontal ? 1 : 0.5;
  const h = t.horizontal ? 0.5 : 1;
  return { l: t.x - w, r: t.x + w, t: t.y - h, b: t.y + h };
}

/** Centre of the half of `t` that shows its first or second number. */
function half(t: TilePosition, which: 'first' | 'second') {
  const s = which === 'first' ? -0.5 : 0.5;
  return t.horizontal ? { x: t.x + s, y: t.y } : { x: t.x, y: t.y + s };
}

describe('domino line layout', () => {
  it('never overlaps tiles, and neighbours touch with equal numbers, in many random rounds', () => {
    let seed = 3;
    const rng = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    for (let n = 0; n < 300; n++) {
      let round = startDominoRound({ seats: [0, 1, 2, 3], rng });
      const halfWidth = 3 + (n % 10);
      while (!round.result) {
        const hand = round.players[round.toAct]!.hand;
        const moves = legalDominoMoves(hand, round.board, round.board.length ? null : round.mustOpenWith);
        // Lean to one side in some rounds, so one arm gets very long.
        const move = (n % 3 === 0 ? moves.find((m) => m.side === 'right') : undefined) ?? moves[Math.floor(rng() * moves.length)];
        if (move && round.board.length > 0) {
          const preview = previewTile(round.board, round.openingIndex, halfWidth, hand.find((t) => t.id === move.tileId)!, move.side);
          const played = playDomino(round, round.toAct, move);
          if (!played.ok) throw new Error(played.error);
          const real = layoutDominoes(played.round.board, played.round.openingIndex, halfWidth).find((t) => t.id === move.tileId);
          expect(preview).toEqual(real);
        }
        const next = move ? playDomino(round, round.toAct, move) : passDomino(round, round.toAct);
        if (!next.ok) throw new Error(next.error);
        round = next.round;
      }
      const tiles = layoutDominoes(round.board, round.openingIndex, halfWidth);
      expect(tiles.map((t) => t.id)).toEqual(round.board.map((t) => t.id));
      for (let i = 0; i < tiles.length; i++) {
        const a = rect(tiles[i]!);
        for (let j = i + 1; j < tiles.length; j++) {
          const b = rect(tiles[j]!);
          const overlap = Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.01 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.01;
          expect(overlap, `${tiles[i]!.id} x ${tiles[j]!.id}`).toBe(false);
        }
        const next = tiles[i + 1];
        if (next) {
          // Some pair of equal halves lies one unit (or a double's width) apart.
          const gaps = (['first', 'second'] as const).flatMap((p) =>
            (['first', 'second'] as const)
              .filter((q) => tiles[i]![p] === next[q])
              .map((q) => Math.hypot(half(tiles[i]!, p).x - half(next, q).x, half(tiles[i]!, p).y - half(next, q).y)),
          );
          expect(Math.min(...gaps)).toBeLessThanOrEqual(1.12);
        }
      }
    }
  });

  it('fits the whole line and the next tiles inside the board area', () => {
    const board = Array.from({ length: 20 }, (_, i) => ({ id: `t${i}`, left: i % 7, right: (i + 1) % 7, seatIndex: 0 }));
    for (const [w, h] of [[330, 230], [800, 360], [420, 300]] as const) {
      const fit = fitBoard(board, 8, w, h, 46);
      const b = boundsOf(layoutDominoes(board, 8, fit.halfWidth));
      expect((b.right - b.left) * fit.unit).toBeLessThanOrEqual(w + 0.01);
      expect((b.bottom - b.top) * fit.unit).toBeLessThanOrEqual(h + 0.01);
      expect(fit.unit).toBeGreaterThan(17);
    }
    expect(box({ id: 'x', x: 0, y: 0, horizontal: true, first: 1, second: 2 })).toEqual({ left: -1, right: 1, top: -0.5, bottom: 0.5 });
  });
});
