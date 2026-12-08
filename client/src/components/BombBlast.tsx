import { useMemo, type CSSProperties } from 'react';
import styles from './BombBlast.module.css';

/** How long the blast plays before the round summary appears. */
export const BOMB_BLAST_MS = 2_600;

export interface BombBlastProps {
  bomberName: string;
  bombedName: string;
  /** Viewer's role, for the caption ("Anda kena bom!"). */
  viewerRole: 'bomber' | 'bombed' | null;
}

const SPARKS = 16;

/**
 * Explosion over the table when a single 2 is bombed: flash, shockwaves, sparks, smoke and a
 * "BOM!" title. Every player sees it because it is driven by the shared round state.
 */
export function BombBlast({ bomberName, bombedName, viewerRole }: BombBlastProps) {
  const sparks = useMemo(
    () =>
      Array.from({ length: SPARKS }, (_, i) => ({
        angle: (360 / SPARKS) * i + (i % 2 === 0 ? 6 : -6),
        distance: 120 + ((i * 37) % 90),
        delay: (i % 4) * 30,
        size: 6 + (i % 3) * 3,
      })),
    [],
  );

  const caption =
    viewerRole === 'bombed'
      ? `Anda kena bom ${bomberName}!`
      : viewerRole === 'bomber'
        ? `Anda mengebom 2 milik ${bombedName}!`
        : `${bomberName} mengebom 2 milik ${bombedName}!`;

  return (
    <div className={styles.layer} role="status" aria-label={`Bom! ${caption} Ronde selesai.`}>
      <div className={styles.flash} aria-hidden="true" />
      <div className={styles.center} aria-hidden="true">
        <span className={styles.core} />
        <span className={styles.ring} />
        <span className={`${styles.ring} ${styles.ringLate}`} />
        {sparks.map((spark, i) => (
          <span
            key={i}
            className={styles.spark}
            style={
              {
                '--a': `${spark.angle}deg`,
                '--d': `${spark.distance}px`,
                '--s': `${spark.size}px`,
                animationDelay: `${spark.delay}ms`,
              } as CSSProperties
            }
          />
        ))}
        <span className={styles.smoke} />
      </div>
      <div className={styles.titleWrap} aria-hidden="true">
        <span className={styles.title}>BOM!</span>
        <span className={styles.caption}>{caption}</span>
        <span className={styles.sub}>Ronde langsung selesai</span>
      </div>
    </div>
  );
}
