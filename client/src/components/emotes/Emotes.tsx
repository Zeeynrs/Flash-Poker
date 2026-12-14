import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { EMOTES, EMOTE_COOLDOWN_MS, isEmoteId, type EmoteId, type MegaEmoteState } from '@capsa/shared';
import { Eye, EyeOff, Smile, X, Zap } from 'lucide-react';
import type { EmoteChannel } from '../../transport/emotes';
import { MegaEmote, MEGA_DURATION, type MegaReaction } from './MegaEmote';
import { Face } from './Face';
import { MegaCharacter, characterNames } from './MegaCharacter';
import styles from './Emotes.module.css';

const MUTE_KEY = 'flash_poker_mute_emotes';
type Unit = 'ronde' | 'tangan' | 'pertandingan';
type Active = Partial<Record<number, EmoteId>>;
const Table = createContext<{
  active: Active;
  cooldown: boolean;
  muted: boolean;
  toggleMute: () => void;
  megaGame?: number;
  unit: Unit;
  send: (id: EmoteId, megaGame?: number) => void;
} | null>(null);

export function EmoteTable({
  channel,
  viewer,
  seats,
  mega,
  unit,
  children,
}: {
  channel?: EmoteChannel;
  viewer: number;
  mega?: MegaEmoteState;
  unit: Unit;
  seats: readonly { name: string }[];
  children: ReactNode;
}) {
  const [muted, setMuted] = useState(() => {
    try {
      return localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [active, setActive] = useState<Active>({});
  const [usedGame, setUsedGame] = useState<number>();
  const megaGame = mega && !mega.used && mega.game !== usedGame && mega.game > 0 ? mega.game : undefined;
  const [queue, setQueue] = useState<MegaReaction[]>([]);
  const serial = useRef(0);
  const currentMega = queue[0];
  useEffect(() => {
    if (!currentMega) return;
    const timer = setTimeout(() => setQueue((items) => items.slice(1)), MEGA_DURATION);
    return () => clearTimeout(timer);
  }, [currentMega]);

  const [cooldown, setCooldown] = useState(false);

  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(false), EMOTE_COOLDOWN_MS);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const current = timers.current;
    return () => {
      current.forEach(clearTimeout);
      current.clear();
    };
  }, [channel]);

  useEffect(() => {
    return channel?.subscribe(({ seatIndex, emote, megaGame }) => {
      if (!isEmoteId(emote) || (muted && seatIndex !== viewer)) return;
      if (megaGame !== undefined) {
        if (seatIndex === viewer) setUsedGame(megaGame);
        const reaction = { id: ++serial.current, seat: seatIndex, emote, name: seats[seatIndex]?.name ?? 'Pemain' };
        setQueue((items) => [...items, reaction]);
        return;
      }
      clearTimeout(timers.current.get(seatIndex));
      setActive((previous) => ({ ...previous, [seatIndex]: emote }));
      timers.current.set(
        seatIndex,
        setTimeout(() => {
          setActive((previous) => ({ ...previous, [seatIndex]: undefined }));
        }, 2500),
      );
    });
  }, [channel, muted, viewer, seats]);

  function toggleMute() {
    if (!muted) {
      setActive((previous) => ({ [viewer]: previous[viewer] }));
      setQueue((items) => items.filter((item) => item.seat === viewer));
    }
    setMuted(!muted);
    try {
      localStorage.setItem(MUTE_KEY, muted ? '0' : '1');
    } catch {
      /* Session only. */
    }
  }
  const send = (id: EmoteId, game?: number) => {
    if (game !== undefined) {
      if (game === megaGame) channel?.send(id, game);
      return;
    }
    if (cooldown) return;
    channel?.send(id);
    setCooldown(true);
  };
  return (
    <Table.Provider value={channel ? { active, cooldown, muted, toggleMute, send, megaGame, unit } : null}>
      {children}
      {currentMega && <MegaEmote key={currentMega.id} reaction={currentMega} />}
      <span className="visually-hidden" role="status">
        {seats.map((seat, index) => {
          const id = active[index];
          return id ? (
            <span key={index}>
              {seat.name} mengirim {EMOTES[id]}.{' '}
            </span>
          ) : null;
        })}
      </span>
    </Table.Provider>
  );
}

export function EmotePicker() {
  const table = useContext(Table);
  const popup = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [selectedGame, selectGame] = useState<number>();
  if (!table) return null;
  const { send, cooldown, muted, toggleMute, megaGame, unit } = table;
  const mega = selectedGame !== undefined && selectedGame === megaGame;
  return (
    <>
      <button
        type="button"
        className={styles.trigger}
        onClick={() => selectGame(undefined)}
        popoverTarget={popup}
        aria-label="Emot meja"
        title="Emot meja"
        aria-haspopup="dialog"
      >
        <Smile size={22} />
        {muted && <EyeOff size={13} className={styles.badge} />}
      </button>
      <div id={popup} ref={panel} popover="auto" role="dialog" className={styles.panel} aria-label="Emot meja">
        <header>
          <strong>Emot meja</strong>
          <button type="button" aria-label="Tutup emot" popoverTarget={popup} popoverTargetAction="hide">
            <X size={19} />
          </button>
        </header>
        <button
          type="button"
          className={styles.mega}
          aria-label="Mega Emot"
          aria-pressed={mega}
          disabled={megaGame === undefined}
          onClick={() => selectGame(mega ? undefined : megaGame)}
        >
          <Zap size={18} fill="currentColor" />
          Mega Emot
          <small>{megaGame === undefined ? 'Sudah dipakai' : mega ? 'Pilih emot di bawah' : `1× per ${unit}`}</small>
        </button>
        <div className={styles.grid} data-mega-mode={mega}>
          {(Object.keys(EMOTES) as EmoteId[]).map((id) => (
            <button
              type="button"
              key={id}
              title={mega ? characterNames[id] : undefined}
              disabled={!mega && cooldown}
              onClick={() => {
                send(id, mega ? selectedGame : undefined);
                panel.current?.hidePopover();
              }}
            >
              {mega ? <MegaCharacter id={id} preview /> : <Face id={id} />}
              {EMOTES[id]}
            </button>
          ))}
        </div>
        <footer>
          <button type="button" onClick={toggleMute} aria-pressed={muted}>
            {muted ? <EyeOff size={16} /> : <Eye size={16} />}
            {muted ? 'Tampilkan emot lawan' : 'Sembunyikan emot lawan'}
          </button>
          {!mega && cooldown && <span role="status">Tunggu…</span>}
        </footer>
      </div>
    </>
  );
}

export function EmoteBubble({ seat, above = false }: { seat: number; above?: boolean }) {
  const active = useContext(Table)?.active[seat];
  if (!active) return null;
  return (
    <span className={styles.bubble} data-above={above} data-emote={active}>
      <Face id={active} />
      <b>{EMOTES[active]}</b>
    </span>
  );
}
