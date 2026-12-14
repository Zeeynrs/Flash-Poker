import { useRef } from 'react';
import { ArrowRight, BookOpen, ChevronDown, Globe, Info, UserRound, UsersRound, X } from 'lucide-react';
import { ScreenHeader } from './ScreenHeader';
import { GameArt } from './GameArt';
import styles from './GamePicker.module.css';

export type GameId = 'capsa' | 'gaple' | 'blackjack' | 'holdem' | 'videopoker';

interface GameInfo {
  id: GameId;
  name: string;
  players: string;
  description: string;
  instructions: string;
}

const GAMES: readonly GameInfo[] = [
  {
    id: 'capsa',
    name: 'Capsa Banting',
    players: '4 pemain',
    description: 'Kalahkan kombinasi lawan dan habiskan kartumu lebih dulu.',
    instructions: 'Setiap pemain mendapat 13 kartu. Pilih satu kartu atau kombinasi, lalu tekan Banting. Balas dengan kombinasi sejenis yang lebih tinggi atau pilih Pass. Pemain pertama yang kehabisan kartu menang.',
  },
  {
    id: 'gaple',
    name: 'Domino Gaple',
    players: '2–4 pemain',
    description: 'Sambung kartu domino dan habiskan kartumu sebelum lawan.',
    instructions: 'Setiap pemain mendapat 7 kartu domino. Sambung kartu yang angkanya sama dengan salah satu ujung di meja. Kalau tidak punya yang cocok, giliranmu dilewati. Ronde selesai saat kartu seseorang habis, atau saat semua buntu (gaple) dan titik paling sedikit menang. Pemain lain mendapat poin sebanyak sisa titik di tangannya. Permainan berakhir saat ada yang mencapai 100 poin. Poin paling sedikit menjadi juara.',
  },
  {
    id: 'blackjack',
    name: 'Blackjack',
    players: '1–3 pemain',
    description: 'Kalahkan bandar dengan nilai mendekati 21 tanpa melewatinya.',
    instructions: 'Pasang taruhan, lalu bandingkan dua kartumu dengan kartu bandar. J, Q, dan K bernilai 10. As bernilai 1 atau 11. Ambil kartu lagi atau pilih Cukup. Jika nilaimu melewati 21, kamu langsung kalah.',
  },
  {
    id: 'holdem',
    name: "Texas Hold'em",
    players: '2–6 pemain',
    description: 'Susun lima kartu terbaik dari kartu tangan dan kartu meja.',
    instructions: 'Kamu mendapat dua kartu pribadi. Lima kartu meja dibuka bertahap. Saat giliranmu, kamu bisa menyamakan taruhan, menaikkannya, atau mundur. Menang jika semua lawan mundur atau kombinasi lima kartumu paling kuat saat kartu dibuka.',
  },
  {
    id: 'videopoker',
    name: 'Video Poker',
    players: '1 pemain',
    description: 'Tahan kartu pilihanmu dan tukar sisanya untuk meraih hadiah.',
    instructions: 'Pilih taruhan dan tekan Bagikan. Ketuk kartu yang ingin kamu simpan, lalu tekan Tukar. Kamu hanya bisa menukar sekali. Sepasang J atau kombinasi yang lebih tinggi mendapat hadiah sesuai tabel.',
  },
];

export interface GamePickerProps {
  playerName: string;
  onPick: (game: GameId) => void;
  onOpenShop: () => void;
}

function GameGuide() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button className={styles.help} onClick={() => dialog.current?.showModal()} aria-haspopup="dialog">
        <BookOpen size={18} /> Cara bermain
      </button>
      <dialog ref={dialog} className={styles.guide} aria-labelledby="guide-title">
        <header>
          <h2 id="guide-title">Cara bermain</h2>
          <button aria-label="Tutup panduan" onClick={() => dialog.current?.close()}><X size={20} /></button>
        </header>
        <p>Pilih permainan lalu pilih mode solo untuk main sendiri. Untuk main daring, buat meja dan bagikan kodenya atau masukkan kode dari teman.</p>
        {GAMES.map((game) => (
          <details key={game.id} name="guide">
            <summary>{game.name}<ChevronDown size={18} /></summary>
            <p>{game.instructions}</p>
          </details>
        ))}
      </dialog>
    </>
  );
}

export function GamePicker({ playerName, onPick, onOpenShop }: GamePickerProps) {
  return (
    <div className={styles.screen}>
      <ScreenHeader title="Flash Poker" brand onOpenShop={onOpenShop} />
      <main className={styles.main}>
        <div className={styles.heading}>
          <h1>Pilih permainan</h1>
          <p>{playerName && <>Halo, {playerName}! </>}Main sendiri atau undang teman ke meja.</p>
          <GameGuide />
        </div>

        <ul className={styles.grid}>
          {GAMES.map((game) => (
            <li key={game.id} className={styles.card} data-game={game.id}>
              <GameArt game={game.id} />
              <div className={styles.modes}>
                <span><UserRound /> Solo</span>
                {game.id !== 'videopoker' && <span><Globe /> Daring</span>}
              </div>
              <h2>{game.name}</h2>
              <p>{game.description}</p>
              <div className={styles.actions}>
                <button onClick={() => onPick(game.id)} aria-label={`Main ${game.name}`}>
                  Main <ArrowRight size={18} strokeWidth={2.5} />
                </button>
                <span><UsersRound size={16} /> {game.players}</span>
              </div>
            </li>
          ))}
        </ul>

        <p className={styles.note}>
          <Info size={16} />
          <span>Chip hanya untuk bermain dan tidak bisa diuangkan. Isi ulang 1.000 chip gratis saat saldo di bawah 50.</span>
        </p>
      </main>
    </div>
  );
}
