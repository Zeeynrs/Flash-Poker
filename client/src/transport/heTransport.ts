import type { HoldemAction, HoldemTableState } from '@capsa/shared';
import { RoomTransport, readRoomSession, type RoomSnapshot } from './roomTransport';

export type HoldemSnapshot = RoomSnapshot<HoldemTableState>;

const SESSION_KEY = 'flash_poker_he_session';

export function readHoldemSession() {
  return readRoomSession(SESSION_KEY);
}

/** Online Texas Hold'em table transport (`he_*` messages). */
export class HeTransport extends RoomTransport<HoldemTableState> {
  constructor(url?: string) {
    super('he', SESSION_KEY, url);
  }

  addBot(seatIndex?: number): void {
    this.send(seatIndex === undefined ? { type: 'he_add_bot' } : { type: 'he_add_bot', seatIndex });
  }

  removeBot(seatIndex: number): void {
    this.send({ type: 'he_remove_bot', seatIndex });
  }

  start(): void {
    this.send({ type: 'he_start' });
  }

  act(action: HoldemAction): void {
    this.send({ type: 'he_action', action });
  }

  rebuy(): void {
    this.send({ type: 'he_rebuy' });
  }
}
