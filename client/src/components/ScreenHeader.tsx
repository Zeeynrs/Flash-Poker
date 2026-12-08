import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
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
  brand?: boolean;
  onBack?: () => void;
  backDisabled?: boolean;
  backLabel?: string;
  confirmingBack?: boolean;
  children?: ReactNode;
  showWallet?: boolean;
  showDiamonds?: boolean;
  /** Makes the diamond balance a shortcut to the shop. */
  onOpenShop?: () => void;
}

/** Top bar shared by the game picker and the new game screens. */
export function ScreenHeader({
  title,
  brand = false,
  onBack,
  backDisabled = false,
  backLabel = 'Pilih game',
  confirmingBack = false,
  children,
  showWallet = true,
  showDiamonds = true,
  onOpenShop,
}: ScreenHeaderProps) {
  const [soundOn, setSoundOn] = useSoundEnabled();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsId = useId();
  const settingsButton = useRef<HTMLButtonElement>(null);
  const closeSettings = () => {
    setSettingsOpen(false);
    settingsButton.current?.focus();
  };

  useEffect(() => {
    if (!settingsOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeSettings();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [settingsOpen]);

  return (
    <header className={styles.bar}>
      <div className={styles.inner}>
        <div className={styles.left}>
          {brand && <span className={styles.mark} aria-hidden="true">♠</span>}
          {onBack && (
            <Button3D
              size="sm"
              variant={confirmingBack ? 'danger' : 'secondary'}
              onClick={onBack}
              disabled={backDisabled}
              aria-label={confirmingBack ? backLabel : `Kembali ke ${backLabel}`}
            >
              ← <span className={confirmingBack ? undefined : styles.hideOnPhone}>{confirmingBack ? 'Yakin keluar?' : backLabel}</span>
            </Button3D>
          )}
          {brand ? <span className={styles.title}>{title}</span> : <h1 className={styles.title}>{title}</h1>}
        </div>
        <div className={styles.right}>
          {showDiamonds && <DiamondPill onClick={onOpenShop} />}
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
            ref={settingsButton}
            size="sm"
            icon
            active={settingsOpen}
            onClick={() => setSettingsOpen((open) => !open)}
            aria-label="Pengaturan tampilan"
            aria-expanded={settingsOpen}
            aria-controls={settingsOpen ? settingsId : undefined}
          >
            <SettingsIcon size={18} />
          </Button3D>
        </div>
        {children && <div className={styles.extras}>{children}</div>}

        {settingsOpen && (
          <section id={settingsId} className={styles.popover} aria-label="Pengaturan">
            <div className={styles.popoverHeader}>
              <h2 className={styles.popoverTitle}>Tema</h2>
              <button type="button" className={styles.closeBtn} onClick={closeSettings} aria-label="Tutup pengaturan">
                <CloseIcon size={18} />
              </button>
            </div>
            <ThemePicker compact />
          </section>
        )}
      </div>
    </header>
  );
}
