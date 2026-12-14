import { EmoteBubble, EmotePicker } from './emotes/Emotes';
import { AdminLauncher } from '../cosmetics/AdminPanel';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  canBeatCombo,
  describeCombo,
  evaluateCombo,
  formatCardLabel,
  leavesTwoForLast,
  listSuggestedCombos,
  sortCardsByRank,
  sortCardsBySuit,
  type ClientGameState,
  type SeatSnapshot,
} from '@capsa/shared';
import type { ConnectionStatus } from '../transport/types';
import { playSound, useSoundEnabled } from '../audio/sound';
import { celebrateWin } from './WinCelebration';
import { Crown } from './win/Crown';
import { useTheme } from '../theme/themes';
import { AvatarFrame } from '../cosmetics/Frame';
import { DIAMONDS_PER_WIN, awardDiamonds, hashKey, seatFaceSet, useEquippedFrame } from '../cosmetics/store';
import { AUTO_PASS_DELAY_MS, AUTO_PASS_STAMP_MS, mustPass, useAutoPassEnabled } from './autoPass';
import { BOMB_BLAST_MS, BombBlast } from './BombBlast';
import { Button3D } from './Button3D';
import { CollectThreesIntro } from './CollectThreesIntro';
import {
  BulbIcon,
  CloseIcon,
  ExitIcon,
  HistoryIcon,
  SettingsIcon,
  SortIcon,
  SoundOffIcon,
  SoundOnIcon,
  TrophyIcon,
} from './Icons';
import { PlayingCard } from './PlayingCard';
import { ThemePicker } from './ThemePicker';
import { formatSeconds, useGameSounds, useMoveHistory, useTurnCountdown, type TurnCountdown } from './gameHooks';
import { latestTrickActionBySeat, type HistoryEvent } from './moveHistory';
import {
  getCardScatterTransform,
  getPlayKey,
  getRelativeSeatDirection,
  updateTrickPile,
  type TrickPileEntry,
} from './thrownPile';
import styles from './GameTable.module.css';
import { TableAmbience } from './ambience/TableAmbience';
import { Table3D } from './table3d/Table3D';

/** Seat directions on the 3D table's printed felt (90 = you, then clockwise). */
const CAPSA_SEAT_ANGLES = [90, 180, 270, 0];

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

type OpenPanel = 'score' | 'settings' | 'history' | null;
type SeatPosition = 'left' | 'top' | 'right';

const AVATAR_COLORS = ['#d08a2e', '#3b6fb6', '#c2416a', '#7a5bc0'];
const LOW_CARD_THRESHOLD = 3;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.charAt(0).toUpperCase();
  return (parts[0]!.charAt(0) + parts[1]!.charAt(0)).toUpperCase();
}

function Avatar({
  seat,
  countdown,
  active,
  size = 'md',
  frame,
  champion = false,
}: {
  seat: SeatSnapshot;
  countdown: TurnCountdown;
  active: boolean;
  size?: 'md' | 'sm';
  frame: SeatSnapshot['frame'];
  /** Finished first this round: wears the crown. */
  champion?: boolean;
}) {
  const timed = active && countdown.seatIndex === seat.seatIndex && countdown.limitMs > 0;
  const fraction = timed ? countdown.fraction : active ? 1 : 0;
  const style = {
    '--avatar-bg': AVATAR_COLORS[seat.seatIndex % AVATAR_COLORS.length],
    '--pct': fraction,
  } as CSSProperties;
  return (
    <span
      className={`${styles.avatar} ${size === 'sm' ? styles.avatarSm : ''} ${active ? styles.avatarActive : ''} ${
        timed && countdown.fraction <= 0.25 ? styles.avatarHurry : ''
      }`}
      style={style}
      aria-hidden="true"
    >
      <span className={styles.avatarFace}>{initials(seat.name)}</span>
      <AvatarFrame frame={frame} />
      <EmoteBubble seat={seat.seatIndex} />
      {champion && (
        <span className={styles.champion}>
          <Crown className={styles.championCrown} />
        </span>
      )}
    </span>
  );
}

interface OpponentSeatProps {
  seat: SeatSnapshot;
  position: SeatPosition;
  isTurn: boolean;
  countdown: TurnCountdown;
  bubble: HistoryEvent | undefined;
  isHost: boolean;
  isMultiplayer: boolean;
  /** Role in the bomb blast that is playing right now, if any. */
  blast: 'bomber' | 'bombed' | null;
  onReplaceDisconnectedWithBot: (seatIndex: number) => void;
}

function OpponentSeat({
  seat,
  position,
  isTurn,
  countdown,
  bubble,
  isHost,
  isMultiplayer,
  blast,
  onReplaceDisconnectedWithBot,
}: OpponentSeatProps) {
  const isDisconnectedHuman = !seat.isBot && !seat.connected;
  const finishRank = seat.finishRank ?? null;
  const lowCards = finishRank === null && !seat.bombRole && seat.cardCount > 0 && seat.cardCount <= LOW_CARD_THRESHOLD;
  const passed = finishRank === null && seat.passedThisTrick;
  const backs = Math.min(seat.cardCount, 3);
  const bubbleText =
    bubble && (bubble.kind === 'play' || bubble.kind === 'bomb') ? `${bubble.text}!` : null;

  return (
    <article
      className={[
        styles.seat,
        styles[`seat_${position}`],
        isTurn ? styles.seatTurn : '',
        passed ? styles.seatPassed : '',
        finishRank !== null && finishRank !== 1 && !blast ? styles.seatDone : '',
        blast === 'bombed' ? styles.seatBombed : '',
        blast === 'bomber' ? styles.seatBomber : '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label={`${seat.name}, ${seat.cardCount} kartu${isTurn ? ', sedang giliran' : ''}`}
    >
      <div className={styles.avatarWrap}>
        <Avatar seat={seat} countdown={countdown} active={isTurn} frame={seat.frame} champion={finishRank === 1 && !seat.bombRole} />
        {lowCards && <span className={styles.lowBadge}>Tinggal {seat.cardCount}!</span>}
        {seat.bombRole === 'bombed' ? (
          <span className={styles.lowBadge}>Kena bom!</span>
        ) : seat.bombRole === 'bomber' ? (
          <span className={styles.rankBadge}>Pengebom!</span>
        ) : (
          finishRank !== null && (
            <span className={`${styles.rankBadge} ${finishRank === 1 ? styles.rankBadgeFirst : ''}`}>Juara {finishRank}</span>
          )
        )}
        {passed && <span className={styles.passBadge}>PASS</span>}
      </div>

      <div className={styles.seatPlate}>
        <span className={styles.seatName} title={seat.name}>
          {seat.name}
          {seat.isBot && <span className={styles.botTag}>{seat.temporaryBot ? 'BOT*' : 'BOT'}</span>}
        </span>
        <span className={styles.seatMeta}>
          <span className={styles.backs} aria-hidden="true">
            {Array.from({ length: backs }, (_, i) => (
              <PlayingCard key={i} faceDown size="back" cardBack={seat.cardBack ?? 'klasik'} />
            ))}
          </span>
          <span>
            <span className={styles.seatCount}>{seat.cardCount}</span>
            <span className={styles.seatMetaExtra}> kartu · Skor {seat.cumulativeScore}</span>
          </span>
        </span>
        {isDisconnectedHuman && <span className={styles.offlineTag}>Terputus…</span>}
      </div>

      {bubbleText && (
        <span className={`${styles.bubble} ${bubble?.kind === 'bomb' ? styles.bubbleBomb : ''}`}>
          {bubbleText}
        </span>
      )}

      {isDisconnectedHuman && isHost && isMultiplayer && (
        <Button3D size="sm" onClick={() => onReplaceDisconnectedWithBot(seat.seatIndex)}>
          Ganti Bot
        </Button3D>
      )}
    </article>
  );
}

function ScoreList({ state }: { state: ClientGameState }) {
  const ranked = [...state.seats].sort((a, b) => b.cumulativeScore - a.cumulativeScore);
  return (
    <ol className={styles.scoreList}>
      {ranked.map((seat, index) => {
        const isSelf = seat.seatIndex === state.viewerSeatIndex;
        return (
          <li key={seat.seatIndex} className={`${styles.scoreRow} ${isSelf ? styles.scoreRowSelf : ''}`}>
            <span className={styles.scorePos}>{index + 1}</span>
            <span className={styles.scoreName}>
              {seat.name}
              {isSelf ? ' (Anda)' : ''}
              {seat.isBot && <span className={styles.botTag}>BOT</span>}
            </span>
            <span className={styles.scoreValue}>{seat.cumulativeScore}</span>
          </li>
        );
      })}
    </ol>
  );
}

function HistoryList({ history, state }: { history: readonly HistoryEvent[]; state: ClientGameState }) {
  const listRef = useRef<HTMLOListElement | null>(null);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [history]);

  if (history.length === 0) {
    return <p className={styles.historyEmpty}>Belum ada langkah.</p>;
  }

  return (
    <ol className={styles.historyList} ref={listRef}>
      {history.map((event) => {
        if (event.kind === 'round' || event.kind === 'control') {
          return (
            <li key={event.id} className={styles.historyDivider}>
              {event.text}
            </li>
          );
        }
        const seat = event.seatIndex !== null ? state.seats[event.seatIndex] : undefined;
        const isSelf = event.seatIndex === state.viewerSeatIndex;
        return (
          <li key={event.id} className={`${styles.historyRow} ${styles[`history_${event.kind}`] ?? ''}`}>
            <span className={styles.historyWho}>{isSelf ? 'Anda' : (seat?.name ?? 'Pemain')}</span>
            <span className={styles.historyWhat}>{event.text}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Popover({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <section className={`${styles.popover} ${wide ? styles.popoverWide : ''}`} aria-label={title}>
      <header className={styles.popoverHeader}>
        <h2 className={styles.popoverTitle}>{title}</h2>
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label={`Tutup ${title}`}>
          <CloseIcon size={18} />
        </button>
      </header>
      {children}
    </section>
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
  const [theme] = useTheme();
  const [soundOn, setSoundOn] = useSoundEnabled();
  const [sortMode, setSortMode] = useState<SortMode>('rank');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [openPanel, setOpenPanel] = useState<OpenPanel>(null);
  const [dismissedCollectRound, setDismissedCollectRound] = useState<number | null>(null);
  const [trickPile, setTrickPile] = useState<TrickPileEntry[]>(() => updateTrickPile([], state));
  const [suggestionIndex, setSuggestionIndex] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [autoPassOn, setAutoPassOn] = useAutoPassEnabled();
  const [introRound, setIntroRound] = useState<number | null>(null);
  const introCheckedRoundRef = useRef<number | null>(null);

  const history = useMoveHistory(state);
  const countdown = useTurnCountdown(state);
  useGameSounds(state, history, countdown);

  const handKey = useMemo(() => state.hand.map((card) => card.id).join(','), [state.hand]);
  const tableKey = getPlayKey(state.roundNumber, state.lastPlayedSeat, state.lastPlayedCombo) ?? 'free';

  useEffect(() => {
    setSelectedIds(new Set());
  }, [state.roundNumber, handKey]);

  useEffect(() => {
    setSuggestionIndex(0);
    setNotice(null);
  }, [handKey, tableKey]);

  useEffect(() => {
    setTrickPile((prev) => updateTrickPile(prev, state));
  }, [state]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!confirmLeave) return;
    const timer = window.setTimeout(() => setConfirmLeave(false), 3500);
    return () => window.clearTimeout(timer);
  }, [confirmLeave]);

  useEffect(() => {
    if (!openPanel) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenPanel(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [openPanel]);

  // Play the "kumpul kartu 3" intro once per collect round, only if nobody has played yet
  // (so a player who reconnects mid-round does not see it).
  useEffect(() => {
    if (!state.collectThreesApplied || state.phase !== 'playing') return;
    if (introCheckedRoundRef.current === state.roundNumber) return;
    introCheckedRoundRef.current = state.roundNumber;
    const collected = state.collectedThrees.reduce((sum, entry) => sum + entry.cards.length, 0);
    const inHands = state.seats.reduce((sum, seat) => sum + seat.cardCount, 0);
    if (collected + inHands === 52 && state.lastPlayedCombo === null) {
      setIntroRound(state.roundNumber);
    }
  }, [state]);
  const showIntro = introRound === state.roundNumber;

  // Celebrate the moment the viewer runs out of cards first, not only when the whole round ends.
  // Only a change seen live counts, so a refresh or reconnect never replays it.
  const firstFinisher = state.finishOrder[0] ?? null;
  const seenFirstRef = useRef({ round: state.roundNumber, seat: firstFinisher });
  const celebratedRoundRef = useRef<number | null>(null);
  useEffect(() => {
    const before = seenFirstRef.current;
    seenFirstRef.current = { round: state.roundNumber, seat: firstFinisher };
    if (before.round !== state.roundNumber || before.seat !== null || firstFinisher !== state.viewerSeatIndex) return;
    celebratedRoundRef.current = state.roundNumber;
    // Let the last cards land on the table first.
    window.setTimeout(() => celebrateWin({ title: 'JUARA 1!', detail: 'Kartu habis duluan', big: true, piece: 'crown' }), 450);
  }, [state.roundNumber, firstFinisher, state.viewerSeatIndex]);

  // +5 diamonds for finishing first. The key is built from the round's own data, so the same win
  // is never paid twice (refresh, reconnect) while a new deal always gets a new key.
  useEffect(() => {
    const summary = state.roomPhase === 'round_end' ? state.roundSummary : null;
    if (!summary) return;
    const mine = summary.results.find((r) => r.seatIndex === state.viewerSeatIndex);
    if (mine?.finishRank !== 1) return;
    const fingerprint = summary.results.map((r) => `${r.seatIndex}:${r.remainingCards.map((c) => c.id).join('.')}`).join('|');
    const fresh = awardDiamonds(
      `capsa:${state.roomCode ?? 'solo'}:${summary.roundNumber}:${hashKey(fingerprint)}`,
      DIAMONDS_PER_WIN,
      'Juara 1 Capsa',
    );
    if (fresh && celebratedRoundRef.current !== summary.roundNumber) {
      celebrateWin({ title: 'JUARA 1!', detail: 'Kartu habis duluan', big: true, piece: 'crown' });
    }
  }, [state.roomPhase, state.roundSummary, state.viewerSeatIndex, state.roomCode]);

  const myFrame = useEquippedFrame();
  // Bomb blast: plays on every player's screen when the shared state says the round ended by a bomb.
  const bombEnd = state.roomPhase === 'round_end' ? (state.roundSummary?.bombEnd ?? null) : null;
  const [blastRound, setBlastRound] = useState<number | null>(null);
  const blastSeenRef = useRef<number | null>(null);
  useEffect(() => {
    if (!bombEnd || blastSeenRef.current === state.roundNumber) return;
    blastSeenRef.current = state.roundNumber;
    setBlastRound(state.roundNumber);
    const timer = window.setTimeout(() => setBlastRound(null), BOMB_BLAST_MS);
    return () => window.clearTimeout(timer);
  }, [bombEnd, state.roundNumber]);
  const blasting = bombEnd !== null && blastRound === state.roundNumber;
  const blastRoleOf = (seatIndex: number): 'bomber' | 'bombed' | null =>
    !blasting || !bombEnd
      ? null
      : seatIndex === bombEnd.bomberSeat
        ? 'bomber'
        : seatIndex === bombEnd.bombedSeat
          ? 'bombed'
          : null;

  const showCollectBanner = state.collectThreesApplied && dismissedCollectRound !== state.roundNumber;
  useEffect(() => {
    if (!showCollectBanner) return;
    const round = state.roundNumber;
    const timer = window.setTimeout(() => setDismissedCollectRound(round), 12000);
    return () => window.clearTimeout(timer);
  }, [showCollectBanner, state.roundNumber]);

  const displayPile = useMemo(() => {
    if (!state.lastPlayedCombo) return [];
    return trickPile.length > 0 ? trickPile : updateTrickPile([], state);
  }, [trickPile, state]);

  const sortedHand = useMemo(
    () =>
      sortMode === 'rank'
        ? sortCardsByRank(state.hand, state.twoDemoted)
        : sortCardsBySuit(state.hand, state.twoDemoted),
    [state.hand, state.twoDemoted, sortMode],
  );

  const selectedCards = useMemo(
    () => sortedHand.filter((card) => selectedIds.has(card.id)),
    [sortedHand, selectedIds],
  );

  const evaluatedCombo = useMemo(
    () => (selectedCards.length === 0 ? null : evaluateCombo(selectedCards, state.suitMode, state.twoDemoted)),
    [selectedCards, state.suitMode, state.twoDemoted],
  );

  const viewerSeatIndex = state.viewerSeatIndex;
  const viewerSeat = state.seats[viewerSeatIndex];
  const isHost = viewerSeatIndex === state.hostSeat;
  const isMultiplayer = state.mode === 'multiplayer';
  const isPlaying = state.phase === 'playing';
  const isViewerTurn = isPlaying && state.currentTurnSeat === viewerSeatIndex;
  const viewerFinished = viewerSeat?.finishRank != null;

  const comboBeatsTable = useMemo(() => {
    if (!evaluatedCombo) return false;
    if (!state.lastPlayedCombo) return true;
    return canBeatCombo(evaluatedCombo, state.lastPlayedCombo, state.suitMode, state.twoDemoted);
  }, [evaluatedCombo, state.lastPlayedCombo, state.suitMode, state.twoDemoted]);

  const twoLeftForLast = useMemo(
    () => selectedCards.length > 0 && leavesTwoForLast(state.hand, selectedCards, state.twoDemoted),
    [state.hand, selectedCards, state.twoDemoted],
  );

  const canPlayCombo = isViewerTurn && evaluatedCombo !== null && comboBeatsTable && !twoLeftForLast;
  const canPass = isViewerTurn && state.lastPlayedCombo !== null;
  const noPlayableCombo = useMemo(() => mustPass(state), [state]);
  // One auto-pass per decision; "Main sendiri" cancels it for this decision only.
  const autoPassKey = `${state.roundNumber}:${tableKey}:${state.currentTurnSeat}`;
  const [autoPassCancelledKey, setAutoPassCancelledKey] = useState<string | null>(null);
  const autoPassing = autoPassOn && noPlayableCombo && autoPassCancelledKey !== autoPassKey;
  const [passStamp, setPassStamp] = useState(false);

  // Nothing in hand can beat the table: show the "no play" animation, stamp PASS, then pass.
  useEffect(() => {
    setPassStamp(false);
    if (!autoPassing) return;
    const stampTimer = window.setTimeout(() => {
      setPassStamp(true);
      playSound('play');
    }, AUTO_PASS_STAMP_MS);
    const passTimer = window.setTimeout(() => onPassTurn(), AUTO_PASS_DELAY_MS);
    return () => {
      window.clearTimeout(stampTimer);
      window.clearTimeout(passTimer);
    };
    // Re-arm only when the decision changes, not on every render.
  }, [autoPassing, autoPassKey]);

  const leftSeat = state.seats[(viewerSeatIndex + 1) % 4];
  const topSeat = state.seats[(viewerSeatIndex + 2) % 4];
  const rightSeat = state.seats[(viewerSeatIndex + 3) % 4];
  const currentTurnSeatObj = state.seats[state.currentTurnSeat];
  const lastPlayedSeatObj = state.lastPlayedSeat !== null ? state.seats[state.lastPlayedSeat] : undefined;
  const starterSeatObj = state.seats[state.starterSeat];
  const bubbles = useMemo(() => latestTrickActionBySeat(history), [history]);

  const toggleCardSelection = (cardId: string) => {
    if (!isPlaying) return;
    playSound('select');
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  };

  const handlePlay = () => {
    if (!canPlayCombo) return;
    onPlayCards(selectedCards.map((card) => card.id));
  };

  const handlePass = () => {
    if (!canPass) return;
    onPassTurn();
  };

  const handleSuggest = () => {
    const suggestions = listSuggestedCombos(
      state.hand,
      state.lastPlayedCombo,
      state.suitMode,
      state.twoDemoted,
    );
    if (suggestions.length === 0) {
      setSelectedIds(new Set());
      setNotice('Tidak ada kombinasi yang bisa mengalahkan meja — pilih Pass.');
      return;
    }
    const pick = suggestions[suggestionIndex % suggestions.length]!;
    setSuggestionIndex((index) => index + 1);
    setSelectedIds(new Set(pick.cards.map((card) => card.id)));
    setNotice(
      suggestions.length > 1
        ? `Saran ${(suggestionIndex % suggestions.length) + 1}/${suggestions.length} — ketuk lagi untuk pilihan lain`
        : null,
    );
    playSound('select');
  };

  const handleLeave = () => {
    if (!confirmLeave) {
      setConfirmLeave(true);
      return;
    }
    setConfirmLeave(false);
    onLeaveRoom();
  };

  const togglePanel = (panel: Exclude<OpenPanel, null>) =>
    setOpenPanel((current) => (current === panel ? null : panel));

  // ---- hint line above the hand ----
  let hint: { tone: 'ok' | 'bad' | 'info'; text: string } | null = null;
  const tableLabel = state.lastPlayedCombo ? describeCombo(state.lastPlayedCombo, state.twoDemoted) : null;
  if (notice) {
    hint = { tone: 'info', text: notice };
  } else if (autoPassing) {
    hint = null; // the auto-pass panel over the hand explains it
  } else if (noPlayableCombo) {
    hint = { tone: 'info', text: `Tidak ada kartu yang bisa mengalahkan ${tableLabel ?? 'meja'} — pilih Pass` };
  } else if (selectedCards.length > 0 && isPlaying && !viewerFinished) {
    const label = evaluatedCombo ? describeCombo(evaluatedCombo, state.twoDemoted) : null;
    if (label && twoLeftForLast) {
      hint = { tone: 'bad', text: 'Kartu 2 tidak boleh disisakan di akhir — mainkan kartu 2 lebih dulu' };
    } else if (label && comboBeatsTable) {
      hint = isViewerTurn
        ? { tone: 'ok', text: tableLabel ? `${label} — bisa mengalahkan ${tableLabel}` : `${label} siap dibanting` }
        : { tone: 'info', text: `${label} — tunggu giliran Anda` };
    } else if (label && tableLabel) {
      hint = { tone: 'bad', text: `${label} belum mengalahkan ${tableLabel}` };
    } else {
      hint = { tone: 'bad', text: `Kombinasi belum valid (${selectedCards.length} kartu dipilih)` };
    }
  } else if (isViewerTurn) {
    hint = {
      tone: 'info',
      text: tableLabel ? `Kalahkan ${tableLabel}, atau Pass` : 'Giliran bebas — main kombinasi apa saja',
    };
  }

  // ---- centre texts ----
  const passedNames = state.seats
    .filter((seat) => seat.passedThisTrick && seat.finishRank == null)
    .map((seat) => (seat.seatIndex === viewerSeatIndex ? 'Anda' : seat.name));

  let turnText: string;
  if (!isPlaying) turnText = 'Ronde selesai';
  else if (isViewerTurn) turnText = 'Giliran Anda';
  else if (currentTurnSeatObj?.isBot) turnText = `${currentTurnSeatObj.name} berpikir…`;
  else turnText = `Giliran ${currentTurnSeatObj?.name ?? 'Pemain'}`;
  const showTimer = isPlaying && countdown.seatIndex === state.currentTurnSeat && countdown.limitMs > 0;
  const timerHurry = showTimer && countdown.fraction <= 0.25;

  const fanCards = theme === 'cerah';
  const handCount = sortedHand.length;

  const renderSidePanels = (
    <>
      <section className={styles.sideSection} aria-label="Skor">
        <h2 className={styles.sideTitle}>Skor</h2>
        <ScoreList state={state} />
      </section>
      <section className={`${styles.sideSection} ${styles.sideSectionGrow}`} aria-label="Riwayat langkah">
        <h2 className={styles.sideTitle}>Riwayat langkah</h2>
        <HistoryList history={history} state={state} />
      </section>
    </>
  );

  return (
    <div className={styles.wrapper}>
      <TableAmbience />
      <header className={styles.hud}>
        <div className={styles.hudLeft}>
          <h1 className={styles.brand}>Capsa Banting</h1>
          <div className={styles.chips}>
            {isMultiplayer && state.roomCode ? (
              <span className="chip chip--accent">Meja {state.roomCode}</span>
            ) : (
              <span className={`chip ${styles.chipOptional}`}>Solo vs Bot</span>
            )}
            <span className="chip">Ronde {state.roundNumber}</span>
            <span className={`chip ${styles.chipOptional}`}>
              {state.suitMode === 'ranked' ? '♠ > ♥ > ♣ > ♦' : 'Angka saja'}
            </span>
            {state.twoDemoted && <span className="chip chip--danger">2 terkecil · tanpa bom</span>}
          </div>
        </div>

        <div className={styles.hudRight}>
          <EmotePicker />
          <Button3D
            size="sm"
            icon
            className={styles.historyToggle}
            active={openPanel === 'history'}
            onClick={() => togglePanel('history')}
            aria-label="Riwayat langkah"
            aria-expanded={openPanel === 'history'}
          >
            <HistoryIcon size={18} />
          </Button3D>
          <Button3D
            size="sm"
            icon
            onClick={() => setSoundOn(!soundOn)}
            aria-label={soundOn ? 'Matikan suara' : 'Nyalakan suara'}
            aria-pressed={soundOn}
          >
            {soundOn ? <SoundOnIcon size={18} /> : <SoundOffIcon size={18} />}
          </Button3D>
          <Button3D
            size="sm"
            icon
            active={openPanel === 'settings'}
            onClick={() => togglePanel('settings')}
            aria-label="Pengaturan tampilan"
            aria-expanded={openPanel === 'settings'}
          >
            <SettingsIcon size={18} />
          </Button3D>
          <Button3D
            size="sm"
            active={openPanel === 'score'}
            onClick={() => togglePanel('score')}
            aria-expanded={openPanel === 'score'}
            aria-label={`Papan skor, skor Anda ${viewerSeat?.cumulativeScore ?? 0}`}
          >
            <span className={styles.btnInline}>
              <TrophyIcon size={16} />
              <span>{viewerSeat?.cumulativeScore ?? 0}</span>
            </span>
          </Button3D>
          <Button3D size="sm" variant="danger" onClick={handleLeave} aria-label={confirmLeave ? 'Yakin keluar dari meja?' : 'Keluar dari meja'}>
            <span className={styles.btnInline}>
              <ExitIcon size={16} />
              <span className={confirmLeave ? '' : styles.hideOnPhone}>
                {confirmLeave ? 'Yakin keluar?' : 'Keluar'}
              </span>
            </span>
          </Button3D>
        </div>

        {openPanel === 'score' && (
          <Popover title="Papan Skor" onClose={() => setOpenPanel(null)}>
            <ScoreList state={state} />
          </Popover>
        )}
        {openPanel === 'history' && (
          <Popover title="Riwayat Putaran" onClose={() => setOpenPanel(null)} wide>
            <HistoryList history={history} state={state} />
          </Popover>
        )}
        {openPanel === 'settings' && (
          <Popover title="Pengaturan" onClose={() => setOpenPanel(null)}>
            <p className={styles.popoverLabel}>Tema</p>
            <ThemePicker compact />
            <p className={styles.popoverLabel}>Suara</p>
            <Button3D size="sm" block active={soundOn} onClick={() => setSoundOn(!soundOn)}>
              {soundOn ? 'Efek suara: Nyala' : 'Efek suara: Mati'}
            </Button3D>
            <p className={styles.popoverLabel}>Permainan</p>
            <Button3D size="sm" block active={autoPassOn} onClick={() => setAutoPassOn(!autoPassOn)}>
              {autoPassOn ? 'Pass otomatis: Nyala' : 'Pass otomatis: Mati'}
            </Button3D>
            <p className={styles.popoverHint}>
              Jika tidak ada kartu yang bisa mengalahkan meja, giliran Anda otomatis Pass.
            </p>
            <AdminLauncher onLaunch={() => setOpenPanel(null)} />
          </Popover>
        )}
      </header>

      {(error || showCollectBanner) && (
        <div className={styles.banners}>
          {error && (
            <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
              <span>{error}</span>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => onClearError?.()}
                aria-label="Tutup pesan kesalahan"
              >
                <CloseIcon size={16} />
              </button>
            </div>
          )}
          {showCollectBanner && (
            <div className={`${styles.banner} ${styles.bannerInfo}`} role="status">
              <span>
                <strong>Kumpul kartu 3:</strong>{' '}
                {state.collectedThrees.length > 0
                  ? state.collectedThrees
                      .map((entry) => {
                        const seatName = state.seats[entry.seatIndex]?.name ?? 'Pemain';
                        return `${seatName} (${entry.cards.map(formatCardLabel).join(' ')})`;
                      })
                      .join(' · ')
                  : 'tidak ada kartu 3'}{' '}
                — <strong>{starterSeatObj?.name ?? 'Pemain'}</strong> jalan duluan (
                {state.starterReason === '3S' ? 'pemegang 3♠' : 'pemenang ronde lalu'}).
              </span>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => setDismissedCollectRound(state.roundNumber)}
                aria-label="Tutup info kumpul 3"
              >
                <CloseIcon size={16} />
              </button>
            </div>
          )}
        </div>
      )}

      <div className={styles.body}>
        <main className={styles.arena}>
          <section className={`${styles.tableZone} ${blasting ? styles.tableShake : ''}`} aria-label="Meja">
            <Table3D className={`${styles.felt} casino-felt`} seatAngles={CAPSA_SEAT_ANGLES} />
            {blasting && bombEnd && (
              <BombBlast
                bomberName={state.seats[bombEnd.bomberSeat]?.name ?? 'Pemain'}
                bombedName={state.seats[bombEnd.bombedSeat]?.name ?? 'Pemain'}
                viewerRole={blastRoleOf(viewerSeatIndex)}
              />
            )}

            {(
              [
                [leftSeat, 'left'],
                [topSeat, 'top'],
                [rightSeat, 'right'],
              ] as const
            ).map(([seat, position]) =>
              seat ? (
                <OpponentSeat
                  key={seat.seatIndex}
                  seat={seat}
                  position={position}
                  isTurn={isPlaying && state.currentTurnSeat === seat.seatIndex}
                  countdown={countdown}
                  bubble={bubbles.get(seat.seatIndex)}
                  isHost={isHost}
                  isMultiplayer={isMultiplayer}
                  blast={blastRoleOf(seat.seatIndex)}
                  onReplaceDisconnectedWithBot={onReplaceDisconnectedWithBot}
                />
              ) : null,
            )}

            {showIntro && (
              <CollectThreesIntro key={state.roundNumber} state={state} onDone={() => setIntroRound(null)} />
            )}

            <div
              className={`${styles.center} ${showIntro ? styles.centerDimmed : ''} ${blasting ? styles.centerBlast : ''}`}
            >
              <div className={styles.trickStage}>
                {displayPile.length > 0 ? (
                  displayPile.map((layer, layerIndex) => {
                    const isTopLayer = layerIndex === displayPile.length - 1;
                    const direction = getRelativeSeatDirection(layer.seatIndex, viewerSeatIndex);
                    return (
                      <div
                        key={layer.key}
                        className={isTopLayer ? styles.pileTop : styles.pileBack}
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
                              className={isTopLayer ? styles.thrownTop : styles.thrownBack}
                              style={cardStyle}
                            >
                              <PlayingCard
                                card={card}
                                size="table"
                                faceSet={seatFaceSet(
                                  layer.seatIndex === null ? undefined : state.seats[layer.seatIndex],
                                  viewerSeatIndex,
                                )}
                              />
                            </div>
                          );
                        })}
                      </div>
                    );
                  })
                ) : (
                  <p className={styles.emptyNote}>Meja kosong</p>
                )}
              </div>

              <p className={styles.trickLabel}>
                {state.lastPlayedCombo ? (
                  <>
                    {state.lastPlayedSeat === viewerSeatIndex ? 'Anda' : (lastPlayedSeatObj?.name ?? 'Pemain')}{' '}
                    banting <strong>{tableLabel}</strong>
                  </>
                ) : (
                  (state.lastActionLabel ?? 'Siap memulai putaran baru')
                )}
              </p>
              {passedNames.length > 0 && <p className={styles.trickSub}>{passedNames.join(', ')} pass</p>}

              <div
                className={`${styles.turnBanner} ${isViewerTurn ? styles.turnBannerSelf : ''} ${
                  timerHurry ? styles.turnBannerHurry : ''
                }`}
              >
                <span role="status">{turnText}</span>
                {showTimer && (
                  <>
                    <span className={styles.turnBar} aria-hidden="true">
                      <span style={{ transform: `scaleX(${countdown.fraction})` }} />
                    </span>
                    <span className={styles.turnTime} role="timer" aria-label="Sisa waktu giliran">{formatSeconds(countdown.remainingMs)}</span>
                  </>
                )}
              </div>
            </div>
          </section>

          <footer className={styles.dock}>
            <div
              className={`${styles.selfPanel} ${
                blastRoleOf(viewerSeatIndex) === 'bombed'
                  ? styles.seatBombed
                  : blastRoleOf(viewerSeatIndex) === 'bomber'
                    ? styles.seatBomber
                    : ''
              }`}
            >
              {viewerSeat && (
                <Avatar
                  seat={viewerSeat}
                  countdown={countdown}
                  active={isViewerTurn}
                  size="sm"
                  frame={myFrame}
                  champion={viewerSeat.finishRank === 1 && !viewerSeat.bombRole}
                />
              )}
              <div className={styles.selfText}>
                <span className={styles.selfName}>
                  {viewerSeat?.name ?? 'Anda'} <span className={styles.selfYou}>(Anda)</span>
                </span>
                <span className={styles.selfMeta}>
                  <span className={styles.selfStat}>{state.hand.length} kartu</span>
                  <span className={styles.selfStat}>Skor {viewerSeat?.cumulativeScore ?? 0}</span>
                  {viewerSeat?.bombRole === 'bombed' ? (
                    <span className={styles.passBadgeInline}>Kena bom</span>
                  ) : viewerSeat?.bombRole === 'bomber' ? (
                    <span className={styles.rankBadgeInline}>Pengebom</span>
                  ) : (
                    viewerFinished && <span className={styles.rankBadgeInline}>Juara {viewerSeat?.finishRank}</span>
                  )}
                  {!viewerFinished && viewerSeat?.passedThisTrick && (
                    <span className={styles.passBadgeInline}>PASS</span>
                  )}
                </span>
              </div>
            </div>

            <div className={styles.hintRow}>
              {hint && (
                <span className={`${styles.hint} ${styles[`hint_${hint.tone}`]}`} role="status">
                  {hint.text}
                </span>
              )}
            </div>

            {autoPassing && (
              <div className={styles.autoPass} role="status">
                <div className={styles.autoPassCard}>
                  <span className={styles.autoPassText}>
                    Tidak ada kartu yang bisa mengalahkan <strong>{tableLabel ?? 'meja'}</strong>
                    <span className={styles.autoPassSub}>Otomatis Pass…</span>
                  </span>
                  <span className={styles.autoPassBar} aria-hidden="true">
                    <span style={{ animationDuration: `${AUTO_PASS_STAMP_MS}ms` }} />
                  </span>
                  <Button3D size="sm" onClick={() => setAutoPassCancelledKey(autoPassKey)}>
                    Main sendiri
                  </Button3D>
                </div>
              </div>
            )}
            {autoPassing && passStamp && (
              <div className={styles.passStampWrap} aria-hidden="true">
                <span className={styles.passStamp}>PASS</span>
              </div>
            )}

            <div
              className={`${styles.hand} ${fanCards ? styles.handFan : ''} ${autoPassing ? styles.handNoPlay : ''}`}
              aria-label="Kartu di tangan"
              style={{ '--count': handCount } as CSSProperties}
            >
              {viewerFinished && isPlaying ? (
                <p className={styles.finishedNote}>
                  Kartu Anda sudah habis (Juara {viewerSeat?.finishRank}) — menunggu pemain lain…
                </p>
              ) : (
                sortedHand.map((card, index) => {
                  const offset = index - (handCount - 1) / 2;
                  const fanStyle = fanCards
                    ? ({
                        '--fan-rot': `${(offset * 2.4).toFixed(2)}deg`,
                        '--fan-y': `${Math.round(offset * offset * 0.9)}px`,
                      } as CSSProperties)
                    : undefined;
                  return (
                    <PlayingCard
                      key={card.id}
                      card={card}
                      size="hand"
                      selected={selectedIds.has(card.id)}
                      disabled={!isPlaying}
                      onClick={() => toggleCardSelection(card.id)}
                      style={fanStyle}
                    />
                  );
                })
              )}
            </div>

            <div className={styles.tools}>
              <div className={styles.segment} role="group" aria-label="Urutkan kartu">
                <Button3D size="sm" active={sortMode === 'rank'} aria-pressed={sortMode === 'rank'} onClick={() => setSortMode('rank')}>
                  <span className={styles.btnInline}>
                    <SortIcon size={15} />
                    Angka
                  </span>
                </Button3D>
                <Button3D size="sm" active={sortMode === 'suit'} aria-pressed={sortMode === 'suit'} onClick={() => setSortMode('suit')}>
                  Kembang
                </Button3D>
              </div>
              <Button3D size="sm" onClick={handleSuggest} disabled={!isPlaying || viewerFinished}>
                <span className={styles.btnInline}>
                  <BulbIcon size={15} />
                  Saran
                </span>
              </Button3D>
              <Button3D size="sm" onClick={() => setSelectedIds(new Set())} disabled={selectedIds.size === 0}>
                Batal pilih
              </Button3D>
            </div>

            <div className={styles.actions}>
              <Button3D
                variant="primary"
                size="lg"
                className={styles.playBtn}
                onClick={handlePlay}
                disabled={!canPlayCombo}
                sub={evaluatedCombo ? describeCombo(evaluatedCombo, state.twoDemoted) : undefined}
              >
                Banting
              </Button3D>
              <Button3D size="lg" className={styles.passBtn} onClick={handlePass} disabled={!canPass}>
                Pass
              </Button3D>
            </div>
          </footer>
        </main>

        <aside className={styles.sidePanel} aria-label="Info meja">
          {renderSidePanels}
        </aside>
      </div>
    </div>
  );
}
