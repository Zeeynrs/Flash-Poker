import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import type { ClientGameState, SuitMode } from '@capsa/shared';
import type { ConnectionStatus } from '../transport/types';
import styles from './WaitingRoom.module.css';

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
    <main className={styles.container}>
      <section className={styles.panel} aria-label="Ruang Tunggu Meja">
        <header className={styles.topBar}>
          <div className={styles.titleGroup}>
            <h1 className={styles.title}>Ruang Tunggu</h1>
            <p className={styles.subtitle}>
              Kursi terisi: {filledSeats}/4 pemain
            </p>
          </div>
          <button type="button" className={styles.leaveBtn} onClick={onLeaveRoom}>
            Keluar Meja
          </button>
        </header>

        {connectionStatus === 'reconnecting' && (
          <div className={styles.reconnectingBanner} role="status">
            Koneksi terputus. Sedang menyambung ulang...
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
              ✕
            </button>
          </div>
        )}

        <div className={styles.grid}>
          <div>
            <h2 className={styles.sectionTitle}>Daftar Kursi</h2>
            <div className={styles.seatList}>
              {state.seats.map((seat) => {
                const isEmpty = Boolean(seat.isEmpty);
                const isSelf = !isEmpty && seat.seatIndex === state.viewerSeatIndex;
                const isSeatHost = !isEmpty && seat.seatIndex === state.hostSeat;

                return (
                  <div
                    key={seat.seatIndex}
                    className={`${styles.seatCard} ${isEmpty ? styles.seatCardEmpty : ''}`}
                  >
                    <div className={styles.seatInfo}>
                      <div className={styles.seatHeader}>
                        <span className={isEmpty ? styles.seatNameEmpty : styles.seatName}>
                          {isEmpty ? 'Kursi Kosong' : seat.name}
                        </span>
                        {isSeatHost && (
                          <span className={`${styles.badge} ${styles.badgeHost}`}>Host</span>
                        )}
                        {isSelf && (
                          <span className={`${styles.badge} ${styles.badgeSelf}`}>Anda</span>
                        )}
                        {!isEmpty && seat.isBot && (
                          <span className={`${styles.badge} ${styles.badgeBot}`}>Bot</span>
                        )}
                        {!isEmpty && !seat.isBot && !seat.connected && (
                          <span className={`${styles.badge} ${styles.badgeOffline}`}>Terputus</span>
                        )}
                      </div>
                      <span className={styles.seatMeta}>Kursi {seat.seatIndex + 1}</span>
                    </div>

                    {isHost && isEmpty && (
                      <button
                        type="button"
                        className={styles.seatActionBtn}
                        onClick={() => onAddBot(seat.seatIndex)}
                      >
                        + Bot
                      </button>
                    )}

                    {isHost && !isEmpty && seat.isBot && (
                      <button
                        type="button"
                        className={`${styles.seatActionBtn} ${styles.seatActionDanger}`}
                        onClick={() => onRemoveBot(seat.seatIndex)}
                      >
                        Hapus Bot
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className={styles.controlsBlock}>
              <div className={styles.modeRow}>
                <span className={styles.modeLabel}>Mode Kembang</span>
                {isHost ? (
                  <div className={styles.toggleGroup} role="radiogroup" aria-label="Mode Kembang">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={state.suitMode === 'ranked'}
                      className={`${styles.toggleBtn} ${
                        state.suitMode === 'ranked' ? styles.toggleBtnActive : ''
                      }`}
                      onClick={() => onSetSuitMode('ranked')}
                    >
                      Pakai Urutan Kembang
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={state.suitMode === 'unranked'}
                      className={`${styles.toggleBtn} ${
                        state.suitMode === 'unranked' ? styles.toggleBtnActive : ''
                      }`}
                      onClick={() => onSetSuitMode('unranked')}
                    >
                      Tanpa Urutan Kembang
                    </button>
                  </div>
                ) : (
                  <div className={styles.modeReadonly}>
                    {state.suitMode === 'ranked'
                      ? 'Pakai Urutan Kembang (♠ > ♥ > ♣ > ♦)'
                      : 'Tanpa Urutan Kembang'}
                  </div>
                )}
              </div>

              {isHost ? (
                <div className={styles.hostButtonRow}>
                  {hasEmptySeat && (
                    <button
                      type="button"
                      className={styles.addBotQuickBtn}
                      onClick={() => onAddBot()}
                    >
                      + Tambah Bot
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.startBtn}
                    disabled={!allSeatsReady}
                    onClick={onStartGame}
                  >
                    {allSeatsReady
                      ? 'Mulai Permainan'
                      : `Menunggu Pemain (${filledSeats}/4)`}
                  </button>
                </div>
              ) : (
                <p className={styles.waitingNote}>
                  Menunggu host memulai permainan...
                </p>
              )}
            </div>
          </div>

          <aside>
            <h2 className={styles.sectionTitle}>Undang Teman</h2>
            <div className={styles.shareCard}>
              <div className={styles.roomCodeBox}>
                <div>
                  <span className={styles.roomCodeLabel}>Kode Meja</span>
                  <span className={styles.roomCodeValue}>{roomCode || '-'}</span>
                </div>
                <button type="button" className={styles.copyBtn} onClick={handleCopyCode}>
                  {copiedTarget === 'code' ? 'Tersalin!' : 'Salin Kode'}
                </button>
              </div>

              {qrDataUrl && (
                <div className={styles.qrWrapper}>
                  <img
                    src={qrDataUrl}
                    alt={`Kode QR untuk gabung meja ${roomCode}`}
                    className={styles.qrImage}
                  />
                  <p className={styles.qrHint}>
                    Scan QR dari ponsel di WiFi yang sama untuk langsung gabung
                  </p>
                </div>
              )}

              <div className={styles.urlBox}>
                {availableLanUrls.length > 1 && (
                  <div className={styles.lanSwitchRow}>
                    <label htmlFor="lan-origin-select" className={styles.roomCodeLabel}>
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
                <span className={styles.roomCodeLabel}>Tautan Gabung</span>
                <div className={styles.urlRow}>
                  <span className={styles.urlText} title={shareUrl}>
                    {shareUrl}
                  </span>
                  <button type="button" className={styles.copyBtn} onClick={handleCopyUrl}>
                    {copiedTarget === 'url' ? 'Tersalin!' : 'Salin'}
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </section>
    </main>
  );
}
