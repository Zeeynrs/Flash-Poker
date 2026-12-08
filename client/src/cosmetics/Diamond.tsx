import { useEffect, useState } from 'react';
import { playSound } from '../audio/sound';
import { formatDiamonds, onDiamondAward, useCosmetics, type DiamondAward } from './store';
import styles from './Diamond.module.css';

export function DiamondIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={styles.icon}>
      <path d="M6 3h12l4 6-10 12L2 9z" fill="#5ee7ff" />
      <path d="M2 9h20L12 21z" fill="#22b4e6" />
      <path d="M6 3l3 6 3-6 3 6 3-6" fill="none" stroke="#e9fdff" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M9 9l3 12 3-12" fill="none" stroke="#0e7fb0" strokeWidth="1" strokeLinejoin="round" />
      <path d="M6 3h12l4 6-10 12L2 9z" fill="none" stroke="#0b5f86" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

/** Diamond balance pill for headers. */
export function DiamondPill({ onClick }: { onClick?: () => void }) {
  const { diamonds } = useCosmetics();
  const content = (
    <>
      <DiamondIcon />
      {formatDiamonds(diamonds)}
    </>
  );
  return onClick ? (
    <button type="button" className={styles.pill} onClick={onClick} aria-label={`Diamond ${diamonds}, buka toko`}>
      {content}
    </button>
  ) : (
    <span className={styles.pill} aria-label={`Diamond ${diamonds}`}>
      {content}
    </span>
  );
}

interface Toast extends DiamondAward {
  id: number;
}

/** Floating "+5 diamond" notices, shown on any screen whenever diamonds are earned. */
export function DiamondToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  useEffect(() => {
    let counter = 0;
    return onDiamondAward((award) => {
      const id = ++counter;
      setToasts((list) => [...list, { ...award, id }]);
      window.setTimeout(() => playSound('select'), 120);
      window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 2600);
    });
  }, []);

  if (toasts.length === 0) return null;
  return (
    <div className={styles.toasts} role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={styles.toast}>
          <DiamondIcon size={22} />
          <strong>+{t.amount}</strong>
          <span>{t.reason}</span>
        </div>
      ))}
    </div>
  );
}
