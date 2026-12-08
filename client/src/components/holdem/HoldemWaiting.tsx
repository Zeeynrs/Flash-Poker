import type { CSSProperties } from 'react';
import type { HoldemTableState } from '@capsa/shared';
import { AvatarFrame } from '../../cosmetics/Frame';
import { seatFrame } from '../../cosmetics/store';
import type { HeTransport } from '../../transport/heTransport';
import { formatChips } from '../../wallet/wallet';
import { Button3D } from '../Button3D';
import { InvitePanel } from '../InvitePanel';
import { ScreenHeader } from '../ScreenHeader';
import tableStyles from '../BlackjackScreen.module.css';
import styles from '../blackjack/BlackjackOnline.module.css';

const SEAT_COLORS = ['#d08a2e', '#3b6fb6', '#c2416a', '#7a5bc0', '#2f9e8f', '#b8742a'];

export interface HoldemWaitingProps {
  state: HoldemTableState;
  transport: HeTransport;
  onLeave: () => void;
}

/** Online Hold'em lobby before the host starts dealing. */
export function HoldemWaiting({ state, transport, onLeave }: HoldemWaitingProps) {
  const isHost = state.viewerSeatIndex === state.hostSeat;
  const filled = state.seats.filter((s) => !s.isEmpty).length;
  return (
    <div className={tableStyles.screen}>
      <ScreenHeader title="Texas Hold'em Online" onBack={onLeave} backLabel="Keluar meja" showWallet={false}>
        {state.roomCode && <span className="chip chip--accent">Meja {state.roomCode}</span>}
      </ScreenHeader>
      <main className={tableStyles.main}>
        <section className={styles.waiting} aria-label="Ruang tunggu Texas Hold'em">
          <div className={styles.waitingCol}>
            <h2 className={styles.sectionTitle}>Kursi di meja (2–6 pemain)</h2>
            <ol className={styles.seatList}>
              {state.seats.map((seat) => {
                const isSelf = !seat.isEmpty && seat.seatIndex === state.viewerSeatIndex;
                return (
                  <li key={seat.seatIndex} className={`${styles.seatCard} ${seat.isEmpty ? styles.seatCardEmpty : ''}`}>
                    <span
                      className={styles.avatar}
                      style={{ '--avatar-bg': SEAT_COLORS[seat.seatIndex] } as CSSProperties}
                      aria-hidden="true"
                    >
                      {seat.isEmpty ? seat.seatIndex + 1 : seat.name.charAt(0).toUpperCase()}
                      {!seat.isEmpty && <AvatarFrame frame={seatFrame(seat, state.viewerSeatIndex)} />}
                    </span>
                    <span className={styles.seatName}>
                      {seat.isEmpty ? 'Kursi kosong' : seat.name}
                      {seat.seatIndex === state.hostSeat && !seat.isEmpty && <span className={styles.tagHost}>Host</span>}
                      {isSelf && <span className={styles.tagSelf}>Anda</span>}
                      {seat.isBot && <span className={styles.tagBot}>Bot</span>}
                      {!seat.isEmpty && !seat.isBot && !seat.connected && <span className={styles.tagOff}>Terputus</span>}
                    </span>
                    {isHost && seat.isEmpty && (
                      <Button3D size="sm" onClick={() => transport.addBot(seat.seatIndex)}>
                        + Bot
                      </Button3D>
                    )}
                    {isHost && seat.isBot && (
                      <Button3D size="sm" variant="danger" onClick={() => transport.removeBot(seat.seatIndex)}>
                        Hapus
                      </Button3D>
                    )}
                  </li>
                );
              })}
            </ol>
            <p className={styles.note}>
              Semua pemain mulai dengan {formatChips(state.startingStack)} chip meja. Blind {state.smallBlind}/{state.bigBlind}.
            </p>
            {isHost ? (
              <Button3D variant="primary" size="lg" block disabled={filled < 2} onClick={() => transport.start()}>
                {filled < 2 ? 'Butuh minimal 2 pemain' : `Mulai (${filled} pemain)`}
              </Button3D>
            ) : (
              <p className={styles.waitingNote}>Menunggu host memulai…</p>
            )}
          </div>
          <aside className={styles.waitingCol}>
            <h2 className={styles.sectionTitle}>Undang teman</h2>
            {state.roomCode && <InvitePanel roomCode={state.roomCode} queryKey="he" />}
          </aside>
        </section>
      </main>
    </div>
  );
}
