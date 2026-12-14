import { EmoteTable } from './emotes/Emotes';
import { useEffect, useState, type FormEvent } from 'react';
import { HOLDEM_STARTING_STACK, type HoldemTableState } from '@capsa/shared';
import { HeTransport, type HoldemSnapshot } from '../transport/heTransport';
import { LocalHoldem, recoverHoldemEscrow } from '../transport/localHoldem';
import { formatChips, getChips, spendChips, useChips } from '../wallet/wallet';
import { Button3D } from './Button3D';
import { CloseIcon } from './Icons';
import { ScreenHeader } from './ScreenHeader';
import { GameArt } from './GameArt';
import { HoldemTable } from './holdem/HoldemTable';
import { HoldemWaiting } from './holdem/HoldemWaiting';
import lobby from './LobbyScreen.module.css';

export interface HoldemScreenProps {
  playerName: string;
  onBack: () => void;
}

const NICKNAME_KEY = 'capsa_banting_nickname';
const IDLE: HoldemSnapshot = { state: null, connectionStatus: 'idle', error: null };
const MIN_SOLO_BUY_IN = 100;

function inviteCode(): string {
  return new URLSearchParams(window.location.search).get('he')?.trim().toUpperCase() ?? '';
}

/** Solo Hold'em in the browser against bots, using the personal wallet. */
function SoloHoldem({ playerName, onExit }: { playerName: string; onExit: (cashed: number) => void }) {
  const [local, setLocal] = useState<LocalHoldem | null>(null);
  const [state, setState] = useState<HoldemTableState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Buy in from the wallet; the cleanup cashes out (also covers StrictMode's double mount).
    const amount = Math.min(HOLDEM_STARTING_STACK, getChips());
    if (amount < MIN_SOLO_BUY_IN || !spendChips(amount)) {
      setError('Saldo chip pribadi tidak cukup untuk duduk di meja.');
      return;
    }
    const table = new LocalHoldem(playerName, amount);
    setLocal(table);
    setState(table.getState());
    const unsubscribe = table.subscribe(setState);
    return () => {
      unsubscribe();
      table.cashOut();
    };
  }, [playerName]);

  if (error && !state) {
    return (
      <div className={lobby.screenWrap}>
        <ScreenHeader title="Texas Hold'em · Solo" onBack={() => onExit(0)} backLabel="Menu Hold'em" />
        <main className={lobby.container}>
          <div className={lobby.errorBanner} role="alert">
            {error}
          </div>
        </main>
      </div>
    );
  }
  if (!state || !local) return null;

  return (
    <HoldemTable
      state={state}
      title="Texas Hold'em · Solo"
      showWallet={false}
      error={error}
      onAction={(action) => setError(local.act(action))}
      onRebuy={() => setError(local.rebuy())}
      rebuyLabel={`Isi ulang ${formatChips(HOLDEM_STARTING_STACK)} dari saldo`}
      onLeave={() => onExit(local.cashOut())}
      onClearError={() => setError(null)}
    />
  );
}

/** Texas Hold'em hub: solo against bots, or create/join an online table. */
export function HoldemScreen({ playerName, onBack }: HoldemScreenProps) {
  const chips = useChips();
  const [transport, setTransport] = useState<HeTransport | null>(null);
  const [snapshot, setSnapshot] = useState<HoldemSnapshot>(IDLE);
  const [mode, setMode] = useState<'menu' | 'solo'>('menu');
  const [name, setName] = useState(playerName);
  const [code, setCode] = useState(inviteCode);
  const [localError, setLocalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const recovered = recoverHoldemEscrow();
    if (recovered > 0) setNotice(`${formatChips(recovered)} chip dari meja solo sebelumnya dikembalikan ke saldo.`);
    const t = new HeTransport();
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
    if (!state.started) return <HoldemWaiting state={state} transport={transport} onLeave={leave} />;
    return (
      <EmoteTable
        channel={transport.emotes}
        viewer={state.viewerSeatIndex}
        seats={state.seats}
        mega={state.megaEmote}
        unit="tangan"
      >
        <HoldemTable
          state={state}
          title="Texas Hold'em Online"
          headerExtras={state.roomCode ? <span className="chip chip--accent">Meja {state.roomCode}</span> : null}
          showWallet={false}
          error={snapshot.error}
          reconnecting={snapshot.connectionStatus === 'reconnecting'}
          onAction={(action) => transport.act(action)}
          onRebuy={() => transport.rebuy()}
          rebuyLabel={`Isi ulang ${formatChips(state.startingStack)} chip meja`}
          onLeave={leave}
          onClearError={() => transport.clearError()}
        />
      </EmoteTable>
    );
  }

  if (mode === 'solo') {
    return (
      <SoloHoldem
        playerName={name.trim() || 'Anda'}
        onExit={(cashed) => {
          setMode('menu');
          if (cashed > 0) setNotice(`${formatChips(cashed)} chip dikembalikan ke saldo.`);
        }}
      />
    );
  }

  const busy = snapshot.connectionStatus === 'connecting' || snapshot.connectionStatus === 'reconnecting';
  const error = localError ?? snapshot.error;
  const buyIn = Math.min(HOLDEM_STARTING_STACK, chips);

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
        <section className={lobby.panel} aria-label="Menu Texas Hold'em">
          <header className={lobby.header} data-game="holdem">
            <GameArt game="holdem" />
            <h1 className={lobby.title}>Texas Hold'em</h1>
            <p className={lobby.subtitle}>Lawan 5 bot atau main bersama teman. Taruhan tanpa batas dengan blind 10/20.</p>
          </header>

          {snapshot.connectionStatus === 'reconnecting' && (
            <div className={lobby.reconnectBanner} role="status">
              <span>Menyambung ulang ke meja sebelumnya…</span>
              <Button3D size="sm" onClick={() => transport?.leave()}>
                Batalkan
              </Button3D>
            </div>
          )}
          {notice && (
            <div className={lobby.reconnectBanner} role="status">
              <span>{notice}</span>
              <button type="button" className={lobby.errorClose} onClick={() => setNotice(null)} aria-label="Tutup">
                <CloseIcon size={16} />
              </button>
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
                <label htmlFor="he-nickname" className={lobby.label}>
                  Nama pemain
                </label>
                <input
                  id="he-nickname"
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
                  disabled={busy || buyIn < MIN_SOLO_BUY_IN}
                  onClick={() => {
                    if (requireName()) setMode('solo');
                  }}
                  sub={buyIn >= MIN_SOLO_BUY_IN ? `Modal ${formatChips(buyIn)} dari saldo` : 'saldo kurang'}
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
                  aria-label="Kode meja Texas Hold'em"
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
            Sisa chip solo kembali ke saldo saat keluar. Di meja daring, tiap pemain mendapat 1.000 chip terpisah.
          </p>
        </section>
      </main>
    </div>
  );
}
