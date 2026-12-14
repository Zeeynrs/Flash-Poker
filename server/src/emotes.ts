import { EMOTE_COOLDOWN_MS, type EmoteEvent, type EmoteRequest, type MegaEmoteState } from '@capsa/shared';

type Seat = { clientId: string | null; playerToken?: string | null };

// Hold'em and Gaple allocate a fresh seat object per player. Capsa and Blackjack
// reuse seats, so also check the player token when a new player takes a seat.
const limits = new WeakMap<Seat, { token?: string | null; nextAllowed: number; megaGame?: number }>();

function playerLimits(seat: Seat) {
  let current = limits.get(seat);
  if (!current || current.token !== seat.playerToken) {
    current = { token: seat.playerToken, nextAllowed: 0 };
    limits.set(seat, current);
  }
  return current;
}

export function megaEmoteState(seat: Seat, game: number): MegaEmoteState {
  return { game, used: playerLimits(seat).megaGame === game };
}

export function relayEmote<T extends string>(
  clientId: string,
  seats: readonly Seat[] | ReadonlyMap<number, Seat>,
  seatIndex: number,
  game: number,
  request: EmoteRequest<T>,
  send: (id: string, event: EmoteEvent<T>) => void,
): void {
  const sender = 'get' in seats ? seats.get(seatIndex) : seats[seatIndex];
  if (sender?.clientId !== clientId) return;
  const limit = playerLimits(sender);
  const event: EmoteEvent<T> = { type: request.type, emote: request.emote, seatIndex };
  if (request.megaGame !== undefined) {
    if (game < 1 || request.megaGame !== game || limit.megaGame === game) return;
    limit.megaGame = game;
    event.megaGame = game;
  } else {
    const now = Date.now();
    if (now < limit.nextAllowed) return;
    limit.nextAllowed = now + EMOTE_COOLDOWN_MS;
  }
  for (const seat of seats.values()) {
    if (seat.clientId) send(seat.clientId, event);
  }
}
