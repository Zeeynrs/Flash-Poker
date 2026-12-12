import { memo } from 'react';
import type { FaceSetId, Suit } from '@capsa/shared';
import { Royal } from './portraits/Royal';
import { Animals } from './portraits/Animals';
import { Wayang } from './portraits/Wayang';
import { Neon } from './portraits/Neon';
import type { FaceRank } from './portraits/Motifs';

export type { FaceSetId, FaceRank };

export function isFaceRank(rank: number): rank is FaceRank {
  return rank === 11 || rank === 12 || rank === 13;
}

const sets = { kerajaan: Royal, hewan: Animals, wayang: Wayang, neon: Neon };

interface FaceArtProps {
  set: Exclude<FaceSetId, 'klasik'>;
  rank: FaceRank;
  suit: Suit;
  className?: string;
}

// Keep the upper left and lower right clear for the indices drawn by PlayingCard.
export const FaceArt = memo(function FaceArt({ set, rank, suit, className }: FaceArtProps) {
  const Portrait = sets[set];
  return (
    <span className={className} aria-hidden="true">
      <svg viewBox="0 0 120 176" preserveAspectRatio="none" strokeLinejoin="round" strokeLinecap="round">
        <Portrait rank={rank} suit={suit} red={suit === 'H' || suit === 'D'} />
      </svg>
    </span>
  );
});
