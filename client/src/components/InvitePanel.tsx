import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Button3D } from './Button3D';
import { resolveShareOrigin } from './WaitingRoom';
import styles from './InvitePanel.module.css';

export interface InvitePanelProps {
  roomCode: string;
  /** Query parameter the link uses, e.g. `bj` → `/?bj=CODE`. */
  queryKey: string;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(area);
      return ok;
    } catch {
      return false;
    }
  }
}

/** Room code, join link and QR code (LAN address when the host opened the app on localhost). */
export function InvitePanel({ roomCode, queryKey }: InvitePanelProps) {
  const [origin, setOrigin] = useState(() => window.location.origin);
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState<'code' | 'url' | null>(null);

  useEffect(() => {
    let cancelled = false;
    const here = {
      protocol: window.location.protocol,
      hostname: window.location.hostname,
      origin: window.location.origin,
    };
    fetch('/api/network-info')
      .then((res) => (res.ok ? (res.json() as Promise<{ lanUrls?: string[] }>) : null))
      .then((data) => {
        if (!cancelled) setOrigin(resolveShareOrigin(here, data?.lanUrls ?? []).primaryOrigin);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const url = useMemo(
    () => `${origin.replace(/\/+$/, '')}/?${queryKey}=${encodeURIComponent(roomCode)}`,
    [origin, queryKey, roomCode],
  );

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(url, { width: 160, margin: 2, color: { dark: '#0c2c1d', light: '#ffffff' } })
      .then((data) => !cancelled && setQr(data))
      .catch(() => !cancelled && setQr(null));
    return () => {
      cancelled = true;
    };
  }, [url]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  return (
    <div className={styles.panel}>
      <div className={styles.codeRow}>
        <div className={styles.codeText}>
          <span className={styles.label}>Kode Meja</span>
          <span className={styles.code}>{roomCode}</span>
        </div>
        <Button3D size="sm" onClick={async () => (await copyText(roomCode)) && setCopied('code')}>
          {copied === 'code' ? 'Tersalin!' : 'Salin Kode'}
        </Button3D>
      </div>
      {qr && <img className={styles.qr} src={qr} alt={`Kode QR untuk gabung meja ${roomCode}`} />}
      <div className={styles.urlRow}>
        <span className={styles.url} title={url}>
          {url}
        </span>
        <Button3D size="sm" onClick={async () => (await copyText(url)) && setCopied('url')}>
          {copied === 'url' ? 'Tersalin!' : 'Salin'}
        </Button3D>
      </div>
    </div>
  );
}
