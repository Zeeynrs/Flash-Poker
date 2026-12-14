import { EmoteTable } from './emotes/Emotes';
import { useEffect, useState, type FormEvent } from 'react';
import { BjTransport, type BlackjackSnapshot } from '../transport/bjTransport';
import { Button3D } from './Button3D';
import { CloseIcon } from './Icons';
import { ScreenHeader } from './ScreenHeader';
import { GameArt } from './GameArt';
import { BlackjackOnline } from './blackjack/BlackjackOnline';
import { BlackjackSolo } from './blackjack/BlackjackSolo';
import lobby from './LobbyScreen.module.css';

export interface BlackjackScreenProps {
  playerName: string;
  onBack: () => void;
}

const NICKNAME_KEY = 'capsa_banting_nickname';
const IDLE: BlackjackSnapshot = { state: null, connectionStatus: 'idle', error: null };

function saveNickname(name: string): void {
  try {
    window.localStorage.setItem(NICKNAME_KEY, name);
  } catch {
    // Ignore storage errors.
  }
}

function inviteCodeFromUrl(): string {
  return new URLSearchParams(window.location.search).get('bj')?.trim().toUpperCase() ?? '';
}

/** Blackjack hub: solo against the dealer, or create/join an online table. */
export function BlackjackScreen({ playerName, onBack }: BlackjackScreenProps) {
  const [transport, setTransport] = useState<BjTransport | null>(null);
  const [snapshot, setSnapshot] = useState<BlackjackSnapshot>(IDLE);
  const [mode, setMode] = useState<'menu' | 'solo'>('menu');
  const [name, setName] = useState(playerName);
  const [code, setCode] = useState(inviteCodeFromUrl);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    const t = new BjTransport();
    setTransport(t);
    setSnapshot(t.getSnapshot());
    const unsubscribe = t.subscribe(setSnapshot);
    return () => {
      unsubscribe();
      t.dispose();
    };
  }, []);

  useEffect(() => {
    if (name.trim()) saveNickname(name.trim());
  }, [name]);

  const leaveTable = () => transport?.leave();

  if (snapshot.state && transport) {
    return (
      <EmoteTable
        channel={snapshot.state.phase === 'waiting' ? undefined : transport.emotes}
        viewer={snapshot.state.viewerSeatIndex}
        seats={snapshot.state.seats}
        mega={snapshot.state.megaEmote}
        unit="ronde"
      >
        <BlackjackOnline snapshot={snapshot} transport={transport} onLeave={leaveTable} />
      </EmoteTable>
    );
  }

  if (mode === 'solo') {
    return <BlackjackSolo playerName={name.trim() || 'Anda'} onBack={() => setMode('menu')} />;
  }

  const busy = snapshot.connectionStatus === 'connecting' || snapshot.connectionStatus === 'reconnecting';
  const error = localError ?? snapshot.error;

  const requireName = (): string | null => {
    const trimmed = name.trim();
    if (!trimmed) {
      setLocalError('Masukkan nama pemain terlebih dahulu.');
      return null;
    }
    setLocalError(null);
    return trimmed;
  };

  const handleJoin = (event: FormEvent) => {
    event.preventDefault();
    const player = requireName();
    if (!player) return;
    if (!code.trim()) {
      setLocalError('Masukkan kode meja untuk bergabung.');
      return;
    }
    transport?.joinRoom(code, player);
  };

  return (
    <div className={lobby.screenWrap}>
      <ScreenHeader title="Flash Poker" brand onBack={onBack} />
      <main className={lobby.container}>
        <section className={lobby.panel} aria-label="Menu Blackjack">
          <header className={lobby.header} data-game="blackjack">
            <GameArt game="blackjack" />
            <h1 className={lobby.title}>Blackjack</h1>
            <p className={lobby.subtitle}>Dekati 21 tanpa melewatinya. Lawan bandar sendiri atau bersama teman.</p>
          </header>

          {snapshot.connectionStatus === 'reconnecting' && (
            <div className={lobby.reconnectBanner} role="status">
              <span>Menyambung ulang ke meja sebelumnya…</span>
              <Button3D size="sm" onClick={leaveTable}>
                Batalkan
              </Button3D>
            </div>
          )}

          {error && (
            <div className={lobby.errorBanner} role="alert">
              <span>{error}</span>
              <button
                type="button"
                className={lobby.errorClose}
                onClick={() => {
                  setLocalError(null);
                  transport?.clearError();
                }}
                aria-label="Tutup pesan kesalahan"
              >
                <CloseIcon size={16} />
              </button>
            </div>
          )}

          <div className={lobby.formGrid}>
            <div className={lobby.setup}>
              <div className={lobby.section}>
                <label htmlFor="bj-nickname" className={lobby.label}>
                  Nama pemain
                </label>
                <input
                  id="bj-nickname"
                  className={lobby.input}
                  value={name}
                  maxLength={20}
                  placeholder="Masukkan nama kamu"
                  autoComplete="nickname"
                  onChange={(e) => {
                    setName(e.target.value);
                    setLocalError(null);
                  }}
                  disabled={busy}
                />
              </div>
            </div>
            <div className={lobby.play}>
              <div className={lobby.actions}>
                <Button3D variant="primary" size="lg" block disabled={busy} onClick={() => setMode('solo')}>
                  Main solo
                </Button3D>
                <Button3D
                  size="md"
                  block
                  disabled={busy}
                  onClick={() => {
                    const player = requireName();
                    if (player) transport?.createRoom(player);
                  }}
                >
                  Buat meja daring
                </Button3D>
              </div>

              <div className={lobby.divider}>atau gabung ke meja teman</div>

              <form className={lobby.joinRow} onSubmit={handleJoin}>
                <input
                  className={lobby.codeInput}
                  placeholder="Kode meja"
                  aria-label="Kode meja Blackjack"
                  maxLength={8}
                  autoCapitalize="characters"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value.toUpperCase());
                    setLocalError(null);
                  }}
                  disabled={busy}
                />
                <Button3D type="submit" disabled={busy}>
                  Gabung
                </Button3D>
              </form>
            </div>
          </div>

          <p className={lobby.statusNote}>
            Mode solo memakai saldo pribadi. Di meja daring, tiap pemain mendapat 1.000 chip terpisah.
          </p>
          {snapshot.connectionStatus === 'connecting' && (
            <p className={lobby.statusNote} role="status">
              Menghubungkan ke server…
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
