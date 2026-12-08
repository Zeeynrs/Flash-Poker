import { useEffect, useState, type FormEvent } from 'react';
import type { SuitMode } from '@capsa/shared';
import type { ConnectionStatus } from '../transport/types';
import { Button3D } from './Button3D';
import { CloseIcon } from './Icons';
import { ScreenHeader } from './ScreenHeader';
import styles from './LobbyScreen.module.css';

const NICKNAME_STORAGE_KEY = 'capsa_banting_nickname';

export interface LobbyScreenProps {
  connectionStatus: ConnectionStatus;
  error: string | null;
  onStartSolo: (playerName: string, suitMode: SuitMode) => void;
  onCreateRoom: (playerName: string, suitMode: SuitMode) => void;
  onJoinRoom: (roomCode: string, playerName: string) => void;
  onCancelReconnect?: () => void;
  onClearError?: () => void;
  /** Back to the game picker. */
  onBack?: () => void;
}

function loadSavedNickname(): string {
  if (typeof window === 'undefined') {
    return '';
  }
  try {
    return window.localStorage.getItem(NICKNAME_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveNickname(name: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(NICKNAME_STORAGE_KEY, name);
  } catch {
    // Ignore storage quota/security errors.
  }
}

function loadRoomCodeFromQuery(): string {
  if (typeof window === 'undefined') {
    return '';
  }
  const code = new URLSearchParams(window.location.search).get('room');
  return code ? code.trim().toUpperCase() : '';
}

export function LobbyScreen({
  connectionStatus,
  error,
  onStartSolo,
  onCreateRoom,
  onJoinRoom,
  onCancelReconnect,
  onClearError,
  onBack,
}: LobbyScreenProps) {
  const [nickname, setNickname] = useState<string>(loadSavedNickname);
  const [suitMode, setSuitMode] = useState<SuitMode>('ranked');
  const [roomCode, setRoomCode] = useState<string>(loadRoomCodeFromQuery);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    saveNickname(nickname);
  }, [nickname]);

  const isConnecting = connectionStatus === 'connecting';
  const isReconnecting = connectionStatus === 'reconnecting';
  const isBusy = isConnecting || isReconnecting;
  const displayedError = localError ?? error;

  const validateNickname = (): string | null => {
    const trimmed = nickname.trim();
    if (!trimmed) {
      setLocalError('Masukkan nama pemain terlebih dahulu.');
      return null;
    }
    setLocalError(null);
    return trimmed;
  };

  const handleDismissError = () => {
    setLocalError(null);
    onClearError?.();
  };

  const handleSoloClick = () => {
    const name = validateNickname();
    if (!name) return;
    onClearError?.();
    onStartSolo(name, suitMode);
  };

  const handleCreateClick = () => {
    const name = validateNickname();
    if (!name) return;
    onClearError?.();
    onCreateRoom(name, suitMode);
  };

  const handleJoinSubmit = (event: FormEvent) => {
    event.preventDefault();
    const name = validateNickname();
    if (!name) return;

    const normalizedCode = roomCode.trim().toUpperCase();
    if (!normalizedCode) {
      setLocalError('Masukkan kode meja untuk bergabung.');
      return;
    }

    setLocalError(null);
    onClearError?.();
    onJoinRoom(normalizedCode, name);
  };

  return (
    <div className={styles.screenWrap}>
      <ScreenHeader title="Flash Poker" brand onBack={onBack} backDisabled={isConnecting} />
      <main className={styles.container}>
        <section className={styles.panel} aria-label="Lobi Capsa Banting">
          <header className={styles.header}>
            <div className={styles.suitRow} aria-hidden="true">
              <span className={styles.suitDark}>♠</span>
              <span className={styles.suitRed}>♥</span>
              <span className={styles.suitDark}>♣</span>
              <span className={styles.suitRed}>♦</span>
            </div>
            <h1 className={styles.title}>Capsa Banting</h1>
            <p className={styles.subtitle}>Pilih aturan kembang, lalu main lawan bot atau undang teman.</p>
          </header>

          {isReconnecting && (
            <div className={styles.reconnectBanner} role="status">
              <span>Menyambung ulang ke meja sebelumnya…</span>
              <Button3D
                size="sm"
                onClick={() => {
                  setLocalError(null);
                  onCancelReconnect?.();
                }}
              >
                Batalkan
              </Button3D>
            </div>
          )}

          {displayedError && (
            <div className={styles.errorBanner} role="alert">
              <span>{displayedError}</span>
              <button
                type="button"
                className={styles.errorClose}
                onClick={handleDismissError}
                aria-label="Tutup pesan kesalahan"
              >
                <CloseIcon size={16} />
              </button>
            </div>
          )}

          <div className={styles.formGrid}>
            <div className={styles.setup}>
              <div className={styles.section}>
                <label htmlFor="player-nickname" className={styles.label}>
                  Nama Pemain
                </label>
                <input
                  id="player-nickname"
                  type="text"
                  className={styles.input}
                  placeholder="Contoh: Budi"
                  maxLength={20}
                  autoComplete="nickname"
                  value={nickname}
                  onChange={(e) => {
                    setNickname(e.target.value);
                    if (localError) setLocalError(null);
                  }}
                  disabled={isConnecting}
                />
              </div>

              <div className={styles.section}>
                <span className={styles.label} id="suit-mode-label">
                  Aturan Kembang
                </span>
                <div className={styles.toggleGroup} role="radiogroup" aria-labelledby="suit-mode-label">
                  <Button3D
                    size="sm"
                    role="radio"
                    aria-checked={suitMode === 'ranked'}
                    active={suitMode === 'ranked'}
                    onClick={() => setSuitMode('ranked')}
                    disabled={isConnecting}
                  >
                    Pakai urutan
                  </Button3D>
                  <Button3D
                    size="sm"
                    role="radio"
                    aria-checked={suitMode === 'unranked'}
                    active={suitMode === 'unranked'}
                    onClick={() => setSuitMode('unranked')}
                    disabled={isConnecting}
                  >
                    Angka saja
                  </Button3D>
                </div>
                <p className={styles.modeHint}>
                  {suitMode === 'ranked'
                    ? 'Kembang (♠ > ♥ > ♣ > ♦) menjadi penentu saat angka kartu sama kuat.'
                    : 'Kartu dengan angka sama dianggap setara tanpa membedakan kembang.'}
                </p>
              </div>
            </div>
            <div className={styles.play}>
              <div className={styles.actions}>
                <Button3D variant="primary" size="lg" block onClick={handleSoloClick}>
                  Main Solo (vs Bot)
                </Button3D>
                <Button3D size="md" block onClick={handleCreateClick} disabled={isBusy}>
                  Buat Meja
                </Button3D>
              </div>

              <div className={styles.divider}>atau gabung ke meja teman</div>

              <form onSubmit={handleJoinSubmit} className={styles.joinRow}>
                <input
                  type="text"
                  className={styles.codeInput}
                  placeholder="KODE MEJA"
                  aria-label="Kode meja"
                  maxLength={8}
                  autoCapitalize="characters"
                  value={roomCode}
                  onChange={(e) => {
                    setRoomCode(e.target.value.toUpperCase());
                    if (localError) setLocalError(null);
                  }}
                  disabled={isBusy}
                />
                <Button3D type="submit" disabled={isBusy}>
                  Gabung
                </Button3D>
              </form>
            </div>
          </div>

          {isConnecting && (
            <p className={styles.statusNote} role="status">
              Menghubungkan ke server…
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
