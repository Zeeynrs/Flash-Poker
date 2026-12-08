import type { CSSProperties } from 'react';
import type { Card, Rank, Suit } from '@capsa/shared';
import { formatRankLabel } from '@capsa/shared';
import { DiamondPill } from '../cosmetics/Diamond';
import { Button3D } from './Button3D';
import { PlayingCard } from './PlayingCard';
import { ScreenHeader } from './ScreenHeader';
import styles from './GamePicker.module.css';

export type GameId = 'capsa' | 'blackjack' | 'holdem' | 'videopoker';

interface GameInfo {
  id: GameId;
  name: string;
  badge: string;
  description: string;
  tags: string[];
  available: boolean;
  /** Cards for the illustration; `null` draws a face-down card. */
  cards: (Card | null)[];
}

function card(rank: Rank, suit: Suit): Card {
  return { id: `${formatRankLabel(rank)}${suit}`, rank, suit };
}

const GAMES: readonly GameInfo[] = [
  {
    id: 'capsa',
    name: 'Capsa Banting',
    badge: '4 pemain',
    description: 'Habiskan kartu duluan. Banting kombinasi lebih kuat, bom kartu 2, dan kumpul kartu 3.',
    tags: ['Solo vs Bot', 'Online', 'Skor'],
    available: true,
    cards: [card(3, 'S'), card(7, 'H'), card(11, 'C'), card(14, 'D'), card(15, 'S')],
  },
  {
    id: 'blackjack',
    name: 'Blackjack',
    badge: 'Lawan bandar',
    description: 'Dekati 21 tanpa lewat. Ambil, Cukup, Double, atau Split melawan bandar bot.',
    tags: ['Solo', 'Chip'],
    available: true,
    cards: [card(14, 'S'), card(13, 'H'), null],
  },
  {
    id: 'holdem',
    name: "Texas Hold'em",
    badge: '2–6 pemain',
    description: 'Dua kartu di tangan, lima di meja. Check, Call, Raise, atau Fold sampai showdown.',
    tags: ['Lawan Bot', 'Online', 'Chip'],
    available: true,
    cards: [card(10, 'H'), card(11, 'H'), card(12, 'H'), null, null],
  },
  {
    id: 'videopoker',
    name: 'Video Poker',
    badge: 'Solo',
    description: 'Lima kartu, tahan yang bagus, tukar sisanya sekali. Dibayar sesuai tabel kombinasi.',
    tags: ['Solo', 'Cepat', 'Chip'],
    available: true,
    cards: [card(9, 'C'), card(9, 'D'), card(4, 'S'), card(13, 'H'), card(13, 'C')],
  },
];

export interface GamePickerProps {
  playerName: string;
  onPick: (game: GameId) => void;
  onOpenShop: () => void;
}

export function GamePicker({ playerName, onPick, onOpenShop }: GamePickerProps) {
  return (
    <div className={styles.screen}>
      <ScreenHeader title="Flash Poker" onOpenShop={onOpenShop} />
      <main className={styles.main}>
        <div className={styles.topRow}>
          <p className={styles.greeting}>
            {playerName ? `Halo, ${playerName}! ` : ''}Mau main apa hari ini?
          </p>
          <div className={styles.shopEntry}>
            <span className={styles.phoneOnly}>
              <DiamondPill onClick={onOpenShop} />
            </span>
            <Button3D variant="primary" size="md" onClick={onOpenShop} sub="skin & bingkai">
              Toko
            </Button3D>
          </div>
        </div>

        <ul className={styles.grid}>
          {GAMES.map((game) => {
            const mid = (game.cards.length - 1) / 2;
            return (
              <li key={game.id} className={`${styles.card} ${game.available ? '' : styles.cardSoon}`}>
                <div className={styles.art} aria-hidden="true">
                  <span className={styles.badge}>{game.badge}</span>
                  <div className={styles.fan}>
                    {game.cards.map((c, index) => {
                      const offset = index - mid;
                      const style = {
                        '--fan-rot': `${offset * 7}deg`,
                        '--fan-y': `${Math.round(Math.abs(offset) * 4)}px`,
                      } as CSSProperties;
                      return c ? (
                        <PlayingCard key={index} card={c} size="table" style={style} />
                      ) : (
                        <PlayingCard key={index} faceDown size="table" style={style} />
                      );
                    })}
                  </div>
                </div>
                <div className={styles.body}>
                  <h2 className={styles.name}>{game.name}</h2>
                  <p className={styles.desc}>{game.description}</p>
                  <div className={styles.tags}>
                    {game.tags.map((tag) => (
                      <span key={tag} className="chip">
                        {tag}
                      </span>
                    ))}
                  </div>
                  <Button3D
                    variant={game.available ? 'primary' : 'secondary'}
                    size="md"
                    block
                    disabled={!game.available}
                    onClick={() => onPick(game.id)}
                    aria-label={game.available ? `Main ${game.name}` : `${game.name} segera hadir`}
                  >
                    {game.available ? 'Main' : 'Segera hadir'}
                  </Button3D>
                </div>
              </li>
            );
          })}
        </ul>

        <p className={styles.note}>
          Chip hanya mainan: tidak bisa dibeli atau diuangkan. Kalau saldo hampir habis, ambil 1.000 chip gratis
          lewat tombol di samping saldo.
        </p>
      </main>
    </div>
  );
}
