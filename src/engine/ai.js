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
 * Difficulties:
 *   easy   — random-ish, loose, calls too much, no strategy.
 *   medium — hand-strength decisions, basic pot odds, occasional bluffs.
 *   hard   — pot + implied odds, position awareness, aggressive bluffing,
 *            exploitative adjustments (punishes big bets with weak holdings).
 *
 * Personalities (optional flavor, any difficulty): tight / loose / aggro / balanced.
 */

import { evaluate7 } from './evaluator.js';
import { createRng } from './rng.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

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

// ------------------------------------------------------------ strength

/** Chen-formatula-ish preflop strength in [0,1]. */
function preflopStrength(hole) {
  if (!hole || hole.length < 2) return 0;
  const a = hole[0].rank >= hole[1].rank ? hole[0] : hole[1];
  const b = a === hole[0] ? hole[1] : hole[0];
  const chenHigh = { 14: 10, 13: 8, 12: 7, 11: 6 };
  let pts = chenHigh[a.rank] ?? a.rank / 2;
  if (a.rank === b.rank) {
    pts = Math.max(pts * 2, 5);
  } else {
    const gap = a.rank - b.rank;
    pts -= gap === 2 ? 0 : gap === 3 ? 1 : gap === 4 ? 2 : 4;
    if (a.suit === b.suit) pts += 2;
    if (gap === 1 && a.rank >= 9) pts += 1; // connectivity bonus
  }
  return clamp((pts + 3) / 23, 0, 1);
}

const CATEGORY_STRENGTH = [
  0, 0.1, 0.42, 0.62, 0.75, 0.85, 0.9, 0.95, 0.985, 1,
];

/** Postflop strength in [0,1] from the best 5-of-7 make. */
function postflopStrength(hole, community) {
  const ev = evaluate7(hole, community);
  const base = CATEGORY_STRENGTH[ev.category];
  // Tiny kicker-based nudge so near-identical categories aren't ties.
  const tb = ev.score[1] ? ev.score[1] / 10000 : 0;
  return clamp(base + tb, 0, 1);
}

function handStrength(view) {
  return view.community.length === 0
    ? preflopStrength(view.myHole)
    : postflopStrength(view.myHole, view.community);
}

// ---------------------------------------------------------- parameters

const BASE_PARAMS = {
  easy: {
    callThreshold: 0.05, // calls almost anything
    raiseThreshold: 0.55, // value-bets with fairly weak "strength"
    bluffProb: 0.06,
    potOddsWeight: 0, // ignores pot odds
    potOddsEdge: 0,
    impliedOdds: 0,
    positionAdjust: 0,
    raiseFrac: [0.4, 1.2], // random fraction of pot
    errorProb: 0.2, // sometimes picks a random legal action
    allInThreshold: 0.97,
  },
  medium: {
    callThreshold: 0.2,
    raiseThreshold: 0.62,
    bluffProb: 0.12,
    potOddsWeight: 1, // calls when strength >= pot odds + edge
    potOddsEdge: 0.04,
    impliedOdds: 0,
    positionAdjust: 0.02,
    raiseFrac: [0.6, 0.9],
    errorProb: 0.05,
    allInThreshold: 0.95,
  },
  hard: {
    callThreshold: 0.18,
    raiseThreshold: 0.68,
    bluffProb: 0.18,
    potOddsWeight: 1,
    potOddsEdge: 0.02,
    impliedOdds: 0.06, // bonus equity when stacks are deep behind
    positionAdjust: 0.05,
    raiseFrac: [0.55, 1.0],
    errorProb: 0,
    allInThreshold: 0.9,
  },
};

const PERSONALITY_ADJUST = {
  balanced: {},
  tight: { callThreshold: +0.08, raiseThreshold: +0.06, bluffProb: -0.05, looseness: -1 },
  loose: { callThreshold: -0.08, raiseThreshold: -0.04, bluffProb: +0.03, looseness: 1 },
  aggro: { callThreshold: -0.02, raiseThreshold: -0.1, bluffProb: +0.08, aggression: 1 },
  passive: { callThreshold: +0.03, raiseThreshold: +0.08, bluffProb: -0.08, passivity: 1 },
};

function resolveParams(difficulty, personality) {
  const base = BASE_PARAMS[difficulty];
  if (!base) throw new RangeError(`unknown difficulty: ${difficulty}`);
  const adj = PERSONALITY_ADJUST[personality];
  if (!adj) throw new RangeError(`unknown personality: ${personality}`);
  // Numeric adjustments are DELTAS applied to the difficulty base;
  // other keys (aggression/passivity/looseness flags) pass through as-is.
  const out = { ...base };
  for (const [key, value] of Object.entries(adj)) {
    if (typeof value === 'number' && typeof out[key] === 'number') {
      out[key] = out[key] + value;
    } else {
      out[key] = value;
    }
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
    let target =
      view.currentBet +
      Math.max(view.bigBlind, Math.round((pot * frac) / view.bigBlind) * view.bigBlind);
    target = clamp(target, legal.minRaiseTo, legal.maxRaiseTo);
    return target;
  }

  function decide(view, legal) {
    if (!view || !legal) throw new Error('decide() requires (view, legal)');
    const strength = handStrength(view);

    // Random-error acts (easy mainly): pick any legal action, but never
    // a random all-in with a deep stack — that's not a "mistake", it's a quit.
    if (rng() < params.errorProb) {
      const options = [];
      if (legal.canFold) options.push({ type: 'fold' });
      if (legal.canCheck) options.push({ type: 'check' });
      if (legal.canCall) options.push({ type: 'call' });
      if (legal.canRaise) {
        options.push({ type: 'raise', amount: raiseTarget(view, legal, pick(params.raiseFrac)) });
      }
      if (options.length > 0) return pick(options);
    }

    // Position: later position sees more -> slightly better decisions.
    const seat = view.seats.find((s) => s.id === view.myId);
    let positionBonus = 0;
    if (seat && params.positionAdjust > 0) {
      const n = view.seats.length;
      const late = seat.positionOffset >= n / 2; // acting after most of the table
      positionBonus = late ? params.positionAdjust : -params.positionAdjust;
    }

    // Implied odds: deep stacks behind mean draws/strong hands win more.
    let impliedBonus = 0;
    if (params.impliedOdds > 0) {
      const deepestOpp = Math.max(
        0,
        ...view.seats
          .filter((s) => !s.folded && s.bet === view.myBet)
          .map((s) => s.stack)
      );
      if (deepestOpp > 0 && view.myStack > 0) {
        impliedBonus = params.impliedOdds * clamp(deepestOpp / (view.bigBlind * 20), 0, 1);
      }
    }

    if (legal.canCheck) {
      // No bet facing: value-bet strong hands, bluff sometimes.
      const bluffing = rng() < params.bluffProb;
      if (legal.canRaise && strength >= params.raiseThreshold) {
        return { type: 'raise', amount: raiseTarget(view, legal, pick(params.raiseFrac)) };
      }
      if (legal.canRaise && bluffing) {
        return { type: 'raise', amount: raiseTarget(view, legal, pick(params.raiseFrac)) };
      }
      return { type: 'check' };
    }

    // Facing a bet.
    const potOdds = legal.toCall / (view.pot + legal.toCall);
    let callThreshold =
      params.callThreshold +
      params.potOddsWeight * Math.max(0, potOdds - params.potOddsEdge) -
      impliedBonus -
      positionBonus;
    callThreshold = clamp(callThreshold, 0.03, 0.97);

    // Exploitative (hard): fold trash facing big pressure instead of calling.
    if (difficulty === 'hard' && strength < 0.45) {
      const pressure = legal.toCall / Math.max(1, view.bigBlind);
      const stacksBehind = Math.min(view.myStack, view.pot);
      if (pressure > 3 && stacksBehind > view.bigBlind * 10 && strength < potOdds * 2) {
        return legal.canFold ? { type: 'fold' } : { type: 'call' };
      }
    }

    if (strength >= callThreshold) {
      // Optional raise with a monster.
      const monster = strength >= params.raiseThreshold + 0.15;
      const shortStack = view.myStack <= view.bigBlind * 4;
      if (
        legal.canRaise &&
        (monster || shortStack) &&
        rng() < (params.aggression ? 0.75 : 0.5)
      ) {
        const target = raiseTarget(view, legal, pick(params.raiseFrac));
        if (target >= legal.maxRaiseTo && strength > params.allInThreshold) {
          return { type: 'allin' };
        }
        return { type: 'raise', amount: target };
      }
      return { type: 'call' };
    }
    return legal.canFold ? { type: 'fold' } : { type: 'call' };
  }

  return { name, difficulty, personality, decide };
}

export default createAi;
