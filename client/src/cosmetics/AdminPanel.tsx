import { useEffect, useState, type FormEvent } from 'react';
import { DiamondIcon } from './Diamond';
import {
  adminAddDiamonds,
  adminResetItems,
  adminSetDiamonds,
  formatDiamonds,
  useCosmetics,
} from './store';
import styles from './AdminPanel.module.css';

const ADMIN_KEY = 'flash_poker_admin';

/**
 * The test panel shows in development, or after opening the site once with `?admin` in the URL
 * (remembered on this device; `?admin=off` hides it again).
 */
export function isAdminEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const param = new URLSearchParams(window.location.search).get('admin');
    if (param === 'off' || param === '0') window.localStorage.removeItem(ADMIN_KEY);
    else if (param !== null) window.localStorage.setItem(ADMIN_KEY, '1');
    return import.meta.env.DEV || window.localStorage.getItem(ADMIN_KEY) === '1';
  } catch {
    return import.meta.env.DEV;
  }
}

const QUICK_AMOUNTS = [5, 50, 100, 500];

export function AdminPanel() {
  const { diamonds } = useCosmetics();
  const [open, setOpen] = useState(false);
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

  if (!open) {
    return (
      <button type="button" className={styles.toggle} onClick={() => setOpen(true)} title="Panel admin (Ctrl+Shift+A)">
        Admin
      </button>
    );
  }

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

      <p className={styles.note} role="status">
        {notice ?? 'Hanya mengubah data di perangkat ini. Ctrl+Shift+A untuk buka/tutup.'}
      </p>
    </section>
  );
}
