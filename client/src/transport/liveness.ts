/** Exact frame the server answers with `{"type":"pong"}`. */
export const PING_FRAME = '{"type":"ping"}';
export const PING_INTERVAL_MS = 20_000;
export const PONG_TIMEOUT_MS = 8_000;

/**
 * App-level heartbeat for one socket. Phones that sleep, lock, or hop from Wi-Fi to mobile data
 * often leave a socket that still looks OPEN but is dead; without a probe the game just freezes
 * until the server gives the seat away. Any incoming message counts as proof of life.
 */
export class SocketWatch {
  private interval: ReturnType<typeof setInterval> | null;
  private deadline: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly ws: WebSocket,
    private readonly onDead: () => void,
  ) {
    this.interval = setInterval(() => this.probe(), PING_INTERVAL_MS);
  }

  /** Something arrived from the server: the connection is alive. */
  heard(): void {
    if (this.deadline) clearTimeout(this.deadline);
    this.deadline = null;
  }

  /** Ask the server for a pong; declare the socket dead if nothing arrives in time. */
  probe(): void {
    if (this.ws.readyState !== WebSocket.OPEN || this.deadline) return;
    try {
      this.ws.send(PING_FRAME);
    } catch {
      // A failed send is handled by the deadline below.
    }
    this.deadline = setTimeout(() => {
      this.deadline = null;
      this.onDead();
    }, PONG_TIMEOUT_MS);
  }

  stop(): void {
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
    this.heard();
  }
}

export function isPageHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

/**
 * Call `cb` when the page comes back (tab shown, phone unlocked, network restored), which is
 * exactly when a mobile socket is most likely to have died in the background.
 */
export function onWake(cb: () => void): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};
  const onVisible = () => {
    if (document.visibilityState === 'visible') cb();
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', cb);
  window.addEventListener('pageshow', cb);
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', cb);
    window.removeEventListener('pageshow', cb);
  };
}
