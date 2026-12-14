import { EMOTE_COOLDOWN_MS, type EmoteEvent, type EmoteRequest } from '@capsa/shared';

type Seat = { clientId: string | null };

// A reconnect changes the socket but keeps the seat. Discard the limit with the seat.
const nextAllowed = new WeakMap<Seat, number>();

export function relayEmote<T extends string>(
  clientId: string,
  seats: readonly Seat[] | ReadonlyMap<number, Seat>,
  seatIndex: number,
  request: EmoteRequest<T>,
  send: (id: string, event: EmoteEvent<T>) => void,
): void {
  const sender = 'get' in seats ? seats.get(seatIndex) : seats[seatIndex];
  const now = Date.now();
  if (sender?.clientId !== clientId || now < (nextAllowed.get(sender) ?? 0)) return;
  nextAllowed.set(sender, now + EMOTE_COOLDOWN_MS);
  const event = { type: request.type, emote: request.emote, seatIndex };
  for (const seat of seats.values()) {
    if (seat.clientId) send(seat.clientId, event);
  }
}
