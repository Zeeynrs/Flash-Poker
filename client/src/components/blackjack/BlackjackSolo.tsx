import { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyBlackjackAction,
  blackjackBasicStrategy,
  blackjackCardValue,
  blackjackNeedsReshuffle,
  blackjackSeatPayout,
  createBlackjackShoe,
  dealerStep,
  getBlackjackOptions,
  startBlackjackRound,
  type BlackjackAction,
  type BlackjackRound,
  type Card,
} from '@capsa/shared';
import { playSound } from '../../audio/sound';
import { celebrateWin } from '../WinCelebration';
import { flightLayerClass, flyChips } from '../win/chipFlight';
import { DIAMONDS_PER_WIN, awardDiamonds, hashKey } from '../../cosmetics/store';
import { addChips, formatChips, spendChips, useChips } from '../../wallet/wallet';
import { Button3D } from '../Button3D';
import { TableAmbience } from '../ambience/TableAmbience';
import { ScreenHeader } from '../ScreenHeader';
import styles from '../BlackjackScreen.module.css';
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
const BJ_SOLO_SEAT_ANGLES: number[] = [];

export interface BlackjackSoloProps {
  playerName: string;
  onBack: () => void;
}

const MAX_BET = 1_000;
const DEALER_STEP_MS = 700;

export function BlackjackSolo({ playerName, onBack }: BlackjackSoloProps) {
  const chips = useChips();
  const shoeRef = useRef<Card[]>(createBlackjackShoe());
  const [round, setRoundState] = useState<BlackjackRound | null>(null);
  const roundRef = useRef<BlackjackRound | null>(null);
  const [bet, setBet] = useState(0);
  const [lastBet, setLastBet] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [shuffled, setShuffled] = useState(false);
  const flightRef = useRef<HTMLDivElement>(null);

  const setRound = useCallback((next: BlackjackRound | null) => {
    roundRef.current = next;
    setRoundState(next);
  }, []);

  /** Pay out once when a round reaches "settled". */
  const settle = useCallback((settled: BlackjackRound) => {
    shoeRef.current = settled.shoe;
    const seat = settled.seats[0]!;
    const payout = blackjackSeatPayout(seat);
    const staked = seat.hands.reduce((sum, h) => sum + h.bet, 0);
    if (payout > 0) addChips(payout);
    const net = payout - staked;
    const wins = seat.hands.filter((h) => h.outcome === 'win' || h.outcome === 'blackjack').length;
    let celebrated = false;
    if (wins > 0) {
      const cards = [...settled.dealer, ...seat.hands.flatMap((h) => h.cards)].map((c) => c.id).join(',');
      const fresh = awardDiamonds(`bj-solo:${hashKey(cards)}:${Date.now()}`, wins * DIAMONDS_PER_WIN, 'Menang Blackjack');
      if (fresh && net > 0) {
        celebrated = true;
        const natural = seat.hands.some((h) => h.outcome === 'blackjack');
        // A natural is decided while the opening cards are still flying in, so wait for them.
        const wait = natural ? 900 : 250;
        flyChips(flightRef, 'dealer', 'bet', { delay: wait, label: `+${formatChips(net)}`, count: natural ? 18 : 12 });
        window.setTimeout(() => celebrateWin(blackjackWinShow(seat.hands, net)), wait + 750);
      }
    }
    if (!celebrated) window.setTimeout(() => playSound(net > 0 ? 'finish' : net === 0 ? 'select' : 'pass'), 200);
  }, []);

  // Dealer plays step by step so the reveal and each draw are visible.
  useEffect(() => {
    if (round?.phase !== 'dealer_turn') return;
    const timer = window.setTimeout(() => {
      const current = roundRef.current;
      if (!current || current.phase !== 'dealer_turn') return;
      const next = dealerStep(current);
      if (next.dealer.length > current.dealer.length || next.holeRevealed !== current.holeRevealed) {
        playSound('flick');
      }
      setRound(next);
      if (next.phase === 'settled') settle(next);
    }, DEALER_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [round, setRound, settle]);

  const inRound = round !== null && round.phase !== 'settled';

  const addToBet = (value: number) => {
    if (inRound) return;
    if (round?.phase === 'settled') setRound(null);
    setNotice(null);
    setBet((current) => Math.min(MAX_BET, chips, current + value));
    playSound('select');
  };

  const deal = (amount: number) => {
    if (amount <= 0) {
      setNotice('Pasang taruhan dulu dengan menekan chip di bawah.');
      return;
    }
    if (roundRef.current && roundRef.current.phase !== 'settled') return;
    if (!spendChips(amount)) {
      setNotice('Saldo chip tidak cukup untuk taruhan ini.');
      return;
    }
    let shoe = shoeRef.current;
    const reshuffle = blackjackNeedsReshuffle(shoe);
    if (reshuffle) shoe = createBlackjackShoe();
    setShuffled(reshuffle);
    const next = startBlackjackRound(shoe, [{ seatIndex: 0, name: playerName || 'Anda', bet: amount }]);
    shoeRef.current = next.shoe;
    setNotice(null);
    setLastBet(amount);
    setBet(amount);
    setRound(next);
    for (let i = 0; i < 4; i++) window.setTimeout(() => playSound('flick'), i * 150);
    if (next.phase === 'settled') settle(next);
  };

  const act = (action: BlackjackAction) => {
    const current = roundRef.current;
    if (!current) return;
    const seat = current.seats[0]!;
    const hand = seat.hands[seat.activeHand]!;
    if ((action === 'double' || action === 'split') && !spendChips(hand.bet)) {
      setNotice('Saldo chip tidak cukup untuk ' + ACTION_LABELS[action] + '.');
      return;
    }
    const result = applyBlackjackAction(current, 0, action);
    if (!result.ok) {
      if (action === 'double' || action === 'split') addChips(hand.bet);
      setNotice(result.error);
      return;
    }
    setNotice(null);
    setRound(result.round);
    if (action !== 'stand') playSound('flick');
    if (result.round.phase === 'settled') settle(result.round);
  };

  const seat = round?.seats[0];
  const activeHand = seat ? seat.hands[seat.activeHand] : undefined;
  const options = round ? getBlackjackOptions(round, 0) : { hit: false, stand: false, double: false, split: false };
  const dealerUp = round?.dealer[0];
  const canAffordExtra = activeHand ? chips >= activeHand.bet : false;

  let hint: string | null = null;
  let suggestion: BlackjackAction | null = null;
  if (round?.phase === 'player_turns' && activeHand && dealerUp) {
    suggestion = blackjackBasicStrategy(activeHand.cards, dealerUp, {
      canDouble: options.double && canAffordExtra,
      canSplit: options.split && canAffordExtra,
    });
    const upValue = blackjackCardValue(dealerUp);
    hint = `Giliran Anda · ${totalLabel(activeHand.cards)} lawan ${upValue === 11 ? 'A' : upValue}. Saran: ${ACTION_LABELS[suggestion]}`;
  }

  let resultText: string | null = null;
  if (round?.phase === 'settled' && seat) {
    const staked = seat.hands.reduce((sum, h) => sum + h.bet, 0);
    const net = blackjackSeatPayout(seat) - staked;
    resultText = net > 0 ? `Anda menang ${formatChips(net)} chip!` : net === 0 ? 'Seri — taruhan kembali' : `Anda kalah ${formatChips(-net)} chip`;
  }

  const dealerTotal = round
    ? dealerTotalLabel(round.dealer.map((card, i) => (i === 1 && !round.holeRevealed ? null : card)))
    : null;

  return (
    <div className={styles.screen}>
      <TableAmbience />
      <ScreenHeader title="Blackjack · Solo" onBack={onBack} backLabel="Menu Blackjack" />

      <main className={styles.main}>
        <div ref={flightRef} className={flightLayerClass} aria-hidden="true" />
        <section className={styles.table} aria-label="Meja blackjack">
          <Table3D className={`${styles.felt} casino-felt`} shape="half" seatAngles={BJ_SOLO_SEAT_ANGLES} />

          <div className={styles.dealer}>
            <span className={styles.nameTag} data-fly="dealer">Bandar</span>
            <div className={styles.handRow}>
              {round ? (
                <DealerHand cards={round.dealer.map((card, i) => (i === 1 && !round.holeRevealed ? null : card))} />
              ) : (
                <div className={styles.hand}>
                  <span className={styles.ghost} />
                  <span className={styles.ghost} />
                </div>
              )}
              {dealerTotal && <span className={styles.total}>{dealerTotal}</span>}
            </div>
          </div>

          <div className={styles.rules}>
            <strong>BLACKJACK MEMBAYAR 3 : 2</strong>
            <span>Bandar ambil sampai 16, berhenti di 17</span>
          </div>

          <div className={styles.player}>
            <div className={styles.hands}>
              {seat ? (
                seat.hands.map((hand, handIndex) => (
                  <HandView
                    key={handIndex}
                    hand={hand}
                    active={round?.phase === 'player_turns' && handIndex === seat.activeHand}
                    showBet={seat.hands.length > 1}
                  />
                ))
              ) : (
                <p className={styles.placeBet}>Pasang taruhan untuk mulai</p>
              )}
            </div>

            <div className={`${styles.betRing} ${bet > 0 ? styles.betRingOn : ''}`} data-fly="bet">
              {bet > 0 && <ChipStack amount={bet} />}
            </div>
            <span className={styles.nameTag}>
              {playerName || 'Anda'} · Taruhan {formatChips(seat ? seat.hands.reduce((s, h) => s + h.bet, 0) : bet)}
            </span>
          </div>
        </section>

        <section className={styles.dock} aria-label="Kontrol">
          <div className={styles.messageRow}>
            {notice ? (
              <span className={`${styles.message} ${styles.message_bad}`} role="alert">
                {notice}
              </span>
            ) : resultText ? (
              <span className={`${styles.message} ${styles.message_result}`} role="status">
                {resultText}
              </span>
            ) : hint ? (
              <span className={`${styles.message} ${styles.message_info}`} role="status">
                {hint}
              </span>
            ) : round?.phase === 'dealer_turn' ? (
              <span className={`${styles.message} ${styles.message_info}`} role="status">
                Giliran bandar…
              </span>
            ) : shuffled && !round ? (
              <span className={`${styles.message} ${styles.message_info}`}>Kartu dikocok ulang</span>
            ) : !round ? (
              <span className={styles.betHint}>Pilih chip untuk memasang taruhan</span>
            ) : null}
          </div>

          {round?.phase === 'player_turns' ? (
            <div className={styles.actions}>
              <Button3D variant={suggestion === 'hit' ? 'primary' : 'secondary'} size="lg" disabled={!options.hit} onClick={() => act('hit')}>
                Ambil
              </Button3D>
              <Button3D variant={suggestion === 'stand' ? 'primary' : 'secondary'} size="lg" disabled={!options.stand} onClick={() => act('stand')}>
                Cukup
              </Button3D>
              <Button3D
                size="lg"
                variant={suggestion === 'double' ? 'primary' : 'secondary'}
                disabled={!options.double || !canAffordExtra}
                onClick={() => act('double')}
                sub={activeHand ? `+${formatChips(activeHand.bet)}` : undefined}
              >
                Gandakan
              </Button3D>
              <Button3D
                size="lg"
                variant={suggestion === 'split' ? 'primary' : 'secondary'}
                disabled={!options.split || !canAffordExtra}
                onClick={() => act('split')}
                sub={options.split ? `+${formatChips(activeHand?.bet ?? 0)}` : 'perlu pasangan'}
              >
                Pisah
              </Button3D>
            </div>
          ) : round?.phase === 'dealer_turn' ? (
            <div className={styles.actions} aria-hidden="true" />
          ) : (
            <div className={styles.betting}>
              <BetChips limit={Math.min(MAX_BET, chips)} current={bet} onAdd={addToBet} />
              <div className={styles.betButtons}>
                <Button3D size="md" onClick={() => setBet(0)} disabled={bet === 0}>
                  Hapus
                </Button3D>
                <Button3D
                  size="md"
                  onClick={() => setBet(Math.min(lastBet, chips))}
                  disabled={lastBet === 0 || bet === lastBet}
                >
                  Ulangi {lastBet > 0 ? formatChips(lastBet) : ''}
                </Button3D>
                <Button3D variant="primary" size="lg" className={styles.dealBtn} onClick={() => deal(bet)} disabled={bet === 0 || bet > chips}>
                  {round?.phase === 'settled' ? 'Main lagi' : 'Bagikan'}
                </Button3D>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
