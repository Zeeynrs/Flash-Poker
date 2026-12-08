import { describe, expect, it } from 'vitest';
import type { ClientGameState, Combo } from '@capsa/shared';
import {
  getCardScatterTransform,
  getRelativeSeatDirection,
  updateTrickPile,
  type TrickPileEntry,
} from '../src/components/thrownPile';

function makeCombo(cardIds: string[]): Combo {
  return {
    type: cardIds.length === 1 ? 'single' : 'pair',
    cards: cardIds.map((id) => ({
      id,
      rank: 7,
      suit: id.endsWith('S') ? 'S' : id.endsWith('H') ? 'H' : 'D',
    })),
    primaryRank: 7,
    primarySuit: 'S',
    tieBreakerRanks: [7],
  };
}

function makeState(overrides: Partial<ClientGameState>): ClientGameState {
  return {
    mode: 'solo',
    roomCode: null,
    roomPhase: 'playing',
    hostSeat: 0,
    viewerSeatIndex: 0,
    suitMode: 'ranked',
    roundNumber: 1,
    phase: 'playing',
    seats: [],
    hand: [],
    currentTurnSeat: 0,
    lastPlayedSeat: null,
    lastPlayedCombo: null,
    collectThreesApplied: false,
    collectedThrees: [],
    starterReason: '3S',
    starterSeat: 0,
    roundHadBomb: false,
    twoDemoted: false,
    finishOrder: [],
    winnerSeat: null,
    lastActionLabel: null,
    roundSummary: null,
    ...overrides,
  };
}

describe('thrownPile helpers', () => {
  it('maps relative seat directions clockwise from viewer', () => {
    expect(getRelativeSeatDirection(0, 0)).toBe('bottom');
    expect(getRelativeSeatDirection(1, 0)).toBe('left');
    expect(getRelativeSeatDirection(2, 0)).toBe('top');
    expect(getRelativeSeatDirection(3, 0)).toBe('right');
    expect(getRelativeSeatDirection(0, 2)).toBe('top');
  });

  it('produces deterministic non-straight scatter angles and entry vectors', () => {
    const first = getCardScatterTransform('7S', 0, 0, 2, 'bottom', true);
    const sameAgain = getCardScatterTransform('7S', 0, 0, 2, 'bottom', true);
    const secondCard = getCardScatterTransform('7H', 0, 1, 2, 'bottom', true);
    const leftPlay = getCardScatterTransform('8D', 1, 0, 1, 'left', true);

    expect(first).toEqual(sameAgain);
    expect(first.rotateDeg).not.toBe(0);
    expect(Math.abs(first.rotateDeg)).toBeLessThanOrEqual(13);
    expect(secondCard.rotateDeg).not.toBe(first.rotateDeg);
    expect(leftPlay.fromX).toBeLessThan(0);
    expect(first.fromY).toBeGreaterThan(0);
  });

  it('keeps older trick plays in the messy pile and resets when table clears or round changes', () => {
    let pile: TrickPileEntry[] = [];

    const state1 = makeState({
      roundNumber: 1,
      lastPlayedSeat: 0,
      lastPlayedCombo: makeCombo(['7D']),
    });
    pile = updateTrickPile(pile, state1);
    expect(pile).toHaveLength(1);
    expect(pile[0]?.playIndex).toBe(0);

    // Same state re-render must not duplicate entry.
    pile = updateTrickPile(pile, state1);
    expect(pile).toHaveLength(1);

    const state2 = makeState({
      roundNumber: 1,
      lastPlayedSeat: 1,
      lastPlayedCombo: makeCombo(['9S']),
    });
    pile = updateTrickPile(pile, state2);
    expect(pile).toHaveLength(2);
    expect(pile[0]?.combo.cards[0]?.id).toBe('7D');
    expect(pile[1]?.combo.cards[0]?.id).toBe('9S');
    expect(pile[1]?.playIndex).toBe(1);

    // New round with immediate combo clears prior round pile.
    const nextRoundState = makeState({
      roundNumber: 2,
      lastPlayedSeat: 2,
      lastPlayedCombo: makeCombo(['KS']),
    });
    pile = updateTrickPile(pile, nextRoundState);
    expect(pile).toHaveLength(1);
    expect(pile[0]?.combo.cards[0]?.id).toBe('KS');

    // Empty table clears the pile.
    pile = updateTrickPile(
      pile,
      makeState({ roundNumber: 2, lastPlayedSeat: null, lastPlayedCombo: null }),
    );
    expect(pile).toHaveLength(0);
  });
});
