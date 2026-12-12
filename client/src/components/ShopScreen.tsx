import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Expand, X } from 'lucide-react';
import { formatRankLabel } from '@capsa/shared';
import type { CardBackId, Card, FaceSetId, FrameId, Rank, Suit } from '@capsa/shared';
import { DiamondIcon } from '../cosmetics/Diamond';
import { AvatarFrame } from '../cosmetics/Frame';
import {
  DIAMONDS_PER_WIN,
  SHOP_ITEMS,
  buyItem,
  equipItem,
  formatDiamonds,
  isOwned,
  useCosmetics,
  type ShopCategory,
  type ShopItem,
} from '../cosmetics/store';
import { playSound } from '../audio/sound';
import { Button3D } from './Button3D';
import { PlayingCard } from './PlayingCard';
import { ScreenHeader } from './ScreenHeader';
import styles from './ShopScreen.module.css';

export interface ShopScreenProps {
  playerName: string;
  onBack: () => void;
}

const CATEGORIES: { id: ShopCategory; label: string; hint: string }[] = [
  { id: 'faces', label: 'Kartu J-Q-K', hint: 'Ketuk gambar untuk memperbesar. Lawan juga bisa melihat desain yang kamu pakai.' },
  { id: 'backs', label: 'Belakang Kartu', hint: 'Desain kartu tertutupmu. Lawan melihatnya di kursimu.' },
  { id: 'felts', label: 'Warna Meja', hint: 'Warna kain meja di layarmu sendiri, di semua game.' },
  { id: 'frames', label: 'Bingkai Avatar', hint: 'Bingkai di sekeliling avatarmu. Terlihat oleh semua pemain.' },
];

const card = (rank: Rank, suit: Suit): Card => ({ id: `${rank}${suit}`, rank, suit });
const PREVIEW: Card[] = [card(11, 'H'), card(12, 'S'), card(13, 'H')];
const fan = (i: number) => ({ '--fan-rot': `${(i - 1) * 8}deg`, '--fan-y': `${i === 1 ? 0 : 6}px` }) as CSSProperties;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'FP';
  return parts.length === 1 ? parts[0]!.charAt(0).toUpperCase() : (parts[0]!.charAt(0) + parts[1]!.charAt(0)).toUpperCase();
}

function Preview({ item, playerName }: { item: ShopItem; playerName: string }): ReactNode {
  switch (item.category) {
    case 'faces':
      return PREVIEW.map((c, i) => (
        <PlayingCard key={c.id} card={c} size="table" faceSet={item.id as FaceSetId} style={fan(i)} />
      ));
    case 'backs':
      return [0, 1, 2].map((i) => <PlayingCard key={i} faceDown size="table" cardBack={item.id as CardBackId} style={fan(i)} />);
    case 'felts':
      return PREVIEW.slice(0, 2).map((c, i) => <PlayingCard key={c.id} card={c} size="table" style={fan(i * 2)} />);
    case 'frames':
      return (
        <span className={styles.avatar}>
          <span className={styles.avatarFace}>{initials(playerName)}</span>
          <AvatarFrame frame={item.id as FrameId} />
        </span>
      );
  }
}

export function ShopScreen({ playerName, onBack }: ShopScreenProps) {
  const cosmetics = useCosmetics();
  const dialog = useRef<HTMLDialogElement>(null);
  const [preview, setPreview] = useState<ShopItem<'faces'> | null>(null);
  const [portraitIndex, setPortraitIndex] = useState(0);
  const [category, setCategory] = useState<ShopCategory>('faces');
  const [notice, setNotice] = useState<string | null>(null);
  const active = CATEGORIES.find((c) => c.id === category)!;
  const items = SHOP_ITEMS[category] as readonly ShopItem[];

  useEffect(() => {
    if (preview) dialog.current?.showModal();
  }, [preview]);

  const buy = (item: ShopItem) => {
    const error = buyItem(item);
    if (error) {
      setNotice(error);
      return;
    }
    equipItem(item);
    playSound('finish');
    setNotice(`${item.name} dibeli dan langsung dipakai!`);
  };

  return (
    <div className={styles.screen}>
      <ScreenHeader title="Flash Poker" brand onBack={onBack} inShop />
      <main className={styles.main}>
        <section className={styles.hero}>
          <div>
            <h1 className={styles.title}>Toko kosmetik</h1>
            <p className={styles.subtitle}>
              Setiap kemenangan memberimu {DIAMONDS_PER_WIN} diamond. Tukarkan dengan tampilan baru untuk kartu, meja, atau avatar.
            </p>
          </div>
          <div className={styles.balance} role="group" aria-label={`Saldo diamond ${cosmetics.diamonds}`}>
            <DiamondIcon size={30} />
            <span><small>Diamond</small><strong>{formatDiamonds(cosmetics.diamonds)}</strong></span>
          </div>
        </section>

        <nav className={styles.tabs} aria-label="Kategori toko">
          {CATEGORIES.map((c) => (
            <Button3D
              key={c.id}
              size="sm"
              active={c.id === category}
              aria-pressed={c.id === category}
              onClick={() => {
                setCategory(c.id);
                setNotice(null);
              }}
            >
              {c.label}
            </Button3D>
          ))}
        </nav>
        <p className={styles.hint}>{active.hint}</p>

        {notice && (
          <p className={styles.notice} role="status">
            {notice}
          </p>
        )}

        <ul className={styles.grid}>
          {items.map((item) => {
            const owned = isOwned(item);
            const equipped = cosmetics.equipped[category] === item.id;
            const short = item.price - cosmetics.diamonds;
            return (
              <li key={`${category}:${item.id}`} className={`${styles.item} ${equipped ? styles.itemEquipped : ''}`}>
                <div className={styles.artwork}>
                  <div
                    className={styles.preview}
                    data-felt={category === 'felts' ? item.id : undefined}
                    aria-hidden="true"
                  >
                    <Preview item={item} playerName={playerName} />
                  </div>
                  {category === 'faces' && (
                    <button
                      className={styles.expand}
                      aria-label={`Perbesar kartu ${item.name}`}
                      aria-haspopup="dialog"
                      onClick={() => {
                        setPreview(item as ShopItem<'faces'>);
                        setPortraitIndex(0);
                      }}
                    >
                      <Expand size={16} />
                    </button>
                  )}
                </div>
                <div className={styles.info}>
                  <div className={styles.nameRow}>
                    <h2 className={styles.name}>{item.name}</h2>
                    {!equipped && (owned ? (
                      <span className={styles.tagOwned}>Dimiliki</span>
                    ) : (
                      <span className={styles.price}>
                        <DiamondIcon size={14} />
                        {item.price === 0 ? 'Gratis' : formatDiamonds(item.price)}
                      </span>
                    ))}
                  </div>
                  <p className={styles.desc}>{item.description}</p>
                  {equipped ? (
                    <Button3D size="md" block disabled>
                      Dipakai
                    </Button3D>
                  ) : owned ? (
                    <Button3D size="md" block variant="primary" onClick={() => equipItem(item)}>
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
        <dialog
          ref={dialog}
          className={styles.gallery}
          aria-labelledby="portrait-title"
          onClose={() => setPreview(null)}
          onClick={(event) => {
            if (event.target === event.currentTarget) dialog.current?.close();
          }}
        >
          {preview && (
            <div className={styles.galleryBody}>
              <header>
                <h2 id="portrait-title">{preview.name}</h2>
                <button aria-label="Tutup pratinjau" onClick={() => dialog.current?.close()}><X size={22} /></button>
              </header>
              <div className={styles.portraits}>
                {PREVIEW.map((c, i) => (
                  <div key={c.id} data-active={portraitIndex === i}>
                    <PlayingCard card={c} size="table" faceSet={preview.id} />
                  </div>
                ))}
              </div>
              <div className={styles.rankPicker} role="group" aria-label="Pilih kartu">
                {PREVIEW.map((c, i) => (
                  <button key={c.id} aria-pressed={portraitIndex === i} onClick={() => setPortraitIndex(i)}>
                    {formatRankLabel(c.rank)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </dialog>
      </main>
    </div>
  );
}
