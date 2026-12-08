import { useEffect, useState } from 'react';
import type { ClientGameState, RoundEndSummary } from '@capsa/shared';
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
          Pemenang Ronde {summary.roundNumber}: {summary.winnerName}
        </span>
        <button
          type="button"
          className={styles.reopenBtn}
          onClick={() => setCollapsed(false)}
        >
          Lihat Ringkasan
        </button>
      </div>
    );
  }

  return (
    <div className={styles.backdrop} role="dialog" aria-modal="true" aria-label="Hasil Ronde">
      <div className={styles.modal}>
        <header className={styles.header}>
          <div className={styles.winnerBanner}>
            <span className={styles.roundTag}>Ronde {summary.roundNumber} Selesai</span>
            <h2 className={styles.winnerTitle}>Pemenang: {summary.winnerName}</h2>
            {summary.roundHadBomb && (
              <span className={styles.bombNote}>
                Ada Bom — ronde berikutnya kumpul kartu 3 lagi
              </span>
            )}
          </div>
          <button
            type="button"
            className={styles.peekBtn}
            onClick={() => {
              setConfirmingReset(false);
              setCollapsed(true);
            }}
          >
            Lihat Meja
          </button>
        </header>

        <div className={styles.resultsList}>
          {[...summary.results]
            .sort((a, b) => (a.finishRank ?? 4) - (b.finishRank ?? 4))
            .map((result) => {
              const finishRank = result.finishRank ?? (result.seatIndex === summary.winnerSeat ? 1 : 4);
              const isWinner = finishRank === 1;
              const isSelf = result.seatIndex === state.viewerSeatIndex;
              const rankBadge = getRankBadgeInfo(finishRank);
              const formattedDelta =
                result.roundDelta > 0 ? `+${result.roundDelta}` : String(result.roundDelta);
              const deltaClass =
                result.roundDelta > 0
                  ? styles.deltaPositive
                  : result.roundDelta < 0
                    ? styles.deltaNegative
                    : styles.deltaNeutral;

              return (
                <article
                  key={result.seatIndex}
                  className={`${styles.resultCard} ${isWinner ? styles.resultCardWinner : ''}`}
                >
                  <div className={styles.resultTop}>
                    <div className={styles.playerInfo}>
                      <span className={styles.playerName}>
                        {result.name}
                        {isSelf ? ' (Anda)' : ''}
                      </span>
                      <span className={`${styles.badge} ${rankBadge.className}`}>
                        {rankBadge.label}
                      </span>
                      {result.isBot && (
                        <span className={`${styles.badge} ${styles.badgeBot}`}>Bot</span>
                      )}
                    </div>

                    <div className={styles.scoreMetrics}>
                      <span className={deltaClass}>{formattedDelta}</span>
                      <span className={styles.totalScore}>Total: {result.cumulativeScore}</span>
                    </div>
                  </div>

                  <div className={styles.remainingRow}>
                    {result.remainingCount === 0 ? (
                      <span className={styles.emptyHandText}>Habis (0 kartu)</span>
                    ) : (
                      <>
                        <span className={styles.remainingCountLabel}>
                          Sisa {result.remainingCount}:
                        </span>
                        {result.remainingCards.map((card) => (
                          <PlayingCard key={card.id} card={card} size="mini" />
                        ))}
                      </>
                    )}
                  </div>
                </article>
              );
            })}
        </div>

        <footer className={styles.actions}>
          {!isHostOrSolo && (
            <p className={styles.waitingNote}>Menunggu host memulai ronde berikutnya...</p>
          )}

          <button type="button" className={styles.leaveBtn} onClick={onLeaveRoom}>
            Kembali ke Lobi
          </button>

          {isHostOrSolo && (
            <button
              type="button"
              className={confirmingReset ? styles.confirmDangerBtn : styles.ghostBtn}
              onClick={handleResetScoresClick}
            >
              {confirmingReset ? 'Yakin Reset Skor?' : 'Reset Skor'}
            </button>
          )}

          {isHostOrSolo && isMultiplayer && (
            <button type="button" className={styles.secondaryBtn} onClick={onReturnToWaiting}>
              Atur Meja
            </button>
          )}

          {isHostOrSolo && (
            <button type="button" className={styles.primaryBtn} onClick={onNextRound}>
              Ronde Berikutnya
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
