import { useEffect, useRef, useState } from 'react';
import type { SuitMode } from '@capsa/shared';
import { GameTable } from './components/GameTable';
import { LobbyScreen } from './components/LobbyScreen';
import { RoundSummaryModal } from './components/RoundSummaryModal';
import { WaitingRoom } from './components/WaitingRoom';
import { LocalTransport } from './transport/localTransport';
import type { GameTransport, TransportSnapshot } from './transport/types';
import { WsTransport } from './transport/wsTransport';
import styles from './App.module.css';

type TransportKind = 'ws' | 'local';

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

  useEffect(() => {
    const ws = new WsTransport();
    const local = new LocalTransport();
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

    return () => {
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
        <>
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
        </>
      )}
    </>
  );
}
