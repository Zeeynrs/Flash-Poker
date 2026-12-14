import { EmoteTable } from './emotes/Emotes';
import { useEffect, useState, type FormEvent } from 'react';
import { DOMINO_POINT_LIMIT, type DominoTableState } from '@capsa/shared';
import { DoTransport, type DominoSnapshot } from '../transport/doTransport';
import { LocalDomino } from '../transport/localDomino';
import { Button3D } from './Button3D';
import { CloseIcon } from './Icons';
import { ScreenHeader } from './ScreenHeader';
import { GameArt } from './GameArt';
import { DominoTable } from './domino/DominoTable';
import { DominoWaiting } from './domino/DominoWaiting';
import lobby from './LobbyScreen.module.css';

export interface DominoScreenProps {
  playerName: string;
  onBack: () => void;
}

const NICKNAME_KEY = 'capsa_banting_nickname';
const IDLE: DominoSnapshot = { state: null, connectionStatus: 'idle', error: null };

function inviteCode(): string {
  return new URLSearchParams(window.location.search).get('do')?.trim().toUpperCase() ?? '';
}

/** Solo Gaple in the browser against three bots. */
function SoloDomino({ playerName, onExit }: { playerName: string; onExit: () => void }) {
  const [local, setLocal] = useState<LocalDomino | null>(null);
  const [state, setState] = useState<DominoTableState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const table = new LocalDomino(playerName);
    setLocal(table);
    setState(table.getState());
    const unsubscribe = table.subscribe(setState);
    return () => {
      unsubscribe();
      table.dispose();
    };
  }, [playerName]);

  if (!state || !local) return null;
  return (
    <DominoTable
      state={state}
      title="Domino Gaple · Solo"
      error={error}
      onMove={(move) => setError(local.play(move))}
      onNextRound={() => local.nextRound()}
      onRematch={() => local.start()}
      onLeave={onExit}
      onClearError={() => setError(null)}
    />
  );
}

/** Gaple hub: solo against bots, or create/join an online table. */
export function DominoScreen({ playerName, onBack }: DominoScreenProps) {
  const [transport, setTransport] = useState<DoTransport | null>(null);
  const [snapshot, setSnapshot] = useState<DominoSnapshot>(IDLE);
  const [mode, setMode] = useState<'menu' | 'solo'>('menu');
  const [name, setName] = useState(playerName);
  const [code, setCode] = useState(inviteCode);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    const t = new DoTransport();
    setTransport(t);
    setSnapshot(t.getSnapshot());
    const unsubscribe = t.subscribe(setSnapshot);
    return () => {
      unsubscribe();
      t.dispose();
    };
  }, []);

  useEffect(() => {
    try {
      if (name.trim()) window.localStorage.setItem(NICKNAME_KEY, name.trim());
    } catch {
      // Ignore storage errors.
    }
  }, [name]);

  const state = snapshot.state;
  if (state && transport) {
    const leave = () => transport.leave();
    if (state.phase === 'waiting') return <DominoWaiting state={state} transport={transport} onLeave={leave} />;
    const isHost = state.viewerSeatIndex === state.hostSeat;
    return (
      <EmoteTable
        channel={transport.emotes}
        viewer={state.viewerSeatIndex}
        seats={state.seats}
        mega={state.megaEmote}
        unit="pertandingan"
      >
        <DominoTable
          state={state}
          title="Gaple Online"
          headerExtras={state.roomCode ? <span className="chip chip--accent">Meja {state.roomCode}</span> : null}
          error={snapshot.error}
          reconnecting={snapshot.connectionStatus === 'reconnecting'}
          onMove={(move) => transport.play(move)}
          onRematch={isHost ? () => transport.start() : undefined}
          onToWaiting={isHost ? () => transport.toWaiting() : undefined}
          onLeave={leave}
          onClearError={() => transport.clearError()}
        />
      </EmoteTable>
    );
  }

  if (mode === 'solo') {
    return <SoloDomino playerName={name.trim() || 'Anda'} onExit={() => setMode('menu')} />;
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

  const join = (event: FormEvent) => {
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
        <section className={lobby.panel} aria-label="Menu Domino Gaple">
          <header className={lobby.header} data-game="gaple">
            <GameArt game="gaple" />
            <h1 className={lobby.title}>Domino Gaple</h1>
            <p className={lobby.subtitle}>Lawan 3 bot atau main bersama teman. Habiskan kartumu duluan.</p>
          </header>

          {snapshot.connectionStatus === 'reconnecting' && (
            <div className={lobby.reconnectBanner} role="status">
              <span>Menyambung ulang ke meja sebelumnya…</span>
              <Button3D size="sm" onClick={() => transport?.leave()}>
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
                <label htmlFor="do-nickname" className={lobby.label}>
                  Nama pemain
                </label>
                <input
                  id="do-nickname"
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
                <Button3D
                  variant="primary"
                  size="lg"
                  block
                  disabled={busy}
                  onClick={() => {
                    if (requireName()) setMode('solo');
                  }}
                >
                  Main solo vs bot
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
              <form className={lobby.joinRow} onSubmit={join}>
                <input
                  className={lobby.codeInput}
                  placeholder="Kode meja"
                  aria-label="Kode meja Gaple"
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
            Sisa titik di tangan menjadi poin. Permainan selesai saat ada yang mencapai {DOMINO_POINT_LIMIT} poin, dan poin paling sedikit juara.
          </p>
        </section>
      </main>
    </div>
  );
}
