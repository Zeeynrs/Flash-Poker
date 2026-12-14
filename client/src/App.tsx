import { EmoteTable } from './components/emotes/Emotes';
import { useEffect, useRef, useState } from 'react';
import { COLLECT_THREES_INTRO_MS, type SuitMode } from '@capsa/shared';
import { unlockAudio } from './audio/sound';
import { BlackjackScreen } from './components/BlackjackScreen';
import { DominoScreen } from './components/DominoScreen';
import { HoldemScreen } from './components/HoldemScreen';
import { GamePicker, type GameId } from './components/GamePicker';
import { GameTable } from './components/GameTable';
import { LobbyScreen } from './components/LobbyScreen';
import { RoundSummaryModal } from './components/RoundSummaryModal';
import { ShopScreen } from './components/ShopScreen';
import { VideoPokerScreen } from './components/VideoPokerScreen';
import { WaitingRoom } from './components/WaitingRoom';
import { readBlackjackSession } from './transport/bjTransport';
import { readDominoSession } from './transport/doTransport';
import { readHoldemSession } from './transport/heTransport';
import { LocalTransport } from './transport/localTransport';
import type { GameTransport, TransportSnapshot } from './transport/types';
import { WsTransport } from './transport/wsTransport';
import styles from './App.module.css';

type TransportKind = 'ws' | 'local';
type Screen = 'picker' | 'shop' | GameId;

const NICKNAME_STORAGE_KEY = 'capsa_banting_nickname';

function readNickname(): string {
  try {
    return window.localStorage.getItem(NICKNAME_STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

function initialScreen(): Screen {
  if (typeof window === 'undefined') return 'picker';
  const params = new URLSearchParams(window.location.search);
  // Invite links go straight to the right lobby (?room= Capsa, ?bj= Blackjack).
  if (params.get('room')) return 'capsa';
  // A Blackjack invite or an online Blackjack seat to resume.
  if (params.get('bj') || readBlackjackSession()) return 'blackjack';
  // A Texas Hold'em invite or an online Hold'em seat to resume.
  if (params.get('he') || readHoldemSession()) return 'holdem';
  // A Gaple invite or an online Gaple seat to resume.
  if (params.get('do') || readDominoSession()) return 'gaple';
  return 'picker';
}

const INITIAL_SNAPSHOT: TransportSnapshot = {
  state: null,
  connectionStatus: 'idle',
  error: null,
};

export function App() {
  const wsRef = useRef<WsTransport | null>(null);
  const localRef = useRef<LocalTransport | null>(null);
  const activeModeRef = useRef<TransportKind>('ws');

  const [snapshot, setSnapshot] = useState<TransportSnapshot>(INITIAL_SNAPSHOT);
  const [screen, setScreen] = useState<Screen>(initialScreen);

  useEffect(() => {
    const ws = new WsTransport();
    const local = new LocalTransport({ roundIntroDelayMs: COLLECT_THREES_INTRO_MS });
    wsRef.current = ws;
    localRef.current = local;
    activeModeRef.current = 'ws';

    const unsubWs = ws.subscribe((next) => {
      if (activeModeRef.current === 'ws') {
        setSnapshot(next);
      }
    });

    const unsubLocal = local.subscribe((next) => {
      if (activeModeRef.current === 'local') {
        setSnapshot(next);
      }
    });

    setSnapshot(ws.getSnapshot());

    // Browsers only allow audio after a user gesture; unlock it on the first tap/click.
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);

    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      unsubWs();
      unsubLocal();
      ws.dispose();
      local.dispose();
      wsRef.current = null;
      localRef.current = null;
    };
  }, []);

  const getActiveTransport = (): GameTransport | null => {
    return activeModeRef.current === 'local' ? localRef.current : wsRef.current;
  };

  const handleStartSolo = (playerName: string, suitMode: SuitMode) => {
    const local = localRef.current;
    if (!local) return;
    wsRef.current?.leaveRoom();
    activeModeRef.current = 'local';
    local.startSolo(playerName, suitMode);
  };

  const handleCancelReconnect = () => {
    wsRef.current?.leaveRoom();
  };

  const handleCreateRoom = (playerName: string, suitMode: SuitMode) => {
    const ws = wsRef.current;
    if (!ws) return;
    activeModeRef.current = 'ws';
    ws.createRoom(playerName, suitMode);
  };

  const handleJoinRoom = (roomCode: string, playerName: string) => {
    const ws = wsRef.current;
    if (!ws) return;
    activeModeRef.current = 'ws';
    ws.joinRoom(roomCode, playerName);
  };

  const handleLeaveRoom = () => {
    const active = getActiveTransport();
    active?.leaveRoom();
    if (activeModeRef.current === 'local') {
      activeModeRef.current = 'ws';
      if (wsRef.current) {
        setSnapshot(wsRef.current.getSnapshot());
      }
    }
  };

  const { state, connectionStatus, error } = snapshot;
  const showTopReconnectBar =
    connectionStatus === 'reconnecting' && state !== null && state.roomPhase !== 'waiting';
  // An active or resuming Capsa table always wins over the other screens.
  const inCapsaSession = state !== null || connectionStatus === 'reconnecting';
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen, state?.roomPhase]);

  const goToPicker = () => setScreen('picker');

  if (!inCapsaSession && screen === 'picker') {
    return <GamePicker playerName={readNickname()} onPick={setScreen} onOpenShop={() => setScreen('shop')} />;
  }
  if (!inCapsaSession && screen === 'shop') {
    return <ShopScreen playerName={readNickname()} onBack={goToPicker} />;
  }
  if (!inCapsaSession && screen === 'blackjack') {
    return <BlackjackScreen playerName={readNickname()} onBack={goToPicker} />;
  }
  if (!inCapsaSession && screen === 'gaple') {
    return <DominoScreen playerName={readNickname()} onBack={goToPicker} />;
  }
  if (!inCapsaSession && screen === 'holdem') {
    return <HoldemScreen playerName={readNickname()} onBack={goToPicker} />;
  }
  if (!inCapsaSession && screen === 'videopoker') {
    return <VideoPokerScreen onBack={goToPicker} />;
  }

  return (
    <>
      {showTopReconnectBar && (
        <div className={styles.reconnectBar} role="status">
          Koneksi terputus. Menyambung ulang ke meja...
        </div>
      )}

      {state === null ? (
        <LobbyScreen
          connectionStatus={connectionStatus}
          error={error}
          onStartSolo={handleStartSolo}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onCancelReconnect={handleCancelReconnect}
          onClearError={() => getActiveTransport()?.clearError()}
          onBack={goToPicker}
        />
      ) : state.roomPhase === 'waiting' ? (
        <WaitingRoom
          state={state}
          connectionStatus={connectionStatus}
          error={error}
          onAddBot={(seatIndex) => getActiveTransport()?.addBot(seatIndex)}
          onRemoveBot={(seatIndex) => getActiveTransport()?.removeBot(seatIndex)}
          onSetSuitMode={(suitMode) => getActiveTransport()?.setSuitMode(suitMode)}
          onStartGame={() => getActiveTransport()?.startGame()}
          onLeaveRoom={handleLeaveRoom}
          onClearError={() => getActiveTransport()?.clearError()}
        />
      ) : (
        <EmoteTable
          channel={state.mode === 'multiplayer' ? wsRef.current?.emotes : undefined}
          viewer={state.viewerSeatIndex}
          seats={state.seats}
          mega={state.megaEmote}
          unit="ronde"
        >
          <GameTable
            state={state}
            connectionStatus={connectionStatus}
            error={error}
            onPlayCards={(cardIds) => getActiveTransport()?.playCards(cardIds)}
            onPassTurn={() => getActiveTransport()?.passTurn()}
            onReplaceDisconnectedWithBot={(seatIndex) =>
              getActiveTransport()?.replaceDisconnectedWithBot(seatIndex)
            }
            onLeaveRoom={handleLeaveRoom}
            onClearError={() => getActiveTransport()?.clearError()}
          />

          {state.roomPhase === 'round_end' && state.roundSummary !== null && (
            <RoundSummaryModal
              state={state}
              summary={state.roundSummary}
              onNextRound={() => getActiveTransport()?.nextRound()}
              onReturnToWaiting={() => getActiveTransport()?.returnToWaiting()}
              onResetScores={() => getActiveTransport()?.resetScores()}
              onLeaveRoom={handleLeaveRoom}
            />
          )}
        </EmoteTable>
      )}
    </>
  );
}
