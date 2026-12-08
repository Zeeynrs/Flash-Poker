import { useId } from 'react';
import { THEMES, useTheme, type ThemeId } from '../theme/themes';
import { CheckIcon } from './Icons';
import styles from './ThemePicker.module.css';

export interface ThemePickerProps {
  /** Compact rows (settings menu) instead of large cards (lobby). */
  compact?: boolean;
}

const SWATCH_CLASS: Record<ThemeId, string | undefined> = {
  klasik: styles.swKlasik,
  malam: styles.swMalam,
  cerah: styles.swCerah,
};

export function ThemePicker({ compact = false }: ThemePickerProps) {
  const [theme, setTheme] = useTheme();
  const groupName = useId();

  return (
    <div
      className={`${styles.list} ${compact ? styles.compact : ''}`}
      role="radiogroup"
      aria-label="Tema tampilan"
    >
      {THEMES.map((info) => {
        const selected = info.id === theme;
        return (
          <label
            key={info.id}
            className={`${styles.option} ${selected ? styles.optionOn : ''}`}
          >
            <input
              className="visually-hidden"
              type="radio"
              name={groupName}
              checked={selected}
              aria-label={info.name}
              onChange={() => setTheme(info.id)}
            />
            <span className={`${styles.swatch} ${SWATCH_CLASS[info.id] ?? ''}`} aria-hidden="true">
              <span className={styles.miniCard}>7♥</span>
              <span className={styles.miniBtn} />
            </span>
            <span className={styles.text}>
              <span className={styles.name}>{info.name}</span>
              {!compact && <span className={styles.desc}>{info.description}</span>}
            </span>
            {selected && (
              <span className={styles.check} aria-hidden="true">
                <CheckIcon size={16} />
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
}
