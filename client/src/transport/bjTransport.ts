import type { BlackjackAction, BlackjackTableState } from '@capsa/shared';
import { RoomTransport, readRoomSession, type RoomSnapshot } from './roomTransport';

export type BlackjackSnapshot = RoomSnapshot<BlackjackTableState>;

const SESSION_KEY = 'flash_poker_bj_session';

export function readBlackjackSession() {
  return readRoomSession(SESSION_KEY);
}

/** Online Blackjack table transport (`bj_*` messages). */
export class BjTransport extends RoomTransport<BlackjackTableState> {
  constructor(url?: string) {
    super('bj', SESSION_KEY, url);
  }

  addBot(seatIndex?: number): void {
    this.send(seatIndex === undefined ? { type: 'bj_add_bot' } : { type: 'bj_add_bot', seatIndex });
  }

  removeBot(seatIndex: number): void {
    this.send({ type: 'bj_remove_bot', seatIndex });
  }

  start(): void {
    this.send({ type: 'bj_start' });
  }

  bet(amount: number): void {
    this.send({ type: 'bj_bet', amount });
  }

  act(action: BlackjackAction): void {
    this.send({ type: 'bj_action', action });
  }

  rebuy(): void {
    this.send({ type: 'bj_rebuy' });
  }
}
