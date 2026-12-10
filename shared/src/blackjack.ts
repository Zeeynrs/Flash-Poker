import { createDeck, shuffleDeck } from './cards';
import type { Card } from './types';

/**
 * Blackjack engine: multi-deck shoe, several seats against a bot dealer (3 online).
 * House rules: dealer stands on all 17, blackjack pays 3:2, double on any first two cards,
 * split up to 4 hands (split aces receive one card each), no insurance or surrender.
 */

export const BLACKJACK_DECKS = 6;
export const BLACKJACK_MAX_HANDS_PER_SEAT = 4;
/** Reshuffle when the shoe runs this low (the "cut card"). */
export const BLACKJACK_RESHUFFLE_AT = 60;

export type BlackjackAction = 'hit' | 'stand' | 'double' | 'split';
export type BlackjackOutcome = 'blackjack' | 'win' | 'push' | 'lose';
export type BlackjackPhase = 'player_turns' | 'dealer_turn' | 'settled';

export interface BlackjackHand {
  cards: Card[];
  bet: number;
  doubled: boolean;
  fromSplit: boolean;
  splitAces: boolean;
  stood: boolean;
  outcome: BlackjackOutcome | null;
  /** Chips returned to the player when settled (stake included); 0 on a loss. */
  payout: number;
}

export interface BlackjackSeat {
  seatIndex: number;
  name: string;
  hands: BlackjackHand[];
  activeHand: number;
}

export interface BlackjackRound {
  phase: BlackjackPhase;
  shoe: Card[];
  dealer: Card[];
  holeRevealed: boolean;
  dealerBlackjack: boolean;
  seats: BlackjackSeat[];
  /** Index into `seats` (not the table seat number) whose turn it is, or null. */
  turn: number | null;
}

export interface BlackjackBet {
  seatIndex: number;
  name: string;
  bet: number;
}

export type BlackjackActionResult =
  | { ok: true; round: BlackjackRound; extraBet: number }
  | { ok: false; error: string };

/** Card value: A=11 (or 1), J/Q/K=10, '2' (rank 15 in this codebase) = 2. */
export function blackjackCardValue(card: Card): number {
  if (card.rank === 14) return 11;
  if (card.rank >= 11 && card.rank <= 13) return 10;
  if (card.rank === 15) return 2;
  return card.rank;
}

export function blackjackTotal(cards: readonly Card[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    total += blackjackCardValue(card);
    if (card.rank === 14) aces++;
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0 };
}

export function isNaturalBlackjack(hand: Pick<BlackjackHand, 'cards' | 'fromSplit'>): boolean {
  return !hand.fromSplit && hand.cards.length === 2 && blackjackTotal(hand.cards).total === 21;
}

/** A multi-deck shoe; card ids get a deck suffix so they stay unique (`AS-0`, `AS-1`, ...). */
export function createBlackjackShoe(rng: () => number = Math.random, decks = BLACKJACK_DECKS): Card[] {
  const cards: Card[] = [];
  for (let d = 0; d < decks; d++) {
    for (const card of createDeck()) cards.push({ ...card, id: `${card.id}-${d}` });
  }
  return shuffleDeck(cards, rng);
}

export function blackjackNeedsReshuffle(shoe: readonly Card[]): boolean {
  return shoe.length < BLACKJACK_RESHUFFLE_AT;
}

function isHandDone(hand: BlackjackHand): boolean {
  return hand.stood || blackjackTotal(hand.cards).total >= 21;
}

function draw(shoe: Card[]): Card {
  const card = shoe.shift();
  if (!card) throw new Error('Shoe is empty');
  return card;
}

/** Move `turn`/`activeHand` to the next unfinished hand, or hand over to the dealer. */
function advance(round: BlackjackRound): BlackjackRound {
  let turn = round.turn ?? 0;
  const seats = round.seats.map((s) => ({ ...s }));
  while (turn < seats.length) {
    const seat = seats[turn]!;
    let hand = seat.activeHand;
    while (hand < seat.hands.length && isHandDone(seat.hands[hand]!)) hand++;
    if (hand < seat.hands.length) {
      seat.activeHand = hand;
      return { ...round, seats, turn };
    }
    seat.activeHand = Math.max(0, seat.hands.length - 1);
    turn++;
    if (turn < seats.length) seats[turn] = { ...seats[turn]!, activeHand: 0 };
  }
  return { ...round, seats, turn: null, phase: 'dealer_turn' };
}

/**
 * Deal a new round: one card to each seat, one to the dealer, again, with the dealer's second
 * card face down. A dealer blackjack (peeked) settles the round immediately.
 */
export function startBlackjackRound(shoeIn: readonly Card[], bets: readonly BlackjackBet[]): BlackjackRound {
  if (bets.length === 0) throw new Error('At least one bet is required');
  const shoe = [...shoeIn];
  const hands: Card[][] = bets.map(() => []);
  const dealer: Card[] = [];
  for (let pass = 0; pass < 2; pass++) {
    for (const cards of hands) cards.push(draw(shoe));
    dealer.push(draw(shoe));
  }

  const seats: BlackjackSeat[] = bets.map((b, i) => ({
    seatIndex: b.seatIndex,
    name: b.name,
    activeHand: 0,
    hands: [
      {
        cards: hands[i]!,
        bet: b.bet,
        doubled: false,
        fromSplit: false,
        splitAces: false,
        stood: false,
        outcome: null,
        payout: 0,
      },
    ],
  }));

  const dealerBlackjack = blackjackTotal(dealer).total === 21;
  const round: BlackjackRound = {
    phase: 'player_turns',
    shoe,
    dealer,
    holeRevealed: false,
    dealerBlackjack,
    seats,
    turn: 0,
  };

  if (dealerBlackjack) {
    return settleBlackjack({ ...round, holeRevealed: true, turn: null });
  }
  return advance(round);
}

export function getBlackjackOptions(round: BlackjackRound, seatPos: number) {
  const none = { hit: false, stand: false, double: false, split: false };
  if (round.phase !== 'player_turns' || round.turn !== seatPos) return none;
  const seat = round.seats[seatPos];
  const hand = seat?.hands[seat.activeHand];
  if (!seat || !hand || isHandDone(hand)) return none;
  const firstTwo = hand.cards.length === 2;
  const pair =
    firstTwo && blackjackCardValue(hand.cards[0]!) === blackjackCardValue(hand.cards[1]!);
  return {
    hit: !hand.splitAces,
    stand: true,
    double: firstTwo && !hand.splitAces,
    split: pair && seat.hands.length < BLACKJACK_MAX_HANDS_PER_SEAT && !hand.splitAces,
  };
}

/**
 * Apply a player action for the seat at position `seatPos` in `round.seats`.
 * `extraBet` is the additional stake the caller must take from the player (double / split).
 */
export function applyBlackjackAction(
  round: BlackjackRound,
  seatPos: number,
  action: BlackjackAction,
): BlackjackActionResult {
  if (round.phase !== 'player_turns' || round.turn !== seatPos) {
    return { ok: false, error: 'Bukan giliran Anda.' };
  }
  const options = getBlackjackOptions(round, seatPos);
  if (!options[action]) {
    return { ok: false, error: 'Aksi itu tidak bisa dilakukan sekarang.' };
  }

  const shoe = [...round.shoe];
  const seats = round.seats.map((s) => ({ ...s, hands: s.hands.map((h) => ({ ...h, cards: [...h.cards] })) }));
  const seat = seats[seatPos]!;
  const hand = seat.hands[seat.activeHand]!;
  let extraBet = 0;

  switch (action) {
    case 'hit':
      hand.cards.push(draw(shoe));
      break;
    case 'stand':
      hand.stood = true;
      break;
    case 'double':
      extraBet = hand.bet;
      hand.bet *= 2;
      hand.doubled = true;
      hand.cards.push(draw(shoe));
      hand.stood = true;
      break;
    case 'split': {
      extraBet = hand.bet;
      const aces = hand.cards[0]!.rank === 14;
      const [first, second] = hand.cards as [Card, Card];
      const make = (card: Card): BlackjackHand => ({
        cards: [card, draw(shoe)],
        bet: hand.bet,
        doubled: false,
        fromSplit: true,
        splitAces: aces,
        stood: aces,
        outcome: null,
        payout: 0,
      });
      seat.hands.splice(seat.activeHand, 1, make(first), make(second));
      break;
    }
  }

  return { ok: true, round: advance({ ...round, shoe, seats }), extraBet };
}

/** Whether the dealer still has to draw: only if some hand is alive and is not a natural. */
function dealerMustPlay(round: BlackjackRound): boolean {
  return round.seats.some((seat) =>
    seat.hands.some((hand) => blackjackTotal(hand.cards).total <= 21 && !isNaturalBlackjack(hand)),
  );
}

/**
 * One dealer step, so the UI can animate it: reveal the hole card, then draw one card at a time
 * until 17 or more (stands on soft 17), then settle.
 */
export function dealerStep(round: BlackjackRound): BlackjackRound {
  if (round.phase !== 'dealer_turn') return round;
  if (!round.holeRevealed) return { ...round, holeRevealed: true };
  if (dealerMustPlay(round) && blackjackTotal(round.dealer).total < 17) {
    const shoe = [...round.shoe];
    return { ...round, shoe, dealer: [...round.dealer, draw(shoe)] };
  }
  return settleBlackjack(round);
}

/** Run the dealer to the end (used by bots/servers that do not animate). */
export function finishDealer(round: BlackjackRound): BlackjackRound {
  let current = round;
  for (let guard = 0; guard < 30 && current.phase === 'dealer_turn'; guard++) {
    current = dealerStep(current);
  }
  return current;
}

export function settleBlackjack(round: BlackjackRound): BlackjackRound {
  const dealerTotal = blackjackTotal(round.dealer).total;
  const dealerBust = dealerTotal > 21;
  const seats = round.seats.map((seat) => ({
    ...seat,
    hands: seat.hands.map((hand) => {
      const total = blackjackTotal(hand.cards).total;
      let outcome: BlackjackOutcome;
      if (total > 21) outcome = 'lose';
      else if (isNaturalBlackjack(hand)) outcome = round.dealerBlackjack ? 'push' : 'blackjack';
      else if (round.dealerBlackjack) outcome = 'lose';
      else if (dealerBust || total > dealerTotal) outcome = 'win';
      else if (total === dealerTotal) outcome = 'push';
      else outcome = 'lose';
      const payout =
        outcome === 'blackjack'
          ? hand.bet + Math.floor(hand.bet * 1.5)
          : outcome === 'win'
            ? hand.bet * 2
            : outcome === 'push'
              ? hand.bet
              : 0;
      return { ...hand, outcome, payout };
    }),
  }));
  return { ...round, seats, phase: 'settled', holeRevealed: true, turn: null };
}

export function blackjackSeatPayout(seat: BlackjackSeat): number {
  return seat.hands.reduce((sum, hand) => sum + hand.payout, 0);
}

/**
 * Basic strategy (multi-deck, dealer stands on soft 17, double after split allowed).
 * Used for the "saran" hint and by bot players.
 */
export function blackjackBasicStrategy(
  hand: readonly Card[],
  dealerUp: Card,
  options: { canDouble: boolean; canSplit: boolean },
): BlackjackAction {
  const up = blackjackCardValue(dealerUp);
  const { total, soft } = blackjackTotal(hand);
  const dbl = (otherwise: BlackjackAction): BlackjackAction => (options.canDouble ? 'double' : otherwise);

  const isPair =
    hand.length === 2 && blackjackCardValue(hand[0]!) === blackjackCardValue(hand[1]!);
  if (options.canSplit && isPair) {
    const v = blackjackCardValue(hand[0]!);
    if (v === 11 || v === 8) return 'split';
    if (v === 9 && up !== 7 && up !== 10 && up !== 11) return 'split';
    if ((v === 7 || v === 2 || v === 3) && up <= 7) return 'split';
    if (v === 6 && up <= 6) return 'split';
    if (v === 4 && (up === 5 || up === 6)) return 'split';
  }

  if (soft && total <= 21) {
    if (total >= 20) return 'stand';
    if (total === 19) return up === 6 ? dbl('stand') : 'stand';
    if (total === 18) {
      if (up >= 3 && up <= 6) return dbl('stand');
      if (up === 2 || up === 7 || up === 8) return 'stand';
      return 'hit';
    }
    if (total === 17) return up >= 3 && up <= 6 ? dbl('hit') : 'hit';
    if (total >= 15) return up >= 4 && up <= 6 ? dbl('hit') : 'hit';
    return up >= 5 && up <= 6 ? dbl('hit') : 'hit';
  }

  if (total >= 17) return 'stand';
  if (total >= 13) return up <= 6 ? 'stand' : 'hit';
  if (total === 12) return up >= 4 && up <= 6 ? 'stand' : 'hit';
  if (total === 11) return up === 11 ? 'hit' : dbl('hit');
  if (total === 10) return up <= 9 ? dbl('hit') : 'hit';
  if (total === 9) return up >= 3 && up <= 6 ? dbl('hit') : 'hit';
  return 'hit';
}
