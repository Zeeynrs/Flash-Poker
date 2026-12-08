import { createDeck, shuffleDeck } from './cards';
import { comparePokerHands, evaluateBestHand, type PokerHandValue } from './holdemEval';
import type { Card } from './types';

/**
 * No-limit Texas Hold'em, one hand at a time. Pure functions: every action returns a new hand.
 * Simplification for a casual game: a short all-in raise re-opens betting like a full raise.
 */

export type HoldemStreet = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';

export type HoldemAction =
  | { type: 'fold' }
  | { type: 'check' }
  | { type: 'call' }
  /** Raise (or bet) so that this street's total bet becomes `to`. */
  | { type: 'raise'; to: number };

export interface HoldemPlayer {
  seatIndex: number;
  name: string;
  stack: number;
  hole: Card[];
  folded: boolean;
  allIn: boolean;
  /** Chips put in on the current street. */
  streetBet: number;
  /** Chips put in during the whole hand. */
  committed: number;
  needsToAct: boolean;
  lastAction: string | null;
}

export interface HoldemPot {
  amount: number;
  eligible: number[];
  winners: number[];
}

export interface HoldemResult {
  seatIndex: number;
  won: number;
  /** Best hand, only for players who reached a showdown. */
  hand: PokerHandValue | null;
}

export interface HoldemHand {
  street: HoldemStreet;
  done: boolean;
  deck: Card[];
  community: Card[];
  players: HoldemPlayer[];
  /** Table seat index of the dealer button. */
  button: number;
  smallBlind: number;
  bigBlind: number;
  currentBet: number;
  minRaise: number;
  /** Index into `players` whose turn it is, or null. */
  toAct: number | null;
  showdown: boolean;
  pots: HoldemPot[];
  results: HoldemResult[];
}

export interface HoldemSeatInput {
  seatIndex: number;
  name: string;
  stack: number;
}

export type HoldemActionResult = { ok: true; hand: HoldemHand } | { ok: false; error: string };

const canAct = (p: HoldemPlayer) => !p.folded && !p.allIn;

function clonePlayers(players: readonly HoldemPlayer[]): HoldemPlayer[] {
  return players.map((p) => ({ ...p, hole: [...p.hole] }));
}

function pay(player: HoldemPlayer, amount: number): void {
  const paid = Math.max(0, Math.min(amount, player.stack));
  player.stack -= paid;
  player.streetBet += paid;
  player.committed += paid;
  if (player.stack === 0) player.allIn = true;
}

function nextIndex(players: readonly HoldemPlayer[], from: number, test: (p: HoldemPlayer) => boolean): number | null {
  for (let step = 1; step <= players.length; step++) {
    const i = (from + step) % players.length;
    if (test(players[i]!)) return i;
  }
  return null;
}

/** Deal a new hand: post blinds and set the first player to act. */
export function startHoldemHand(params: {
  seats: readonly HoldemSeatInput[];
  button: number;
  smallBlind: number;
  bigBlind: number;
  rng?: () => number;
  deck?: Card[];
}): HoldemHand {
  const seated = [...params.seats].filter((s) => s.stack > 0).sort((a, b) => a.seatIndex - b.seatIndex);
  if (seated.length < 2) throw new Error('Need at least two players with chips');
  const deck = params.deck ? [...params.deck] : shuffleDeck(createDeck(), params.rng);

  const players: HoldemPlayer[] = seated.map((s) => ({
    seatIndex: s.seatIndex,
    name: s.name,
    stack: s.stack,
    hole: [],
    folded: false,
    allIn: false,
    streetBet: 0,
    committed: 0,
    needsToAct: true,
    lastAction: null,
  }));

  let buttonPos = players.findIndex((p) => p.seatIndex === params.button);
  if (buttonPos === -1) {
    buttonPos = players.findIndex((p) => p.seatIndex > params.button);
    if (buttonPos === -1) buttonPos = 0;
  }
  const headsUp = players.length === 2;
  const sbPos = headsUp ? buttonPos : (buttonPos + 1) % players.length;
  const bbPos = (sbPos + 1) % players.length;

  for (let round = 0; round < 2; round++) {
    for (let k = 1; k <= players.length; k++) {
      players[(buttonPos + k) % players.length]!.hole.push(deck.shift()!);
    }
  }

  pay(players[sbPos]!, params.smallBlind);
  players[sbPos]!.lastAction = `Small blind ${players[sbPos]!.streetBet}`;
  pay(players[bbPos]!, params.bigBlind);
  players[bbPos]!.lastAction = `Big blind ${players[bbPos]!.streetBet}`;
  for (const p of players) p.needsToAct = canAct(p);

  const hand: HoldemHand = {
    street: 'preflop',
    done: false,
    deck,
    community: [],
    players,
    button: players[buttonPos]!.seatIndex,
    smallBlind: params.smallBlind,
    bigBlind: params.bigBlind,
    currentBet: Math.max(...players.map((p) => p.streetBet)),
    minRaise: params.bigBlind,
    toAct: null,
    showdown: false,
    pots: [],
    results: [],
  };
  return advance(hand, bbPos);
}

export interface HoldemLegalActions {
  fold: boolean;
  check: boolean;
  /** Chips needed to call (0 when checking is possible). */
  callAmount: number;
  canRaise: boolean;
  minRaiseTo: number;
  maxRaiseTo: number;
}

export function getHoldemLegalActions(hand: HoldemHand, pos: number): HoldemLegalActions {
  const none = { fold: false, check: false, callAmount: 0, canRaise: false, minRaiseTo: 0, maxRaiseTo: 0 };
  if (hand.done || hand.toAct !== pos) return none;
  const p = hand.players[pos]!;
  const callAmount = Math.min(hand.currentBet - p.streetBet, p.stack);
  const maxRaiseTo = p.streetBet + p.stack;
  const minRaiseTo = Math.min(maxRaiseTo, (hand.currentBet === 0 ? hand.bigBlind : hand.currentBet + hand.minRaise));
  const othersCanAct = hand.players.some((o, i) => i !== pos && canAct(o));
  return {
    fold: true,
    check: p.streetBet >= hand.currentBet,
    callAmount: Math.max(0, callAmount),
    canRaise: othersCanAct && maxRaiseTo > hand.currentBet,
    minRaiseTo,
    maxRaiseTo,
  };
}

export function applyHoldemAction(hand: HoldemHand, pos: number, action: HoldemAction): HoldemActionResult {
  if (hand.done || hand.toAct !== pos) return { ok: false, error: 'Bukan giliran Anda.' };
  const legal = getHoldemLegalActions(hand, pos);
  const players = clonePlayers(hand.players);
  const p = players[pos]!;
  let currentBet = hand.currentBet;
  let minRaise = hand.minRaise;

  switch (action.type) {
    case 'fold':
      p.folded = true;
      p.lastAction = 'Fold';
      break;
    case 'check':
      if (!legal.check) return { ok: false, error: 'Tidak bisa check, ada taruhan yang harus diikuti.' };
      p.lastAction = 'Check';
      break;
    case 'call':
      if (legal.check) {
        p.lastAction = 'Check';
        break;
      }
      pay(p, legal.callAmount);
      p.lastAction = p.allIn ? `All-in ${p.streetBet}` : `Call ${p.streetBet}`;
      break;
    case 'raise': {
      const to = Math.floor(action.to);
      if (!legal.canRaise) return { ok: false, error: 'Tidak bisa raise sekarang.' };
      if (!Number.isFinite(to) || to <= currentBet || to > legal.maxRaiseTo) {
        return { ok: false, error: 'Jumlah raise tidak valid.' };
      }
      if (to < legal.minRaiseTo && to !== legal.maxRaiseTo) {
        return { ok: false, error: `Raise minimal ke ${legal.minRaiseTo}.` };
      }
      const increment = to - currentBet;
      if (increment >= minRaise) minRaise = increment;
      const wasBet = currentBet === 0;
      currentBet = to;
      pay(p, to - p.streetBet);
      p.lastAction = p.allIn ? `All-in ${p.streetBet}` : wasBet ? `Bet ${to}` : `Raise ke ${to}`;
      for (const other of players) if (other !== p && canAct(other)) other.needsToAct = true;
      break;
    }
  }
  p.needsToAct = false;

  return { ok: true, hand: advance({ ...hand, players, currentBet, minRaise }, pos) };
}

/** Find the next player to act after `from`, or close the street. */
function advance(hand: HoldemHand, from: number): HoldemHand {
  const live = hand.players.filter((p) => !p.folded);
  if (live.length === 1) return finishUncontested(hand, live[0]!);

  const next = nextIndex(
    hand.players,
    from,
    (p) => canAct(p) && (p.needsToAct || p.streetBet < hand.currentBet),
  );
  if (next !== null) return { ...hand, toAct: next };
  return closeStreet(hand);
}

function closeStreet(handIn: HoldemHand): HoldemHand {
  let hand: HoldemHand = handIn;
  // Deal the remaining streets while nobody (or only one player) can still bet.
  for (;;) {
    const players = clonePlayers(hand.players).map((p) => ({ ...p, streetBet: 0, needsToAct: canAct(p) }));
    const deck = [...hand.deck];
    const community = [...hand.community];
    let street: HoldemStreet;
    if (hand.street === 'preflop') {
      community.push(deck.shift()!, deck.shift()!, deck.shift()!);
      street = 'flop';
    } else if (hand.street === 'flop') {
      community.push(deck.shift()!);
      street = 'turn';
    } else if (hand.street === 'turn') {
      community.push(deck.shift()!);
      street = 'river';
    } else {
      return showdown({ ...hand, players, deck, community, street: 'showdown', currentBet: 0 });
    }
    for (const p of players) if (!p.folded) p.lastAction = p.allIn ? 'All-in' : null;

    hand = { ...hand, players, deck, community, street, currentBet: 0, minRaise: hand.bigBlind, toAct: null };
    const actors = players.filter(canAct).length;
    if (actors >= 2) {
      const buttonPos = players.findIndex((p) => p.seatIndex === hand.button);
      const first = nextIndex(players, buttonPos === -1 ? 0 : buttonPos, canAct);
      return { ...hand, toAct: first };
    }
  }
}

function finishUncontested(hand: HoldemHand, winner: HoldemPlayer): HoldemHand {
  const players = clonePlayers(hand.players);
  const total = players.reduce((sum, p) => sum + p.committed, 0);
  const w = players.find((p) => p.seatIndex === winner.seatIndex)!;
  w.stack += total;
  return {
    ...hand,
    players,
    done: true,
    toAct: null,
    showdown: false,
    pots: [{ amount: total, eligible: [w.seatIndex], winners: [w.seatIndex] }],
    results: players.map((p) => ({ seatIndex: p.seatIndex, won: p === w ? total : 0, hand: null })),
  };
}

function showdown(hand: HoldemHand): HoldemHand {
  const players = clonePlayers(hand.players);
  const values = new Map<number, PokerHandValue>();
  for (const p of players) {
    if (!p.folded) values.set(p.seatIndex, evaluateBestHand([...p.hole, ...hand.community]));
  }

  // Order used for odd chips: first player left of the button.
  const buttonPos = players.findIndex((p) => p.seatIndex === hand.button);
  const order = players.map((_, k) => players[(buttonPos + 1 + k) % players.length]!.seatIndex);

  const remaining = new Map(players.map((p) => [p.seatIndex, p.committed]));
  const pots: HoldemPot[] = [];
  for (;;) {
    const contenders = players.filter((p) => !p.folded && (remaining.get(p.seatIndex) ?? 0) > 0);
    if (contenders.length === 0) break;
    const level = Math.min(...contenders.map((p) => remaining.get(p.seatIndex)!));
    let amount = 0;
    for (const p of players) {
      const r = remaining.get(p.seatIndex)!;
      const take = Math.min(r, level);
      amount += take;
      remaining.set(p.seatIndex, r - take);
    }
    pots.push({ amount, eligible: contenders.map((p) => p.seatIndex), winners: [] });
  }
  // Chips from folded players above the last all-in level join the last pot.
  const leftover = [...remaining.values()].reduce((a, b) => a + b, 0);
  if (leftover > 0 && pots.length > 0) pots[pots.length - 1]!.amount += leftover;

  const won = new Map<number, number>();
  for (const pot of pots) {
    let best: PokerHandValue | null = null;
    let winners: number[] = [];
    for (const seat of pot.eligible) {
      const value = values.get(seat)!;
      const cmp = best ? comparePokerHands(value, best) : 1;
      if (cmp > 0) {
        best = value;
        winners = [seat];
      } else if (cmp === 0) {
        winners.push(seat);
      }
    }
    winners.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    pot.winners = winners;
    const share = Math.floor(pot.amount / winners.length);
    let odd = pot.amount - share * winners.length;
    for (const seat of winners) {
      won.set(seat, (won.get(seat) ?? 0) + share + (odd > 0 ? 1 : 0));
      if (odd > 0) odd--;
    }
  }

  for (const p of players) p.stack += won.get(p.seatIndex) ?? 0;
  return {
    ...hand,
    players,
    done: true,
    toAct: null,
    showdown: true,
    pots,
    results: players.map((p) => ({
      seatIndex: p.seatIndex,
      won: won.get(p.seatIndex) ?? 0,
      hand: values.get(p.seatIndex) ?? null,
    })),
  };
}

export function holdemPotTotal(hand: HoldemHand): number {
  return hand.players.reduce((sum, p) => sum + p.committed, 0);
}
