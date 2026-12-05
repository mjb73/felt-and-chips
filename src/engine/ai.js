/**
 * AI opponents & difficulty settings (Chapter 5).
 * Pure logic — no DOM, no Math.random(); all randomness via injected seeded RNG.
 *
 * Interface: createAi({difficulty, personality, name, rng}) -> { decide(view, legal) }
 *   - view:  a PUBLIC snapshot built by publicView(game, playerId) — it never
 *            contains other players' hole cards (hidden information is off-limits).
 *   - legal: game.legalActions() for the current player.
 *   - decide() returns {type:'fold'|'check'|'call'|'raise'|'allin', amount?}
 *     and is guaranteed legal for the provided `legal`.
 *
 * Difficulty is modelled the way poker actually works: estimate the chance of
 * winning the pot (equity) against the live opponents, then compare that to the
 * price of continuing (pot odds). A hand is worth playing when
 *     equity  >  potOdds + margin
 * and worth raising when equity is well above the "fair share" 1/(opponents+1).
 *
 * Difficulties (the *only* real levers are estimate quality and discipline):
 *   easy   — few Monte-Carlo samples (noisy equity), calls far wider than the
 *            price justifies, raises on hunches, 18% random actions.
 *   medium — decent sample count, pays the right price most of the time,
 *            thin value bets rare, occasional mistake.
 *   hard   — accurate equity, tight price discipline, discounts its equity when
 *            facing aggression (opponent ranges are stronger than random),
 *            position-aware, value-bets thin, bluffs with the right frequency.
 *
 * Personalities (optional flavour, any difficulty): tight / loose / aggro / passive / balanced.
 */

import { evaluate7 } from './evaluator.js';
import { createDeck } from './deck.js';
import { createRng, randInt } from './rng.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const FULL_DECK = createDeck();
const cardKey = (c) => c.rank * 4 + 'cdhs'.indexOf(c.suit);

// ------------------------------------------------------------------- view

/**
 * Build the public view of the game for one player.
 * Strips every hidden field (all hole cards except the viewer's own).
 * @param {import('./game.js').Game} game
 * @param {any} playerId
 */
export function publicView(game, playerId) {
  const s = game.getState();
  const idx = s.players.findIndex((p) => p.id === playerId);
  const me = idx >= 0 ? s.players[idx] : null;
  const n = s.players.length;
  return {
    phase: s.phase,
    community: [...s.community],
    bigBlind: s.bigBlind,
    currentBet: s.currentBet,
    pot: s.players.reduce((sum, p) => sum + p.totalCommitted, 0),
    myId: playerId,
    myHole: me ? [...me.hole] : [],
    myStack: me ? me.stack : 0,
    myBet: me ? me.bet : 0,
    opponentsLive: s.players.filter((p) => !p.folded && p.id !== playerId).length,
    seats: s.players.map((p, i) => ({
      id: p.id,
      stack: p.stack,
      bet: p.bet,
      totalCommitted: p.totalCommitted,
      folded: p.folded,
      allIn: p.allIn,
      positionOffset: (i - s.dealerIndex + n) % n, // 0 = dealer/button
    })),
  };
}

// ---------------------------------------------------------------- equity

/** Unseen cards: the whole deck minus my hole cards and the board. */
function unseenCards(view) {
  const seen = new Set();
  for (const c of view.myHole) seen.add(cardKey(c));
  for (const c of view.community) seen.add(cardKey(c));
  const out = [];
  for (const c of FULL_DECK) if (!seen.has(cardKey(c))) out.push(c);
  return out;
}

const CATEGORY_STRENGTH = [0, 0.1, 0.42, 0.62, 0.75, 0.85, 0.9, 0.95, 0.985, 1];

/** Cheap fallback equity used when no sampling budget is available. */
function heuristicEquity(view) {
  const opp = Math.max(1, view.opponentsLive);
  const fair = 1 / (opp + 1);
  if (view.community.length === 0) {
    // Crude preflop: playability of the two cards, scaled around fair share.
    const [a, b] = view.myHole[0].rank >= view.myHole[1].rank ? view.myHole : [view.myHole[1], view.myHole[0]];
    if (!a || !b) return fair;
    let pts = { 14: 10, 13: 8, 12: 7, 11: 6 }[a.rank] ?? a.rank / 2;
    if (a.rank === b.rank) pts = Math.max(pts * 2, 5);
    else {
      const gap = a.rank - b.rank;
      pts -= gap === 2 ? 0 : gap === 3 ? 1 : gap === 4 ? 2 : 4;
      if (a.suit === b.suit) pts += 2;
      if (gap === 1 && a.rank >= 9) pts += 1;
    }
    const strength = clamp((pts + 3) / 23, 0, 1);
    return clamp(fair * 0.6 + strength * 0.75, 0, 0.98);
  }
  const ev = evaluate7(view.myHole, view.community);
  // One made hand of category k beats roughly this share of a random opponent.
  const raw = CATEGORY_STRENGTH[ev.category];
  return clamp(fair + (raw - 0.35) * (1 - fair) * 1.3, 0, 0.99);
}

/**
 * Monte-Carlo equity: deal the missing board cards and `opponentsLive` random
 * hands, score them, and count wins/ties. Deterministic for a given seeded RNG.
 */
function monteCarloEquity(view, samples, rng) {
  const opp = Math.max(1, view.opponentsLive);
  const unseen = unseenCards(view);
  const missingBoard = 5 - view.community.length;
  const draws = 2 * opp + missingBoard;
  if (unseen.length < draws) return heuristicEquity(view);

  const board = view.community;
  const idx = new Array(unseen.length);
  for (let i = 0; i < idx.length; i++) idx[i] = i;

  let score = 0;
  for (let s = 0; s < samples; s++) {
    // Partial Fisher–Yates: only the first `draws` slots need to be random.
    for (let i = 0; i < draws; i++) {
      const j = i + randInt(rng, idx.length - i);
      const t = idx[i];
      idx[i] = idx[j];
      idx[j] = t;
    }
    const fullBoard = board.slice();
    for (let i = 0; i < missingBoard; i++) fullBoard.push(unseen[idx[2 * opp + i]]);
    const mine = evaluate7(view.myHole, fullBoard);

    let best = null;
    for (let o = 0; o < opp; o++) {
      const theirs = evaluate7([unseen[idx[2 * o]], unseen[idx[2 * o + 1]]], fullBoard);
      if (!best || theirs.category > best.category ||
        (theirs.category === best.category && compareScore(theirs.score, best.score) > 0)) {
        best = theirs;
      }
    }
    const cmp = mine.category !== best.category
      ? mine.category - best.category
      : compareScore(mine.score, best.score);
    if (cmp > 0) score += 1;
    else if (cmp === 0) score += 0.5;
  }
  return score / samples;
}

function compareScore(a, b) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x - y;
  }
  return 0;
}

// ---------------------------------------------------------- parameters

const BASE_PARAMS = {
  easy: {
    samples: 24, // noisy equity: it "thinks" it knows more than it does
    callMargin: -0.18, // pays far over the odds
    valueEquity: 0.45, // raises on hunches
    bluffProb: 0.12,
    aggression: 0.4,
    rangeDiscount: 0, // ignores that bettors have real hands
    positionAdjust: 0,
    impliedOdds: 0,
    raiseFrac: [0.35, 0.9],
    errorProb: 0.18,
    allInEquity: 0.9,
  },
  medium: {
    samples: 80,
    callMargin: 0.05,
    valueEquity: 0.62,
    bluffProb: 0.1,
    aggression: 0.7,
    rangeDiscount: 0.15,
    positionAdjust: 0.03,
    impliedOdds: 0.03,
    raiseFrac: [0.5, 0.75],
    errorProb: 0.04,
    allInEquity: 0.85,
  },
  hard: {
    samples: 160,
    callMargin: 0.015,
    valueEquity: 0.55, // value-bets thinner than medium
    bluffProb: 0.15,
    aggression: 0.85,
    rangeDiscount: 0.25, // respects that aggression narrows a range
    positionAdjust: 0.05,
    impliedOdds: 0.04,
    raiseFrac: [0.6, 0.9],
    errorProb: 0,
    allInEquity: 0.8,
  },
};

const PERSONALITY_ADJUST = {
  balanced: {},
  tight: { callMargin: +0.08, valueEquity: +0.06, bluffProb: -0.05, aggression: -0.15 },
  loose: { callMargin: -0.08, valueEquity: -0.04, bluffProb: +0.03, aggression: +0.05 },
  aggro: { callMargin: -0.02, valueEquity: -0.1, bluffProb: +0.08, aggression: +0.15 },
  passive: { callMargin: +0.03, valueEquity: +0.08, bluffProb: -0.08, aggression: -0.3 },
};

function resolveParams(difficulty, personality) {
  const base = BASE_PARAMS[difficulty];
  if (!base) throw new RangeError(`unknown difficulty: ${difficulty}`);
  const adj = PERSONALITY_ADJUST[personality];
  if (!adj) throw new RangeError(`unknown personality: ${personality}`);
  // Numeric adjustments are DELTAS applied to the difficulty base.
  const out = { ...base };
  for (const [key, value] of Object.entries(adj)) {
    if (typeof value === 'number' && typeof out[key] === 'number') out[key] = out[key] + value;
    else out[key] = value;
  }
  return out;
}

// ----------------------------------------------------------------- AI

/**
 * Create an AI player.
 * @param {object} options
 * @param {'easy'|'medium'|'hard'} [options.difficulty='medium']
 * @param {'balanced'|'tight'|'loose'|'aggro'|'passive'} [options.personality='balanced']
 * @param {string} [options.name]
 * @param {() => number} [options.rng] pre-made RNG
 * @param {number|string} [options.seed=1]
 * @param {object} [options.params] per-key parameter overrides
 */
export function createAi(options = {}) {
  const difficulty = options.difficulty ?? 'medium';
  const personality = options.personality ?? 'balanced';
  const params = { ...resolveParams(difficulty, personality), ...(options.params ?? {}) };
  const rng = options.rng ?? createRng(options.seed ?? 1);
  const name = options.name ?? `AI-${difficulty}`;

  const pick = (arr) => arr[Math.floor(rng() * arr.length)];

  function raiseTarget(view, legal, frac) {
    const pot = Math.max(view.pot, view.bigBlind * 2);
    // A raise "to" amount: what I have out this round plus the bet I'm making.
    const raiseBy = Math.max(view.bigBlind, Math.round((pot * frac) / view.bigBlind) * view.bigBlind);
    const target = clamp(view.currentBet + raiseBy, legal.minRaiseTo, legal.maxRaiseTo);
    return target;
  }

  /** Late seats act after more opponents, so their bets get more respect. */
  function positionEdge(view) {
    const seat = view.seats.find((s) => s.id === view.myId);
    if (!seat || !params.positionAdjust) return 0;
    const n = Math.max(2, view.seats.length);
    const lateness = 1 - seat.positionOffset / (n - 1); // 1 = button, 0 = first to act
    return (lateness - 0.5) * 2 * params.positionAdjust;
  }

  function randomLegal(view, legal) {
    const options = [];
    if (legal.canFold) options.push({ type: 'fold' });
    if (legal.canCheck) options.push({ type: 'check' });
    if (legal.canCall) options.push({ type: 'call' });
    if (legal.canRaise) {
      options.push({ type: 'raise', amount: raiseTarget(view, legal, pick(params.raiseFrac)) });
    }
    if (options.length === 0) return legal.canFold ? { type: 'fold' } : { type: 'call' };
    return pick(options);
  }

  // Equity is cached per (hole, board, live opponents) so a re-raise on the
  // same street doesn't resample.
  let cacheKey = null;
  let cacheVal = 0;

  function equity(view) {
    const key = [
      view.myHole.map(cardKey).join(','),
      view.community.map(cardKey).join(','),
      view.opponentsLive,
    ].join('|');
    if (key === cacheKey) return cacheVal;
    cacheKey = key;
    cacheVal = params.samples > 0
      ? monteCarloEquity(view, params.samples, rng)
      : heuristicEquity(view);
    return cacheVal;
  }

  function decide(view, legal) {
    if (!view || !legal) throw new Error('decide() requires (view, legal)');
    if (!view.myHole || view.myHole.length < 2) {
      // Not dealt in (or a partial view): don't invent a strategy.
      return legal.canCheck ? { type: 'check' } : legal.canFold ? { type: 'fold' } : { type: 'call' };
    }

    // Random-error acts (easy mainly): sometimes picks any legal action.
    // Never a random all-in with a deep stack — that's not a mistake, it's a quit.
    if (params.errorProb > 0 && rng() < params.errorProb) return randomLegal(view, legal);

    const opp = Math.max(1, view.opponentsLive);
    const fairShare = 1 / (opp + 1);
    const posEdge = positionEdge(view);
    const eq = clamp(equity(view) + posEdge, 0, 1);

    const toCall = legal.toCall ?? legal.callAmount ?? 0;
    const street = view.community.length;

    if (toCall <= 0 || legal.canCheck) {
      // Nobody has bet: value-bet, occasionally bluff, otherwise check.
      const valueLine = params.valueEquity + (opp - 1) * 0.08 - posEdge;
      if (legal.canRaise && eq >= valueLine) {
        return { type: 'raise', amount: raiseTarget(view, legal, pick(params.raiseFrac)) };
      }
      if (legal.canRaise && rng() < params.bluffProb) {
        return { type: 'raise', amount: raiseTarget(view, legal, pick(params.raiseFrac)) };
      }
      return { type: 'check' };
    }

    // Facing a bet: price the call. The bettor's range is stronger than
    // random, so a disciplined player discounts its equity by how much
    // pressure it is facing.
    const potOdds = toCall / (view.pot + toCall);
    const pressure = clamp(potOdds * 1.5, 0, 1);
    const eqPriced = eq * (1 - params.rangeDiscount * pressure);

    // A draw that only pays when it hits is worth slightly more than raw
    // equity when the price is small relative to the chips behind.
    let implied = 0;
    if (params.impliedOdds > 0 && street < 5) {
      const behind = clamp(Math.max(0, view.myStack - toCall) / Math.max(1, view.bigBlind * 25), 0, 1);
      implied = params.impliedOdds * behind;
    }

    const need = potOdds + params.callMargin - implied;

    if (eqPriced >= need) {
      // Strong enough to raise? Needs to be well clear of the fair share.
      const strongLine = Math.max(params.valueEquity, fairShare + 0.18);
      const monster = eqPriced >= params.allInEquity;
      if (legal.canRaise && (eqPriced >= strongLine || (monster && legal.canAllIn))) {
        if (rng() < params.aggression) {
          if (monster && legal.canAllIn && view.myStack <= view.bigBlind * 12) {
            return { type: 'allin' };
          }
          return { type: 'raise', amount: raiseTarget(view, legal, pick(params.raiseFrac)) };
        }
      }
      return { type: 'call' };
    }

    return legal.canFold ? { type: 'fold' } : { type: 'call' };
  }

  return { name, difficulty, personality, decide, equity };
}

export default createAi;
