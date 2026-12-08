import { useState, type CSSProperties } from 'react';
import type { Card, Rank, Suit } from '@capsa/shared';
import { DiamondIcon } from '../cosmetics/Diamond';
import { DIAMONDS_PER_WIN, FACE_SETS, buyItem, equipFaceSet, formatDiamonds, useCosmetics, type ShopItem } from '../cosmetics/store';
import { playSound } from '../audio/sound';
import { Button3D } from './Button3D';
import { PlayingCard } from './PlayingCard';
import { ScreenHeader } from './ScreenHeader';
import styles from './ShopScreen.module.css';

export interface ShopScreenProps {
  onBack: () => void;
}

const CATEGORIES = [
  { id: 'faces', label: 'Kartu J-Q-K', ready: true },
  { id: 'backs', label: 'Belakang Kartu', ready: false },
  { id: 'felts', label: 'Warna Meja', ready: false },
  { id: 'frames', label: 'Bingkai Avatar', ready: false },
] as const;

const card = (rank: Rank, suit: Suit): Card => ({ id: `${rank}${suit}`, rank, suit });
const PREVIEW: Card[] = [card(11, 'H'), card(12, 'S'), card(13, 'H')];

export function ShopScreen({ onBack }: ShopScreenProps) {
  const cosmetics = useCosmetics();
  const [notice, setNotice] = useState<string | null>(null);

  const buy = (item: ShopItem) => {
    const error = buyItem(item);
    if (error) {
      setNotice(error);
      return;
    }
    equipFaceSet(item.id);
    playSound('finish');
    setNotice(`${item.name} dibeli dan langsung dipakai!`);
  };

  return (
    <div className={styles.screen}>
      <ScreenHeader title="Toko" onBack={onBack} />
      <main className={styles.main}>
        <section className={styles.hero}>
          <div>
            <h1 className={styles.title}>Toko Skin</h1>
            <p className={styles.subtitle}>
              Dapatkan <DiamondIcon size={14} /> {DIAMONDS_PER_WIN} setiap menang: juara 1 Capsa, menang tangan Blackjack,
              menang pot Hold'em, atau dapat kombinasi di Video Poker.
            </p>
          </div>
          <div className={styles.balance} aria-label={`Saldo diamond ${cosmetics.diamonds}`}>
            <DiamondIcon size={30} />
            <span>{formatDiamonds(cosmetics.diamonds)}</span>
          </div>
        </section>

        <nav className={styles.tabs} aria-label="Kategori toko">
          {CATEGORIES.map((c) => (
            <Button3D key={c.id} size="sm" active={c.id === 'faces'} disabled={!c.ready} sub={c.ready ? undefined : 'segera hadir'}>
              {c.label}
            </Button3D>
          ))}
        </nav>

        {notice && (
          <p className={styles.notice} role="status">
            {notice}
          </p>
        )}

        <ul className={styles.grid}>
          {FACE_SETS.map((item) => {
            const owned = cosmetics.owned.includes(item.id);
            const equipped = cosmetics.equipped.faces === item.id;
            const short = item.price - cosmetics.diamonds;
            return (
              <li key={item.id} className={`${styles.item} ${equipped ? styles.itemEquipped : ''}`}>
                <div className={styles.preview} aria-hidden="true">
                  {PREVIEW.map((c, i) => (
                    <PlayingCard
                      key={c.id}
                      card={c}
                      size="table"
                      faceSet={item.id}
                      style={{ '--fan-rot': `${(i - 1) * 8}deg`, '--fan-y': `${i === 1 ? 0 : 6}px` } as CSSProperties}
                    />
                  ))}
                </div>
                <div className={styles.info}>
                  <div className={styles.nameRow}>
                    <h2 className={styles.name}>{item.name}</h2>
                    {equipped ? (
                      <span className={styles.tagOn}>Dipakai</span>
                    ) : owned ? (
                      <span className={styles.tagOwned}>Dimiliki</span>
                    ) : (
                      <span className={styles.price}>
                        <DiamondIcon size={14} />
                        {item.price === 0 ? 'Gratis' : formatDiamonds(item.price)}
                      </span>
                    )}
                  </div>
                  <p className={styles.desc}>{item.description}</p>
                  {equipped ? (
                    <Button3D size="md" block disabled>
                      Sedang dipakai
                    </Button3D>
                  ) : owned ? (
                    <Button3D size="md" block variant="primary" onClick={() => equipFaceSet(item.id)}>
                      Pakai
                    </Button3D>
                  ) : (
                    <Button3D
                      size="md"
                      block
                      variant="primary"
                      disabled={short > 0}
                      onClick={() => buy(item)}
                      sub={short > 0 ? `kurang ${formatDiamonds(short)}` : undefined}
                    >
                      Beli
                    </Button3D>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </main>
    </div>
  );
}
