import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { Game } from '../src/engine/game.js';
import { makeCard } from '../src/engine/deck.js';
import { createAi, publicView } from '../src/engine/ai.js';

const h = (rank, suit) => makeCard(rank, suit);

const DIFFICULTIES = ['easy', 'medium', 'hard'];
const PERSONALITIES = ['balanced', 'tight', 'loose', 'aggro', 'passive'];

/** Build a pre-ordered deck for a deterministic hand (mirrors game.test.js). */
function deckFromHands(handsBySeat, board = [], dealer = 0) {
  const n = handsBySeat.length;
  const cards = [];
  for (let round = 0; round < 2; round++) {
    for (let step = 1; step <= n; step++) {
      cards.push(handsBySeat[(dealer + step) % n][round]);
    }
  }
  return [...cards, ...board];
}

/** Run one full hand where every seat is decided by an AI. Throws on illegal moves. */
function playAiHand(game, ais) {
  let guard = 0;
  while (game.phase !== 'hand-over') {
    if (++guard > 500) throw new Error('hand did not terminate');
    const legal = game.legalActions();
    const actor = game.players[game.currentIndex];
    const view = publicView(game, actor.id);
    const action = ais[actor.id].decide(view, legal);
    // The AI module must only ever return legal actions.
    game.act(action); // throws GameError if illegal
  }
}

function totalChips(game) {
  return game.players.reduce((sum, p) => sum + p.stack, 0);
}

describe('AI interface', () => {
  test('createAi exposes name/difficulty/personality and decide()', () => {
    const ai = createAi({ difficulty: 'hard', personality: 'tight', name: 'Tess' });
    assert.equal(ai.name, 'Tess');
    assert.equal(ai.difficulty, 'hard');
    assert.equal(ai.personality, 'tight');
    assert.equal(typeof ai.decide, 'function');
  });

  test('rejects unknown difficulty/personality', () => {
    assert.throws(() => createAi({ difficulty: 'impossible' }), RangeError);
    assert.throws(() => createAi({ personality: 'maniac' }), RangeError);
  });

  test('same seed produces identical decisions (determinism)', () => {
    const view = {
      phase: 'preflop',
      community: [],
      bigBlind: 10,
      currentBet: 20,
      pot: 30,
      myId: 0,
      myHole: [h(14, 's'), h(13, 's')],
      myStack: 990,
      myBet: 10,
      opponentsLive: 2,
      seats: [
        { id: 0, stack: 990, bet: 10, totalCommitted: 10, folded: false, allIn: false, positionOffset: 0 },
        { id: 1, stack: 1000, bet: 20, totalCommitted: 20, folded: false, allIn: false, positionOffset: 1 },
        { id: 2, stack: 1000, bet: 20, totalCommitted: 20, folded: false, allIn: false, positionOffset: 2 },
      ],
    };
    const legal = {
      playerId: 0,
      toCall: 10,
      callAmount: 10,
      canCheck: false,
      canCall: true,
      canFold: true,
      canRaise: true,
      minRaiseTo: 30,
      maxRaiseTo: 1000,
      canAllIn: true,
    };
    const a = createAi({ seed: 42 });
    const b = createAi({ seed: 42 });
    for (let i = 0; i < 20; i++) {
      assert.deepEqual(a.decide(view, legal), b.decide(view, legal));
    }
  });
});

describe('Hidden information', () => {
  test('publicView strips all hole cards except the viewer’s own', () => {
    const game = new Game({ playerCount: 3, seed: 7 });
    game.startHand();
    const view = publicView(game, game.players[0].id);
    for (const seat of view.seats) {
      assert.ok(!('hole' in seat), 'seat entry must not expose hole cards');
    }
    assert.deepEqual(view.myHole, game.players[0].hole);
    // No opponent hole cards anywhere in the serialized view.
    const serialized = JSON.stringify(view);
    for (let i = 1; i < 3; i++) {
      for (const card of game.players[i].hole) {
        assert.ok(
          !serialized.includes(JSON.stringify(card)),
          'opponent hole card leaked into public view'
        );
      }
    }
  });

  test('decisions depend only on public fields', () => {
    // Identical public views; the second carries an imaginary "hidden" field
    // that a cheating AI might read. Decisions (same seed, fresh AI) must match.
    function makeView(withExtraHidden) {
      const view = {
        phase: 'preflop',
        community: [],
        bigBlind: 10,
        currentBet: 0,
        pot: 15,
        myId: 0,
        myHole: [h(7, 'h'), h(2, 'c')],
        myStack: 1000,
        myBet: 5,
        opponentsLive: 1,
        seats: [
          { id: 0, stack: 1000, bet: 5, totalCommitted: 5, folded: false, allIn: false, positionOffset: 0 },
          { id: 1, stack: 1000, bet: 10, totalCommitted: 10, folded: false, allIn: false, positionOffset: 1 },
        ],
      };
      if (withExtraHidden) view.enemyHole = [h(14, 's'), h(14, 'h')];
      return view;
    }
    const legal = {
      playerId: 0, toCall: 0, callAmount: 0, canCheck: true, canCall: false,
      canFold: false, canRaise: true, minRaiseTo: 10, maxRaiseTo: 1005, canAllIn: true,
    };
    for (let i = 0; i < 30; i++) {
      const seed = 99 + i;
      const a = createAi({ seed }).decide(makeView(false), legal);
      const b = createAi({ seed }).decide(makeView(true), legal);
      assert.deepEqual(a, b, 'decision changed when hidden data was present');
    }
  });
});

describe('AI never returns illegal moves', () => {
  for (const difficulty of DIFFICULTIES) {
    for (const personality of PERSONALITIES) {
      test(`${difficulty}/${personality}: 30 hands, all seats AI, no illegal moves`, () => {
        const game = new Game({ playerCount: 4, stack: 20000, seed: 'mixed-table' });
        const ais = game.players.map((p, i) =>
          createAi({ difficulty, personality, name: p.name, seed: `${p.id}-${i}` })
        );
        const byId = Object.fromEntries(ais.map((a, i) => [game.players[i].id, a]));
        const startChips = totalChips(game);
        let hands = 0;
        while (!game.gameOver && hands < 30) {
          game.startHand();
          if (game.phase === 'hand-over') break;
          playAiHand(game, byId);
          hands += 1;
        }
        assert.ok(hands >= 5, 'expected several hands to be played');
        assert.equal(totalChips(game), startChips, 'chips must be conserved');
      });
    }
  }

  test('mixed table: three difficulties at one table', () => {
    const game = new Game({
      players: [{ name: 'A', stack: 20000 }, { name: 'B', stack: 20000 }, { name: 'C', stack: 20000 }],
      seed: 'mixed',
    });
    const ais = [
      createAi({ difficulty: 'easy', name: 'A' }),
      createAi({ difficulty: 'medium', name: 'B' }),
      createAi({ difficulty: 'hard', name: 'C' }),
    ];
    const byId = Object.fromEntries(ais.map((a, i) => [game.players[i].id, a]));
    const startChips = totalChips(game);
    for (let i = 0; i < 10 && !game.gameOver; i++) {
      game.startHand();
      if (game.phase === 'hand-over') break;
      playAiHand(game, byId);
    }
    assert.equal(totalChips(game), startChips);
    const difficulties = new Set(ais.map((a) => a.difficulty));
    assert.equal(difficulties.size, 3);
  });
});

describe('Equity estimation', () => {
  function view(hole, community = [], opponentsLive = 1) {
    return {
      phase: community.length ? 'flop' : 'preflop',
      community,
      bigBlind: 10,
      currentBet: 0,
      pot: 30,
      myId: 0,
      myHole: hole,
      myStack: 1000,
      myBet: 0,
      opponentsLive,
      seats: [
        { id: 0, stack: 1000, bet: 0, totalCommitted: 0, folded: false, allIn: false, positionOffset: 0 },
        { id: 1, stack: 1000, bet: 0, totalCommitted: 0, folded: false, allIn: false, positionOffset: 1 },
      ],
    };
  }

  test('hard estimates preflop equity close to the true heads-up numbers', () => {
    const aa = createAi({ difficulty: 'hard', seed: 11 }).equity(view([h(14, 's'), h(14, 'h')]));
    const sevenTwo = createAi({ difficulty: 'hard', seed: 11 }).equity(view([h(7, 'h'), h(2, 'd')]));
    // AA vs a random hand wins ~85%, 72o wins ~35%.
    assert.ok(aa > 0.78 && aa < 0.93, `AA equity out of range: ${aa}`);
    assert.ok(sevenTwo > 0.25 && sevenTwo < 0.45, `72o equity out of range: ${sevenTwo}`);
  });

  test('hard sees a made flush as a near-lock', () => {
    const ai = createAi({ difficulty: 'hard', seed: 3 });
    const eq = ai.equity(
      view([h(14, 's'), h(13, 's')], [h(2, 's'), h(5, 's'), h(9, 's'), h(10, 'd'), h(3, 'c')])
    );
    assert.ok(eq > 0.9, `made flush equity too low: ${eq}`);
  });

  test('more samples means a more reliable estimate (easy noisier than hard)', () => {
    const spot = view([h(13, 'c'), h(11, 'd')], [h(9, 'h'), h(6, 's'), h(2, 'c')]);
    const spread = (difficulty) => {
      const values = Array.from({ length: 25 }, (_, i) =>
        createAi({ difficulty, seed: 500 + i }).equity(spot)
      );
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
      return { mean, sd };
    };
    const easy = spread('easy');
    const hard = spread('hard');
    assert.ok(hard.sd < easy.sd, `hard should be steadier: easy.sd=${easy.sd}, hard.sd=${hard.sd}`);
    assert.ok(Math.abs(hard.mean - easy.mean) < 0.12, 'estimates should agree on average');
  });
});

describe('AI decisions respond to hand strength', () => {
  /**
   * 3 players, dealer=0 so the hero (button) acts first preflop facing the
   * big blind. Sampled over many seeds for stochastic acts.
   */
  function preflopCounts(heroHole, difficulty, samples = 40) {
    const counts = { fold: 0, check: 0, call: 0, raise: 0, allin: 0 };
    for (let i = 0; i < samples; i++) {
      const deck = deckFromHands(
        [
          [heroHole[0], heroHole[1]],
          [h(9, 'd'), h(8, 'c')],
          [h(5, 'h'), h(4, 's')],
        ],
        [],
        0
      );
      const game = new Game({ playerCount: 3, stack: 1000, deck, seed: i + 1, dealerIndex: 0 });
      game.startHand();
      if (game.currentIndex !== 0) continue;
      const view = publicView(game, 0);
      const legal = game.legalActions();
      if (legal.toCall === 0) continue; // only study spots facing a bet
      const ai = createAi({ difficulty, seed: 2000 + i });
      const action = ai.decide(view, legal);
      counts[action.type] += 1;
    }
    return counts;
  }

  test('easy is loose: calls weak-ish hands facing modest bets', () => {
    const counts = preflopCounts([h(10, 'h'), h(7, 'd')], 'easy');
    const decisions = counts.fold + counts.call + counts.raise + counts.allin;
    assert.ok(decisions > 0, 'expected facing-bet samples');
    const passiveOrAggressive = counts.call + counts.raise + counts.allin;
    assert.ok(
      passiveOrAggressive / decisions > 0.5,
      `easy should call/raise more than fold with T7o (got ${JSON.stringify(counts)})`
    );
  });

  test('hard folds trash to large pressure more than easy does', () => {
    // 72o facing a big raise.
    function bigPressureFoldRate(difficulty, samples = 40) {
      let folds = 0;
      let spots = 0;
      for (let i = 0; i < samples; i++) {
        const deck = deckFromHands(
          [
            [h(7, 'h'), h(2, 'd')],
            [h(14, 'c'), h(13, 'c')],
            [h(5, 'h'), h(4, 's')],
          ],
          [],
          0
        );
        const game = new Game({ playerCount: 3, stack: 1000, deck, seed: i + 1, dealerIndex: 0 });
        game.startHand();
        if (game.currentIndex !== 0) continue;
        const legal = game.legalActions();
        // Build a "big pressure" view: hero facing a 4x-BB raise.
        const view = publicView(game, 0);
        view.currentBet = game.bigBlind * 4;
        view.pot = game.bigBlind * 6;
        const pressured = {
          ...legal,
          toCall: game.bigBlind * 4 - game.players[0].bet,
          callAmount: Math.min(game.bigBlind * 4 - game.players[0].bet, game.players[0].stack),
          canCheck: false,
          canFold: true,
        };
        if (pressured.toCall <= 0) continue;
        const ai = createAi({ difficulty, seed: 3000 + i });
        const action = ai.decide(view, pressured);
        spots += 1;
        if (action.type === 'fold') folds += 1;
      }
      return spots ? folds / spots : 0;
    }
    const hardFold = bigPressureFoldRate('hard');
    const easyFold = bigPressureFoldRate('easy');
    assert.ok(
      hardFold > easyFold,
      `hard should fold trash more under pressure (hard=${hardFold}, easy=${easyFold})`
    );
  });

  test('medium/hard raise strong preflop hands; rarely fold them', () => {
    for (const difficulty of ['medium', 'hard']) {
      const counts = preflopCounts([h(14, 's'), h(14, 'h')], difficulty);
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      if (total === 0) continue; // no facing-bet spots sampled; skip
      const aggressive = counts.raise + counts.allin + counts.call;
      assert.ok(
        counts.fold / total < 0.3,
        `${difficulty} should almost never fold pocket rockets (got ${JSON.stringify(counts)})`
      );
      assert.ok(aggressive / total > 0.7);
    }
  });
});

describe('Difficulty parameters are tunable', () => {
  test('params override changes behavior deterministically', () => {
    const view = {
      phase: 'preflop',
      community: [],
      bigBlind: 10,
      currentBet: 0,
      pot: 15,
      myId: 0,
      myHole: [h(7, 'h'), h(2, 'c')],
      myStack: 1000,
      myBet: 5,
      opponentsLive: 1,
      seats: [
        { id: 0, stack: 1000, bet: 5, totalCommitted: 5, folded: false, allIn: false, positionOffset: 0 },
        { id: 1, stack: 1000, bet: 10, totalCommitted: 10, folded: false, allIn: false, positionOffset: 1 },
      ],
    };
    const legal = {
      playerId: 0, toCall: 0, callAmount: 0, canCheck: true, canCall: false,
      canFold: false, canRaise: true, minRaiseTo: 10, maxRaiseTo: 1005, canAllIn: true,
    };
    // Force bluffing to 100%: every decision must be a bet/raise.
    const bluffAi = createAi({ seed: 5, params: { bluffProb: 1, errorProb: 0 } });
    for (let i = 0; i < 20; i++) {
      const action = bluffAi.decide(view, legal);
      assert.equal(action.type, 'raise');
    }
  });
});
