import type { EmoteEvent, EmoteId } from '@capsa/shared';

/** Transient events stay out of game snapshots, reconnects and turn timers. */
export class EmoteChannel {
  private readonly listeners = new Set<(event: EmoteEvent) => void>();

  constructor(readonly send: (emote: EmoteId, megaGame?: number) => void) {}

  subscribe(listener: (event: EmoteEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  receive(event: EmoteEvent): void {
    for (const listener of this.listeners) listener(event);
  }
}
