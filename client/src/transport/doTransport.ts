import type { DominoMove, DominoTableState } from '@capsa/shared';
import { RoomTransport, readRoomSession, type RoomSnapshot } from './roomTransport';

export type DominoSnapshot = RoomSnapshot<DominoTableState>;

const SESSION_KEY = 'flash_poker_do_session';

export function readDominoSession() {
  return readRoomSession(SESSION_KEY);
}

/** Online Gaple table transport (`do_*` messages). */
export class DoTransport extends RoomTransport<DominoTableState> {
  constructor(url?: string) {
    super('do', SESSION_KEY, url);
  }

  addBot(seatIndex?: number): void {
    this.send(seatIndex === undefined ? { type: 'do_add_bot' } : { type: 'do_add_bot', seatIndex });
  }

  removeBot(seatIndex: number): void {
    this.send({ type: 'do_remove_bot', seatIndex });
  }

  /** Start the first match or a rematch (host only). */
  start(): void {
    this.send({ type: 'do_start' });
  }

  play(move: DominoMove): void {
    this.send({ type: 'do_move', move });
  }

  toWaiting(): void {
    this.send({ type: 'do_to_waiting' });
  }
}
