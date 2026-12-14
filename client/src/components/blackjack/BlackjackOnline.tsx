import { EmoteBubble } from '../emotes/Emotes';
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import {
  BLACKJACK_MAX_HANDS_PER_SEAT,
  blackjackBasicStrategy,
  blackjackCardValue,
  type BlackjackAction,
  type BlackjackTableSeat,
  type BlackjackTableState,
} from '@capsa/shared';
import { playSound } from '../../audio/sound';
import { celebrateWin } from '../WinCelebration';
import { flightLayerClass, flyChips } from '../win/chipFlight';
import type { BjTransport, BlackjackSnapshot } from '../../transport/bjTransport';
import { AvatarFrame, frameTagClass } from '../../cosmetics/Frame';
import { DIAMONDS_PER_WIN, awardDiamonds, seatFaceSet, seatFrame } from '../../cosmetics/store';
import { formatChips } from '../../wallet/wallet';
import { Button3D } from '../Button3D';
import { CloseIcon } from '../Icons';
import { InvitePanel } from '../InvitePanel';
import { TableAmbience } from '../ambience/TableAmbience';
import { ScreenHeader } from '../ScreenHeader';
import tableStyles from '../BlackjackScreen.module.css';
import styles from './BlackjackOnline.module.css';
import {
  ACTION_LABELS,
  BetChips,
  ChipStack,
  DealerHand,
  HandView,
  blackjackWinShow,
  dealerTotalLabel,
  totalLabel,
} from './parts';
import { Table3D } from '../table3d/Table3D';

/** Seat directions on the 3D table's printed felt (90 = you, then clockwise). */
const BJ_ONLINE_SEAT_ANGLES = [125, 90, 55];

export interface BlackjackOnlineProps {
  snapshot: BlackjackSnapshot;
  transport: BjTransport;
  onLeave: () => void;
}

const SEAT_COLORS = ['#d08a2e', '#3b6fb6', '#c2416a', '#7a5bc0'];

function useTableCountdown(state: BlackjackTableState): { remainingMs: number; fraction: number } | null {
  const [value, setValue] = useState<{ remainingMs: number; fraction: number } | null>(null);
  useEffect(() => {
    if (state.timerRemainingMs === null || !state.timerLimitMs) {
      setValue(null);
      return;
    }
    const deadline = Date.now() + state.timerRemainingMs;
    const limit = state.timerLimitMs;
    const tick = () => {
      const left = Math.max(0, deadline - Date.now());
      setValue({ remainingMs: left, fraction: Math.min(1, left / limit) });
    };
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [state]);
  return value;
}

function seconds(ms: number): string {
  return `${Math.ceil(ms / 1000)} dtk`;
}

function seatNet(seat: BlackjackTableSeat): number {
  return seat.hands.reduce((sum, h) => sum + h.payout - h.bet, 0);
}

/** Sounds for new cards, the start of the viewer's turn and the viewer's result. */
function useTableSounds(state: BlackjackTableState, flightRef: RefObject<HTMLDivElement | null>): void {
  const prev = useRef<BlackjackTableState | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = state;
    if (!before) return;
    const count = (s: BlackjackTableState) =>
      s.dealer.filter(Boolean).length + s.seats.reduce((n, seat) => n + seat.hands.reduce((m, h) => m + h.cards.length, 0), 0);
    if (count(state) > count(before)) playSound('flick');
    if (state.turnSeat === state.viewerSeatIndex && before.turnSeat !== state.viewerSeatIndex) {
      window.setTimeout(() => playSound('turn'), 150);
    }
    if (state.phase === 'settled' && before.phase !== 'settled') {
      // Everyone sees the dealer pay each winner.
      for (const seat of state.seats) {
        const gain = seat.inRound ? seatNet(seat) : 0;
        if (gain > 0) flyChips(flightRef, 'dealer', `bet-${seat.seatIndex}`, { delay: 250, label: `+${formatChips(gain)}` });
      }
      const me = state.seats[state.viewerSeatIndex];
      if (me?.inRound) {
        const net = seatNet(me);
        const wins = me.hands.filter((h) => h.outcome === 'win' || h.outcome === 'blackjack').length;
        let celebrated = false;
        if (wins > 0) {
          const fresh = awardDiamonds(
            `bj:${state.roomCode}:${state.roundNumber}:${state.viewerSeatIndex}`,
            wins * DIAMONDS_PER_WIN,
            'Menang Blackjack',
          );
          if (fresh && net > 0) {
            celebrated = true;
            window.setTimeout(() => celebrateWin(blackjackWinShow(me.hands, net)), 1000);
          }
        }
        if (!celebrated) window.setTimeout(() => playSound(net > 0 ? 'finish' : net === 0 ? 'select' : 'pass'), 250);
      }
    }
  }, [state]);
}

function WaitingView({ state, transport }: { state: BlackjackTableState; transport: BjTransport }) {
  const isHost = state.viewerSeatIndex === state.hostSeat;
  const filled = state.seats.filter((s) => !s.isEmpty).length;
  return (
    <section className={styles.waiting} aria-label="Ruang tunggu Blackjack">
      <div className={styles.waitingCol}>
        <h2 className={styles.sectionTitle}>Kursi di meja</h2>
        <ol className={styles.seatList}>
          {state.seats.map((seat) => {
            const isSelf = !seat.isEmpty && seat.seatIndex === state.viewerSeatIndex;
            return (
              <li key={seat.seatIndex} className={`${styles.seatCard} ${seat.isEmpty ? styles.seatCardEmpty : ''}`}>
                <span
                  className={styles.avatar}
                  style={{ '--avatar-bg': SEAT_COLORS[seat.seatIndex] } as CSSProperties}
                  aria-hidden="true"
                >
                  {seat.isEmpty ? seat.seatIndex + 1 : seat.name.charAt(0).toUpperCase()}
                  {!seat.isEmpty && <AvatarFrame frame={seatFrame(seat, state.viewerSeatIndex)} />}
                </span>
                <span className={styles.seatName}>
                  {seat.isEmpty ? 'Kursi kosong' : seat.name}
                  {seat.seatIndex === state.hostSeat && !seat.isEmpty && <span className={styles.tagHost}>Host</span>}
                  {isSelf && <span className={styles.tagSelf}>Anda</span>}
                  {seat.isBot && <span className={styles.tagBot}>Bot</span>}
                  {!seat.isEmpty && !seat.isBot && !seat.connected && <span className={styles.tagOff}>Terputus</span>}
                </span>
                {isHost && seat.isEmpty && (
                  <Button3D size="sm" onClick={() => transport.addBot(seat.seatIndex)}>
                    + Bot
                  </Button3D>
                )}
                {isHost && seat.isBot && (
                  <Button3D size="sm" variant="danger" onClick={() => transport.removeBot(seat.seatIndex)}>
                    Hapus
                  </Button3D>
                )}
              </li>
            );
          })}
        </ol>
        <p className={styles.note}>
          Semua pemain mulai dengan modal meja {formatChips(state.startingStack)} chip. Taruhan minimal {state.minBet}, maksimal
          sebanyak modal yang dimiliki.
        </p>
        {isHost ? (
          <Button3D variant="primary" size="lg" block onClick={() => transport.start()}>
            Mulai ({filled} pemain)
          </Button3D>
        ) : (
          <p className={styles.waitingNote}>Menunggu host memulai…</p>
        )}
      </div>
      <aside className={styles.waitingCol}>
        <h2 className={styles.sectionTitle}>Undang teman</h2>
        <InvitePanel roomCode={state.roomCode} queryKey="bj" />
      </aside>
    </section>
  );
}

function SeatSpot({
  seat,
  state,
  countdownFraction,
}: {
  seat: BlackjackTableSeat;
  state: BlackjackTableState;
  countdownFraction: number | null;
}) {
  const isSelf = seat.seatIndex === state.viewerSeatIndex;
  const isTurn = state.turnSeat === seat.seatIndex;
  const totalBet = seat.inRound ? seat.hands.reduce((s, h) => s + h.bet, 0) : (seat.pendingBet ?? 0);

  if (seat.isEmpty) {
    return (
      <div className={`${styles.spot} ${styles.spotEmpty}`}>
        <span className={tableStyles.betRing} />
        <span className={styles.spotEmptyLabel}>Kursi kosong</span>
      </div>
    );
  }

  let status: string | null = null;
  if (!seat.inRound) {
    if (state.phase === 'betting') status = seat.pendingBet !== null ? 'Siap' : seat.stack < state.minBet ? 'Modal habis' : 'Memilih taruhan…';
    else if (state.phase !== 'waiting') status = 'Ikut ronde berikutnya';
  }

  return (
    <div className={`${styles.spot} ${isTurn ? styles.spotTurn : ''} ${isSelf ? styles.spotSelf : ''}`}>
      <div className={styles.spotHands}>
        {seat.inRound ? (
          seat.hands.map((hand, i) => (
            <HandView
              key={i}
              hand={hand}
              active={isTurn && i === seat.activeHand}
              showBet={seat.hands.length > 1}
              faceSet={seatFaceSet(seat, state.viewerSeatIndex)}
            />
          ))
        ) : (
          status && <span className={styles.spotStatus}>{status}</span>
        )}
      </div>
      <div className={`${tableStyles.betRing} ${totalBet > 0 ? tableStyles.betRingOn : ''}`} data-fly={`bet-${seat.seatIndex}`}>
        {totalBet > 0 && <ChipStack amount={totalBet} />}
      </div>
      <span
        className={`${tableStyles.nameTag} ${styles.spotTag} ${frameTagClass(seatFrame(seat, state.viewerSeatIndex))}`}
      >
        <EmoteBubble seat={seat.seatIndex} above />
        <span className={styles.spotName}>
          {seat.name}
          {isSelf ? ' (Anda)' : ''}
          {seat.isBot && <span className={styles.tagBot}>Bot</span>}
        </span>
        <span className={styles.spotStack}>
          {formatChips(seat.stack)}
          {seat.rebuys > 0 ? ` · isi ulang ${seat.rebuys}×` : ''}
          {!seat.isBot && !seat.connected ? ' · terputus' : ''}
        </span>
      </span>
      {isTurn && countdownFraction !== null && (
        <span className={styles.turnBar} aria-hidden="true">
          <span style={{ transform: `scaleX(${countdownFraction})` }} />
        </span>
      )}
    </div>
  );
}

export function BlackjackOnline({ snapshot, transport, onLeave }: BlackjackOnlineProps) {
  const state = snapshot.state!;
  const countdown = useTableCountdown(state);
  const [bet, setBet] = useState(0);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const flightRef = useRef<HTMLDivElement>(null);
  useTableSounds(state, flightRef);

  const me = state.seats[state.viewerSeatIndex]!;

  useEffect(() => {
    if (state.phase === 'betting' && me.pendingBet === null) {
      setBet((current) => Math.min(current, me.stack));
    }
  }, [state.phase, me.pendingBet, me.stack]);

  useEffect(() => {
    if (!confirmLeave) return;
    const t = window.setTimeout(() => setConfirmLeave(false), 3500);
    return () => window.clearTimeout(t);
  }, [confirmLeave]);

  const leave = () => {
    if (!confirmLeave && state.phase !== 'waiting') {
      setConfirmLeave(true);
      return;
    }
    onLeave();
  };

  const myTurn = state.phase === 'playing' && state.turnSeat === state.viewerSeatIndex;
  const hand = myTurn ? me.hands[me.activeHand] : undefined;
  const dealerUp = state.dealer[0] ?? null;
  const options = { hit: false, stand: false, double: false, split: false };
  if (hand) {
    const firstTwo = hand.cards.length === 2;
    const pair = firstTwo && blackjackCardValue(hand.cards[0]!) === blackjackCardValue(hand.cards[1]!);
    const afford = me.stack >= hand.bet;
    options.hit = !hand.splitAces;
    options.stand = true;
    options.double = firstTwo && !hand.splitAces && afford;
    options.split = pair && !hand.splitAces && me.hands.length < BLACKJACK_MAX_HANDS_PER_SEAT && afford;
  }

  let message: { tone: 'info' | 'bad' | 'result'; text: string } | null = null;
  if (snapshot.error) {
    message = { tone: 'bad', text: snapshot.error };
  } else if (state.phase === 'betting') {
    if (me.stack < state.minBet) message = { tone: 'bad', text: 'Modal meja Anda habis — isi ulang untuk ikut lagi' };
    else if (me.pendingBet !== null)
      message = {
        tone: 'info',
        text: `Taruhan ${formatChips(me.pendingBet)} dipasang — menunggu pemain lain${countdown ? ` (${seconds(countdown.remainingMs)})` : ''}`,
      };
    else message = { tone: 'info', text: `Pasang taruhan${countdown ? ` · sisa ${seconds(countdown.remainingMs)}` : ''}` };
  } else if (myTurn && hand && dealerUp) {
    const suggestion = blackjackBasicStrategy(hand.cards, dealerUp, { canDouble: options.double, canSplit: options.split });
    const up = blackjackCardValue(dealerUp);
    message = {
      tone: 'info',
      text: `${totalLabel(hand.cards)} lawan ${up === 11 ? 'A' : up} bandar — saran: ${ACTION_LABELS[suggestion]}${
        countdown ? ` · ${seconds(countdown.remainingMs)}` : ''
      }`,
    };
  } else if (state.phase === 'playing') {
    const who = state.turnSeat !== null ? state.seats[state.turnSeat]?.name : null;
    message = { tone: 'info', text: who ? `Giliran ${who}…` : 'Menunggu…' };
  } else if (state.phase === 'dealer') {
    message = { tone: 'info', text: 'Giliran bandar…' };
  } else if (state.phase === 'settled') {
    const next = countdown ? ` · ronde berikutnya ${seconds(countdown.remainingMs)}` : '';
    if (me.inRound) {
      const net = seatNet(me);
      message = {
        tone: 'result',
        text: (net > 0 ? `Anda menang ${formatChips(net)}` : net === 0 ? 'Seri' : `Anda kalah ${formatChips(-net)}`) + next,
      };
    } else {
      message = { tone: 'info', text: `Ronde selesai${next}` };
    }
  }

  const act = (action: BlackjackAction) => transport.act(action);
  const betLimit = me.stack;

  return (
    <div className={tableStyles.screen}>
      <TableAmbience />
      <ScreenHeader
        title="Blackjack Online"
        onBack={leave}
        backLabel={confirmLeave ? 'Yakin keluar?' : 'Keluar meja'}
        confirmingBack={confirmLeave}
        showWallet={false}
      >
        <span className="chip chip--accent">Meja {state.roomCode}</span>
        {state.roundNumber > 0 && <span className="chip">Ronde {state.roundNumber}</span>}
      </ScreenHeader>

      {snapshot.connectionStatus === 'reconnecting' && (
        <div className={styles.reconnect} role="status">
          Koneksi terputus. Menyambung ulang…
        </div>
      )}

      <main className={tableStyles.main}>
        <div ref={flightRef} className={flightLayerClass} aria-hidden="true" />
        {state.phase === 'waiting' ? (
          <WaitingView state={state} transport={transport} />
        ) : (
          <>
            <section className={`${tableStyles.table} ${styles.table}`} aria-label="Meja blackjack online">
              <Table3D className={`${tableStyles.felt} casino-felt`} shape="half" seatAngles={BJ_ONLINE_SEAT_ANGLES} />
              <div className={tableStyles.dealer}>
                <span className={tableStyles.nameTag} data-fly="dealer">Bandar</span>
                <div className={tableStyles.handRow}>
                  {state.dealer.length > 0 ? (
                    <DealerHand cards={state.dealer} />
                  ) : (
                    <div className={tableStyles.hand}>
                      <span className={tableStyles.ghost} />
                      <span className={tableStyles.ghost} />
                    </div>
                  )}
                  {dealerTotalLabel(state.dealer) && (
                    <span className={tableStyles.total}>{dealerTotalLabel(state.dealer)}</span>
                  )}
                </div>
              </div>
              <div className={tableStyles.rules}>
                <strong>BLACKJACK MEMBAYAR 3 : 2</strong>
                <span>Bandar ambil sampai 16, berhenti di 17</span>
              </div>
              <div className={styles.seats}>
                {state.seats.map((seat) => (
                  <SeatSpot
                    key={seat.seatIndex}
                    seat={seat}
                    state={state}
                    countdownFraction={state.timerKind === 'turn' && countdown ? countdown.fraction : null}
                  />
                ))}
              </div>
            </section>

            <section className={tableStyles.dock} aria-label="Kontrol">
              <div className={tableStyles.messageRow}>
                {message && (
                  <span
                    className={`${tableStyles.message} ${tableStyles[`message_${message.tone}`] ?? ''}`}
                    role={message.tone === 'bad' ? 'alert' : 'status'}
                  >
                    {message.text}
                  </span>
                )}
                {snapshot.error && (
                  <button type="button" className={styles.dismiss} onClick={() => transport.clearError()} aria-label="Tutup pesan">
                    <CloseIcon size={16} />
                  </button>
                )}
              </div>

              {myTurn ? (
                <div className={tableStyles.actions}>
                  <Button3D variant="primary" size="lg" disabled={!options.hit} onClick={() => act('hit')}>
                    Ambil
                  </Button3D>
                  <Button3D size="lg" onClick={() => act('stand')}>
                    Cukup
                  </Button3D>
                  <Button3D size="lg" disabled={!options.double} onClick={() => act('double')} sub={hand ? `+${formatChips(hand.bet)}` : undefined}>
                    Gandakan
                  </Button3D>
                  <Button3D size="lg" disabled={!options.split} onClick={() => act('split')} sub={options.split ? `+${formatChips(hand?.bet ?? 0)}` : 'perlu pasangan'}>
                    Pisah
                  </Button3D>
                </div>
              ) : state.phase === 'betting' && me.stack < state.minBet && !me.inRound ? (
                <div className={tableStyles.betButtons}>
                  <Button3D variant="primary" size="lg" onClick={() => transport.rebuy()}>
                    Isi ulang modal ({formatChips(state.startingStack)})
                  </Button3D>
                </div>
              ) : state.phase === 'betting' && me.pendingBet === null ? (
                <div className={tableStyles.betting}>
                  <BetChips
                    limit={betLimit}
                    current={bet}
                    onAdd={(value) => {
                      playSound('select');
                      setBet((b) => Math.min(betLimit, b + value));
                    }}
                  />
                  <div className={tableStyles.betButtons}>
                    <Button3D size="md" onClick={() => setBet(0)} disabled={bet === 0}>
                      Hapus
                    </Button3D>
                    <Button3D
                      variant="primary"
                      size="lg"
                      className={tableStyles.dealBtn}
                      disabled={bet < state.minBet || bet > betLimit}
                      onClick={() => transport.bet(bet)}
                    >
                      Pasang {bet > 0 ? formatChips(bet) : 'taruhan'}
                    </Button3D>
                  </div>
                </div>
              ) : (
                <div className={tableStyles.actions} aria-hidden="true" />
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
