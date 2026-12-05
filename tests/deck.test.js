import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createRng } from '../src/engine/rng.js';
import {
  createDeck,
  createShuffledDeck,
  shuffle,
  deal,
  dealHoleCards,
  cardKey,
  makeCard,
} from '../src/engine/deck.js';

test('deck has exactly 52 unique cards', () => {
  const deck = createDeck();
  assert.equal(deck.length, 52);

  const keys = new Set(deck.map(cardKey));
  assert.equal(keys.size, 52, 'all cards must be unique');

  // 13 ranks x 4 suits, each appearing exactly once
  for (let rank = 2; rank <= 14; rank++) {
    for (const suit of ['c', 'd', 'h', 's']) {
      assert.equal(keys.has(cardKey({ rank, suit })), true, `missing ${rank}${suit}`);
    }
  }
});

test('makeCard validates rank and suit', () => {
  assert.deepEqual(makeCard(14, 's'), { rank: 14, suit: 's' });
  assert.throws(() => makeCard(1, 's'), RangeError);
  assert.throws(() => makeCard(15, 's'), RangeError);
  assert.throws(() => makeCard(10, 'x'), RangeError);
});

test('shuffle produces valid permutations', () => {
  for (const seed of ['a', 1, 42, 12345, 999999, 'hello world']) {
    const rng = createRng(seed);
    const deck = shuffle(createDeck(), rng);

    assert.equal(deck.length, 52, 'shuffle must not change deck size');

    // Same multiset of cards as an unshuffled deck
    const before = new Set(createDeck().map(cardKey));
    const after = deck.map(cardKey);
    assert.equal(new Set(after).size, 52, 'no duplicates introduced');
    for (const key of after) {
      assert.ok(before.has(key), `unexpected card ${key}`);
    }
  }
});

test('shuffle actually reorders (not a no-op on a long deck)', () => {
  const rng = createRng(7);
  const deck = shuffle(createDeck(), rng);
  const original = createDeck();
  let samePositions = 0;
  for (let i = 0; i < deck.length; i++) {
    if (cardKey(deck[i]) === cardKey(original[i])) samePositions++;
  }
  assert.ok(samePositions < 52, 'shuffled deck should differ from the ordered deck');
});

test('shuffle rejects a missing rng', () => {
  assert.throws(() => shuffle(createDeck()), TypeError);
});

test('seeded RNG reproducibility', () => {
  // Same seed -> same sequence of shuffles
  const a = createShuffledDeck(createRng('poker'));
  const b = createShuffledDeck(createRng('poker'));
  assert.deepEqual(a.map(cardKey), b.map(cardKey), 'same seed must give same shuffle');

  // Numeric seeds too
  const c = createShuffledDeck(createRng(2024));
  const d = createShuffledDeck(createRng(2024));
  assert.deepEqual(c.map(cardKey), d.map(cardKey));

  // Different seeds -> (almost surely) different results
  const e = createShuffledDeck(createRng('poker'));
  const f = createShuffledDeck(createRng('other'));
  assert.notDeepEqual(e.map(cardKey), f.map(cardKey), 'different seeds should differ');

  // RNG values stay in [0, 1)
  const rng = createRng('range');
  for (let i = 0; i < 1000; i++) {
    const v = rng();
    assert.ok(v >= 0 && v < 1, `rng value out of range: ${v}`);
  }
});

test('deal removes cards from the deck', () => {
  const deck = createShuffledDeck(createRng('deal'));
  const drawn = deal(deck, 5);
  assert.equal(drawn.length, 5);
  assert.equal(deck.length, 47);

  // Dealt cards are no longer in the remaining deck
  const remaining = new Set(deck.map(cardKey));
  for (const card of drawn) {
    assert.ok(!remaining.has(cardKey(card)));
  }

  assert.throws(() => deal(deck, 48), RangeError);
  assert.throws(() => deal(deck, -1), RangeError);
});

test('dealHoleCards deals two unique cards per player in round order', () => {
  const deck = createShuffledDeck(createRng('holes'));
  const hands = dealHoleCards(deck, 6);

  assert.equal(hands.length, 6);
  for (const hand of hands) {
    assert.equal(hand.length, 2);
  }
  assert.equal(deck.length, 52 - 12);

  // All 12 hole cards distinct
  const keys = new Set(hands.flat().map(cardKey));
  assert.equal(keys.size, 12);

  // Round-robin order: card at deck index i goes to player i % numPlayers
  // (verified by re-dealing from a known ordered deck: 2c..Ac, 2d..Ad, ...)
  const known = createDeck();
  const knownHands = dealHoleCards(known, 3, 2);
  assert.equal(cardKey(knownHands[0][0]), '2c');
  assert.equal(cardKey(knownHands[1][0]), '3c');
  assert.equal(cardKey(knownHands[2][0]), '4c');
  assert.equal(cardKey(knownHands[0][1]), '5c');

  assert.throws(() => dealHoleCards(deck, 0), RangeError);
});