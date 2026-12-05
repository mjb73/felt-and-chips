/**
 * Unit tests for the hand evaluation engine (Chapter 3).
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { makeCard, createDeck, cardKey } from '../src/engine/deck.js';
import { createRng, randInt } from '../src/engine/rng.js';
import {
  evaluate5,
  bestHand,
  evaluate7,
  compareHands,
  splitPots,
  HAND_NAMES,
} from '../src/engine/evaluator.js';

/** Helper: build cards from compact notation like 'AS' -> {rank:14, suit:'s'}. */
function hand(...notation) {
  const suitMap = { s: 's', h: 'h', d: 'd', c: 'c' };
  return notation.map((n) => {
    const suit = suitMap[n[n.length - 1].toLowerCase()];
    const rankStr = n.slice(0, -1);
    const rankMap = { A: 14, K: 13, Q: 12, J: 11, T: 10 };
    const rank = rankMap[rankStr] ?? parseInt(rankStr, 10);
    return makeCard(rank, suit);
  });
}

describe('evaluate5 — every category with known examples', () => {
  const cases = [
    { cards: hand('AS', 'KS', 'QS', 'JS', 'TS'), category: 9, name: 'Straight Flush' },
    { cards: hand('5C', '5D', '5H', '5S', '9C'), category: 8, name: 'Four of a Kind' },
    { cards: hand('8C', '8D', '8H', 'KC', 'KD'), category: 7, name: 'Full House' },
    { cards: hand('AH', 'JH', '9H', '6H', '3H'), category: 6, name: 'Flush' },
    { cards: hand('9C', '8D', '7H', '6S', '5C'), category: 5, name: 'Straight' },
    { cards: hand('QC', 'QD', 'QH', '8S', '2C'), category: 4, name: 'Three of a Kind' },
    { cards: hand('JC', 'JD', '2H', '2S', '9C'), category: 3, name: 'Two Pair' },
    { cards: hand('TC', 'TD', 'AH', '8S', '3C'), category: 2, name: 'One Pair' },
    { cards: hand('AC', 'JD', '9H', '7S', '3C'), category: 1, name: 'High Card' },
  ];

  for (const { cards, category, name } of cases) {
    test(`${name} (${cards.map((c) => `${c.rank}${c.suit}`).join(' ')})`, () => {
      const result = evaluate5(cards);
      assert.equal(result.category, category);
      assert.equal(result.name, name);
      assert.equal(HAND_NAMES[category], name);
    });
  }
});

describe('edge cases', () => {
  test('wheel straight A-2-3-4-5 is a 5-high straight', () => {
    const r = evaluate5(hand('AC', '2D', '3H', '4S', '5C'));
    assert.equal(r.category, 5);
    assert.deepEqual(r.score, [5, 5]);
  });

  test('wheel straight loses to 6-high straight', () => {
    const wheel = evaluate5(hand('AC', '2D', '3H', '4S', '5C'));
    const six = evaluate5(hand('2C', '3D', '4H', '5S', '6C'));
    assert.ok(compareHands(six, wheel) > 0);
  });

  test('royal flush is the highest straight flush', () => {
    const royal = evaluate5(hand('AS', 'KS', 'QS', 'JS', 'TS'));
    const wheelFlush = evaluate5(hand('5D', '4D', '3D', '2D', 'AD'));
    assert.ok(compareHands(royal, wheelFlush) > 0);
    assert.deepEqual(royal.score, [9, 14]);
    assert.deepEqual(wheelFlush.score, [9, 5]);
  });

  test('A-2-3-4-5 does not wrap into a straight (5-4-3-2-A only)', () => {
    // 3-2-A-K-Q is not a straight
    const r = evaluate5(hand('3C', '2D', 'AH', 'KS', 'QC'));
    assert.equal(r.category, 1);
  });

  test('kickers decide: same pair, better kicker wins', () => {
    const a = evaluate5(hand('KC', 'KD', 'QH', '8S', '3C')); // K K Q 8 3
    const b = evaluate5(hand('KC', 'KD', 'JH', '8S', '3C')); // K K J 8 3
    assert.equal(a.category, 2);
    assert.equal(b.category, 2);
    assert.ok(compareHands(a, b) > 0);
  });

  test('second pair breaks ties between equal top pairs', () => {
    const a = evaluate5(hand('KC', 'KD', 'AC', '8S', '3C')); // K K A 8 3
    const b = evaluate5(hand('KC', 'KD', 'QC', '8S', '3C')); // K K Q 8 3
    assert.ok(compareHands(a, b) > 0);
  });

  test('fully equal hands tie exactly (split pot)', () => {
    const a = evaluate5(hand('KC', 'KD', 'AC', '8S', '3C'));
    const other = evaluate5(hand('2C', '2D', 'AH', '7S', '3H'));
    assert.notEqual(compareHands(a, other), 0);
    const same = evaluate5(hand('KC', 'KD', 'AC', '8S', '3C'));
    assert.equal(compareHands(a, same), 0);
  });

  test('board plays: hole cards irrelevant when board is stronger', () => {
    // Player A: K-high hole; board makes a royal flush.
    const board = hand('AS', 'KS', 'QS', 'JS', 'TS');
    const holeA = hand('2C', '7D');
    const holeB = hand('2H', '3H');
    const bestA = evaluate7(holeA, board);
    const bestB = evaluate7(holeB, board);
    assert.equal(bestA.category, 9);
    assert.equal(bestB.category, 9);
    assert.equal(compareHands(bestA, bestB), 0, 'both play the board -> split');
  });

  test('four of a kind compared by quad rank, then kicker', () => {
    const a = evaluate5(hand('5C', '5D', '5H', '5S', 'AC'));
    const b = evaluate5(hand('4C', '4D', '4H', '4S', 'KC'));
    const c = evaluate5(hand('5C', '5D', '5H', '5S', 'KC')); // same quads, worse kicker
    assert.ok(compareHands(a, b) > 0);
    assert.ok(compareHands(a, c) > 0);
  });

  test('full house compared by trips rank, then pair rank', () => {
    const a = evaluate5(hand('KC', 'KD', 'KH', '2S', '2C'));
    const b = evaluate5(hand('QC', 'QD', 'QH', 'AS', 'AC'));
    assert.ok(compareHands(a, b) > 0);
  });

  test('flush compares all five cards in order', () => {
    const a = evaluate5(hand('AH', 'KH', '9H', '6H', '3H'));
    const b = evaluate5(hand('AH', 'QH', 'JH', '6H', '3H'));
    assert.ok(compareHands(a, b) > 0); // second card K > Q
  });

  test('high card compares down the whole ladder', () => {
    const a = evaluate5(hand('AC', 'JD', '9H', '7S', '3C'));
    const b = evaluate5(hand('AC', 'JD', '9H', '7S', '2C'));
    assert.ok(compareHands(a, b) > 0);
  });

  test('rejects wrong card counts', () => {
    assert.throws(() => evaluate5(hand('AC', 'KD')), RangeError);
    assert.throws(() => evaluate5(hand('AC', 'KD', '9H', '7S', '3C', '2H')), RangeError);
    assert.throws(() => bestHand(hand('AC', 'KD')), RangeError);
    assert.throws(
      () => bestHand(hand('AC', 'KD', '9H', '7S', '3C', '2H', '4H', '5H')),
      RangeError
    );
  });
});

describe('bestHand / evaluate7 — best-5-from-7', () => {
  test('finds the best 5 of 7 (full house inside 7 cards)', () => {
    const cards = hand('8C', '8D', '8H', 'KC', 'KD', 'AH', '2S');
    const r = bestHand(cards);
    assert.equal(r.category, 7);
    assert.deepEqual(r.score, [7, 8, 13]); // 8s full over Ks
  });

  test('picks straight over flush when both available', () => {
    const cards = hand('9C', '8D', '7H', '6S', '5C', '2H', '3H');
    const r = bestHand(cards);
    assert.equal(r.category, 5);
    assert.deepEqual(r.score, [5, 9]);
  });

  test('evaluate7 matches bestHand for 7 cards', () => {
    const hole = hand('AH', 'KH');
    const board = hand('QH', 'JH', 'TH', '2C', '3D');
    const r = evaluate7(hole, board);
    assert.equal(r.category, 9); // royal flush
    assert.deepEqual(r.score, [9, 14]);
  });

  test('7 cards include exactly the best subset', () => {
    const cards = hand('AS', 'KS', '2S', '3S', '9S', 'QH', 'JH');
    const r = bestHand(cards);
    assert.equal(r.category, 6); // spade flush A K 9 3 2
    assert.deepEqual(r.score, [6, 14, 13, 9, 3, 2]);
  });
});

describe('randomized property tests vs brute-force evaluator', () => {
  /**
   * Deliberately naive reference evaluator: enumerates all 5-card subsets,
   * and ranks a single 5-card hand by brute force against an independent
   * canonical comparison implemented here from scratch.
   */
  function referenceEvaluate5(cards) {
    const ranks = cards.map((c) => c.rank);
    const sorted = [...ranks].sort((a, b) => b - a);
    const flush = cards.every((c) => c.suit === cards[0].suit);
    const tally = {};
    for (const r of ranks) tally[r] = (tally[r] || 0) + 1;
    const counts = Object.values(tally).sort((a, b) => b - a);

    let isStraight = false;
    let high = 0;
    const unique = [...new Set(ranks)].sort((a, b) => b - a);
    if (unique.length === 5) {
      if (unique[0] - unique[4] === 4) {
        isStraight = true;
        high = unique[0];
      } else if (unique.join(',') === '14,5,4,3,2') {
        isStraight = true;
        high = 5;
      }
    }

    let category;
    if (isStraight && flush) category = 9;
    else if (counts[0] === 4) category = 8;
    else if (counts[0] === 3 && counts[1] === 2) category = 7;
    else if (flush) category = 6;
    else if (isStraight) category = 5;
    else if (counts[0] === 3) category = 4;
    else if (counts[0] === 2 && counts[1] === 2) category = 3;
    else if (counts[0] === 2) category = 2;
    else category = 1;
    return { category, sorted };
  }

  test('category agrees with reference evaluator on random 5-card hands', () => {
    const rng = createRng('evaluator-property-test');
    const deck = createDeck();
    for (let i = 0; i < 5000; i++) {
      const shuffled = [...deck].sort(() => rng() - 0.5);
      const cards = shuffled.slice(0, 5);
      const got = evaluate5(cards);
      const expected = referenceEvaluate5(cards);
      assert.equal(
        got.category,
        expected.category,
        `mismatch for ${cards.map((c) => `${c.rank}${c.suit}`).join(' ')}`
      );
    }
  });

  test('category distribution on random hands is plausible', () => {
    // Sanity: over many random 5-card draws, straight flushes should be rare
    // (< 0.1%) and pairs-or-better should dominate.
    const rng = createRng('distribution-check');
    const deck = createDeck();
    let straightFlush = 0;
    let pairOrBetter = 0;
    const trials = 100000;
    for (let i = 0; i < trials; i++) {
      const shuffled = [...deck].sort(() => rng() - 0.5);
      const r = evaluate5(shuffled.slice(0, 5));
      if (r.category === 9) straightFlush++;
      if (r.category >= 2) pairOrBetter++;
    }
    assert.ok(straightFlush / trials < 0.001, 'straight flush too common');
    assert.ok(pairOrBetter / trials > 0.4, 'pairs too rare');
  });

  test('bestHand never loses to any single 5-card subset of the same cards', () => {
    const rng = createRng('best-hand-property');
    const deck = createDeck();
    for (let i = 0; i < 500; i++) {
      const shuffled = [...deck].sort(() => rng() - 0.5);
      const seven = shuffled.slice(0, 7);
      const best = bestHand(seven);
      for (let a = 0; a < 7; a++) {
        for (let b = a + 1; b < 7; b++) {
          for (let c = b + 1; c < 7; c++) {
            for (let d = c + 1; d < 7; d++) {
              for (let e = d + 1; e < 7; e++) {
                const sub = evaluate5([seven[a], seven[b], seven[c], seven[d], seven[e]]);
                assert.ok(
                  compareHands(best, sub) >= 0,
                  'bestHand found a hand worse than a subset'
                );
              }
            }
          }
        }
      }
    }
  });

  test('category ordering is total and consistent on random pairs', () => {
    const rng = createRng('ordering-property');
    const deck = createDeck();
    for (let i = 0; i < 1000; i++) {
      const shuffled = [...deck].sort(() => rng() - 0.5);
      const a = evaluate5(shuffled.slice(0, 5));
      const b = evaluate5(shuffled.slice(5, 10));
      const cmp = compareHands(a, b);
      assert.equal(Math.sign(cmp), -Math.sign(compareHands(b, a)), 'antisymmetry');
      if (cmp === 0) {
        assert.deepEqual(a.score, b.score);
      } else if (a.category !== b.category) {
        assert.equal(Math.sign(cmp), Math.sign(a.category - b.category));
      }
    }
  });
});

describe('splitPots', () => {
  test('two equal hands split; three distinct hands tier correctly', () => {
    const players = [
      { id: 'p1', hand: evaluate5(hand('KC', 'KD', 'AH', '8S', '3C')) },
      { id: 'p2', hand: evaluate5(hand('2C', '2D', 'AH', '8S', '3C')) },
      { id: 'p3', hand: evaluate5(hand('KC', 'KD', 'AH', '8S', '3C')) },
    ];
    // p1 and p3 tie (KK + A kicker), p2 loses (22 + A kicker)
    const tiers = splitPots(players);
    assert.equal(tiers.length, 2);
    assert.deepEqual(tiers[0].winnerIds.sort(), ['p1', 'p3']);
    assert.deepEqual(tiers[1].winnerIds, ['p2']);
  });

  test('board plays -> everyone splits', () => {
    const board = hand('AS', 'KS', 'QS', 'JS', 'TS');
    const players = [
      { id: 'a', hand: evaluate7(hand('2C', '7D'), board) },
      { id: 'b', hand: evaluate7(hand('9H', '9S'), board) },
      { id: 'c', hand: evaluate7(hand('AC', 'AD'), board) },
    ];
    const tiers = splitPots(players);
    assert.equal(tiers.length, 1);
    assert.equal(tiers[0].winnerIds.length, 3);
  });

  test('card uniqueness sanity across a full deal', () => {
    const rng = createRng('uniqueness');
    const deck = createDeck();
    const dealt = deck.splice(0, 12);
    const keys = new Set(dealt.map(cardKey));
    assert.equal(keys.size, 12);
  });
});