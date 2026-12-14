import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { EMOTES, EMOTE_COOLDOWN_MS, isEmoteId, type EmoteId } from '@capsa/shared';
import { Eye, EyeOff, Smile, X } from 'lucide-react';
import type { EmoteChannel } from '../../transport/emotes';
import { Face } from './Face';
import styles from './Emotes.module.css';

const MUTE_KEY = 'flash_poker_mute_emotes';
type Active = Partial<Record<number, EmoteId>>;
const Table = createContext<{
  active: Active;
  cooldown: boolean;
  muted: boolean;
  toggleMute: () => void;
  send: (id: EmoteId) => void;
} | null>(null);

export function EmoteTable({
  channel,
  viewer,
  seats,
  children,
}: {
  channel?: EmoteChannel;
  viewer: number;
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
    return channel?.subscribe(({ seatIndex, emote }) => {
      if (!isEmoteId(emote) || (muted && seatIndex !== viewer)) return;
      clearTimeout(timers.current.get(seatIndex));
      setActive((previous) => ({ ...previous, [seatIndex]: emote }));
      timers.current.set(
        seatIndex,
        setTimeout(() => {
          setActive((previous) => ({ ...previous, [seatIndex]: undefined }));
        }, 2500),
      );
    });
  }, [channel, muted, viewer]);

  function toggleMute() {
    if (!muted) setActive((previous) => ({ [viewer]: previous[viewer] }));
    setMuted(!muted);
    try {
      localStorage.setItem(MUTE_KEY, muted ? '0' : '1');
    } catch {
      /* Session only. */
    }
  }
  const send = (id: EmoteId) => {
    if (cooldown) return;
    channel?.send(id);
    setCooldown(true);
  };
  return (
    <Table.Provider value={channel ? { active, cooldown, muted, toggleMute, send } : null}>
      {children}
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
  if (!table) return null;
  const { send, cooldown, muted, toggleMute } = table;
  return (
    <>
      <button
        type="button"
        className={styles.trigger}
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
        <div className={styles.grid}>
          {(Object.keys(EMOTES) as EmoteId[]).map((id) => (
            <button
              type="button"
              key={id}
              disabled={cooldown}
              onClick={() => {
                send(id);
                panel.current?.hidePopover();
              }}
            >
              <Face id={id} />
              {EMOTES[id]}
            </button>
          ))}
        </div>
        <footer>
          <button type="button" onClick={toggleMute} aria-pressed={muted}>
            {muted ? <EyeOff size={16} /> : <Eye size={16} />}
            {muted ? 'Tampilkan emot lawan' : 'Sembunyikan emot lawan'}
          </button>
          {cooldown && <span role="status">Tunggu…</span>}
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
