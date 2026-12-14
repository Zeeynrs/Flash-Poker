import { EmotePicker } from './emotes/Emotes';
import { AdminLauncher } from '../cosmetics/AdminPanel';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Gamepad2, ShoppingBag, Volume2, VolumeX, Settings, X } from 'lucide-react';
import { useSoundEnabled } from '../audio/sound';
import { DiamondPill } from '../cosmetics/Diamond';
import { canRefill, formatChips, refillChips, useChips } from '../wallet/wallet';
import { Button3D } from './Button3D';
import { ThemePicker } from './ThemePicker';
import styles from './ScreenHeader.module.css';

export function ChipIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="#ffbe2e" stroke="#ffe292" />
      <circle cx="12" cy="12" r="9" fill="none" stroke="#ae630a" strokeWidth="3" strokeDasharray="3.54 3.54" />
      <circle cx="12" cy="12" r="6.5" fill="#ed9f10" stroke="#ffe793" />
      <path d="M12 7c-1 2-4 3-4 5a2 2 0 0 0 3.5 1.5L10 16h4l-1.5-2.5A2 2 0 0 0 16 12c0-2-3-3-4-5" fill="#fff0a8" />
    </svg>
  );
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
  inShop?: boolean;
  /** Makes the diamond balance a shortcut to the shop. */
  onOpenShop?: () => void;
}

/** Top bar shared by the game picker and the new game screens. */
export function ScreenHeader({
  title,
  brand = false,
  onBack,
  backDisabled = false,
  backLabel = 'lobi',
  confirmingBack = false,
  children,
  showWallet = true,
  inShop = false,
  onOpenShop,
}: ScreenHeaderProps) {
  const [soundOn, setSoundOn] = useSoundEnabled();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsId = useId();
  const settingsButton = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLElement>(null);
  const closeSettings = () => {
    setSettingsOpen(false);
    settingsButton.current?.focus();
  };

  useEffect(() => {
    if (!settingsOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeSettings();
    };
    const dismissOutside = (event: Event) => {
      const target = event.target as Node;
      if (!popover.current?.contains(target) && !settingsButton.current?.contains(target)) setSettingsOpen(false);
    };
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('focusin', dismissOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('focusin', dismissOutside);
    };
  }, [settingsOpen]);

  return (
    <header className={styles.bar}>
      <div className={styles.inner}>
        {brand ? (
          <>
            <span className={styles.brand} aria-label={title}>
              <img src="/flash.svg" alt="" />
              <span>Flash <b>Poker</b></span>
            </span>
            <nav className={styles.nav} aria-label="Navigasi utama">
              {onBack ? (
                <button onClick={onBack} disabled={backDisabled}>
                  <ArrowLeft size={18} /> Lobi
                </button>
              ) : (
                <span aria-current="page"><Gamepad2 size={20} /> Lobi</span>
              )}
              {onOpenShop && (
                <button onClick={onOpenShop}><ShoppingBag size={18} /> Toko</button>
              )}
              {inShop && <span aria-current="page"><ShoppingBag size={18} /> Toko</span>}
            </nav>
          </>
        ) : (
          <div className={styles.left}>
            {onBack && (
              <Button3D
                size="sm"
                variant={confirmingBack ? 'danger' : 'secondary'}
                onClick={onBack}
                disabled={backDisabled}
                aria-label={confirmingBack || backLabel.startsWith('Keluar') ? backLabel : 'Kembali ke ' + backLabel}
              >
                <ArrowLeft size={17} />
                <span className={confirmingBack ? undefined : styles.hideOnPhone}>
                  {confirmingBack ? 'Yakin keluar?' : backLabel}
                </span>
              </Button3D>
            )}
            <h1 className={styles.title}>{title}</h1>
          </div>
        )}
        <div className={styles.right}>
          {showWallet && <WalletPill />}
          {!inShop && <DiamondPill onClick={onOpenShop} />}
          <EmotePicker />
          <div className={styles.tools}>
            <button
              type="button"
              onClick={() => setSoundOn(!soundOn)}
              aria-label={soundOn ? 'Matikan suara' : 'Nyalakan suara'}
              aria-pressed={soundOn}
            >
              {soundOn ? <Volume2 size={20} /> : <VolumeX size={20} />}
            </button>
            <button
              type="button"
              ref={settingsButton}
              onClick={() => setSettingsOpen((open) => !open)}
              aria-label="Pengaturan tampilan"
              aria-expanded={settingsOpen}
              aria-controls={settingsOpen ? settingsId : undefined}
            >
              <Settings size={20} />
            </button>
          </div>
        </div>
        {children && <div className={styles.extras}>{children}</div>}

        {settingsOpen && (
          <section ref={popover} id={settingsId} className={styles.popover} aria-label="Pengaturan">
            <div className={styles.popoverHeader}>
              <h2 className={styles.popoverTitle}>Tema</h2>
              <button type="button" className={styles.closeBtn} onClick={closeSettings} aria-label="Tutup pengaturan">
                <X size={18} />
              </button>
            </div>
            <ThemePicker compact />
            <button className={styles.soundMenu} onClick={() => setSoundOn(!soundOn)} aria-pressed={soundOn}>
              {soundOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
              {soundOn ? 'Matikan suara' : 'Nyalakan suara'}
            </button>
            <AdminLauncher onLaunch={closeSettings} />
          </section>
        )}
      </div>
    </header>
  );
}
