import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Password gate for the diamond test panel. The password lives only in the server environment
 * (`ADMIN_PASSWORD`); a correct login returns a token derived from it, which the browser keeps and
 * shows again on later visits. Changing the password invalidates every token.
 */

export type AdminLoginResult =
  | { ok: true; token: string }
  | { ok: false; status: 401 | 429 | 503; error: string; retryAfterSec?: number };

export interface AdminAuth {
  readonly enabled: boolean;
  login(password: unknown, clientKey: string): AdminLoginResult;
  verify(token: unknown): boolean;
}

export interface AdminAuthOptions {
  /** Failed attempts allowed per client within `windowMs`. */
  maxAttemptsPerClient?: number;
  /** Failed attempts allowed from everyone together within `windowMs` (stops spread-out guessing). */
  maxAttemptsTotal?: number;
  windowMs?: number;
  now?: () => number;
}

const MIN_PASSWORD_LENGTH = 8;

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(digest(a), digest(b));
}

interface Window {
  count: number;
  resetAt: number;
}

export function createAdminAuth(password: string | undefined, options: AdminAuthOptions = {}): AdminAuth {
  const secret = password?.trim() ?? '';
  const enabled = secret.length >= MIN_PASSWORD_LENGTH;
  const maxPerClient = options.maxAttemptsPerClient ?? 8;
  const maxTotal = options.maxAttemptsTotal ?? 40;
  const windowMs = options.windowMs ?? 15 * 60_000;
  const now = options.now ?? Date.now;
  const token = enabled ? createHmac('sha256', secret).update('flash-poker-admin-v1').digest('hex') : '';

  const perClient = new Map<string, Window>();
  let total: Window = { count: 0, resetAt: 0 };

  const current = (w: Window | undefined): Window => (w && w.resetAt > now() ? w : { count: 0, resetAt: now() + windowMs });

  return {
    enabled,
    login(input, clientKey) {
      if (!enabled) return { ok: false, status: 503, error: 'Panel admin belum diaktifkan di server.' };
      const mine = current(perClient.get(clientKey));
      total = current(total);
      if (mine.count >= maxPerClient || total.count >= maxTotal) {
        const resetAt = mine.count >= maxPerClient ? mine.resetAt : total.resetAt;
        return {
          ok: false,
          status: 429,
          error: 'Terlalu banyak percobaan. Coba lagi nanti.',
          retryAfterSec: Math.ceil((resetAt - now()) / 1000),
        };
      }
      if (typeof input === 'string' && safeEqual(input, secret)) {
        perClient.delete(clientKey);
        return { ok: true, token };
      }
      mine.count++;
      total.count++;
      perClient.set(clientKey, mine);
      // Keep the map from growing without bound.
      if (perClient.size > 5_000) {
        for (const [key, w] of perClient) if (w.resetAt <= now()) perClient.delete(key);
      }
      return { ok: false, status: 401, error: 'Kata sandi salah.' };
    },
    verify(input) {
      return enabled && typeof input === 'string' && safeEqual(input, token);
    },
  };
}
