import type { ClientGameState, SuitMode } from '@capsa/shared';

export type ConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'offline_solo'
  | 'error';

export interface TransportSnapshot {
  state: ClientGameState | null;
  connectionStatus: ConnectionStatus;
  error: string | null;
}

export interface GameTransport {
  getSnapshot(): TransportSnapshot;
  subscribe(listener: (snapshot: TransportSnapshot) => void): () => void;
  dispose(): void;

  startSolo(playerName: string, suitMode: SuitMode): void;
  createRoom(playerName: string, suitMode: SuitMode): void;
  joinRoom(roomCode: string, playerName: string): void;

  addBot(seatIndex?: number): void;
  removeBot(seatIndex: number): void;
  setSuitMode(suitMode: SuitMode): void;
  startGame(): void;

  playCards(cardIds: string[]): void;
  passTurn(): void;
  nextRound(): void;
  returnToWaiting(): void;
  replaceDisconnectedWithBot(seatIndex: number): void;
  resetScores(): void;
  leaveRoom(): void;
  clearError(): void;
}
