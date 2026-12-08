import {
  HOLDEM_STARTING_STACK,
  HoldemTableRunner,
  type HoldemAction,
  type HoldemTableState,
} from '@capsa/shared';
import { addChips, spendChips } from '../wallet/wallet';

const ESCROW_KEY = 'flash_poker_holdem_escrow';
const HUMAN_SEAT = 0;

/** Chips left at a solo table when the tab was closed; returned to the wallet on the next visit. */
export function recoverHoldemEscrow(): number {
  try {
    const raw = window.localStorage.getItem(ESCROW_KEY);
    window.localStorage.removeItem(ESCROW_KEY);
    const value = Number(raw);
    if (raw !== null && Number.isFinite(value) && value > 0) {
      addChips(value);
      return value;
    }
  } catch {
    // Ignore storage errors.
  }
  return 0;
}

function writeEscrow(value: number | null): void {
  try {
    if (value === null) window.localStorage.removeItem(ESCROW_KEY);
    else window.localStorage.setItem(ESCROW_KEY, String(value));
  } catch {
    // Ignore storage errors.
  }
}

/**
 * Solo Texas Hold'em in the browser: the same table runner as the server, one human against bots.
 * The buy-in comes from the personal chip wallet and whatever is left goes back when leaving.
 */
export class LocalHoldem {
  private readonly runner: HoldemTableRunner;
  private readonly listeners = new Set<(state: HoldemTableState) => void>();
  private state: HoldemTableState;
  private closed = false;

  constructor(playerName: string, buyIn: number, bots = 5) {
    this.runner = new HoldemTableRunner({
      onChange: () => this.emit(),
      turnTimeMs: 30_000,
      botDelayMs: 900,
    });
    this.runner.seatPlayer(HUMAN_SEAT, { name: playerName, isBot: false, stack: buyIn });
    for (let i = 0; i < bots; i++) this.runner.addBot();
    this.state = this.view();
    this.runner.start();
  }

  getState(): HoldemTableState {
    return this.state;
  }

  subscribe(listener: (state: HoldemTableState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  act(action: HoldemAction): string | null {
    return this.runner.act(HUMAN_SEAT, action);
  }

  /** Top up from the wallet when broke. */
  rebuy(): string | null {
    if (!spendChips(HOLDEM_STARTING_STACK)) return 'Saldo chip pribadi tidak cukup untuk isi ulang.';
    const error = this.runner.rebuy(HUMAN_SEAT);
    if (error) addChips(HOLDEM_STARTING_STACK);
    return error;
  }

  /** Leave the table: chips not in the pot go back to the wallet. */
  cashOut(): number {
    if (this.closed) return 0;
    this.closed = true;
    const stack = this.runner.stackOf(HUMAN_SEAT);
    this.runner.dispose();
    this.listeners.clear();
    writeEscrow(null);
    addChips(stack);
    return stack;
  }

  private view(): HoldemTableState {
    return this.runner.view(HUMAN_SEAT, { mode: 'solo', roomCode: null, hostSeat: HUMAN_SEAT });
  }

  private emit(): void {
    if (this.closed) return;
    this.state = this.view();
    writeEscrow(this.runner.stackOf(HUMAN_SEAT));
    for (const listener of this.listeners) listener(this.state);
  }
}
