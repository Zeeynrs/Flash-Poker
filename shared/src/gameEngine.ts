import {
  CARD_3_SPADE_ID,
  createDeck,
  shuffleDeck,
  sortCardsByRank,
} from './cards';
import {
  canBeatCombo,
  describeCombo,
  doesPlayDemoteTwo,
  evaluateCombo,
  isBombCut,
  leavesTwoForLast,
} from './combos';
import type {
  Card,
  ClientGameState,
  Combo,
  RoomPhase,
  RoundEndPlayerResult,
  RoundEndSummary,
  RoundPhase,
  SeatSnapshot,
  SuitMode,
} from './types';

export interface RoundSeatInternal {
  seatIndex: number;
  name: string;
  isBot: boolean;
  connected: boolean;
  temporaryBot?: boolean;
  hand: Card[];
  initialHandCount: number;
  hasPlayedAnyCard: boolean;
  passedThisTrick: boolean;
  cumulativeScore: number;
}

export interface RoundState {
  roundNumber: number;
  suitMode: SuitMode;
  phase: RoundPhase;
  seats: RoundSeatInternal[];
  currentTurnSeat: number;
  lastPlayedSeat: number | null;
  lastPlayedCombo: Combo | null;
  collectThreesApplied: boolean;
  collectedThrees: { seatIndex: number; cards: Card[] }[];
  starterReason: '3S' | 'prev_winner';
  starterSeat: number;
  roundHadBomb: boolean;
  twoDemoted: boolean;
  finishOrder: number[];
  winnerSeat: number | null;
  lastActionLabel: string | null;
  roundSummary: RoundEndSummary | null;
}

export interface CreateRoundSeatConfig {
  name: string;
  isBot: boolean;
  connected: boolean;
  cumulativeScore: number;
  temporaryBot?: boolean;
}

export interface CreateRoundParams {
  roundNumber: number;
  suitMode: SuitMode;
  seatConfigs: CreateRoundSeatConfig[];
  shouldCollectThrees: boolean;
  forcedStarterSeat?: number;
  fixedDeck?: Card[];
  rng?: () => number;
}

export type PlayActionResult =
  | { ok: true; state: RoundState; bombed: boolean }
  | { ok: false; error: string };

export type PassActionResult =
  | { ok: true; state: RoundState }
  | { ok: false; error: string };

const SEAT_COUNT = 4;
const CARDS_PER_SEAT = 13;
const FULL_DECK_SIZE = SEAT_COUNT * CARDS_PER_SEAT;
/** Rank value of a 2 (the highest card in Capsa). */
const RANK_TWO = 15;
const MAX_REDEALS = 50;

/** Shown at the start of a round whose first deal gave one player all four 2s. */
export const FOUR_TWOS_REDEAL_LABEL = 'Kartu dibagi ulang: ada pemain yang mendapat empat kartu 2';

/** True when dealing `deck` in 13-card blocks would give one seat all four 2s. */
export function dealtHasAllFourTwos(deck: readonly Card[]): boolean {
  for (let seatIndex = 0; seatIndex < SEAT_COUNT; seatIndex++) {
    const start = seatIndex * CARDS_PER_SEAT;
    let twos = 0;
    for (const card of deck.slice(start, start + CARDS_PER_SEAT)) {
      if (card.rank === RANK_TWO) twos++;
    }
    if (twos === 4) return true;
  }
  return false;
}

/** Swap one 2 out of the hand holding all four with the first other card of the next hand. */
function breakUpFourTwos(deck: readonly Card[]): Card[] {
  const next = [...deck];
  for (let seatIndex = 0; seatIndex < SEAT_COUNT; seatIndex++) {
    const start = seatIndex * CARDS_PER_SEAT;
    const hand = next.slice(start, start + CARDS_PER_SEAT);
    if (hand.filter((c) => c.rank === RANK_TWO).length !== 4) continue;
    const twoAt = start + hand.findIndex((c) => c.rank === RANK_TWO);
    const otherStart = ((seatIndex + 1) % SEAT_COUNT) * CARDS_PER_SEAT;
    const otherHand = next.slice(otherStart, otherStart + CARDS_PER_SEAT);
    const otherAt = otherStart + otherHand.findIndex((c) => c.rank !== RANK_TWO);
    [next[twoAt], next[otherAt]] = [next[otherAt]!, next[twoAt]!];
    break;
  }
  return next;
}

function cloneCard(card: Card): Card {
  return { ...card };
}

function cloneCombo(combo: Combo): Combo {
  return {
    ...combo,
    cards: combo.cards.map(cloneCard),
    tieBreakerRanks: [...combo.tieBreakerRanks],
  };
}

function findNextActiveSeat(seats: readonly RoundSeatInternal[], fromSeat: number): number {
  for (let offset = 1; offset <= seats.length; offset++) {
    const candidateIndex = (fromSeat + offset) % seats.length;
    const candidateSeat = seats[candidateIndex];
    if (candidateSeat && candidateSeat.hand.length > 0 && !candidateSeat.passedThisTrick) {
      return candidateIndex;
    }
  }
  return fromSeat;
}

function resolveCardsFromHand(hand: readonly Card[], cardIds: readonly string[]): Card[] | null {
  const byId = new Map<string, Card>();
  for (const card of hand) {
    byId.set(card.id, card);
  }

  const seen = new Set<string>();
  const selected: Card[] = [];
  for (const id of cardIds) {
    if (seen.has(id)) {
      return null;
    }
    const card = byId.get(id);
    if (!card) {
      return null;
    }
    seen.add(id);
    selected.push(card);
  }

  return selected;
}

/**
 * Create an initial deterministic `RoundState` for a 4-player Capsa Banting round.
 */
export function createRoundState(params: CreateRoundParams): RoundState {
  if (params.seatConfigs.length !== SEAT_COUNT) {
    throw new Error(`Expected ${SEAT_COUNT} seatConfigs, received ${params.seatConfigs.length}.`);
  }

  let deck = params.fixedDeck
    ? params.fixedDeck.map(cloneCard)
    : shuffleDeck(createDeck(), params.rng);

  // House rule: nobody may be dealt all four 2s. Such a deal is void and the cards are shuffled
  // and dealt again straight away. (A fixed deck is used as given: tests set up exact hands.)
  let redealt = false;
  if (!params.fixedDeck) {
    for (let attempt = 0; attempt < MAX_REDEALS && dealtHasAllFourTwos(deck); attempt++) {
      deck = shuffleDeck(createDeck(), params.rng);
      redealt = true;
    }
    if (dealtHasAllFourTwos(deck)) {
      // Only reachable with a degenerate rng that keeps producing the same deal.
      deck = breakUpFourTwos(deck);
      redealt = true;
    }
  }

  if (deck.length !== FULL_DECK_SIZE) {
    throw new Error(`Expected a ${FULL_DECK_SIZE}-card deck, received ${deck.length}.`);
  }
  if (new Set(deck.map((card) => card.id)).size !== FULL_DECK_SIZE) {
    throw new Error('Deck contains duplicate card IDs.');
  }

  const dealtHands: Card[][] = [];
  for (let seatIndex = 0; seatIndex < SEAT_COUNT; seatIndex++) {
    const start = seatIndex * CARDS_PER_SEAT;
    dealtHands.push(deck.slice(start, start + CARDS_PER_SEAT));
  }

  const collectedThrees: { seatIndex: number; cards: Card[] }[] = [];
  let starterSeat: number;
  let starterReason: '3S' | 'prev_winner';

  if (params.shouldCollectThrees) {
    const threeSpadeSeat = dealtHands.findIndex((hand) =>
      hand.some((card) => card.id === CARD_3_SPADE_ID),
    );
    if (threeSpadeSeat === -1) {
      throw new Error(`Card ${CARD_3_SPADE_ID} was not found in dealt hands.`);
    }
    starterSeat = threeSpadeSeat;
    starterReason = '3S';
  } else {
    const forced = params.forcedStarterSeat ?? 0;
    if (!Number.isInteger(forced) || forced < 0 || forced >= SEAT_COUNT) {
      throw new Error(`Invalid forcedStarterSeat: ${forced}.`);
    }
    starterSeat = forced;
    starterReason = 'prev_winner';
  }

  const seats: RoundSeatInternal[] = params.seatConfigs.map((cfg, seatIndex) => {
    const rawHand = dealtHands[seatIndex] ?? [];
    let finalHand: Card[];

    if (params.shouldCollectThrees) {
      const threes = sortCardsByRank(rawHand.filter((card) => card.rank === 3));
      if (threes.length > 0) {
        collectedThrees.push({ seatIndex, cards: threes });
      }
      finalHand = sortCardsByRank(rawHand.filter((card) => card.rank !== 3));
    } else {
      finalHand = sortCardsByRank(rawHand);
    }

    const seat: RoundSeatInternal = {
      seatIndex,
      name: cfg.name,
      isBot: cfg.isBot,
      connected: cfg.connected,
      hand: finalHand,
      initialHandCount: finalHand.length,
      hasPlayedAnyCard: false,
      passedThisTrick: false,
      cumulativeScore: cfg.cumulativeScore,
    };

    if (cfg.temporaryBot !== undefined) {
      seat.temporaryBot = cfg.temporaryBot;
    }

    return seat;
  });

  return {
    roundNumber: params.roundNumber,
    suitMode: params.suitMode,
    phase: 'playing',
    seats,
    currentTurnSeat: starterSeat,
    lastPlayedSeat: null,
    lastPlayedCombo: null,
    collectThreesApplied: params.shouldCollectThrees,
    collectedThrees,
    starterReason,
    starterSeat,
    roundHadBomb: false,
    twoDemoted: false,
    finishOrder: [],
    winnerSeat: null,
    lastActionLabel: redealt ? FOUR_TWOS_REDEAL_LABEL : null,
    roundSummary: null,
  };
}

const RANK_SCORE_DELTAS: Record<1 | 2 | 3 | 4, number> = {
  1: 2,
  2: 1,
  3: 0,
  4: -1,
};

/**
 * Compute end-of-round finish rankings and fixed rank scores (+2, +1, 0, -1).
 */
export function calculateRoundPenalties(
  seats: readonly RoundSeatInternal[],
  finishOrder: readonly number[],
  meta?: { roundNumber?: number; roundHadBomb?: boolean; twoDemoted?: boolean },
): RoundEndSummary {
  const winnerSeat = finishOrder[0];
  const winner = winnerSeat !== undefined ? seats[winnerSeat] : undefined;
  if (winnerSeat === undefined || !winner) {
    throw new Error(`Invalid finishOrder: ${finishOrder.join(',')}.`);
  }

  const rankBySeat = new Map<number, 1 | 2 | 3 | 4>();
  finishOrder.forEach((seatIndex, idx) => {
    const rank = (idx + 1) as 1 | 2 | 3 | 4;
    if (rank >= 1 && rank <= 4) {
      rankBySeat.set(seatIndex, rank);
    }
  });
  for (const seat of seats) {
    if (!rankBySeat.has(seat.seatIndex)) {
      rankBySeat.set(seat.seatIndex, 4);
    }
  }

  const results: RoundEndPlayerResult[] = seats.map((seat) => {
    const finishRank = rankBySeat.get(seat.seatIndex) ?? 4;
    const roundDelta = RANK_SCORE_DELTAS[finishRank];
    const remainingCards = sortCardsByRank(seat.hand, meta?.twoDemoted ?? false).map(cloneCard);
    return {
      seatIndex: seat.seatIndex,
      name: seat.name,
      isBot: seat.isBot,
      finishRank,
      remainingCards,
      remainingCount: remainingCards.length,
      multiplier: 0,
      roundDelta,
      cumulativeScore: seat.cumulativeScore + roundDelta,
    };
  });

  return {
    roundNumber: meta?.roundNumber ?? 1,
    winnerSeat,
    winnerName: winner.name,
    roundHadBomb: meta?.roundHadBomb ?? false,
    results,
  };
}

/** Score change for the player who bombed a single 2 (the round ends right away). */
export const BOMBER_SCORE = 1;
/** Score change for the player whose single 2 was bombed. */
export const BOMBED_SCORE = -1;

/**
 * Scores for a round that ended because a single 2 was bombed: the bombed player loses (-1), the
 * bomber gains (+1), players who already finished keep their place score, everyone else gets 0.
 */
export function calculateBombPenalties(
  seats: readonly RoundSeatInternal[],
  finishOrder: readonly number[],
  bomberSeat: number,
  bombedSeat: number,
  meta?: { roundNumber?: number; twoDemoted?: boolean },
): RoundEndSummary {
  const rankOf = (seatIndex: number): 1 | 2 | 3 | 4 | null => {
    const idx = finishOrder.indexOf(seatIndex);
    return idx === -1 ? null : ((idx + 1) as 1 | 2 | 3 | 4);
  };

  const results: RoundEndPlayerResult[] = seats.map((seat) => {
    let finishRank = rankOf(seat.seatIndex);
    let bombRole: RoundEndPlayerResult['bombRole'] = null;
    let roundDelta = finishRank !== null ? RANK_SCORE_DELTAS[finishRank] : 0;
    if (seat.seatIndex === bomberSeat) {
      bombRole = 'bomber';
      roundDelta = Math.max(BOMBER_SCORE, roundDelta);
    } else if (seat.seatIndex === bombedSeat) {
      bombRole = 'bombed';
      finishRank = 4;
      roundDelta = BOMBED_SCORE;
    }
    const remainingCards = sortCardsByRank(seat.hand, meta?.twoDemoted ?? false).map(cloneCard);
    return {
      seatIndex: seat.seatIndex,
      name: seat.name,
      isBot: seat.isBot,
      finishRank,
      bombRole,
      remainingCards,
      remainingCount: remainingCards.length,
      multiplier: 0,
      roundDelta,
      cumulativeScore: seat.cumulativeScore + roundDelta,
    };
  });

  const winnerSeat = finishOrder[0] ?? bomberSeat;
  return {
    roundNumber: meta?.roundNumber ?? 1,
    winnerSeat,
    winnerName: seats[winnerSeat]?.name ?? 'Pemain',
    roundHadBomb: true,
    bombEnd: { bomberSeat, bombedSeat },
    results,
  };
}

function validateActiveTurnSeat(
  state: RoundState,
  seatIndex: number,
): { ok: true; seat: RoundSeatInternal } | { ok: false; error: string } {
  if (state.phase !== 'playing') {
    return { ok: false, error: 'Ronde sudah selesai.' };
  }

  const seat = state.seats[seatIndex];
  if (!seat) {
    return { ok: false, error: 'Kursi tidak valid.' };
  }

  if (seat.hand.length === 0) {
    return { ok: false, error: 'Pemain sudah selesai di ronde ini.' };
  }

  if (seatIndex !== state.currentTurnSeat) {
    return { ok: false, error: 'Bukan giliran Anda.' };
  }

  if (seat.passedThisTrick) {
    return { ok: false, error: 'Anda sudah pass pada trik ini.' };
  }

  return { ok: true, seat };
}

/**
 * Validate and apply a play action for `seatIndex` with `cardIds`, returning a new `RoundState`.
 */
export function applyPlay(
  state: RoundState,
  seatIndex: number,
  cardIds: readonly string[],
): PlayActionResult {
  const turnCheck = validateActiveTurnSeat(state, seatIndex);
  if (!turnCheck.ok) {
    return turnCheck;
  }
  const { seat } = turnCheck;

  if (cardIds.length === 0) {
    return { ok: false, error: 'Pilih minimal satu kartu untuk dimainkan.' };
  }

  const selectedCards = resolveCardsFromHand(seat.hand, cardIds);
  if (!selectedCards) {
    return { ok: false, error: 'Kartu tidak valid atau tidak ada di tangan Anda.' };
  }

  const combo = evaluateCombo(selectedCards, state.suitMode, state.twoDemoted);
  if (!combo) {
    return { ok: false, error: 'Kombinasi kartu tidak valid.' };
  }

  if (leavesTwoForLast(seat.hand, selectedCards, state.twoDemoted)) {
    return { ok: false, error: 'Kartu 2 tidak boleh disisakan di akhir — mainkan kartu 2 lebih dulu.' };
  }

  let bombed = false;
  if (state.lastPlayedCombo !== null) {
    if (!canBeatCombo(combo, state.lastPlayedCombo, state.suitMode, state.twoDemoted)) {
      return {
        ok: false,
        error: 'Kombinasi tidak cukup kuat untuk mengalahkan kartu di meja.',
      };
    }
    bombed = isBombCut(combo, state.lastPlayedCombo, state.twoDemoted);
  }

  const playedIdSet = new Set(cardIds);
  const nextHand = seat.hand.filter((card) => !playedIdSet.has(card.id));
  const nextRoundHadBomb = state.roundHadBomb || bombed;
  const demotedNow = !state.twoDemoted && doesPlayDemoteTwo(combo);
  const nextTwoDemoted = state.twoDemoted || demotedNow;
  const baseLabel = `${seat.name}: ${describeCombo(combo, state.twoDemoted)}`;
  const actionLabel = demotedNow ? `${baseLabel} · 2 turun jadi terkecil!` : baseLabel;

  const updatedSeats: RoundSeatInternal[] = state.seats.map((s) => {
    const rawHand = s.seatIndex === seatIndex ? nextHand : s.hand;
    const hand = demotedNow ? sortCardsByRank(rawHand, true) : [...rawHand];
    return s.seatIndex === seatIndex
      ? {
          ...s,
          hand,
          hasPlayedAnyCard: true,
        }
      : { ...s, hand };
  });

  // Bombing a single 2 ends the round on the spot: the bombed player loses.
  if (bombed && state.lastPlayedSeat !== null) {
    const bombedSeat = state.lastPlayedSeat;
    const finishOrder = nextHand.length === 0 ? [...state.finishOrder, seatIndex] : [...state.finishOrder];
    const roundSummary = calculateBombPenalties(updatedSeats, finishOrder, seatIndex, bombedSeat, {
      roundNumber: state.roundNumber,
      twoDemoted: nextTwoDemoted,
    });
    const scoreBySeat = new Map<number, number>(
      roundSummary.results.map((r) => [r.seatIndex, r.cumulativeScore]),
    );
    const bombedName = state.seats[bombedSeat]?.name ?? 'Pemain';
    return {
      ok: true,
      bombed,
      state: {
        ...state,
        phase: 'round_end',
        seats: updatedSeats.map((s) => ({
          ...s,
          cumulativeScore: scoreBySeat.get(s.seatIndex) ?? s.cumulativeScore,
        })),
        lastPlayedSeat: seatIndex,
        lastPlayedCombo: combo,
        roundHadBomb: true,
        twoDemoted: nextTwoDemoted,
        finishOrder,
        winnerSeat: roundSummary.winnerSeat,
        lastActionLabel: `${seat.name} mengebom 2 milik ${bombedName}! Ronde selesai`,
        roundSummary,
      },
    };
  }

  if (nextHand.length === 0) {
    const nextFinishOrder = [...state.finishOrder, seatIndex];
    const remainingActiveSeats = updatedSeats.filter((s) => s.hand.length > 0);

    if (remainingActiveSeats.length <= 1) {
      const fullOrder = [
        ...nextFinishOrder,
        ...remainingActiveSeats.map((s) => s.seatIndex),
      ];
      const roundSummary = calculateRoundPenalties(updatedSeats, fullOrder, {
        roundNumber: state.roundNumber,
        roundHadBomb: nextRoundHadBomb,
        twoDemoted: nextTwoDemoted,
      });
      const scoreBySeat = new Map<number, number>(
        roundSummary.results.map((r) => [r.seatIndex, r.cumulativeScore]),
      );
      const finalizedSeats = updatedSeats.map((s) => ({
        ...s,
        cumulativeScore: scoreBySeat.get(s.seatIndex) ?? s.cumulativeScore,
      }));

      return {
        ok: true,
        bombed,
        state: {
          ...state,
          phase: 'round_end',
          seats: finalizedSeats,
          lastPlayedSeat: seatIndex,
          lastPlayedCombo: combo,
          roundHadBomb: nextRoundHadBomb,
          twoDemoted: nextTwoDemoted,
          finishOrder: nextFinishOrder,
          winnerSeat: fullOrder[0] ?? seatIndex,
          lastActionLabel: actionLabel,
          roundSummary,
        },
      };
    }

    // Finisher's closing play ends the trick immediately so the next active seat clockwise plays freely
    const resetSeats = updatedSeats.map((s) => ({
      ...s,
      passedThisTrick: false,
    }));
    const nextTurnSeat = findNextActiveSeat(resetSeats, seatIndex);
    const nextTurnName = resetSeats[nextTurnSeat]?.name ?? 'Pemain';

    return {
      ok: true,
      bombed,
      state: {
        ...state,
        seats: resetSeats,
        currentTurnSeat: nextTurnSeat,
        lastPlayedSeat: null,
        lastPlayedCombo: null,
        roundHadBomb: nextRoundHadBomb,
        twoDemoted: nextTwoDemoted,
        finishOrder: nextFinishOrder,
        lastActionLabel: `${seat.name} Juara ${nextFinishOrder.length}! Giliran bebas ${nextTurnName}`,
      },
    };
  }

  const nextTurnSeat = findNextActiveSeat(updatedSeats, seatIndex);

  return {
    ok: true,
    bombed,
    state: {
      ...state,
      seats: updatedSeats,
      currentTurnSeat: nextTurnSeat,
      lastPlayedSeat: seatIndex,
      lastPlayedCombo: combo,
      roundHadBomb: nextRoundHadBomb,
      twoDemoted: nextTwoDemoted,
      lastActionLabel: actionLabel,
    },
  };
}

/**
 * Validate and apply a pass action for `seatIndex`, resetting the trick if all other players passed.
 */
export function applyPass(state: RoundState, seatIndex: number): PassActionResult {
  const turnCheck = validateActiveTurnSeat(state, seatIndex);
  if (!turnCheck.ok) {
    return turnCheck;
  }
  const { seat } = turnCheck;

  if (state.lastPlayedCombo === null || state.lastPlayedSeat === null) {
    return { ok: false, error: 'Tidak bisa pass saat memegang giliran bebas.' };
  }

  const updatedSeats: RoundSeatInternal[] = state.seats.map((s) =>
    s.seatIndex === seatIndex ? { ...s, passedThisTrick: true } : { ...s },
  );

  const nextTurnSeat = findNextActiveSeat(updatedSeats, seatIndex);

  if (nextTurnSeat === state.lastPlayedSeat) {
    const resetSeats = updatedSeats.map((s) => ({
      ...s,
      passedThisTrick: false,
    }));
    const controllerName = updatedSeats[state.lastPlayedSeat]?.name ?? 'Pemain';

    return {
      ok: true,
      state: {
        ...state,
        seats: resetSeats,
        currentTurnSeat: state.lastPlayedSeat,
        lastPlayedSeat: null,
        lastPlayedCombo: null,
        lastActionLabel: `${controllerName} kontrol meja`,
      },
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      seats: updatedSeats,
      currentTurnSeat: nextTurnSeat,
      lastActionLabel: `${seat.name}: Pass`,
    },
  };
}

/**
 * Project a full `RoundState` into a privacy-safe `ClientGameState` for `viewerSeatIndex`.
 */
export function toClientGameState(
  state: RoundState,
  viewerSeatIndex: number,
  extra: {
    roomCode: string | null;
    roomPhase: RoomPhase;
    hostSeat: number;
    mode: 'solo' | 'multiplayer';
    turnTimer?: { limitMs: number; remainingMs: number } | null;
  },
): ClientGameState {
  const viewerSeat = state.seats[viewerSeatIndex];

  const bombEnd = state.roundSummary?.bombEnd ?? null;
  const seats: SeatSnapshot[] = state.seats.map((seat) => {
    const finishIdx = state.finishOrder.indexOf(seat.seatIndex);
    const bombResult = bombEnd ? state.roundSummary?.results.find((r) => r.seatIndex === seat.seatIndex) : undefined;
    const finishRank: 1 | 2 | 3 | 4 | null = bombEnd
      ? (bombResult?.finishRank ?? null)
      : finishIdx !== -1
        ? ((finishIdx + 1) as 1 | 2 | 3 | 4)
        : state.phase === 'round_end'
          ? 4
          : null;
    return {
      seatIndex: seat.seatIndex,
      name: seat.name,
      isBot: seat.isBot,
      temporaryBot: seat.temporaryBot ?? false,
      connected: seat.connected,
      cardCount: seat.hand.length,
      passedThisTrick: seat.passedThisTrick,
      cumulativeScore: seat.cumulativeScore,
      finishRank,
      bombRole: bombResult?.bombRole ?? null,
    };
  });

  return {
    mode: extra.mode,
    roomCode: extra.roomCode,
    roomPhase: extra.roomPhase,
    hostSeat: extra.hostSeat,
    viewerSeatIndex,
    suitMode: state.suitMode,
    roundNumber: state.roundNumber,
    phase: state.phase,
    seats,
    hand: viewerSeat ? viewerSeat.hand.map(cloneCard) : [],
    currentTurnSeat: state.currentTurnSeat,
    lastPlayedSeat: state.lastPlayedSeat,
    lastPlayedCombo: state.lastPlayedCombo ? cloneCombo(state.lastPlayedCombo) : null,
    collectThreesApplied: state.collectThreesApplied,
    collectedThrees: state.collectedThrees.map((entry) => ({
      seatIndex: entry.seatIndex,
      cards: entry.cards.map(cloneCard),
    })),
    starterReason: state.starterReason,
    starterSeat: state.starterSeat,
    roundHadBomb: state.roundHadBomb,
    twoDemoted: state.twoDemoted,
    finishOrder: [...state.finishOrder],
    winnerSeat: state.winnerSeat,
    lastActionLabel: state.lastActionLabel,
    roundSummary: state.roundSummary
      ? {
          ...state.roundSummary,
          results: state.roundSummary.results.map((result) => ({
            ...result,
            remainingCards: result.remainingCards.map(cloneCard),
          })),
        }
      : null,
    turnTimeLimitMs: extra.turnTimer ? extra.turnTimer.limitMs : null,
    turnRemainingMs: extra.turnTimer ? Math.max(0, Math.round(extra.turnTimer.remainingMs)) : null,
  };
}
