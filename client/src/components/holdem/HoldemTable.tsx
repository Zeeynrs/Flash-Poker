import { EmoteBubble } from '../emotes/Emotes';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import {
  evaluateBestHand,
  formatRankLabel,
  pokerValue,
  type Card,
  type HoldemAction,
  type HoldemSeatView,
  type HoldemTableState,
} from '@capsa/shared';
import { playSound } from '../../audio/sound';
import { celebrateWin } from '../WinCelebration';
import { flightLayerClass, flyChips } from '../win/chipFlight';
import { AvatarFrame } from '../../cosmetics/Frame';
import { DIAMONDS_PER_WIN, awardDiamonds, hashKey, seatCardBack, seatFaceSet, useEquippedFrame } from '../../cosmetics/store';
import { formatChips } from '../../wallet/wallet';
import { Button3D } from '../Button3D';
import { CloseIcon } from '../Icons';
import { PlayingCard } from '../PlayingCard';
import { TableAmbience } from '../ambience/TableAmbience';
import { ScreenHeader } from '../ScreenHeader';
import styles from './HoldemTable.module.css';
import { Table3D } from '../table3d/Table3D';

/** Seat directions on the 3D table's printed felt (90 = you, then clockwise). */
const HOLDEM_SEAT_ANGLES = [90, 180, 238, 270, 302, 0];

export interface HoldemTableProps {
  state: HoldemTableState;
  title: string;
  headerExtras?: ReactNode;
  showWallet: boolean;
  error: string | null;
  reconnecting?: boolean;
  onAction: (action: HoldemAction) => void;
  onRebuy: () => void;
  rebuyLabel: string;
  onLeave: () => void;
  onClearError: () => void;
}

export const SEAT_COLORS = ['#d08a2e', '#3b6fb6', '#c2416a', '#7a5bc0', '#2f9e8f', '#b8742a'];
const STREET_LABELS: Record<string, string> = {
  preflop: 'Sebelum flop',
  flop: 'Flop',
  turn: 'Turn',
  river: 'River',
  showdown: 'Buka kartu',
};

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length > 1) return (parts[0]!.charAt(0) + parts[1]!.charAt(0)).toUpperCase();
  return name.charAt(0).toUpperCase();
}

function holeLabel(hole: readonly Card[], community: readonly Card[]): string | null {
  if (hole.length !== 2) return null;
  if (community.length >= 3) return evaluateBestHand([...hole, ...community]).label;
  const [a, b] = [...hole].sort((x, y) => pokerValue(y) - pokerValue(x)) as [Card, Card];
  if (pokerValue(a) === pokerValue(b)) return `Sepasang ${formatRankLabel(a.rank)}`;
  return `${formatRankLabel(a.rank)}-${formatRankLabel(b.rank)} ${a.suit === b.suit ? 'satu kembang' : 'beda kembang'}`;
}

export function useCountdown(state: { timerRemainingMs: number | null; timerLimitMs: number | null }) {
  const [countdown, setCountdown] = useState<{ fraction: number; seconds: number } | null>(null);
  useEffect(() => {
    if (state.timerRemainingMs === null || !state.timerLimitMs) {
      setCountdown(null);
      return;
    }
    const deadline = Date.now() + state.timerRemainingMs;
    const limit = state.timerLimitMs;
    const tick = () => {
      const remaining = Math.max(0, deadline - Date.now());
      setCountdown({ fraction: Math.min(1, remaining / limit), seconds: Math.ceil(remaining / 1000) });
    };
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [state]);
  return countdown;
}

/** The five cards behind a winner's hand; empty when everyone else folded (nothing was shown). */
function winningCards(seat: HoldemSeatView, community: readonly Card[]): readonly Card[] {
  const hole = seat.hole.filter((c): c is Card => c !== null);
  if (seat.won <= 0 || !seat.handLabel || hole.length !== 2 || community.length < 3) return [];
  return evaluateBestHand([...hole, ...community]).cards;
}

function useHoldemSounds(state: HoldemTableState, flightRef: RefObject<HTMLDivElement | null>): void {
  const prev = useRef<HoldemTableState | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = state;
    if (!before) return;
    if (state.community.length > before.community.length || state.handNumber !== before.handNumber) {
      playSound('flick');
    }
    if (state.turnSeat === state.viewerSeatIndex && before.turnSeat !== state.viewerSeatIndex) {
      window.setTimeout(() => playSound('turn'), 120);
    }
    if (state.phase === 'between' && before.phase === 'playing') {
      const me = state.seats[state.viewerSeatIndex];
      // At a showdown the winning cards light up first, then the pot moves.
      const showdown = state.seats.some((s) => s.handLabel);
      const wait = showdown ? 800 : 200;
      for (const seat of state.seats) {
        if (seat.won > 0) flyChips(flightRef, 'pot', `seat-${seat.seatIndex}`, { delay: wait, label: `+${formatChips(seat.won)}`, count: 14 });
      }
      let celebrated = false;
      if (me?.inHand && me.won > 0) {
        const board = state.community.map((c) => c.id).join(',');
        const fresh = awardDiamonds(
          `he:${state.roomCode ?? 'solo'}:${state.handNumber}:${hashKey(board)}`,
          DIAMONDS_PER_WIN,
          "Menang pot Hold'em",
        );
        if (fresh) {
          celebrated = true;
          const cards = winningCards(me, state.community);
          const gain = `+${formatChips(me.won)} chip`;
          window.setTimeout(
            () =>
              celebrateWin(
                cards.length > 0
                  ? { title: 'MENANG POT!', detail: `${me.handLabel} · ${gain}`, cards }
                  : { title: 'MENANG POT!', detail: gain, piece: 'chips', brief: true },
              ),
            // After a fold the next hand starts in 2.5 s, so that show has to be quick.
            wait + (showdown ? 800 : 450),
          );
        }
      }
      if (me?.inHand && !celebrated) window.setTimeout(() => playSound(me.won > 0 ? 'finish' : 'pass'), 200);
    }
  }, [state]);
}

function Seat({
  seat,
  pos,
  state,
  countdown,
  showdownClass,
}: {
  seat: HoldemSeatView;
  pos: number;
  state: HoldemTableState;
  countdown: number | null;
  showdownClass: (card: Card) => string | undefined;
}) {
  const isTurn = state.turnSeat === seat.seatIndex;
  const isSelf = seat.seatIndex === state.viewerSeatIndex;
  const winner = state.phase === 'between' && seat.won > 0;

  if (seat.isEmpty) {
    return (
      <div className={`${styles.seat} ${styles[`pos${pos}`]} ${styles.seatEmpty}`} aria-label="Kursi kosong">
        <span className={styles.avatarEmpty} />
      </div>
    );
  }

  let status: string | null = seat.lastAction;
  if (seat.folded) status = 'Fold';
  else if (seat.allIn) status = 'All-in';
  if (seat.sittingOut) status = seat.stack <= 0 ? 'Bangkrut' : 'Menunggu tangan baru';
  if (winner) status = `Menang ${formatChips(seat.won)}`;

  const ring = isTurn && countdown !== null ? countdown : isTurn ? 1 : 0;

  return (
    <div
      className={[
        styles.seat,
        styles[`pos${pos}`],
        seat.folded || seat.sittingOut ? styles.seatOut : '',
        isTurn ? styles.seatTurn : '',
        winner ? styles.seatWinner : '',
      ].join(' ')}
      aria-label={`${seat.name}, ${seat.stack} chip${isTurn ? ', sedang giliran' : ''}`}
    >
      {!isSelf && seat.hole.length > 0 && (
        <div
          className={`${styles.seatCards} ${seat.hole.some(Boolean) ? styles.seatCardsShown : ''}`}
          aria-hidden="true"
        >
          {seat.hole.map((card, i) =>
            card ? (
              <PlayingCard
                key={card.id}
                card={card}
                size="table"
                faceSet={seatFaceSet(seat, state.viewerSeatIndex)}
                className={`${styles.reveal} ${showdownClass(card) ?? ''}`}
              />
            ) : (
              <PlayingCard key={`b${i}`} faceDown size="table" cardBack={seatCardBack(seat, state.viewerSeatIndex)} />
            ),
          )}
        </div>
      )}
      <span
        className={`${styles.avatar} ${isTurn ? styles.avatarTurn : ''}`}
        data-fly={`seat-${seat.seatIndex}`}
        style={{ '--avatar-bg': SEAT_COLORS[seat.seatIndex % SEAT_COLORS.length], '--pct': ring } as CSSProperties}
        aria-hidden="true"
      >
        <span>{initials(seat.name)}</span>
        <AvatarFrame frame={seat.frame} />
        <EmoteBubble seat={seat.seatIndex} />
        {state.button === seat.seatIndex && <span className={styles.dealerBtn}>D</span>}
      </span>
      <span className={styles.plate}>
        <span className={styles.plateName}>
          <span className={styles.playerName}>{isSelf ? 'Anda' : seat.name}</span>
          {seat.isBot && <span className={styles.botTag}>BOT</span>}
        </span>
        <span className={styles.plateStack}>{formatChips(seat.stack)}</span>
      </span>
      {status && <span className={`${styles.status} ${winner ? styles.statusWin : ''}`}>{status}</span>}
      {seat.handLabel && <span className={styles.handLabel}>{seat.handLabel}</span>}
      {!seat.connected && !seat.isBot && <span className={styles.offline}>terputus</span>}
      {seat.streetBet > 0 && (
        <span className={styles.bet}>
          <span className={styles.chip} aria-hidden="true" />
          {formatChips(seat.streetBet)}
        </span>
      )}
    </div>
  );
}

export function HoldemTable({
  state,
  title,
  headerExtras,
  showWallet,
  error,
  reconnecting,
  onAction,
  onRebuy,
  rebuyLabel,
  onLeave,
  onClearError,
}: HoldemTableProps) {
  const countdown = useCountdown(state);
  const myFrame = useEquippedFrame();
  const flightRef = useRef<HTMLDivElement>(null);
  useHoldemSounds(state, flightRef);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const me = state.seats[state.viewerSeatIndex]!;
  const legal = state.legal;
  const myHole = me.hole.filter((c): c is Card => c !== null);

  const turnKey = `${state.handNumber}:${state.street}:${state.currentBet}:${state.turnSeat}`;
  const [raiseTo, setRaiseTo] = useState(0);
  const [confirmFold, setConfirmFold] = useState(false);
  useEffect(() => {
    // Reset the raise size and any pending fold confirmation whenever a new decision starts.
    if (legal) setRaiseTo(legal.minRaiseTo);
    setConfirmFold(false);
  }, [turnKey]);

  useEffect(() => {
    if (!confirmFold) return;
    const t = window.setTimeout(() => setConfirmFold(false), 3000);
    return () => window.clearTimeout(t);
  }, [confirmFold]);

  /** Folding when checking is free is almost always a misclick: ask once before doing it. */
  const fold = () => {
    if (legal?.check && !confirmFold) {
      setConfirmFold(true);
      return;
    }
    setConfirmFold(false);
    onAction({ type: 'fold' });
  };

  useEffect(() => {
    if (!confirmLeave) return;
    const t = window.setTimeout(() => setConfirmLeave(false), 3500);
    return () => window.clearTimeout(t);
  }, [confirmLeave]);

  const ordered = useMemo(() => {
    const n = state.seats.length;
    return state.seats.map((_, k) => state.seats[(state.viewerSeatIndex + k) % n]!);
  }, [state.seats, state.viewerSeatIndex]);

  const winners = state.phase === 'between' ? state.seats.filter((s) => s.won > 0) : [];
  const litCards = useMemo(
    () => new Set(state.phase === 'between' ? state.seats.flatMap((s) => winningCards(s, state.community).map((c) => c.id)) : []),
    [state.phase, state.seats, state.community],
  );
  /** At a showdown the winning five stand out and the rest step back. */
  const showdownClass = (card: Card) => (litCards.size === 0 ? '' : litCards.has(card.id) ? styles.cardLit : styles.cardDim);
  const leave = () => {
    if (!confirmLeave && me.inHand && state.phase === 'playing') {
      setConfirmLeave(true);
      return;
    }
    onLeave();
  };

  const clampRaise = (value: number) =>
    legal ? Math.max(legal.minRaiseTo, Math.min(legal.maxRaiseTo, Math.round(value))) : value;
  const potAfterCall = state.pot + (legal?.callAmount ?? 0);
  const presets = legal
    ? [
        { label: 'Min', to: legal.minRaiseTo },
        { label: '½ Pot', to: clampRaise(state.currentBet + potAfterCall / 2) },
        { label: 'Pot', to: clampRaise(state.currentBet + potAfterCall) },
        { label: 'All-in', to: legal.maxRaiseTo },
      ]
    : [];

  let message: { tone: 'info' | 'bad' | 'win'; text: string } | null = null;
  if (error) message = { tone: 'bad', text: error };
  else if (state.notice) message = { tone: 'info', text: state.notice };
  else if (winners.length > 0) {
    message = {
      tone: 'win',
      text: winners
        .map((w) => `${w.seatIndex === state.viewerSeatIndex ? 'Anda' : w.name} menang ${formatChips(w.won)}${w.handLabel ? ` · ${w.handLabel}` : ''}`)
        .join(' — '),
    };
  } else if (legal) {
    message = {
      tone: 'info',
      text: legal.check ? 'Giliran Anda · lewat atau pasang' : `Giliran Anda — perlu ${formatChips(legal.callAmount)} untuk ikut`,
    };
  } else if (state.turnSeat !== null) {
    const who = state.seats[state.turnSeat];
    message = { tone: 'info', text: `Giliran ${who?.isBot ? `${who.name} berpikir…` : (who?.name ?? 'pemain')}` };
  }

  const broke = !me.inHand && me.stack < state.bigBlind;
  const raiseLabel = legal && raiseTo >= legal.maxRaiseTo ? 'Semua chip' : state.currentBet === 0 ? 'Pasang' : 'Naikkan';

  return (
    <div className={styles.screen}>
      <TableAmbience />
      <ScreenHeader
        title={title}
        onBack={leave}
        backLabel={confirmLeave ? 'Yakin keluar? (tangan ini hangus)' : 'Keluar meja'}
        confirmingBack={confirmLeave}
        showWallet={showWallet}
      >
        {headerExtras}
        <span className="chip">
          Blind {state.smallBlind}/{state.bigBlind}
        </span>
        {state.handNumber > 0 && <span className="chip">Tangan #{state.handNumber}</span>}
      </ScreenHeader>

      {reconnecting && (
        <div className={styles.reconnect} role="status">
          Koneksi terputus. Menyambung ulang…
        </div>
      )}

      <main className={`${styles.main} ${styles.tableMain}`}>
        <div ref={flightRef} className={flightLayerClass} aria-hidden="true" />
        <section className={styles.table} aria-label="Meja Texas Hold'em">
          <Table3D className={`${styles.felt} casino-felt`} seatAngles={HOLDEM_SEAT_ANGLES} variant="overhead" />
          {ordered.map((seat, pos) =>
            pos === 0 ? null : (
              <Seat
                key={seat.seatIndex}
                seat={seat}
                pos={pos}
                state={state}
                countdown={countdown?.fraction ?? null}
                showdownClass={showdownClass}
              />
            ),
          )}

          <div className={styles.center}>
            <span className={`${styles.pot} ${winners.length > 0 ? styles.potWon : ''}`} data-fly="pot">
              <span className={styles.chip} aria-hidden="true" />
              Pot {formatChips(state.pot)}
            </span>
            <div className={styles.board}>
              {[0, 1, 2, 3, 4].map((i) => {
                const card = state.community[i];
                return card ? (
                  <PlayingCard key={card.id} card={card} size="table" className={`${styles.boardCard} ${showdownClass(card) ?? ''}`} />
                ) : (
                  <span key={`slot${i}`} className={styles.slot} />
                );
              })}
            </div>
            {state.street && <span className={styles.street}>{STREET_LABELS[state.street]}</span>}
          </div>

          <div className={`${styles.selfBet}`}>
            {me.streetBet > 0 && (
              <span className={styles.bet}>
                <span className={styles.chip} aria-hidden="true" />
                {formatChips(me.streetBet)}
              </span>
            )}
          </div>
        </section>

        <section className={styles.dock} aria-label="Kontrol">
          <div className={styles.messageRow}>
            {message && (
              <span className={`${styles.message} ${styles[`message_${message.tone}`]}`} role={message.tone === 'bad' ? 'alert' : 'status'}>
                {message.text}
              </span>
            )}
            {countdown && state.turnSeat !== null && (
              <span className={styles.timer} role="timer" aria-label="Sisa waktu giliran">
                {countdown.seconds} dtk
              </span>
            )}
            {error && (
              <button type="button" className={styles.dismiss} onClick={onClearError} aria-label="Tutup pesan">
                <CloseIcon size={16} />
              </button>
            )}
          </div>

          <div className={styles.selfRow}>
            <div className={styles.selfInfo}>
              <span
                className={`${styles.avatar} ${state.turnSeat === me.seatIndex ? styles.avatarTurn : ''} ${
                  winners.includes(me) ? styles.avatarWinner : ''
                }`}
                data-fly={`seat-${me.seatIndex}`}
                style={
                  {
                    '--avatar-bg': SEAT_COLORS[me.seatIndex % SEAT_COLORS.length],
                    '--pct': state.turnSeat === me.seatIndex ? (countdown?.fraction ?? 1) : 0,
                  } as CSSProperties
                }
                aria-hidden="true"
              >
                <span>{initials(me.name)}</span>
                <AvatarFrame frame={myFrame} />
                <EmoteBubble seat={me.seatIndex} />
                {state.button === me.seatIndex && <span className={styles.dealerBtn}>D</span>}
              </span>
              <div className={styles.selfText}>
                <strong>{me.name}</strong>
                <span>
                  Chip {formatChips(me.stack)}
                  {me.rebuys > 0 ? ` · isi ulang ${me.rebuys}×` : ''}
                </span>
              </div>
            </div>

            <div className={styles.myCards}>
              {myHole.length > 0 ? (
                myHole.map((card, i) => (
                  <PlayingCard
                    key={card.id}
                    card={card}
                    size="hand"
                    className={`${styles.myCard} ${me.folded ? styles.myCardFolded : (showdownClass(card) ?? '')}`}
                    style={{ '--fan-rot': `${i === 0 ? -5 : 5}deg` } as CSSProperties}
                  />
                ))
              ) : (
                <span className={styles.noCards}>{me.sittingOut ? 'Menunggu tangan berikutnya' : ''}</span>
              )}
              {myHole.length === 2 && !me.folded && (
                <span className={styles.strength}>{me.handLabel ?? holeLabel(myHole, state.community)}</span>
              )}
            </div>

            <div className={styles.actions}>
              {broke ? (
                <Button3D variant="primary" size="lg" block onClick={onRebuy}>
                  {rebuyLabel}
                </Button3D>
              ) : legal ? (
                <>
                  {legal.canRaise && (
                    <div className={styles.sizer}>
                      <div className={styles.presets}>
                        {presets.map((p) => (
                          <Button3D key={p.label} size="sm" active={raiseTo === p.to} aria-pressed={raiseTo === p.to} onClick={() => setRaiseTo(p.to)}>
                            {p.label}
                          </Button3D>
                        ))}
                      </div>
                      <input
                        type="range"
                        className={styles.slider}
                        min={legal.minRaiseTo}
                        max={legal.maxRaiseTo}
                        step={state.smallBlind}
                        value={raiseTo}
                        onChange={(e) => setRaiseTo(clampRaise(Number(e.target.value)))}
                        aria-label="Jumlah kenaikan taruhan"
                      />
                    </div>
                  )}
                  <div className={styles.buttons}>
                    <Button3D
                      variant="danger"
                      size="lg"
                      onClick={fold}
                      sub={confirmFold ? 'bisa lewat gratis' : undefined}
                      aria-label={confirmFold ? 'Yakin menyerah? Anda bisa lewat gratis' : 'Menyerah'}
                    >
                      {confirmFold ? 'Yakin?' : 'Menyerah'}
                    </Button3D>
                    <Button3D
                      size="lg"
                      variant="primary"
                      onClick={() => onAction({ type: legal.check ? 'check' : 'call' })}
                      sub={legal.check ? 'gratis' : formatChips(legal.callAmount)}
                    >
                      {legal.check ? 'Lewat' : 'Ikut'}
                    </Button3D>
                    <Button3D
                      variant="secondary"
                      size="lg"
                      className={styles.raiseBtn}
                      disabled={!legal.canRaise}
                      onClick={() => onAction({ type: 'raise', to: raiseTo })}
                      sub={legal.canRaise ? `ke ${formatChips(raiseTo)}` : '—'}
                    >
                      {raiseLabel}
                    </Button3D>
                  </div>
                </>
              ) : (
                <div className={styles.idle} aria-hidden="true" />
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
