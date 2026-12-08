import { useEffect, useState, type ReactNode } from 'react';
import { useSoundEnabled } from '../audio/sound';
import { DiamondPill } from '../cosmetics/Diamond';
import { canRefill, formatChips, refillChips, useChips } from '../wallet/wallet';
import { Button3D } from './Button3D';
import { CloseIcon, SettingsIcon, SoundOffIcon, SoundOnIcon } from './Icons';
import { ThemePicker } from './ThemePicker';
import styles from './ScreenHeader.module.css';

export function ChipIcon({ size = 16 }: { size?: number }) {
  return <span className={styles.chipIcon} style={{ width: size, height: size }} aria-hidden="true" />;
}

/** Chip balance pill; offers a free refill when the wallet is (almost) empty. */
export function WalletPill() {
  const chips = useChips();
  const refillable = canRefill();
  return (
    <span className={styles.walletWrap}>
      <span className={styles.wallet} aria-label={`Saldo chip ${formatChips(chips)}`}>
        <ChipIcon />
        {formatChips(chips)}
      </span>
      {refillable && (
        <Button3D size="sm" variant="primary" onClick={refillChips}>
          +1.000 gratis
        </Button3D>
      )}
    </span>
  );
}

export interface ScreenHeaderProps {
  title: string;
  onBack?: () => void;
  backLabel?: string;
  children?: ReactNode;
  showWallet?: boolean;
  /** Makes the diamond balance a shortcut to the shop. */
  onOpenShop?: () => void;
}

/** Top bar shared by the game picker and the new game screens. */
export function ScreenHeader({
  title,
  onBack,
  backLabel = 'Pilih game',
  children,
  showWallet = true,
  onOpenShop,
}: ScreenHeaderProps) {
  const [soundOn, setSoundOn] = useSoundEnabled();
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    if (!settingsOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSettingsOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [settingsOpen]);

  return (
    <header className={styles.bar}>
      <div className={styles.left}>
        {onBack && (
          <Button3D size="sm" onClick={onBack} aria-label={`Kembali ke ${backLabel}`}>
            ← <span className={styles.hideOnPhone}>{backLabel}</span>
          </Button3D>
        )}
        <h1 className={styles.title}>{title}</h1>
        <div className={styles.extras}>{children}</div>
      </div>
      <div className={styles.right}>
        <span className={styles.hideOnPhone}>
          <DiamondPill onClick={onOpenShop} />
        </span>
        {showWallet && <WalletPill />}
        <Button3D
          size="sm"
          icon
          onClick={() => setSoundOn(!soundOn)}
          aria-label={soundOn ? 'Matikan suara' : 'Nyalakan suara'}
          aria-pressed={soundOn}
        >
          {soundOn ? <SoundOnIcon size={18} /> : <SoundOffIcon size={18} />}
        </Button3D>
        <Button3D
          size="sm"
          icon
          active={settingsOpen}
          onClick={() => setSettingsOpen((open) => !open)}
          aria-label="Pengaturan tampilan"
          aria-expanded={settingsOpen}
        >
          <SettingsIcon size={18} />
        </Button3D>
      </div>

      {settingsOpen && (
        <section className={styles.popover} aria-label="Pengaturan">
          <div className={styles.popoverHeader}>
            <h2 className={styles.popoverTitle}>Tema</h2>
            <button type="button" className={styles.closeBtn} onClick={() => setSettingsOpen(false)} aria-label="Tutup pengaturan">
              <CloseIcon size={18} />
            </button>
          </div>
          <ThemePicker compact />
        </section>
      )}
    </header>
  );
}
