import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import QRCode from 'qrcode';
import type { ClientGameState, SuitMode } from '@capsa/shared';
import { AvatarFrame } from '../cosmetics/Frame';
import { seatFrame } from '../cosmetics/store';
import type { ConnectionStatus } from '../transport/types';
import { ScreenHeader } from './ScreenHeader';
import { Button3D } from './Button3D';
import { CloseIcon } from './Icons';
import styles from './WaitingRoom.module.css';

const SEAT_COLORS = ['#d08a2e', '#3b6fb6', '#c2416a', '#7a5bc0'];

export interface WaitingRoomProps {
  state: ClientGameState;
  connectionStatus: ConnectionStatus;
  error: string | null;
  onAddBot: (seatIndex?: number) => void;
  onRemoveBot: (seatIndex: number) => void;
  onSetSuitMode: (suitMode: SuitMode) => void;
  onStartGame: () => void;
  onLeaveRoom: () => void;
  onClearError?: () => void;
}

interface NetworkInfoResponse {
  port?: number;
  lanUrls?: string[];
}

export interface ShareOriginLocation {
  protocol: string;
  hostname: string;
  origin: string;
}

export interface ResolvedShareOrigin {
  primaryOrigin: string;
  availableLanUrls: string[];
}

const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function getLanOriginPriority(rawUrl: string): number {
  let hostname: string;
  try {
    hostname = new URL(rawUrl).hostname;
  } catch {
    return 5;
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!ipv4Match) {
    return 4;
  }

  const octets = ipv4Match.slice(1).map(Number);
  if (octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) {
    return 4;
  }

  const [a, b] = octets as [number, number, number, number];
  if (a === 192 && b === 168) {
    return 0;
  }
  if (a === 10) {
    return 1;
  }
  if (a === 172 && b >= 16 && b <= 31) {
    // Rank container/Docker default bridges (172.17.x.x) after other RFC1918 subnets.
    return b === 17 ? 3 : 2;
  }
  return 4;
}

/**
 * Resolve the shareable origin for invite links and QR codes.
 * Only substitutes a server LAN URL when accessed over HTTP from a loopback host.
 */
export function resolveShareOrigin(
  location: ShareOriginLocation,
  lanUrls: string[],
): ResolvedShareOrigin {
  const protocol = location.protocol.trim().toLowerCase();
  const hostname = location.hostname.trim().toLowerCase();
  const isHttpLoopback = protocol === 'http:' && LOOPBACK_HOSTNAMES.has(hostname);

  if (!isHttpLoopback) {
    return {
      primaryOrigin: location.origin,
      availableLanUrls: [],
    };
  }

  const deduplicated: string[] = [];
  const seen = new Set<string>();
  for (const rawUrl of lanUrls) {
    if (typeof rawUrl !== 'string') {
      continue;
    }
    const cleaned = rawUrl.trim().replace(/\/+$/, '');
    if (!cleaned || seen.has(cleaned)) {
      continue;
    }
    seen.add(cleaned);
    deduplicated.push(cleaned);
  }

  if (deduplicated.length === 0) {
    return {
      primaryOrigin: location.origin,
      availableLanUrls: [],
    };
  }

  const prioritized = [...deduplicated].sort(
    (a, b) => getLanOriginPriority(a) - getLanOriginPriority(b),
  );

  return {
    primaryOrigin: prioritized[0]!,
    availableLanUrls: prioritized,
  };
}

async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback for non-HTTPS LAN origins.
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

export function WaitingRoom({
  state,
  connectionStatus,
  error,
  onAddBot,
  onRemoveBot,
  onSetSuitMode,
  onStartGame,
  onLeaveRoom,
  onClearError,
}: WaitingRoomProps) {
  const [shareOrigin, setShareOrigin] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.origin : '',
  );
  const [availableLanUrls, setAvailableLanUrls] = useState<string[]>([]);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<'code' | 'url' | null>(null);

  const isHost = state.viewerSeatIndex === state.hostSeat;
  const filledSeats = state.seats.filter((seat) => !seat.isEmpty).length;
  const hasEmptySeat = filledSeats < state.seats.length;
  const allSeatsReady = filledSeats === 4;
  const roomCode = state.roomCode ?? '';

  useEffect(() => {
    let cancelled = false;
    const currentLocation: ShareOriginLocation =
      typeof window !== 'undefined'
        ? {
            protocol: window.location.protocol,
            hostname: window.location.hostname,
            origin: window.location.origin,
          }
        : { protocol: 'http:', hostname: 'localhost', origin: '' };

    fetch('/api/network-info')
      .then((res) => (res.ok ? (res.json() as Promise<NetworkInfoResponse>) : null))
      .then((data) => {
        if (cancelled) return;
        const resolved = resolveShareOrigin(currentLocation, data?.lanUrls ?? []);
        setAvailableLanUrls(resolved.availableLanUrls);
        setShareOrigin(resolved.primaryOrigin);
      })
      .catch(() => {
        if (!cancelled) {
          const resolved = resolveShareOrigin(currentLocation, []);
          setAvailableLanUrls(resolved.availableLanUrls);
          setShareOrigin(resolved.primaryOrigin);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const shareUrl = useMemo(() => {
    const cleanOrigin = shareOrigin.replace(/\/+$/, '');
    if (!roomCode) {
      return cleanOrigin;
    }
    return `${cleanOrigin}/?room=${encodeURIComponent(roomCode)}`;
  }, [shareOrigin, roomCode]);

  useEffect(() => {
    let cancelled = false;
    if (!shareUrl) {
      setQrDataUrl(null);
      return;
    }

    QRCode.toDataURL(shareUrl, {
      width: 180,
      margin: 2,
      color: {
        dark: '#0c2c1d',
        light: '#ffffff',
      },
    })
      .then((dataUrl) => {
        if (!cancelled) {
          setQrDataUrl(dataUrl);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrDataUrl(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [shareUrl]);

  useEffect(() => {
    if (!copiedTarget) return;
    const timer = setTimeout(() => setCopiedTarget(null), 1800);
    return () => clearTimeout(timer);
  }, [copiedTarget]);

  const handleCopyCode = async () => {
    if (!roomCode) return;
    if (await copyText(roomCode)) {
      setCopiedTarget('code');
    }
  };

  const handleCopyUrl = async () => {
    if (!shareUrl) return;
    if (await copyText(shareUrl)) {
      setCopiedTarget('url');
    }
  };

  return (
    <>
      <ScreenHeader title="Capsa Banting" onBack={onLeaveRoom} backLabel="Keluar meja" showWallet={false} />
      <main className={styles.container}>
        <section className={styles.panel} aria-label="Ruang Tunggu Meja">
          <header className={styles.topBar}>
            <div className={styles.titleGroup}>
              <h2 className={styles.title}>Ruang tunggu</h2>
              <p className={styles.subtitle}>Kursi terisi {filledSeats}/4 pemain</p>
              <progress className={styles.seatProgress} value={filledSeats} max={4} aria-label="Kursi terisi" />
            </div>
          </header>

          <div className={styles.roomCodeBox}>
            <div className={styles.roomCodeText}>
              <span className={styles.smallLabel}>Kode meja</span>
              <span className={styles.roomCodeValue}>{roomCode || '–'}</span>
            </div>
            <Button3D size="sm" onClick={handleCopyCode} aria-label="Salin kode meja">
              {copiedTarget === 'code' ? 'Tersalin!' : 'Salin Kode'}
            </Button3D>
            <span className="visually-hidden" role="status">{copiedTarget === 'code' ? 'Kode meja tersalin' : ''}</span>
          </div>

          {connectionStatus === 'reconnecting' && (
            <div className={styles.reconnectingBanner} role="status">
              Koneksi terputus. Sedang menyambung ulang…
            </div>
          )}

          {error && (
            <div className={styles.errorBanner} role="alert">
              <span>{error}</span>
              <button
                type="button"
                className={styles.errorClose}
                onClick={() => onClearError?.()}
                aria-label="Tutup pesan kesalahan"
              >
                <CloseIcon size={16} />
              </button>
            </div>
          )}

          <div className={styles.grid}>
            <div className={styles.column}>
              <h2 className={styles.sectionTitle}>Kursi di meja</h2>
              <ol className={styles.seatList}>
                {state.seats.map((seat) => {
                  const isEmpty = Boolean(seat.isEmpty);
                  const isSelf = !isEmpty && seat.seatIndex === state.viewerSeatIndex;
                  const isSeatHost = !isEmpty && seat.seatIndex === state.hostSeat;

                  return (
                    <li
                      key={seat.seatIndex}
                      className={`${styles.seatCard} ${isEmpty ? styles.seatCardEmpty : ''} ${
                        isSelf ? styles.seatCardSelf : ''
                      }`}
                    >
                      <span
                        className={styles.seatAvatar}
                        style={{ '--avatar-bg': SEAT_COLORS[seat.seatIndex % SEAT_COLORS.length] } as CSSProperties}
                        aria-hidden="true"
                      >
                        {isEmpty ? seat.seatIndex + 1 : seat.name.trim().charAt(0).toUpperCase()}
                        {!isEmpty && <AvatarFrame frame={seatFrame(seat, state.viewerSeatIndex)} />}
                      </span>
                      <div className={styles.seatInfo}>
                        <div className={styles.seatHeader}>
                          <span className={isEmpty ? styles.seatNameEmpty : styles.seatName}>
                            {isEmpty ? 'Kursi kosong' : seat.name}
                          </span>
                          {isSeatHost && <span className={`${styles.badge} ${styles.badgeHost}`}>Host</span>}
                          {isSelf && <span className={`${styles.badge} ${styles.badgeSelf}`}>Anda</span>}
                          {!isEmpty && seat.isBot && <span className={`${styles.badge} ${styles.badgeBot}`}>Bot</span>}
                          {!isEmpty && !seat.isBot && !seat.connected && (
                            <span className={`${styles.badge} ${styles.badgeOffline}`}>Terputus</span>
                          )}
                        </div>
                        <span className={styles.seatMeta}>
                          Kursi {seat.seatIndex + 1}
                          {!isEmpty && seat.cumulativeScore !== 0 ? ` · Skor ${seat.cumulativeScore}` : ''}
                        </span>
                      </div>

                      {isHost && isEmpty && (
                        <Button3D size="sm" onClick={() => onAddBot(seat.seatIndex)}>
                          + Bot
                        </Button3D>
                      )}
                      {isHost && !isEmpty && seat.isBot && (
                        <Button3D size="sm" variant="danger" onClick={() => onRemoveBot(seat.seatIndex)}>
                          Hapus
                        </Button3D>
                      )}
                    </li>
                  );
                })}
              </ol>

              <div className={styles.controlsBlock}>
                <span className={styles.modeLabel} id="waiting-suit-mode">
                  Aturan Kembang
                </span>
                {isHost ? (
                  <div className={styles.toggleGroup} role="radiogroup" aria-labelledby="waiting-suit-mode">
                    <Button3D
                      size="sm"
                      role="radio"
                      aria-checked={state.suitMode === 'ranked'}
                      active={state.suitMode === 'ranked'}
                      onClick={() => onSetSuitMode('ranked')}
                    >
                      Pakai urutan
                    </Button3D>
                    <Button3D
                      size="sm"
                      role="radio"
                      aria-checked={state.suitMode === 'unranked'}
                      active={state.suitMode === 'unranked'}
                      onClick={() => onSetSuitMode('unranked')}
                    >
                      Angka saja
                    </Button3D>
                  </div>
                ) : (
                  <div className={styles.modeReadonly}>
                    {state.suitMode === 'ranked' ? 'Pakai Urutan Kembang (♠ > ♥ > ♣ > ♦)' : 'Tanpa Urutan Kembang'}
                  </div>
                )}

                {isHost ? (
                  <div className={styles.hostButtonRow}>
                    {hasEmptySeat && (
                      <Button3D onClick={() => onAddBot()}>+ Isi dengan Bot</Button3D>
                    )}
                    <Button3D
                      variant="primary"
                      size="lg"
                      className={styles.startBtn}
                      disabled={!allSeatsReady}
                      onClick={onStartGame}
                    >
                      {allSeatsReady ? 'Mulai Permainan' : `Menunggu Pemain (${filledSeats}/4)`}
                    </Button3D>
                  </div>
                ) : (
                  <p className={styles.waitingNote}>Menunggu host memulai permainan…</p>
                )}
              </div>
            </div>

            <aside className={styles.column}>
              <h2 className={styles.sectionTitle}>Undang Teman</h2>
              <div className={styles.shareCard}>
                {qrDataUrl && (
                  <div className={styles.qrWrapper}>
                    <img src={qrDataUrl} alt={`Kode QR untuk gabung meja ${roomCode}`} className={styles.qrImage} />
                    <p className={styles.qrHint}>Pindai dengan kamera HP di jaringan Wi-Fi yang sama untuk bergabung.</p>
                  </div>
                )}

                <div className={styles.urlBox}>
                  {availableLanUrls.length > 1 && (
                    <div className={styles.lanSwitchRow}>
                      <label htmlFor="lan-origin-select" className={styles.smallLabel}>
                        Pilih Alamat Jaringan
                      </label>
                      <select
                        id="lan-origin-select"
                        className={styles.lanSelect}
                        value={shareOrigin}
                        onChange={(e) => setShareOrigin(e.target.value)}
                      >
                        {availableLanUrls.map((url) => (
                          <option key={url} value={url}>
                            {url}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <span className={styles.smallLabel}>Tautan Gabung</span>
                  <div className={styles.urlRow}>
                    <span className={styles.urlText} title={shareUrl}>
                      {shareUrl}
                    </span>
                    <Button3D size="sm" onClick={handleCopyUrl}>
                      {copiedTarget === 'url' ? 'Tersalin!' : 'Salin'}
                    </Button3D>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </section>
      </main>
    </>
  );
}
