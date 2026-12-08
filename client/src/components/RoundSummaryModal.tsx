import { useEffect, useState } from 'react';
import type { ClientGameState, RoundEndSummary } from '@capsa/shared';
import { Button3D } from './Button3D';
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
  const [confirmingReset, setConfirmingReset] = useState(false);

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

  const handleResetScoresClick = () => {
    if (!confirmingReset) {
      setConfirmingReset(true);
      return;
    }
    setConfirmingReset(false);
    onResetScores();
  };

  if (collapsed) {
    return (
      <div className={styles.floatingReopenBar} role="region" aria-label="Ringkasan Ronde">
        <span className={styles.floatingReopenText}>
          Ronde {summary.roundNumber}: <strong>{summary.winnerName}</strong> juara 1
        </span>
        <Button3D size="sm" variant="primary" onClick={() => setCollapsed(false)}>
          Lihat Ringkasan
        </Button3D>
      </div>
    );
  }

  const ordered = [...summary.results].sort((a, b) => (a.finishRank ?? 4) - (b.finishRank ?? 4));
  const viewerResult = summary.results.find((r) => r.seatIndex === state.viewerSeatIndex);
  const viewerRank = viewerResult?.finishRank ?? null;
  const headline =
    viewerRank === 1
      ? 'Selamat, Anda juara 1!'
      : viewerRank === 4
        ? 'Yah, Anda kalah ronde ini'
        : viewerRank !== null
          ? `Anda juara ${viewerRank}`
          : `Pemenang: ${summary.winnerName}`;

  return (
    <div className={styles.backdrop} role="dialog" aria-modal="true" aria-labelledby="round-summary-title">
      <div className={styles.modal}>
        <header className={styles.header}>
          <div className={styles.winnerBanner}>
            <span className={styles.roundTag}>Ronde {summary.roundNumber} selesai</span>
            <h2 className={styles.winnerTitle} id="round-summary-title">
              {headline}
            </h2>
            {summary.roundHadBomb && (
              <span className={styles.bombNote}>Ada Bom — ronde berikutnya kumpul kartu 3 lagi</span>
            )}
          </div>
          <Button3D
            size="sm"
            onClick={() => {
              setConfirmingReset(false);
              setCollapsed(true);
            }}
          >
            Lihat Meja
          </Button3D>
        </header>

        <ol className={styles.resultsList}>
          {ordered.map((result) => {
            const finishRank = result.finishRank ?? (result.seatIndex === summary.winnerSeat ? 1 : 4);
            const isSelf = result.seatIndex === state.viewerSeatIndex;
            const rankBadge = getRankBadgeInfo(finishRank);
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
                className={`${styles.resultCard} ${finishRank === 1 ? styles.resultCardWinner : ''} ${
                  isSelf ? styles.resultCardSelf : ''
                }`}
              >
                <span className={`${styles.medal} ${styles[`medal${finishRank}`] ?? ''}`} aria-hidden="true">
                  {finishRank}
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
                          <PlayingCard key={card.id} card={card} size="mini" />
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
    </div>
  );
}
