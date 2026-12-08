import { afterEach, describe, expect, it } from 'vitest';
import { createAdminAuth } from '../src/admin';
import { createAppServer, type AppServer } from '../src/index';

describe('admin password gate', () => {
  it('stays locked without a long enough password', () => {
    for (const pw of [undefined, '', 'pendek']) {
      const auth = createAdminAuth(pw);
      expect(auth.enabled).toBe(false);
      expect(auth.login('pendek', 'a')).toMatchObject({ ok: false, status: 503 });
      expect(auth.verify('apa saja')).toBe(false);
    }
  });

  it('accepts only the right password and issues a token that verifies', () => {
    const auth = createAdminAuth('rahasia-banget');
    expect(auth.login('salah-total', 'a')).toMatchObject({ ok: false, status: 401 });
    expect(auth.login(123, 'a')).toMatchObject({ ok: false, status: 401 });
    const ok = auth.login('rahasia-banget', 'a');
    expect(ok.ok).toBe(true);
    const token = ok.ok ? ok.token : '';
    expect(token).not.toContain('rahasia');
    expect(auth.verify(token)).toBe(true);
    expect(auth.verify(token + 'x')).toBe(false);
    // A new password invalidates old tokens.
    expect(createAdminAuth('kata-sandi-baru').verify(token)).toBe(false);
  });

  it('limits guessing per client and overall, then lets the window expire', () => {
    let t = 0;
    const auth = createAdminAuth('rahasia-banget', { maxAttemptsPerClient: 3, maxAttemptsTotal: 5, windowMs: 1000, now: () => t });
    for (let i = 0; i < 3; i++) expect(auth.login('x', 'a')).toMatchObject({ status: 401 });
    // Even the right password is refused while locked out.
    expect(auth.login('rahasia-banget', 'a')).toMatchObject({ ok: false, status: 429 });
    expect(auth.login('x', 'b')).toMatchObject({ status: 401 });
    expect(auth.login('x', 'c')).toMatchObject({ status: 401 });
    // Total cap reached: a fresh client is refused too.
    expect(auth.login('rahasia-banget', 'd')).toMatchObject({ ok: false, status: 429 });
    t = 1001;
    expect(auth.login('rahasia-banget', 'a').ok).toBe(true);
  });
});

describe('admin HTTP endpoints', () => {
  let app: AppServer | null = null;
  afterEach(async () => {
    await app?.close();
    app = null;
  });

  it('logs in over HTTP and verifies the token', async () => {
    app = createAppServer({ port: 0, host: '127.0.0.1', adminPassword: 'rahasia-banget' });
    const { port } = await app.start();
    const base = `http://127.0.0.1:${port}/api/admin`;
    const post = (path: string, body: unknown) =>
      fetch(`${base}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

    expect(await (await fetch(`${base}/status`)).json()).toEqual({ enabled: true });
    expect((await post('login', { password: 'salah' })).status).toBe(401);
    const res = await post('login', { password: 'rahasia-banget' });
    expect(res.status).toBe(200);
    const { token } = (await res.json()) as { token: string };
    expect(await (await post('verify', { token })).json()).toEqual({ ok: true });
    expect(await (await post('verify', { token: 'palsu' })).json()).toEqual({ ok: false });
    expect((await fetch(`${base}/login`, { method: 'POST', body: 'bukan json' })).status).toBe(400);
  });

  it('reports the panel as disabled when no password is configured', async () => {
    app = createAppServer({ port: 0, host: '127.0.0.1' });
    const { port } = await app.start();
    expect(await (await fetch(`http://127.0.0.1:${port}/api/admin/status`)).json()).toEqual({ enabled: false });
    const res = await fetch(`http://127.0.0.1:${port}/api/admin/login`, {
      method: 'POST',
      body: JSON.stringify({ password: 'apa-saja-boleh' }),
    });
    expect(res.status).toBe(503);
  });
});
