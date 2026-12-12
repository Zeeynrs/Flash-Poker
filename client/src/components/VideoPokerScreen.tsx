import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  VIDEO_POKER_HANDS,
  VIDEO_POKER_MAX_LEVEL,
  createVideoPokerState,
  dealVideoPoker,
  drawVideoPoker,
  toggleVideoPokerHold,
  videoPokerPayout,
  videoPokerStake,
  type VideoPokerHand,
  type VideoPokerState,
} from '@capsa/shared';
import { playSound } from '../audio/sound';
import { celebrateWin } from './WinCelebration';
import { DIAMONDS_PER_WIN, awardDiamonds, hashKey } from '../cosmetics/store';
import { addChips, formatChips, spendChips, useChips } from '../wallet/wallet';
import { Button3D } from './Button3D';
import { PlayingCard } from './PlayingCard';
import { TableAmbience } from './ambience/TableAmbience';
import { ScreenHeader } from './ScreenHeader';
import styles from './VideoPokerScreen.module.css';

export interface VideoPokerScreenProps {
  onBack: () => void;
}

const LEVELS = Array.from({ length: VIDEO_POKER_MAX_LEVEL }, (_, i) => i + 1);

const HAND_LABELS: Record<VideoPokerHand, string> = {
  royal_flush: 'Royal flush',
  straight_flush: 'Urutan sekembang',
  four_kind: 'Empat sejenis',
  full_house: 'Full house',
  flush: 'Sekembang',
  straight: 'Berurutan',
  three_kind: 'Tiga sejenis',
  two_pair: 'Dua pasang',
  jacks_or_better: 'Sepasang J ke atas',
};

export function VideoPokerScreen({ onBack }: VideoPokerScreenProps) {
  const chips = useChips();
  const [game, setGameState] = useState<VideoPokerState>(() => createVideoPokerState());
  // Latest state, updated synchronously so a fast double click cannot pay out twice.
  const gameRef = useRef(game);
  const setGame = useCallback((next: VideoPokerState) => {
    gameRef.current = next;
    setGameState(next);
  }, []);
  const [betLevel, setBetLevel] = useState(VIDEO_POKER_MAX_LEVEL);
  const [dealSerial, setDealSerial] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  const stake = videoPokerStake(betLevel);
  const canChangeBet = game.phase !== 'holding';

  const deal = useCallback(
    (level: number) => {
      if (gameRef.current.phase === 'holding') return;
      if (!spendChips(videoPokerStake(level))) {
        setNotice('Saldo chip tidak cukup untuk taruhan ini.');
        return;
      }
      setNotice(null);
      setBetLevel(level);
      setGame(dealVideoPoker(level));
      setDealSerial((n) => n + 1);
      for (let i = 0; i < 5; i++) window.setTimeout(() => playSound('flick'), i * 90);
    },
    [setGame],
  );

  const draw = useCallback(() => {
    const game = gameRef.current;
    if (game.phase !== 'holding') return;
    const done = drawVideoPoker(game);
    setGame(done);
    if (done.payout > 0) {
      addChips(done.payout);
      const fresh = awardDiamonds(
        `vp:${hashKey(done.hand.map((c) => c.id).join(','))}:${Date.now()}`,
        DIAMONDS_PER_WIN,
        `${done.result ? HAND_LABELS[done.result] : 'Menang'} di Video Poker`,
      );
      // A plain pair of jacks only returns the stake: no fanfare for breaking even.
      const net = done.payout - videoPokerStake(done.betLevel);
      if (fresh && net > 0) {
        const big = done.result === 'royal_flush' || done.result === 'straight_flush' || done.result === 'four_kind';
        const title = done.result ? `${HAND_LABELS[done.result].toUpperCase()}!` : 'MENANG!';
        window.setTimeout(() => celebrateWin({ title, detail: `+${formatChips(done.payout)} chip`, big }), 420);
      } else {
        window.setTimeout(() => playSound('finish'), 420);
      }
    } else {
      window.setTimeout(() => playSound('pass'), 420);
    }
    const replaced = game.held.filter((h) => !h).length;
    for (let i = 0; i < replaced; i++) window.setTimeout(() => playSound('flick'), i * 90);
  }, [setGame]);

  const toggleHold = useCallback(
    (index: number) => {
      const game = gameRef.current;
      if (game.phase !== 'holding') return;
      playSound('select');
      setGame(toggleVideoPokerHold(game, index));
    },
    [setGame],
  );

  const mainAction = useCallback(() => {
    if (game.phase === 'holding') draw();
    else deal(betLevel);
  }, [game.phase, draw, deal, betLevel]);

  // Keyboard: 1–5 hold cards, Enter/Space deal or draw.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented || event.repeat) return;
      if (event.target instanceof HTMLElement && event.target.closest('header, input, select, textarea, [contenteditable]')) return;
      if (event.key >= '1' && event.key <= '5') {
        toggleHold(Number(event.key) - 1);
      } else if (event.key === 'Enter' || event.key === ' ') {
        if (event.target instanceof HTMLButtonElement) return;
        event.preventDefault();
        mainAction();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleHold, mainAction]);

  let message: string;
  let tone: 'info' | 'win' | 'lose' = 'info';
  if (notice) {
    message = notice;
    tone = 'lose';
  } else if (game.phase === 'betting') {
    message = 'Pilih taruhan, lalu tekan Bagikan';
  } else if (game.phase === 'holding') {
    message = game.result
      ? `Sudah dapat ${HAND_LABELS[game.result]} — tahan kartunya, lalu Tukar`
      : 'Ketuk kartu yang mau ditahan, lalu tekan Tukar';
  } else if (game.result) {
    message = `${HAND_LABELS[game.result]}! Menang ${formatChips(game.payout)} chip`;
    tone = 'win';
  } else {
    message = 'Belum beruntung — coba lagi';
    tone = 'lose';
  }

  const highlightRow = game.phase === 'betting' || game.betLevel !== betLevel ? null : game.result;

  return (
    <div className={styles.screen}>
      <TableAmbience />
      <ScreenHeader title="Video Poker" onBack={onBack}>
        <span className="chip">Minimal sepasang J</span>
      </ScreenHeader>

      <main className={styles.main}>
        <section className={styles.machine} aria-label="Mesin video poker">
          <div className={styles.playArea}>
            <div className={`${styles.felt} casino-felt`} aria-hidden="true" />
            <p className={`${styles.message} ${tone === 'info' ? '' : styles[`message_${tone}`]}`} role="status">
              {message}
            </p>

            <div className={styles.cards}>
              {(game.phase === 'betting' ? [0, 1, 2, 3, 4] : game.hand).map((entry, index) => {
                if (typeof entry === 'number') {
                  return (
                    <div key={`back-${index}`} className={styles.slot}>
                      <span className={styles.holdTag} />
                      <PlayingCard faceDown size="table" />
                    </div>
                  );
                }
                const held = game.held[index] ?? false;
                return (
                  <div key={`${dealSerial}-${entry.id}`} className={styles.slot}>
                    <span className={`${styles.holdTag} ${held ? styles.holdTagOn : ''}`}>{held ? 'Ditahan' : ''}</span>
                    <PlayingCard
                      card={entry}
                      size="table"
                      selected={held}
                      disabled={game.phase !== 'holding'}
                      onClick={() => toggleHold(index)}
                      className={styles.dealt}
                      style={{ '--deal-delay': `${index * 90}ms` } as CSSProperties}
                    />
                  </div>
                );
              })}
            </div>

            <div className={styles.controls}>
              <div className={styles.stats}>
                <div className={styles.stat}>
                  <small>Taruhan</small>
                  <b>{formatChips(stake)}</b>
                </div>
                <div className={styles.stat}>
                  <small>Menang</small>
                  <b>{formatChips(game.phase === 'result' ? game.payout : 0)}</b>
                </div>
              </div>
              <div className={styles.stakes} role="group" aria-label="Pilih taruhan">
                {LEVELS.map((level) => (
                  <button
                    type="button"
                    key={level}
                    aria-label={`Taruhan ${videoPokerStake(level)} chip`}
                    aria-pressed={betLevel === level}
                    disabled={!canChangeBet || chips < videoPokerStake(level)}
                    onClick={() => {
                      setBetLevel(level);
                      setNotice(null);
                    }}
                  >
                    {videoPokerStake(level)}
                  </button>
                ))}
              </div>
              <div className={styles.buttons}>
                {canChangeBet && (
                  <Button3D
                    size="lg"
                    disabled={chips < videoPokerStake(VIDEO_POKER_MAX_LEVEL)}
                    onClick={() => deal(VIDEO_POKER_MAX_LEVEL)}
                  >
                    Bagikan maks. ({videoPokerStake(VIDEO_POKER_MAX_LEVEL)})
                  </Button3D>
                )}
                <Button3D
                  variant="primary"
                  size="lg"
                  className={styles.mainBtn}
                  onClick={mainAction}
                  disabled={game.phase !== 'holding' && chips < stake}
                >
                  {game.phase === 'holding' ? 'Tukar' : game.phase === 'result' ? 'Bagikan lagi' : 'Bagikan'}
                </Button3D>
              </div>
            </div>
          </div>
          <div className={styles.payouts}>
            <table className={styles.paytable}>
              <caption>Tabel pembayaran <span>(chip)</span></caption>
              <thead>
                <tr>
                  <th scope="col" className={styles.handCol}>
                    Kombinasi
                  </th>
                  {LEVELS.map((level) => (
                    <th key={level} scope="col" className={level === betLevel ? styles.colActive : ''}>
                      {videoPokerStake(level)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {VIDEO_POKER_HANDS.map((hand) => (
                  <tr
                    key={hand}
                    className={
                      hand === highlightRow ? (game.phase === 'result' ? styles.rowWin : styles.rowPreview) : ''
                    }
                  >
                    <th scope="row" className={styles.handCol}>
                      {HAND_LABELS[hand]}
                    </th>
                    {LEVELS.map((level) => (
                      <td key={level} className={level === betLevel ? styles.colActive : ''}>
                        {formatChips(videoPokerPayout(hand, level))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
