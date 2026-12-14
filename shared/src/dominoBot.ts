import { boardEnds, isDouble, legalDominoMoves, playDomino, tilePips, type DominoMove, type DominoRound } from './domino';

/**
 * Bot move for Gaple. It only uses what a player at the table can see: its own hand, the line,
 * hand sizes and the numbers others have passed on. Returns null when it has to pass.
 */
export function chooseDominoMove(round: DominoRound, pos: number, rng: () => number = Math.random): DominoMove | null {
  const me = round.players[pos]!;
  const moves = legalDominoMoves(me.hand, round.board, round.board.length === 0 ? round.mustOpenWith : null);
  if (moves.length <= 1) return moves[0] ?? null;

  let best: { move: DominoMove; score: number } | null = null;
  for (const move of moves) {
    const result = playDomino(round, pos, move);
    if (!result.ok) continue;
    const after = result.round;
    const tile = me.hand.find((t) => t.id === move.tileId)!;
    const rest = after.players[pos]!.hand;
    const ends = boardEnds(after.board)!;
    const fits = (n: number) => rest.filter((t) => t.a === n || t.b === n).length;

    // Shed heavy tiles and doubles, which only fit one number, but keep follow-up moves in hand.
    let score = tilePips(tile) * 0.5 + (isDouble(tile) ? 4 : 0);
    score += Math.min(3, fits(ends.left) + (ends.left === ends.right ? 0 : fits(ends.right))) * 2.2;
    // Leave the next player numbers they have shown they lack, more so when they are nearly out.
    const n = after.players.length;
    for (let k = 1; k < n; k++) {
      const rival = after.players[(pos + k) % n]!;
      const lacking = Number(rival.lacks.includes(ends.left)) + Number(rival.lacks.includes(ends.right));
      score += lacking * (k === 1 ? 1.6 : 0.5) * (rival.hand.length <= 2 ? 2 : 1);
    }
    score += rng() * 1.5;
    if (!best || score > best.score) best = { move, score };
  }
  return best?.move ?? moves[0]!;
}
