import { EmoteBubble } from '../emotes/Emotes';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { DominoMove, DominoSeatView, DominoTableState } from '@capsa/shared';
import { playSound } from '../../audio/sound';
import { AvatarFrame } from '../../cosmetics/Frame';
import { DIAMONDS_PER_WIN, awardDiamonds, hashKey, useEquippedFrame } from '../../cosmetics/store';
import { Button3D } from '../Button3D';
import { CloseIcon } from '../Icons';
import { ScreenHeader } from '../ScreenHeader';
import { celebrateWin } from '../WinCelebration';
import { TableAmbience } from '../ambience/TableAmbience';
import { SEAT_COLORS, initials, useCountdown } from '../holdem/HoldemTable';
import base from '../holdem/HoldemTable.module.css';
import { Table3D } from '../table3d/Table3D';
import { DominoBoard } from './DominoBoard';
import { DominoBack, DominoTile } from './DominoTile';
import styles from './DominoTable.module.css';

const SEAT_ANGLES = [90, 180, 270, 0];

export interface DominoTableProps {
  state: DominoTableState;
  title: string;
  headerExtras?: ReactNode;
  error: string | null;
  reconnecting?: boolean;
  onMove: (move: DominoMove) => void;
  /** Solo only: skip the pause between rounds. */
  onNextRound?: () => void;
  /** Absent for players who are not the host. */
  onRematch?: (() => void) | undefined;
  onToWaiting?: (() => void) | undefined;
  onLeave: () => void;
  onClearError: () => void;
}

const label = (id: string) => id.replace('-', '|');

/** Seconds until the next round is dealt, or null. */
function useNextRoundSeconds(state: DominoTableState): number | null {
  const [seconds, setSeconds] = useState<number | null>(null);
  useEffect(() => {
    if (state.nextRoundInMs === null) {
      setSeconds(null);
      return;
    }
    const deadline = Date.now() + state.nextRoundInMs;
    const tick = () => setSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [state]);
  return seconds;
}

function useDominoEvents(state: DominoTableState): void {
  const prev = useRef<DominoTableState | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = state;
    if (!before) return;
    if (state.roundNumber !== before.roundNumber || state.matchNumber !== before.matchNumber) playSound('sweep');
    else if (state.moveNumber > before.moveNumber) playSound(state.last?.type === 'pass' ? 'pass' : 'domino');
    if (state.legal.length > 0 && (before.legal.length === 0 || before.moveNumber !== state.moveNumber)) {
      window.setTimeout(() => playSound('turn'), 160);
    }

    const over = state.phase === 'round_end' || state.phase === 'match_end';
    if (!over || before.phase !== 'playing') return;
    const me = state.viewerSeatIndex;
    const wonRound = state.winnerSeat === me;
    const wonMatch = state.matchWinners.includes(me);
    if (wonRound) {
      const line = state.board.map((t) => t.id).join(',');
      awardDiamonds(`do:${state.roomCode ?? 'solo'}:${state.matchNumber}:${state.roundNumber}:${hashKey(line)}`, DIAMONDS_PER_WIN, 'Menang Gaple');
    }
    // Let the last tile land, and the other hands turn over, before the show.
    window.setTimeout(() => {
      if (wonMatch) {
        celebrateWin({ title: 'JUARA!', detail: `Poin paling sedikit: ${state.seats[me]!.score}`, big: true, piece: 'crown' });
      } else if (wonRound) {
        celebrateWin({
          title: state.blocked ? 'GAPLE!' : 'MENANG!',
          detail: state.blocked ? 'Titikmu paling sedikit' : 'Kartu habis duluan',
          brief: true,
          piece: 'crown',
        });
      } else {
        playSound('finish');
      }
    }, 750);
  }, [state]);
}

function Seat({ seat, pos, state, fraction }: { seat: DominoSeatView; pos: number; state: DominoTableState; fraction: number | null }) {
  if (seat.isEmpty) return null;
  const isTurn = state.turnSeat === seat.seatIndex;
  const winner = state.winnerSeat === seat.seatIndex;
  const passed = state.phase === 'playing' && state.last?.type === 'pass' && state.last.seatIndex === seat.seatIndex;
  return (
    <div
      className={`${styles.seat} ${styles[`pos${pos}`]} ${isTurn ? base.seatTurn : ''} ${winner ? base.seatWinner : ''}`}
      aria-label={`${seat.name}, ${seat.tileCount} kartu, ${seat.score} poin${isTurn ? ', sedang giliran' : ''}`}
    >
      <span
        className={`${base.avatar} ${isTurn ? base.avatarTurn : ''}`}
        style={{ '--avatar-bg': SEAT_COLORS[seat.seatIndex], '--pct': isTurn ? (fraction ?? 1) : 0 } as CSSProperties}
        aria-hidden="true"
      >
        <span>{initials(seat.name)}</span>
        <AvatarFrame frame={seat.frame} />
        <EmoteBubble seat={seat.seatIndex} />
      </span>
      <span className={base.plate}>
        <span className={base.plateName}>
          <span className={base.playerName}>{seat.name}</span>
          {seat.isBot && <span className={base.botTag}>BOT</span>}
        </span>
        <span className={base.plateStack}>{seat.score} poin</span>
      </span>
      {seat.tileCount > 0 && (
        <span className={styles.seatTiles} aria-hidden="true">
          {seat.tiles.length > 0
            ? seat.tiles.map((t) => <DominoTile key={t.id} first={t.a} second={t.b} className={styles.revealed} />)
            : Array.from({ length: seat.tileCount }, (_, i) => <DominoBack key={i} />)}
        </span>
      )}
      {passed && <span className={styles.passed}>Lewat</span>}
      {!seat.connected && !seat.isBot && <span className={base.offline}>terputus</span>}
    </div>
  );
}

function Standings({ state }: { state: DominoTableState }) {
  const final = state.phase === 'match_end';
  const rows = state.seats.filter((s) => !s.isEmpty).sort((a, b) => a.score - b.score || b.roundsWon - a.roundsWon || a.seatIndex - b.seatIndex);
  return (
    <ol className={styles.standings} aria-label={final ? 'Hasil akhir' : 'Poin sementara'}>
      {rows.map((seat) => {
        const best = final ? state.matchWinners.includes(seat.seatIndex) : state.winnerSeat === seat.seatIndex;
        return (
          <li key={seat.seatIndex} className={best ? styles.rowBest : ''}>
            <span className={styles.rowName}>
              {seat.seatIndex === state.viewerSeatIndex ? 'Anda' : seat.name}
              {best && <em>{final ? 'Juara' : 'Menang'}</em>}
            </span>
            <span className={styles.rowPenalty}>{seat.penalty ? `+${seat.penalty}` : '0'}</span>
            <span className={styles.rowBar} aria-hidden="true">
              <i style={{ scale: `${Math.min(1, seat.score / state.pointLimit)} 1` }} />
            </span>
            <strong>{seat.score}</strong>
          </li>
        );
      })}
    </ol>
  );
}

export function DominoTable({
  state,
  title,
  headerExtras,
  error,
  reconnecting,
  onMove,
  onNextRound,
  onRematch,
  onToWaiting,
  onLeave,
  onClearError,
}: DominoTableProps) {
  const countdown = useCountdown(state);
  const nextRound = useNextRoundSeconds(state);
  const myFrame = useEquippedFrame();
  useDominoEvents(state);

  const me = state.seats[state.viewerSeatIndex]!;
  const myTurn = state.turnSeat === me.seatIndex;
  const over = state.phase === 'round_end' || state.phase === 'match_end';
  const playable = useMemo(() => new Set(state.legal.map((m) => m.tileId)), [state.legal]);
  const turnKey = `${state.matchNumber}:${state.roundNumber}:${state.moveNumber}`;

  const [picked, setPicked] = useState<{ key: string; tileId: string } | null>(null);
  // With only one tile that fits there is nothing to choose, so it starts out picked.
  const only = playable.size === 1 ? state.legal[0]!.tileId : null;
  const selectedId = picked?.key === turnKey && playable.has(picked.tileId) ? picked.tileId : only;
  const options = state.legal.filter((m) => m.tileId === selectedId);
  const selectedTile = me.tiles.find((t) => t.id === selectedId) ?? null;

  // One move per turn: a double tap must not send a second one while the server answers.
  const sentRef = useRef<string | null>(null);
  useEffect(() => {
    if (error) sentRef.current = null;
  }, [error]);
  const play = (move: DominoMove) => {
    if (sentRef.current === turnKey) return;
    sentRef.current = turnKey;
    onMove(move);
  };
  const tapTile = (tileId: string) => {
    if (tileId === selectedId && options.length === 1) {
      play(options[0]!);
      return;
    }
    playSound('select');
    setPicked({ key: turnKey, tileId });
  };

  const [confirmLeave, setConfirmLeave] = useState(false);
  useEffect(() => {
    if (!confirmLeave) return;
    const t = window.setTimeout(() => setConfirmLeave(false), 3500);
    return () => window.clearTimeout(t);
  }, [confirmLeave]);
  const leave = () => {
    if (state.phase !== 'match_end' && !confirmLeave) setConfirmLeave(true);
    else onLeave();
  };

  const ordered = state.seats.map((_, k) => state.seats[(state.viewerSeatIndex + k) % state.seats.length]!);
  const seatPos = (seatIndex: number) => (seatIndex - state.viewerSeatIndex + state.seats.length) % state.seats.length;
  const nameOf = (seatIndex: number | null) =>
    seatIndex === null ? '' : seatIndex === state.viewerSeatIndex ? 'Anda' : state.seats[seatIndex]!.name;

  let message: { tone: 'info' | 'bad' | 'win'; text: string } | null = null;
  if (error) message = { tone: 'bad', text: error };
  else if (state.phase === 'match_end') {
    message = { tone: 'win', text: `Permainan selesai · ${state.matchWinners.map(nameOf).join(' & ')} juara!` };
  } else if (over) {
    message = {
      tone: 'win',
      text: state.blocked
        ? `Gaple! ${nameOf(state.winnerSeat)} menang dengan titik paling sedikit`
        : `${nameOf(state.winnerSeat)} menang, kartu habis duluan`,
    };
  } else if (myTurn && state.legal.length === 0) message = { tone: 'bad', text: 'Tidak ada yang cocok, giliran Anda dilewati' };
  else if (myTurn && state.mustOpenWith) message = { tone: 'info', text: `Anda buka ronde dengan balak ${label(state.mustOpenWith)}` };
  else if (myTurn && options.length === 2) message = { tone: 'info', text: 'Cocok di dua ujung. Pilih salah satu.' };
  else if (myTurn) message = { tone: 'info', text: state.board.length === 0 ? 'Giliran Anda membuka ronde' : 'Giliran Anda · pilih kartu yang menyala' };
  else if (state.turnSeat !== null) message = { tone: 'info', text: `Giliran ${nameOf(state.turnSeat)}` };

  const ends = state.board.length > 0 ? { left: state.board[0]!.left, right: state.board.at(-1)!.right } : null;

  return (
    <div className={base.screen}>
      <TableAmbience />
      <ScreenHeader
        title={title}
        onBack={leave}
        backLabel={confirmLeave ? 'Yakin keluar?' : 'Keluar meja'}
        confirmingBack={confirmLeave}
        showWallet={false}
      >
        {headerExtras}
        <span className="chip">Ronde {state.roundNumber}</span>
      </ScreenHeader>

      {reconnecting && (
        <div className={base.reconnect} role="status">
          Koneksi terputus. Menyambung ulang…
        </div>
      )}

      <main className={`${base.main} ${base.tableMain} ${styles.main}`}>
        <section className={styles.table} aria-label="Meja Gaple">
          <Table3D className={`${styles.felt} casino-felt`} seatAngles={SEAT_ANGLES} variant="overhead" lettering={false} />
          {ordered.map((seat, pos) =>
            pos === 0 ? null : <Seat key={seat.seatIndex} seat={seat} pos={pos} state={state} fraction={countdown?.fraction ?? null} />,
          )}
          <DominoBoard
            key={`${state.matchNumber}:${state.roundNumber}`}
            board={state.board}
            openingIndex={state.openingIndex}
            lastTileId={state.last?.tileId ?? null}
            seatPos={seatPos}
            tile={selectedTile}
            options={options}
            onMove={play}
          />
        </section>

        <section className={`${base.dock} ${styles.dock}`} aria-label="Kontrol">
          <div className={base.messageRow}>
            {message && (
              <span className={`${base.message} ${base[`message_${message.tone}`]}`} role={message.tone === 'bad' ? 'alert' : 'status'}>
                {message.text}
              </span>
            )}
            {countdown && state.turnSeat !== null && (
              <span className={base.timer} role="timer" aria-label="Sisa waktu giliran">
                {countdown.seconds} dtk
              </span>
            )}
            {error && (
              <button type="button" className={base.dismiss} onClick={onClearError} aria-label="Tutup pesan">
                <CloseIcon size={16} />
              </button>
            )}
          </div>

          <div className={styles.selfRow}>
            <div className={`${base.selfInfo} ${styles.self}`}>
              <span
                className={`${base.avatar} ${myTurn ? base.avatarTurn : ''} ${state.winnerSeat === me.seatIndex ? base.avatarWinner : ''}`}
                style={{ '--avatar-bg': SEAT_COLORS[me.seatIndex], '--pct': myTurn ? (countdown?.fraction ?? 1) : 0 } as CSSProperties}
                aria-hidden="true"
              >
                <span>{initials(me.name)}</span>
                <AvatarFrame frame={myFrame} />
                <EmoteBubble seat={me.seatIndex} />
              </span>
              <div className={base.selfText}>
                <strong>{me.name}</strong>
                <span>
                  {me.score}/{state.pointLimit} poin
                </span>
              </div>
            </div>

            {over ? (
              <Standings state={state} />
            ) : (
              <div className={styles.hand} role="group" aria-label="Kartu di tangan">
                {me.tiles.map((tile) => {
                  const fits = playable.has(tile.id);
                  return (
                    <button
                      key={tile.id}
                      type="button"
                      className={`${styles.handTile} ${fits ? styles.fits : myTurn ? styles.unfit : ''} ${tile.id === selectedId ? styles.selected : ''}`}
                      disabled={!fits}
                      aria-pressed={tile.id === selectedId}
                      aria-label={`Kartu ${tile.a} ${tile.b}`}
                      onClick={() => tapTile(tile.id)}
                    >
                      <DominoTile first={tile.a} second={tile.b} />
                    </button>
                  );
                })}
              </div>
            )}

            <div className={styles.actions}>
              {state.phase === 'match_end' ? (
                <>
                  {onRematch ? (
                    <Button3D variant="primary" size="lg" block onClick={onRematch}>
                      Main lagi
                    </Button3D>
                  ) : (
                    <p className={styles.waitNote}>Menunggu host memulai lagi…</p>
                  )}
                  {onToWaiting && (
                    <Button3D block onClick={onToWaiting}>
                      Ruang tunggu
                    </Button3D>
                  )}
                </>
              ) : over ? (
                onNextRound ? (
                  <Button3D variant="primary" size="lg" block onClick={onNextRound} sub={nextRound !== null ? `otomatis ${nextRound} dtk` : undefined}>
                    Ronde berikutnya
                  </Button3D>
                ) : (
                  <p className={styles.waitNote}>Ronde berikutnya{nextRound !== null ? ` dalam ${nextRound} dtk` : '…'}</p>
                )
              ) : options.length === 2 ? (
                <div className={styles.sides}>
                  {options.map((move) => (
                    <Button3D key={move.side} variant="primary" size="lg" onClick={() => play(move)}>
                      Ke ujung {ends?.[move.side]}
                    </Button3D>
                  ))}
                </div>
              ) : (
                <Button3D variant="primary" size="lg" block disabled={options.length === 0} onClick={() => play(options[0]!)}>
                  {selectedTile ? `Pasang ${label(selectedTile.id)}` : 'Pasang'}
                </Button3D>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
