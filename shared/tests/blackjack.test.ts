import { describe, expect, it } from 'vitest';
import { formatRankLabel } from '../src/cards';
import type { Card, Rank, Suit } from '../src/types';
import {
  applyBlackjackAction,
  blackjackBasicStrategy,
  blackjackSeatPayout,
  blackjackTotal,
  createBlackjackShoe,
  dealerStep,
  finishDealer,
  getBlackjackOptions,
  startBlackjackRound,
} from '../src/blackjack';

let serial = 0;
function c(rank: Rank, suit: Suit = 'S'): Card {
  return { id: `${formatRankLabel(rank)}${suit}-${serial++}`, rank, suit };
}

/**
 * Build a shoe in deal order for one seat: p1, dealer-up, p2, dealer-hole, then extra draws.
 */
function shoeFor(p: [Card, Card], dealer: [Card, Card], extra: Card[] = []): Card[] {
  return [p[0], dealer[0], p[1], dealer[1], ...extra];
}

const bet = (amount = 100) => [{ seatIndex: 0, name: 'Tamsy', bet: amount }];

describe('totals', () => {
  it('counts aces as 11 or 1 and reports soft hands', () => {
    expect(blackjackTotal([c(14), c(9)])).toEqual({ total: 20, soft: true });
    expect(blackjackTotal([c(14), c(9), c(5)])).toEqual({ total: 15, soft: false });
    expect(blackjackTotal([c(14), c(14), c(9)])).toEqual({ total: 21, soft: true });
    expect(blackjackTotal([c(13), c(12), c(15)])).toEqual({ total: 22, soft: false });
  });

  it('builds a 6-deck shoe with unique ids', () => {
    const shoe = createBlackjackShoe(() => 0.5);
    expect(shoe).toHaveLength(312);
    expect(new Set(shoe.map((card) => card.id)).size).toBe(312);
  });
});

describe('round flow', () => {
  it('pays a natural blackjack 3:2 and skips the player turn', () => {
    const round = startBlackjackRound(shoeFor([c(14), c(13)], [c(9), c(8)]), bet(100));
    expect(round.phase).toBe('dealer_turn');
    const done = finishDealer(round);
    expect(done.seats[0]!.hands[0]!.outcome).toBe('blackjack');
    expect(blackjackSeatPayout(done.seats[0]!)).toBe(250);
    // Dealer does not draw against a lone natural.
    expect(done.dealer).toHaveLength(2);
  });

  it('settles at once when the dealer has blackjack (player natural pushes)', () => {
    const lose = startBlackjackRound(shoeFor([c(10), c(9)], [c(14), c(12)]), bet(100));
    expect(lose.phase).toBe('settled');
    expect(lose.seats[0]!.hands[0]!.outcome).toBe('lose');

    const push = startBlackjackRound(shoeFor([c(14), c(11)], [c(14), c(12)]), bet(100));
    expect(push.seats[0]!.hands[0]!.outcome).toBe('push');
    expect(blackjackSeatPayout(push.seats[0]!)).toBe(100);
  });

  it('hits, busts, and the dealer then only reveals', () => {
    let round = startBlackjackRound(shoeFor([c(10), c(6)], [c(9), c(7)], [c(13)]), bet(50));
    expect(round.turn).toBe(0);
    const res = applyBlackjackAction(round, 0, 'hit');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    round = res.round;
    expect(blackjackTotal(round.seats[0]!.hands[0]!.cards).total).toBe(26);
    expect(round.phase).toBe('dealer_turn');
    round = dealerStep(round);
    expect(round.holeRevealed).toBe(true);
    round = dealerStep(round);
    expect(round.phase).toBe('settled');
    expect(round.dealer).toHaveLength(2);
    expect(round.seats[0]!.hands[0]!.payout).toBe(0);
  });

  it('dealer draws to 17 and stands on soft 17', () => {
    // Player stands on 18; dealer 6+5=11, draws 4 → 15, draws A → 16, draws 3 → 19.
    let round = startBlackjackRound(
      shoeFor([c(10), c(8)], [c(6), c(5)], [c(4), c(14), c(3)]),
      bet(100),
    );
    const stood = applyBlackjackAction(round, 0, 'stand');
    if (!stood.ok) throw new Error(stood.error);
    round = finishDealer(stood.round);
    expect(blackjackTotal(round.dealer).total).toBe(19);
    expect(round.seats[0]!.hands[0]!.outcome).toBe('lose');

    // Dealer A+6 = soft 17 → stands.
    const soft = startBlackjackRound(shoeFor([c(10), c(8)], [c(14), c(6)]), bet(100));
    const s2 = applyBlackjackAction(soft, 0, 'stand');
    if (!s2.ok) throw new Error(s2.error);
    const fin = finishDealer(s2.round);
    expect(fin.dealer).toHaveLength(2);
    expect(fin.seats[0]!.hands[0]!.outcome).toBe('win');
    expect(fin.seats[0]!.hands[0]!.payout).toBe(200);
  });

  it('double takes one card, doubles the stake and ends the hand', () => {
    const round = startBlackjackRound(shoeFor([c(6), c(5)], [c(10), c(7)], [c(10)]), bet(100));
    expect(getBlackjackOptions(round, 0).double).toBe(true);
    const res = applyBlackjackAction(round, 0, 'double');
    if (!res.ok) throw new Error(res.error);
    expect(res.extraBet).toBe(100);
    const hand = res.round.seats[0]!.hands[0]!;
    expect(hand.bet).toBe(200);
    expect(hand.cards).toHaveLength(3);
    const done = finishDealer(res.round);
    expect(done.seats[0]!.hands[0]!.outcome).toBe('win');
    expect(done.seats[0]!.hands[0]!.payout).toBe(400);
  });

  it('splits pairs into two hands played in order; split aces get one card each', () => {
    const round = startBlackjackRound(
      shoeFor([c(8, 'S'), c(8, 'H')], [c(10), c(7)], [c(3), c(10)]),
      bet(50),
    );
    expect(getBlackjackOptions(round, 0).split).toBe(true);
    const res = applyBlackjackAction(round, 0, 'split');
    if (!res.ok) throw new Error(res.error);
    expect(res.extraBet).toBe(50);
    const seat = res.round.seats[0]!;
    expect(seat.hands).toHaveLength(2);
    expect(seat.hands.map((h) => blackjackTotal(h.cards).total)).toEqual([11, 18]);
    expect(seat.activeHand).toBe(0);

    const aces = startBlackjackRound(
      shoeFor([c(14, 'S'), c(14, 'H')], [c(10), c(7)], [c(13), c(5)]),
      bet(50),
    );
    const split = applyBlackjackAction(aces, 0, 'split');
    if (!split.ok) throw new Error(split.error);
    expect(split.round.phase).toBe('dealer_turn');
    const done = finishDealer(split.round);
    // A+K after a split is 21 but not a natural: pays 1:1.
    expect(done.seats[0]!.hands[0]!.outcome).toBe('win');
    expect(done.seats[0]!.hands[0]!.payout).toBe(100);
  });

  it('plays multiple seats in order', () => {
    const shoe = [c(10), c(9), c(10), c(7), c(9), c(10), c(8), c(13)];
    // seat A: 10,7 ; seat B: 9,9 ; dealer: 10,8
    const round = startBlackjackRound(
      [shoe[0]!, shoe[1]!, shoe[2]!, shoe[3]!, shoe[4]!, shoe[5]!],
      [
        { seatIndex: 0, name: 'A', bet: 10 },
        { seatIndex: 2, name: 'B', bet: 20 },
      ],
    );
    expect(round.turn).toBe(0);
    const a = applyBlackjackAction(round, 0, 'stand');
    if (!a.ok) throw new Error(a.error);
    expect(a.round.turn).toBe(1);
    expect(applyBlackjackAction(a.round, 0, 'hit').ok).toBe(false);
    const b = applyBlackjackAction(a.round, 1, 'stand');
    if (!b.ok) throw new Error(b.error);
    expect(b.round.phase).toBe('dealer_turn');
  });
});

describe('basic strategy', () => {
  const opts = { canDouble: true, canSplit: true };
  it.each([
    [[16, 10], 10, 'hit'],
    [[10, 6], 6, 'stand'],
    [[6, 5], 6, 'double'],
    [[14, 7], 9, 'hit'],
    [[14, 7], 2, 'stand'],
    [[8, 8], 10, 'split'],
    [[13, 13], 6, 'stand'],
  ] as const)('%j vs %i → %s', (ranks, up, expected) => {
    const hand = ranks.map((r) => c(r === 16 ? 10 : (r as Rank)));
    if (ranks[0] === 16) hand[1] = c(6);
    expect(blackjackBasicStrategy(hand, c(up as Rank), opts)).toBe(expected);
  });

  it('falls back to hit when double is not allowed', () => {
    expect(blackjackBasicStrategy([c(6), c(5)], c(6), { canDouble: false, canSplit: false })).toBe('hit');
  });
});
