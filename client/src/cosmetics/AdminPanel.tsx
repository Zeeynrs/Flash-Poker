import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { DiamondIcon } from './Diamond';
import {
  adminAddDiamonds,
  adminResetItems,
  adminSetDiamonds,
  formatDiamonds,
  useCosmetics,
} from './store';
import styles from './AdminPanel.module.css';

const TOKEN_KEY = 'flash_poker_admin_token';

function readToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function writeToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage unavailable: the login lasts for this visit only.
  }
}

async function postJson(path: string, body: unknown): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, data };
}

type GateState = 'hidden' | 'checking' | 'login' | 'open';

/**
 * The diamond test panel. In development it is always available. On the hosted site it stays
 * hidden until someone opens the page with `?admin` and enters the password the server holds
 * (`ADMIN_PASSWORD`); the token the server returns keeps this device logged in. `?admin=off` logs out.
 */
export function AdminGate({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<GateState>(() => {
    if (import.meta.env.DEV) return 'open';
    const param = new URLSearchParams(window.location.search).get('admin');
    if (param === 'off' || param === '0') {
      writeToken(null);
      return 'hidden';
    }
    if (readToken()) return 'checking';
    return param !== null ? 'login' : 'hidden';
  });

  useEffect(() => {
    if (state !== 'checking') return;
    let cancelled = false;
    postJson('/api/admin/verify', { token: readToken() })
      .then(({ data }) => {
        if (cancelled) return;
        if (data.ok === true) setState('open');
        else {
          writeToken(null);
          setState(new URLSearchParams(window.location.search).has('admin') ? 'login' : 'hidden');
        }
      })
      .catch(() => {
        if (!cancelled) setState('hidden');
      });
    return () => {
      cancelled = true;
    };
  }, [state]);

  const launch = state === 'open' ? () => setOpen(true) : null;
  return (
    <AdminContext.Provider value={launch}>
      {children}
      {state === 'open' && (
        <AdminPanel
          open={open}
          setOpen={setOpen}
          onLogout={import.meta.env.DEV ? undefined : () => {
            writeToken(null);
            setState('hidden');
          }}
        />
      )}
      {state === 'login' && (
        <AdminLogin onDone={(ok) => {
          setOpen(ok);
          setState(ok ? 'open' : 'hidden');
        }} />
      )}
    </AdminContext.Provider>
  );
}

const AdminContext = createContext<(() => void) | null>(null);

export function AdminLauncher({ onLaunch }: { onLaunch: () => void }) {
  const launch = useContext(AdminContext);
  if (!launch) return null;
  return (
    <button type="button" className={styles.toggle} onClick={() => { onLaunch(); launch(); }}>
      Panel admin
    </button>
  );
}

function AdminLogin({ onDone }: { onDone: (ok: boolean) => void }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { status, data } = await postJson('/api/admin/login', { password });
      if (status === 200 && typeof data.token === 'string') {
        writeToken(data.token);
        onDone(true);
        return;
      }
      setError(typeof data.error === 'string' ? data.error : 'Gagal masuk.');
    } catch {
      setError('Tidak bisa menghubungi server.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={styles.panel} onSubmit={submit} aria-label="Masuk panel admin">
      <header className={styles.head}>
        <strong>Masuk Admin</strong>
        <span className={styles.badge}>tes</span>
        <button type="button" className={styles.close} onClick={() => onDone(false)} aria-label="Tutup">
          ×
        </button>
      </header>
      <input
        className={styles.input}
        type="password"
        autoComplete="current-password"
        placeholder="Kata sandi admin"
        aria-label="Kata sandi admin"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoFocus
      />
      <button type="submit" className={`${styles.btn} ${styles.primary}`} disabled={!password || busy}>
        {busy ? 'Memeriksa…' : 'Masuk'}
      </button>
      <p className={styles.note} role="status">
        {error ?? 'Kata sandi diatur di server (ADMIN_PASSWORD).'}
      </p>
    </form>
  );
}

const QUICK_AMOUNTS = [5, 50, 100, 500];

function AdminPanel({ onLogout, open, setOpen }: {
  onLogout?: (() => void) | undefined;
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const { diamonds } = useCosmetics();
  const [amount, setAmount] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 2200);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Ctrl+Shift+A toggles the panel.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        setOpen((o) => !o);
      }
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const parsed = Number.parseInt(amount, 10);
  const valid = Number.isFinite(parsed) && parsed >= 0;

  const add = (value: number) => {
    adminAddDiamonds(value);
    setNotice(`+${formatDiamonds(value)} diamond ditambahkan`);
  };

  const submitAdd = (event: FormEvent) => {
    event.preventDefault();
    if (valid && parsed > 0) {
      add(parsed);
      setAmount('');
    }
  };

  if (!open) return null;

  return (
    <section className={styles.panel} aria-label="Panel admin untuk tes">
      <header className={styles.head}>
        <strong>Panel Admin</strong>
        <span className={styles.badge}>tes</span>
        <button type="button" className={styles.close} onClick={() => setOpen(false)} aria-label="Tutup panel admin">
          ×
        </button>
      </header>

      <div className={styles.balance}>
        <DiamondIcon size={22} />
        <span>{formatDiamonds(diamonds)}</span>
      </div>

      <div className={styles.quick} role="group" aria-label="Tambah diamond cepat">
        {QUICK_AMOUNTS.map((value) => (
          <button key={value} type="button" className={styles.btn} onClick={() => add(value)}>
            +{value}
          </button>
        ))}
      </div>

      <form className={styles.row} onSubmit={submitAdd}>
        <input
          className={styles.input}
          type="number"
          min={0}
          inputMode="numeric"
          placeholder="Jumlah"
          aria-label="Jumlah diamond"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <button type="submit" className={`${styles.btn} ${styles.primary}`} disabled={!valid || parsed === 0}>
          Tambah
        </button>
        <button
          type="button"
          className={styles.btn}
          disabled={!valid}
          onClick={() => {
            adminSetDiamonds(parsed);
            setNotice(`Saldo diatur ke ${formatDiamonds(parsed)}`);
            setAmount('');
          }}
        >
          Atur
        </button>
      </form>

      <div className={styles.row}>
        <button
          type="button"
          className={`${styles.btn} ${styles.danger}`}
          onClick={() => {
            adminSetDiamonds(0);
            setNotice('Saldo diamond dikosongkan');
          }}
        >
          Nol-kan diamond
        </button>
        <button
          type="button"
          className={`${styles.btn} ${styles.danger}`}
          onClick={() => {
            if (window.confirm('Hapus semua item yang sudah dibeli? Diamond tidak berubah.')) {
              adminResetItems();
              setNotice('Semua item dikembalikan ke bawaan');
            }
          }}
        >
          Reset item toko
        </button>
      </div>

      {onLogout && (
        <button type="button" className={styles.btn} onClick={onLogout}>
          Keluar dari admin
        </button>
      )}

      <p className={styles.note} role="status">
        {notice ?? 'Hanya mengubah data di perangkat ini. Ctrl+Shift+A untuk buka/tutup.'}
      </p>
    </section>
  );
}
