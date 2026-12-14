import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { DominoMove, DominoPlaced, DominoTile as Tile } from '@capsa/shared';
import { fitBoard, layoutDominoes, previewTile, type TilePosition } from './dominoLayout';
import { DominoTile } from './DominoTile';
import styles from './DominoBoard.module.css';

/** Layout size of one unit; the whole line is then scaled to fit the table. */
const UNIT = 40;
const MAX_UNIT = 46;

/** Where a tile flies in from, per seat position (0 = you, then clockwise from the left). */
const FROM = ['0, 320px', '-480px, 0', '0, -300px', '480px, 0'];

export interface DominoBoardProps {
  board: readonly DominoPlaced[];
  openingIndex: number;
  lastTileId: string | null;
  seatPos: (seatIndex: number) => number;
  /** Tile picked from the hand, shown as a ghost at every end where it fits. */
  tile: Tile | null;
  options: readonly DominoMove[];
  onMove: (move: DominoMove) => void;
}

const place = (p: TilePosition): CSSProperties => ({
  transform: `translate(${p.x * UNIT}px, ${p.y * UNIT}px) translate(-50%, -50%)`,
});

export function DominoBoard({ board, openingIndex, lastTileId, seatPos, tile, options, onMove }: DominoBoardProps) {
  const areaRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    const measure = () => setSize({ width: area.clientWidth, height: area.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, []);

  const fit = useMemo(
    () => (size.width > 0 && size.height > 0 ? fitBoard(board, openingIndex, size.width, size.height, MAX_UNIT) : null),
    [board, openingIndex, size],
  );
  const tiles = useMemo(() => (fit ? layoutDominoes(board, openingIndex, fit.halfWidth) : []), [board, openingIndex, fit]);

  return (
    <div ref={areaRef} className={styles.area}>
      {fit && (
        <div
          className={styles.line}
          style={{
            '--u': `${UNIT}px`,
            transform: `scale(${fit.unit / UNIT}) translate(${-fit.centerX * UNIT}px, ${-fit.centerY * UNIT}px)`,
          } as CSSProperties}
        >
          {tiles.map((p, i) => (
            <span key={p.id} className={styles.spot} style={place(p)}>
              <span
                className={`${styles.drop} ${p.id === lastTileId ? styles.last : ''}`}
                style={{ '--from': FROM[seatPos(board[i]!.seatIndex)]!.replace(',', '') } as CSSProperties}
              >
                <DominoTile first={p.first} second={p.second} horizontal={p.horizontal} />
              </span>
            </span>
          ))}
          {tile &&
            options.map((move) => {
              const p = previewTile(board, openingIndex, fit.halfWidth, tile, move.side);
              return p ? (
                <button
                  key={move.side}
                  type="button"
                  className={`${styles.spot} ${styles.ghost}`}
                  style={place(p)}
                  onClick={() => onMove(move)}
                  aria-label={`Pasang ${tile.a}|${tile.b} di sini`}
                >
                  <DominoTile first={p.first} second={p.second} horizontal={p.horizontal} />
                </button>
              ) : null;
            })}
        </div>
      )}
    </div>
  );
}
