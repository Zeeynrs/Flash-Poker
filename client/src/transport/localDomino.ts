import { DominoTableRunner, type DominoMove, type DominoTableState } from '@capsa/shared';

const HUMAN_SEAT = 0;

/** Solo Gaple in the browser: the same table runner as the server, one human against bots. */
export class LocalDomino {
  private readonly runner: DominoTableRunner;
  private readonly listeners = new Set<(state: DominoTableState) => void>();
  private state: DominoTableState;

  constructor(playerName: string, bots = 3) {
    this.runner = new DominoTableRunner({ onChange: () => this.emit(), turnTimeMs: 30_000 });
    this.state = this.view();
    this.runner.seatPlayer(HUMAN_SEAT, { name: playerName, isBot: false });
    for (let i = 0; i < bots; i++) this.runner.addBot();
    this.runner.start();
  }

  getState(): DominoTableState {
    return this.state;
  }

  subscribe(listener: (state: DominoTableState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  play(move: DominoMove): string | null {
    return this.runner.play(HUMAN_SEAT, move);
  }

  nextRound(): void {
    this.runner.nextRound();
  }

  /** A new match after the final standings. */
  start(): void {
    this.runner.start();
  }

  dispose(): void {
    this.listeners.clear();
    this.runner.dispose();
  }

  private view(): DominoTableState {
    return this.runner.view(HUMAN_SEAT, { mode: 'solo', roomCode: null, hostSeat: HUMAN_SEAT });
  }

  private emit(): void {
    this.state = this.view();
    for (const listener of this.listeners) listener(this.state);
  }
}
