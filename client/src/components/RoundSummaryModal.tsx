import { EmotePicker, EmoteBubble } from './emotes/Emotes';
import { useEffect, useRef, useState } from 'react';
import type { ClientGameState, RoundEndSummary } from '@capsa/shared';
import { BOMB_BLAST_MS } from './BombBlast';
import { Button3D } from './Button3D';
import { seatFaceSet } from '../cosmetics/store';
import { PlayingCard } from './PlayingCard';
import styles from './RoundSummaryModal.module.css';

export interface RoundSummaryModalProps {
  state: ClientGameState;
  summary: RoundEndSummary;
  onNextRound: () => void;
  onReturnToWaiting: () => void;
  onResetScores: () => void;
  onLeaveRoom: () => void;
}

function getRankBadgeInfo(rank: 1 | 2 | 3 | 4): { label: string; className: string } {
  switch (rank) {
    case 1:
      return { label: 'Juara 1', className: styles.badgeWinner ?? '' };
    case 2:
      return { label: 'Juara 2', className: styles.badgeMult2 ?? '' };
    case 3:
      return { label: 'Juara 3', className: styles.badgeMult1 ?? '' };
    case 4:
      return { label: 'Kalah (Ke-4)', className: styles.badgeMult3 ?? '' };
  }
}

export function RoundSummaryModal({
  state,
  summary,
  onNextRound,
  onReturnToWaiting,
  onResetScores,
  onLeaveRoom,
}: RoundSummaryModalProps) {
  const [collapsed, setCollapsed] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const reopenRef = useRef<HTMLButtonElement>(null);
  // When the round ended by a bomb, let the blast play on the table before the summary pops up.
  const [blastDone, setBlastDone] = useState(() => !summary.bombEnd);
  useEffect(() => {
    if (!summary.bombEnd) {
      setBlastDone(true);
      return;
    }
    setBlastDone(false);
    const timer = window.setTimeout(() => setBlastDone(true), BOMB_BLAST_MS);
    return () => window.clearTimeout(timer);
  }, [summary.bombEnd, summary.roundNumber]);
  const [confirmingReset, setConfirmingReset] = useState(false);

  useEffect(() => {
    if (!blastDone) return;
    if (collapsed) {
      reopenRef.current?.focus();
      return;
    }
    const dialog = dialogRef.current;
    dialog?.showModal();
    titleRef.current?.focus();
    return () => dialog?.close();
  }, [blastDone, collapsed]);

  useEffect(() => {
    setCollapsed(false);
    setConfirmingReset(false);
  }, [summary.roundNumber, summary.winnerSeat]);

  useEffect(() => {
    if (!confirmingReset) {
      return;
    }
    const timer = setTimeout(() => setConfirmingReset(false), 4000);
    return () => clearTimeout(timer);
  }, [confirmingReset]);

  const isMultiplayer = state.mode === 'multiplayer';
  const isHostOrSolo = !isMultiplayer || state.viewerSeatIndex === state.hostSeat;

  const collapse = () => {
    setConfirmingReset(false);
    setCollapsed(true);
  };

  const handleResetScoresClick = () => {
    if (!confirmingReset) {
      setConfirmingReset(true);
      return;
    }
    setConfirmingReset(false);
    onResetScores();
  };

  if (!blastDone) return null;

  if (collapsed) {
    return (
      <div className={styles.floatingReopenBar} role="region" aria-label="Ringkasan Ronde">
        <span className={styles.floatingReopenText}>
          Ronde {summary.roundNumber}: <strong>{summary.winnerName}</strong> juara 1
        </span>
        <Button3D ref={reopenRef} size="sm" variant="primary" onClick={() => setCollapsed(false)}>
          Lihat Ringkasan
        </Button3D>
      </div>
    );
  }

  const bombEnd = summary.bombEnd ?? null;
  // Sort: places 1–3, then the bomber, then players without a place (fewest cards first), loser last.
  const sortKey = (r: (typeof summary.results)[number]) => {
    if (r.bombRole === 'bombed' || r.finishRank === 4) return 100;
    if (r.finishRank !== null) return r.finishRank;
    if (r.bombRole === 'bomber') return 10;
    return 20 + r.remainingCount;
  };
  const ordered = [...summary.results].sort((a, b) => sortKey(a) - sortKey(b));
  const viewerResult = summary.results.find((r) => r.seatIndex === state.viewerSeatIndex);
  const viewerRank = viewerResult?.finishRank ?? null;
  const bomberName = bombEnd ? (summary.results.find((r) => r.seatIndex === bombEnd.bomberSeat)?.name ?? 'Pemain') : '';
  const bombedName = bombEnd ? (summary.results.find((r) => r.seatIndex === bombEnd.bombedSeat)?.name ?? 'Pemain') : '';
  let headline: string;
  if (bombEnd && viewerResult?.bombRole === 'bombed') headline = `Anda kena bom ${bomberName}!`;
  else if (bombEnd && viewerResult?.bombRole === 'bomber') headline = `Bom Anda mengenai ${bombedName}!`;
  else if (bombEnd) headline = `${bomberName} mengebom ${bombedName}!`;
  else if (viewerRank === 1) headline = 'Selamat, Anda juara 1!';
  else if (viewerRank === 4) headline = 'Yah, Anda kalah ronde ini';
  else if (viewerRank !== null) headline = `Anda juara ${viewerRank}`;
  else headline = `Pemenang: ${summary.winnerName}`;

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby="round-summary-title"
      onCancel={(event) => {
        event.preventDefault();
        collapse();
      }}
    >
      <div className={styles.modal}>
        <header className={styles.header}>
          <div className={styles.winnerBanner}>
            <div className={styles.roundTag}>
              Ronde {summary.roundNumber} selesai
              <EmotePicker />
            </div>
            <h2 ref={titleRef} tabIndex={-1} className={styles.winnerTitle} id="round-summary-title">
              {headline}
            </h2>
            {bombEnd ? (
              <span className={styles.bombNote}>
                Kartu 2 dipotong bom — ronde langsung selesai. Ronde berikutnya kumpul kartu 3 lagi.
              </span>
            ) : (
              summary.roundHadBomb && (
                <span className={styles.bombNote}>Ada Bom — ronde berikutnya kumpul kartu 3 lagi</span>
              )
            )}
          </div>
          <Button3D
            size="sm"
            onClick={collapse}
          >
            Lihat Meja
          </Button3D>
        </header>

        <ol className={styles.resultsList}>
          {ordered.map((result) => {
            const finishRank = bombEnd
              ? result.finishRank
              : (result.finishRank ?? (result.seatIndex === summary.winnerSeat ? 1 : 4));
            const isSelf = result.seatIndex === state.viewerSeatIndex;
            const rankBadge =
              result.bombRole === 'bombed'
                ? { label: 'Kena bom', className: styles.badgeMult3 ?? '' }
                : result.bombRole === 'bomber' && finishRank === null
                  ? { label: 'Pengebom', className: styles.badgeWinner ?? '' }
                  : finishRank !== null
                    ? getRankBadgeInfo(finishRank)
                    : { label: 'Aman', className: styles.badgeMult1 ?? '' };
            const medalClass =
              result.bombRole === 'bombed'
                ? styles.medal4
                : result.bombRole === 'bomber' && finishRank === null
                  ? styles.medal1
                  : finishRank !== null
                    ? styles[`medal${finishRank}`]
                    : styles.medalNone;
            const medalText =
              result.bombRole === 'bombed' ? '×' : result.bombRole === 'bomber' && finishRank === null ? 'B' : (finishRank ?? '–');
            const formattedDelta = result.roundDelta > 0 ? `+${result.roundDelta}` : String(result.roundDelta);
            const deltaClass =
              result.roundDelta > 0
                ? styles.deltaPositive
                : result.roundDelta < 0
                  ? styles.deltaNegative
                  : styles.deltaNeutral;

            return (
              <li
                key={result.seatIndex}
                className={`${styles.resultCard} ${
                  finishRank === 1 || (bombEnd && result.bombRole === 'bomber') ? styles.resultCardWinner : ''
                } ${
                  isSelf ? styles.resultCardSelf : ''
                }`}
              >
                <span className={`${styles.medal} ${medalClass ?? ''}`} aria-hidden="true">
                  {medalText}
                  <EmoteBubble seat={result.seatIndex} />
                </span>
                <div className={styles.resultBody}>
                  <div className={styles.resultTop}>
                    <div className={styles.playerInfo}>
                      <span className={styles.playerName}>
                        {result.name}
                        {isSelf ? ' (Anda)' : ''}
                      </span>
                      <span className={`${styles.badge} ${rankBadge.className}`}>{rankBadge.label}</span>
                      {result.isBot && <span className={`${styles.badge} ${styles.badgeBot}`}>Bot</span>}
                    </div>
                    <div className={styles.scoreMetrics}>
                      <span className={deltaClass}>{formattedDelta}</span>
                      <span className={styles.totalScore}>Total {result.cumulativeScore}</span>
                    </div>
                  </div>
                  <div className={styles.remainingRow}>
                    {result.remainingCount === 0 ? (
                      <span className={styles.emptyHandText}>Kartu habis</span>
                    ) : (
                      <>
                        <span className={styles.remainingCountLabel}>Sisa {result.remainingCount}:</span>
                        {result.remainingCards.map((card) => (
                          <PlayingCard
                            key={card.id}
                            card={card}
                            size="mini"
                            faceSet={seatFaceSet(state.seats[result.seatIndex], state.viewerSeatIndex)}
                          />
                        ))}
                      </>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>

        <footer className={styles.actions}>
          {!isHostOrSolo && <p className={styles.waitingNote}>Menunggu host memulai ronde berikutnya…</p>}

          <Button3D size="md" onClick={onLeaveRoom}>
            Kembali ke Lobi
          </Button3D>

          {isHostOrSolo && (
            <Button3D size="md" variant={confirmingReset ? 'danger' : 'secondary'} onClick={handleResetScoresClick}>
              {confirmingReset ? 'Yakin reset skor?' : 'Reset Skor'}
            </Button3D>
          )}

          {isHostOrSolo && isMultiplayer && (
            <Button3D size="md" onClick={onReturnToWaiting}>
              Atur Meja
            </Button3D>
          )}

          {isHostOrSolo && (
            <Button3D variant="primary" size="lg" className={styles.nextBtn} onClick={onNextRound}>
              Ronde Berikutnya
            </Button3D>
          )}
        </footer>
      </div>
    </dialog>
  );
}
