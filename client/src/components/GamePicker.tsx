import type { CSSProperties } from 'react';
import type { Card, Rank, Suit } from '@capsa/shared';
import { formatRankLabel } from '@capsa/shared';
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
    description: 'Banting kombinasi lawan dan jadilah yang pertama menghabiskan kartu.',
    tags: ['Solo', 'Daring'],
    cards: [card(3, 'S'), card(7, 'H'), card(11, 'C'), card(14, 'D'), card(15, 'S')],
  },
  {
    id: 'blackjack',
    name: 'Blackjack',
    badge: 'Lawan bandar',
    description: 'Dekati angka 21 dan kalahkan bandar tanpa melewati batas.',
    tags: ['Solo', 'Daring'],
    cards: [card(14, 'S'), card(13, 'H'), null],
  },
  {
    id: 'holdem',
    name: "Texas Hold'em",
    badge: '2–6 pemain',
    description: 'Bentuk kombinasi terbaik dari dua kartu di tangan dan lima di meja.',
    tags: ['Solo', 'Daring'],
    cards: [card(10, 'H'), card(11, 'H'), card(12, 'H'), null, null],
  },
  {
    id: 'videopoker',
    name: 'Video Poker',
    badge: '5 kartu',
    description: 'Tahan kartu pilihanmu dan tukar sisanya untuk membentuk kombinasi terbaik.',
    tags: ['Solo'],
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
      <ScreenHeader title="Flash Poker" brand onOpenShop={onOpenShop} />
      <main className={styles.main}>
        <section className={styles.hero} aria-labelledby="game-picker-title">
          <div className={styles.heroCopy}>
            {playerName && <p className={styles.greeting}>Halo, {playerName}!</p>}
            <h1 id="game-picker-title" className={styles.title}>Pilih permainan</h1>
            <p className={styles.intro}>Main sendiri atau undang teman ke meja.</p>
            <Button3D size="sm" onClick={onOpenShop}>
              Toko kosmetik
            </Button3D>
          </div>
          <div className={styles.heroArt} aria-hidden="true">
            <span className={styles.heroSuit}>♠</span>
            <div className={styles.heroFan}>
              <PlayingCard faceDown size="table" style={{ '--fan-rot': '-19deg', '--fan-y': '8px' } as CSSProperties} />
              <PlayingCard card={card(14, 'H')} size="table" style={{ '--fan-rot': '-5deg' } as CSSProperties} />
              <PlayingCard card={card(14, 'S')} size="table" style={{ '--fan-rot': '12deg', '--fan-y': '9px' } as CSSProperties} />
            </div>
          </div>
        </section>

        <ul className={styles.grid}>
          {GAMES.map((game) => {
            const mid = (game.cards.length - 1) / 2;
            return (
              <li key={game.id} className={`${styles.card} ${styles[game.id]}`}>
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
                  <div className={styles.tags} aria-label="Mode permainan">
                    {game.tags.map((tag) => (
                      <span key={tag}>{tag}</span>
                    ))}
                  </div>
                  <Button3D
                    variant="primary"
                    size="md"
                    block
                    onClick={() => onPick(game.id)}
                    aria-label={`Main ${game.name}`}
                  >
                    Main <span aria-hidden="true">→</span>
                  </Button3D>
                </div>
              </li>
            );
          })}
        </ul>

        <p className={styles.note}>
          Chip permainan tidak bisa diuangkan. Isi ulang 1.000 chip gratis lewat saldo saat hampir habis.
        </p>
      </main>
    </div>
  );
}
