import { describe, expect, it } from 'vitest';
import { formatRankLabel } from '../src/cards';
import { evaluateCombo } from '../src/combos';
import { applyPass, applyPlay, toClientGameState, type RoundState } from '../src/gameEngine';
import { chooseTimeoutAction, listSuggestedCombos } from '../src/turnTimer';
import type { Card, Rank, Suit } from '../src/types';

function card(rank: Rank, suit: Suit): Card {
  return { id: `${formatRankLabel(rank)}${suit}`, rank, suit };
}

function makeState(params: {
  hands: [Card[], Card[], Card[], Card[]];
  currentTurnSeat: number;
  lastPlayedSeat?: number | null;
  lastPlayedCards?: Card[] | null;
  twoDemoted?: boolean;
}): RoundState {
  const twoDemoted = params.twoDemoted ?? false;
  return {
    roundNumber: 1,
    suitMode: 'ranked',
    phase: 'playing',
    seats: params.hands.map((hand, seatIndex) => ({
      seatIndex,
      name: `P${seatIndex}`,
      isBot: false,
      connected: true,
      hand,
      initialHandCount: hand.length,
      hasPlayedAnyCard: true,
      passedThisTrick: false,
      cumulativeScore: 0,
    })),
    currentTurnSeat: params.currentTurnSeat,
    lastPlayedSeat: params.lastPlayedSeat ?? null,
    lastPlayedCombo: params.lastPlayedCards
      ? evaluateCombo(params.lastPlayedCards, 'ranked', twoDemoted)
      : null,
    collectThreesApplied: false,
    collectedThrees: [],
    starterReason: 'prev_winner',
    starterSeat: params.currentTurnSeat,
    roundHadBomb: false,
    twoDemoted,
    finishOrder: [],
    winnerSeat: null,
    lastActionLabel: null,
    roundSummary: null,
  };
}

const filler: Card[] = [card(9, 'D'), card(9, 'C')];

describe('chooseTimeoutAction', () => {
  it('passes when a combo is on the table', () => {
    const state = makeState({
      hands: [[card(14, 'S'), card(5, 'D')], filler, filler, filler],
      currentTurnSeat: 0,
      lastPlayedSeat: 3,
      lastPlayedCards: [card(4, 'C')],
    });
    const action = chooseTimeoutAction(state, 0);
    expect(action).toEqual({ type: 'pass' });
    expect(applyPass(state, 0).ok).toBe(true);
  });

  it('leads the lowest single card on a free turn', () => {
    const state = makeState({
      hands: [[card(15, 'D'), card(8, 'H'), card(6, 'S'), card(6, 'D')], filler, filler, filler],
      currentTurnSeat: 0,
    });
    const action = chooseTimeoutAction(state, 0);
    expect(action).toEqual({ type: 'play', cardIds: ['6D'] });
    expect(applyPlay(state, 0, ['6D']).ok).toBe(true);
  });

  it('treats 2 as the lowest card once 2 is demoted', () => {
    const state = makeState({
      hands: [[card(4, 'H'), card(15, 'C')], filler, filler, filler],
      currentTurnSeat: 0,
      twoDemoted: true,
    });
    expect(chooseTimeoutAction(state, 0)).toEqual({ type: 'play', cardIds: ['2C'] });
  });
});

describe('listSuggestedCombos', () => {
  it('orders legal responses weakest first and keeps bombs last', () => {
    const hand = [
      card(9, 'H'),
      card(9, 'S'),
      card(7, 'D'),
      card(7, 'C'),
      card(11, 'D'),
      card(11, 'C'),
      card(11, 'H'),
      card(11, 'S'),
    ];
    const suggestions = listSuggestedCombos(hand, evaluateCombo([card(6, 'D'), card(6, 'S')], 'ranked'), 'ranked');
    const labels = suggestions.map((combo) => combo.cards.map((c) => c.id).sort().join(','));
    expect(labels[0]).toBe('7C,7D');
    expect(suggestions.every((combo) => combo.type === 'pair')).toBe(true);
  });

  it('returns nothing when no combo can beat the table', () => {
    const hand = [card(3, 'D'), card(4, 'C')];
    expect(listSuggestedCombos(hand, evaluateCombo([card(15, 'S')], 'ranked'), 'ranked')).toEqual([]);
  });
});

describe('toClientGameState turn timer', () => {
  it('exposes limit and remaining time when a timer is given', () => {
    const state = makeState({ hands: [[card(5, 'D')], filler, filler, filler], currentTurnSeat: 0 });
    const client = toClientGameState(state, 0, {
      roomCode: null,
      roomPhase: 'playing',
      hostSeat: 0,
      mode: 'solo',
      turnTimer: { limitMs: 30_000, remainingMs: 12_345.6 },
    });
    expect(client.turnTimeLimitMs).toBe(30_000);
    expect(client.turnRemainingMs).toBe(12_346);
  });

  it('reports no timer by default', () => {
    const state = makeState({ hands: [[card(5, 'D')], filler, filler, filler], currentTurnSeat: 0 });
    const client = toClientGameState(state, 0, {
      roomCode: null,
      roomPhase: 'playing',
      hostSeat: 0,
      mode: 'solo',
    });
    expect(client.turnTimeLimitMs).toBeNull();
    expect(client.turnRemainingMs).toBeNull();
  });
});
