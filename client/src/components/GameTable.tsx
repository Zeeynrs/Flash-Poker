import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  canBeatCombo,
  describeCombo,
  evaluateCombo,
  formatCardLabel,
  sortCardsByRank,
  sortCardsBySuit,
  type ClientGameState,
  type SeatSnapshot,
} from '@capsa/shared';
import type { ConnectionStatus } from '../transport/types';
import { PlayingCard } from './PlayingCard';
import {
  getCardScatterTransform,
  getRelativeSeatDirection,
  updateTrickPile,
  type TrickPileEntry,
} from './thrownPile';
import styles from './GameTable.module.css';

export type SortMode = 'rank' | 'suit';

export interface GameTableProps {
  state: ClientGameState;
  connectionStatus: ConnectionStatus;
  error: string | null;
  onPlayCards: (cardIds: string[]) => void;
  onPassTurn: () => void;
  onReplaceDisconnectedWithBot: (seatIndex: number) => void;
  onLeaveRoom: () => void;
  onClearError?: () => void;
}

interface OpponentSeatProps {
  seat: SeatSnapshot;
  isCurrentTurn: boolean;
  isHost: boolean;
  isMultiplayer: boolean;
  slotClassName?: string;
  onReplaceDisconnectedWithBot: (seatIndex: number) => void;
}

function OpponentSeat({
  seat,
  isCurrentTurn,
  isHost,
  isMultiplayer,
  slotClassName,
  onReplaceDisconnectedWithBot,
}: OpponentSeatProps) {
  const isDisconnectedHuman = !seat.isBot && !seat.connected;
  const finishRank = seat.finishRank ?? null;

  return (
    <div className={slotClassName}>
      <article
        className={`${styles.opponentCard} ${isCurrentTurn ? styles.opponentActive : ''}`}
        aria-label={`Pemain ${seat.name}`}
      >
        <div className={styles.opponentTopRow}>
          <span className={styles.opponentName} title={seat.name}>
            {seat.name}
          </span>
          <div className={styles.badgeRow}>
            {finishRank !== null && (
              <span className={`${styles.badge} ${styles.badgeWinner}`}>Juara {finishRank}</span>
            )}
            {seat.isBot ? (
              <span className={`${styles.badge} ${styles.badgeBot}`}>
                {seat.temporaryBot ? 'Bot*' : 'Bot'}
              </span>
            ) : (
              <span className={`${styles.badge} ${styles.badgeHuman}`}>Manusia</span>
            )}
            {finishRank === null && seat.passedThisTrick && (
              <span className={`${styles.badge} ${styles.badgePass}`}>PASS</span>
            )}
            {isDisconnectedHuman && (
              <span className={`${styles.badge} ${styles.badgeOffline}`}>Terputus...</span>
            )}
          </div>
        </div>

        <div className={styles.opponentBottomRow}>
          <div className={styles.cardCountBox}>
            <PlayingCard faceDown size="back" />
            <span className={styles.cardCountText}>{seat.cardCount} kartu</span>
          </div>
          <span className={styles.opponentScore}>Skor: {seat.cumulativeScore}</span>
        </div>

        {isDisconnectedHuman && isHost && isMultiplayer && (
          <button
            type="button"
            className={styles.replaceBotBtn}
            onClick={() => onReplaceDisconnectedWithBot(seat.seatIndex)}
          >
            Ganti Bot
          </button>
        )}
      </article>
    </div>
  );
}

export function GameTable({
  state,
  error,
  onPlayCards,
  onPassTurn,
  onReplaceDisconnectedWithBot,
  onLeaveRoom,
  onClearError,
}: GameTableProps) {
  const [sortMode, setSortMode] = useState<SortMode>('rank');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [dismissedCollectRound, setDismissedCollectRound] = useState<number | null>(null);
  const [trickPile, setTrickPile] = useState<TrickPileEntry[]>(() => updateTrickPile([], state));

  const handKey = useMemo(() => state.hand.map((card) => card.id).join(','), [state.hand]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [state.roundNumber, handKey]);

  useEffect(() => {
    setTrickPile((prev) => updateTrickPile(prev, state));
  }, [state]);

  const displayPile = useMemo(() => {
    if (!state.lastPlayedCombo) {
      return [];
    }
    return trickPile.length > 0 ? trickPile : updateTrickPile([], state);
  }, [trickPile, state]);

  const sortedHand = useMemo(() => {
    return sortMode === 'rank'
      ? sortCardsByRank(state.hand, state.twoDemoted)
      : sortCardsBySuit(state.hand, state.twoDemoted);
  }, [state.hand, state.twoDemoted, sortMode]);

  const selectedCards = useMemo(() => {
    return sortedHand.filter((card) => selectedIds.has(card.id));
  }, [sortedHand, selectedIds]);

  const evaluatedCombo = useMemo(() => {
    if (selectedCards.length === 0) {
      return null;
    }
    return evaluateCombo(selectedCards, state.suitMode, state.twoDemoted);
  }, [selectedCards, state.suitMode, state.twoDemoted]);

  const viewerSeatIndex = state.viewerSeatIndex;
  const viewerSeat = state.seats[viewerSeatIndex];
  const isHost = viewerSeatIndex === state.hostSeat;
  const isMultiplayer = state.mode === 'multiplayer';
  const isPlaying = state.phase === 'playing';
  const isViewerTurn = isPlaying && state.currentTurnSeat === viewerSeatIndex;

  const comboBeatsTable = useMemo(() => {
    if (!evaluatedCombo) {
      return false;
    }
    if (!state.lastPlayedCombo) {
      return true;
    }
    return canBeatCombo(evaluatedCombo, state.lastPlayedCombo, state.suitMode, state.twoDemoted);
  }, [evaluatedCombo, state.lastPlayedCombo, state.suitMode, state.twoDemoted]);

  const canPlayCombo = isViewerTurn && evaluatedCombo !== null && comboBeatsTable;
  const canPass = isViewerTurn && state.lastPlayedCombo !== null;

  const leftSeat = state.seats[(viewerSeatIndex + 1) % 4];
  const topSeat = state.seats[(viewerSeatIndex + 2) % 4];
  const rightSeat = state.seats[(viewerSeatIndex + 3) % 4];
  const currentTurnSeatObj = state.seats[state.currentTurnSeat];
  const lastPlayedSeatObj =
    state.lastPlayedSeat !== null ? state.seats[state.lastPlayedSeat] : undefined;
  const starterSeatObj = state.seats[state.starterSeat];

  const showCollectBanner =
    state.collectThreesApplied && dismissedCollectRound !== state.roundNumber;

  const toggleCardSelection = (cardId: string) => {
    if (!isPlaying) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) {
        next.delete(cardId);
      } else {
        next.add(cardId);
      }
      return next;
    });
  };

  const handlePlay = () => {
    if (!canPlayCombo) return;
    const ids = selectedCards.map((card) => card.id);
    onPlayCards(ids);
  };

  const handlePass = () => {
    if (!canPass) return;
    onPassTurn();
  };

  const handleToggleSort = () => {
    setSortMode((prev) => (prev === 'rank' ? 'suit' : 'rank'));
  };

  let comboHintText: string | null = null;
  let comboHintClass = styles.comboHint;
  if (selectedCards.length > 0) {
    if (evaluatedCombo && comboBeatsTable) {
      comboHintText = `Siap banting: ${describeCombo(evaluatedCombo, state.twoDemoted)}`;
      comboHintClass = `${styles.comboHint} ${styles.comboHintValid}`;
    } else if (evaluatedCombo && state.lastPlayedCombo) {
      comboHintText = `${describeCombo(evaluatedCombo, state.twoDemoted)} belum mengalahkan ${describeCombo(
        state.lastPlayedCombo,
        state.twoDemoted,
      )}`;
      comboHintClass = `${styles.comboHint} ${styles.comboHintInvalid}`;
    } else {
      comboHintText = `Kombinasi belum valid (${selectedCards.length} kartu dipilih)`;
      comboHintClass = `${styles.comboHint} ${styles.comboHintInvalid}`;
    }
  }

  return (
    <div className={styles.wrapper}>
      <div className={styles.hudWrap}>
        <header className={styles.hud}>
          <div className={styles.hudGroup}>
            {isMultiplayer && state.roomCode ? (
              <span className={`${styles.pill} ${styles.pillRoom}`}>
                Meja: {state.roomCode}
              </span>
            ) : (
              <span className={styles.pill}>Solo vs Bot</span>
            )}
            <span className={styles.pill}>
              {state.suitMode === 'ranked' ? 'Urut Kembang' : 'Angka Saja'}
            </span>
            <span className={`${styles.pill} ${styles.pillRound}`}>
              Ronde {state.roundNumber}
            </span>
            {state.twoDemoted && (
              <span className={`${styles.pill} ${styles.pillDemoted}`}>
                2 = Terkecil (No Bom)
              </span>
            )}
          </div>

          <div className={styles.hudGroup}>
            <button
              type="button"
              className={`${styles.hudBtn} ${showScoreboard ? styles.hudBtnActive : ''}`}
              onClick={() => setShowScoreboard((prev) => !prev)}
              aria-expanded={showScoreboard}
            >
              Skor ({viewerSeat?.cumulativeScore ?? 0})
            </button>
            <button type="button" className={styles.leaveBtn} onClick={onLeaveRoom}>
              Keluar
            </button>
          </div>
        </header>

        {showScoreboard && (
          <section className={styles.scoreboardPopover} aria-label="Papan Skor">
            <div className={styles.scoreboardHeader}>
              <h2 className={styles.scoreboardTitle}>Skor Kumulatif</h2>
              <button
                type="button"
                className={styles.closeMiniBtn}
                onClick={() => setShowScoreboard(false)}
                aria-label="Tutup papan skor"
              >
                ✕
              </button>
            </div>
            <div className={styles.scoreboardList}>
              {state.seats.map((seat) => {
                const isSelf = seat.seatIndex === viewerSeatIndex;
                return (
                  <div
                    key={seat.seatIndex}
                    className={`${styles.scoreRow} ${isSelf ? styles.scoreRowSelf : ''}`}
                  >
                    <div className={styles.scoreNameWrap}>
                      <span className={styles.scoreName}>
                        {seat.name}
                        {isSelf ? ' (Anda)' : ''}
                      </span>
                      {seat.isBot && (
                        <span className={`${styles.badge} ${styles.badgeBot}`}>Bot</span>
                      )}
                    </div>
                    <span className={styles.scoreValue}>{seat.cumulativeScore}</span>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {(error || showCollectBanner) && (
        <div className={styles.bannersStack}>
          {error && (
            <div className={styles.errorBanner} role="alert">
              <span>{error}</span>
              <button
                type="button"
                className={styles.closeMiniBtn}
                onClick={() => onClearError?.()}
                aria-label="Tutup pesan kesalahan"
              >
                ✕
              </button>
            </div>
          )}

          {showCollectBanner && (
            <div className={styles.collectBanner} role="status">
              <div className={styles.collectBannerText}>
                <span className={styles.collectTitle}>Kumpul Kartu 3:</span>
                <span className={styles.collectItems}>
                  {state.collectedThrees.length > 0
                    ? state.collectedThrees
                        .map((entry) => {
                          const seatName = state.seats[entry.seatIndex]?.name ?? 'Pemain';
                          const labels = entry.cards.map(formatCardLabel).join(' ');
                          return `${seatName} (${labels})`;
                        })
                        .join(' · ')
                    : 'Tidak ada kartu 3'}
                </span>
                <span>
                  — <strong>{starterSeatObj?.name ?? 'Pemain'}</strong> jalan duluan (
                  {state.starterReason === '3S' ? 'pemegang 3♠' : 'pemenang ronde lalu'}).
                </span>
              </div>
              <button
                type="button"
                className={styles.closeMiniBtn}
                onClick={() => setDismissedCollectRound(state.roundNumber)}
                aria-label="Tutup info kumpul 3"
              >
                ✕
              </button>
            </div>
          )}
        </div>
      )}

      <main className={styles.tableArena}>
        {leftSeat && (
          <OpponentSeat
            seat={leftSeat}
            isCurrentTurn={isPlaying && state.currentTurnSeat === leftSeat.seatIndex}
            isHost={isHost}
            isMultiplayer={isMultiplayer}
            slotClassName={styles.seatSlotLeft}
            onReplaceDisconnectedWithBot={onReplaceDisconnectedWithBot}
          />
        )}

        {topSeat && (
          <OpponentSeat
            seat={topSeat}
            isCurrentTurn={isPlaying && state.currentTurnSeat === topSeat.seatIndex}
            isHost={isHost}
            isMultiplayer={isMultiplayer}
            slotClassName={styles.seatSlotTop}
            onReplaceDisconnectedWithBot={onReplaceDisconnectedWithBot}
          />
        )}

        {rightSeat && (
          <OpponentSeat
            seat={rightSeat}
            isCurrentTurn={isPlaying && state.currentTurnSeat === rightSeat.seatIndex}
            isHost={isHost}
            isMultiplayer={isMultiplayer}
            slotClassName={styles.seatSlotRight}
            onReplaceDisconnectedWithBot={onReplaceDisconnectedWithBot}
          />
        )}

        <section className={styles.centerArea} aria-label="Area Meja Tengah">
          <div className={`${styles.turnPill} ${isViewerTurn ? styles.turnPillSelf : ''}`}>
            {isPlaying
              ? isViewerTurn
                ? 'Giliran Anda!'
                : `Giliran ${currentTurnSeatObj?.name ?? 'Pemain'}`
              : 'Ronde Selesai'}
          </div>

          <div className={styles.trickStage}>
            {displayPile.length > 0 ? (
              displayPile.map((layer, layerIndex) => {
                const isTopLayer = layerIndex === displayPile.length - 1;
                const direction = getRelativeSeatDirection(layer.seatIndex, viewerSeatIndex);
                const isSpread = layer.combo.cards.length >= 3;
                return (
                  <div
                    key={layer.key}
                    className={`${isTopLayer ? styles.playedCardsRow : styles.pileLayerBack} ${
                      isSpread ? styles.playedCardsSpread : ''
                    }`}
                    aria-hidden={!isTopLayer}
                  >
                    {layer.combo.cards.map((card, cardIndex) => {
                      const scatter = getCardScatterTransform(
                        card.id,
                        layer.playIndex,
                        cardIndex,
                        layer.combo.cards.length,
                        direction,
                        isTopLayer,
                      );
                      const cardStyle = {
                        '--tx': `${scatter.offsetX}px`,
                        '--ty': `${scatter.offsetY}px`,
                        '--rot': `${scatter.rotateDeg}deg`,
                        '--from-x': `${scatter.fromX}px`,
                        '--from-y': `${scatter.fromY}px`,
                        '--from-rot': `${scatter.fromRotateDeg}deg`,
                        zIndex: cardIndex + 1,
                      } as CSSProperties;

                      return (
                        <div
                          key={`${layer.key}:${card.id}`}
                          className={isTopLayer ? styles.thrownCardTop : styles.thrownCardBack}
                          style={cardStyle}
                        >
                          <PlayingCard card={card} size="table" />
                        </div>
                      );
                    })}
                  </div>
                );
              })
            ) : (
              <p className={styles.emptyTableNote}>
                Meja kosong — bebas main kombinasi apa saja
              </p>
            )}
          </div>

          <p className={styles.lastActionMeta}>
            {state.lastPlayedCombo ? (
              <>
                {lastPlayedSeatObj?.name ?? 'Pemain'}:{' '}
                <span className={styles.lastActionCombo}>
                  {describeCombo(state.lastPlayedCombo, state.twoDemoted)}
                </span>
              </>
            ) : (
              state.lastActionLabel ?? 'Siap memulai putaran baru'
            )}
          </p>
        </section>
      </main>

      <footer className={styles.playerDock}>
        <div className={styles.playerStatusRow}>
          <div className={styles.viewerIdentity}>
            <span className={styles.viewerName}>{viewerSeat?.name ?? 'Anda'}</span>
            {viewerSeat?.finishRank != null && (
              <span className={`${styles.badge} ${styles.badgeWinner}`}>
                Juara {viewerSeat.finishRank}
              </span>
            )}
            {isViewerTurn && <span className={styles.viewerActiveBadge}>Giliran Anda</span>}
            {viewerSeat?.finishRank == null && viewerSeat?.passedThisTrick && (
              <span className={`${styles.badge} ${styles.badgePass}`}>PASS</span>
            )}
            <span className={styles.pill}>{state.hand.length} kartu</span>
          </div>

          {comboHintText && <span className={comboHintClass}>{comboHintText}</span>}
        </div>

        <div className={styles.handArea} aria-label="Kartu di tangan">
          {viewerSeat?.finishRank != null && isPlaying ? (
            <p className={styles.finishedWaitingNote}>
              Kartu Anda sudah habis (Juara {viewerSeat.finishRank}) — menunggu pemain lain
              menyelesaikan ronde...
            </p>
          ) : (
            sortedHand.map((card) => (
              <PlayingCard
                key={card.id}
                card={card}
                size="hand"
                selected={selectedIds.has(card.id)}
                disabled={!isPlaying}
                onClick={() => toggleCardSelection(card.id)}
              />
            ))
          )}
        </div>

        <div className={styles.actionBar}>
          <button
            type="button"
            className={styles.sortBtn}
            onClick={handleToggleSort}
            aria-label="Urutkan kartu"
          >
            {sortMode === 'rank' ? 'Urut: Angka' : 'Urut: Kembang'}
          </button>

          {selectedIds.size > 0 && (
            <button
              type="button"
              className={styles.clearBtn}
              onClick={() => setSelectedIds(new Set())}
            >
              Reset
            </button>
          )}

          <button
            type="button"
            className={styles.passBtn}
            onClick={handlePass}
            disabled={!canPass}
          >
            Pass
          </button>

          <button
            type="button"
            className={styles.playBtn}
            onClick={handlePlay}
            disabled={!canPlayCombo}
          >
            {evaluatedCombo ? `Banting (${describeCombo(evaluatedCombo, state.twoDemoted)})` : 'Banting'}
          </button>
        </div>
      </footer>
    </div>
  );
}
