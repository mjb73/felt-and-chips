/**
 * Deck engine: card representation, deck creation, shuffling, and dealing.
 * Pure logic — no DOM, no Math.random(). All randomness via an injected RNG.
 */

import { randInt } from './rng.js';

export const SUITS = ['c', 'd', 'h', 's']; // clubs, diamonds, hearts, spades
export const RANKS = Object.freeze({
  2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9',
  10: 'T', 11: 'J', 12: 'Q', 13: 'K', 14: 'A',
});

/**
 * Create an immutable card object.
 * @param {number} rank 2..14 (14 = Ace)
 * @param {'c'|'d'|'h'|'s'} suit
 * @returns {{rank: number, suit: string}}
 */
export function makeCard(rank, suit) {
  if (!Number.isInteger(rank) || rank < 2 || rank > 14) {
    throw new RangeError(`Invalid rank: ${rank}`);
  }
  if (!SUITS.includes(suit)) {
    throw new RangeError(`Invalid suit: ${suit}`);
  }
  return Object.freeze({ rank, suit });
}

/**
 * Build a fresh, standard 52-card deck (4 suits x 13 ranks).
 * @returns {{rank: number, suit: string}[]}
 */
export function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (let rank = 2; rank <= 14; rank++) {
      deck.push(makeCard(rank, suit));
    }
  }
  return deck;
}

/**
 * Shuffle a deck in place using the Fisher–Yates algorithm.
 * @template T
 * @param {T[]} array Array to shuffle (mutated and returned).
 * @param {() => number} rng RNG returning floats in [0, 1).
 * @returns {T[]} The same array, shuffled.
 */
export function shuffle(array, rng) {
  if (typeof rng !== 'function') {
    throw new TypeError('shuffle() requires an rng function');
  }
  for (let i = array.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

/**
 * Create a fresh, shuffled deck.
 * @param {() => number} rng Seeded RNG (see rng.js createRng).
 * @returns {{rank: number, suit: string}[]}
 */
export function createShuffledDeck(rng) {
  return shuffle(createDeck(), rng);
}

/**
 * Deal `count` cards from the top of the deck (mutates `deck` by removal).
 * @param {{rank: number, suit: string}[]} deck
 * @param {number} count
 * @returns {{rank: number, suit: string}[]} The dealt cards.
 */
export function deal(deck, count) {
  if (!Number.isInteger(count) || count < 0 || count > deck.length) {
    throw new RangeError(`Cannot deal ${count} cards from a deck of ${deck.length}`);
  }
  return deck.splice(0, count);
}

/**
 * Deal `numHoleCards` to each of `numPlayers`, then return the remaining deck.
 * Standard Hold'em deal order: one card at a time, starting left of the button.
 * @param {{rank: number, suit: string}[]} deck Mutated in place.
 * @param {number} numPlayers
 * @param {number} [numHoleCards=2]
 * @returns {{rank: number, suit: string}[][]} One array of hole cards per player.
 */
export function dealHoleCards(deck, numPlayers, numHoleCards = 2) {
  if (!Number.isInteger(numPlayers) || numPlayers < 1) {
    throw new RangeError(`Invalid player count: ${numPlayers}`);
  }
  const hands = Array.from({ length: numPlayers }, () => []);
  for (let round = 0; round < numHoleCards; round++) {
    for (let p = 0; p < numPlayers; p++) {
      hands[p].push(deck.shift());
    }
  }
  return hands;
}

/**
 * Key for a card, useful for uniqueness checks in tests.
 * @param {{rank: number, suit: string}} card
 * @returns {string}
 */
export function cardKey(card) {
  return `${card.rank}${card.suit}`;
}