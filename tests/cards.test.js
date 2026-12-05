import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { cardFileName, cardLabel, setFaceUp } from '../src/ui/cards.js';

const here = dirname(fileURLToPath(import.meta.url));
const CARD_DIR = join(here, '..', 'assets', 'cards');

const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
const SUITS = ['s', 'h', 'd', 'c'];

test('every card maps to an SVG asset that exists', () => {
  for (const rank of RANKS) {
    for (const suit of SUITS) {
      const name = cardFileName({ rank, suit });
      assert.ok(
        existsSync(join(CARD_DIR, `${name}.svg`)),
        `missing card asset for rank ${rank}${suit} (looked for ${name}.svg)`
      );
    }
  }
});

test('face cards use letter filenames, not rank numbers', () => {
  assert.equal(cardFileName({ rank: 11, suit: 'c' }), 'Jc');
  assert.equal(cardFileName({ rank: 12, suit: 'd' }), 'Qd');
  assert.equal(cardFileName({ rank: 13, suit: 'h' }), 'Kh');
  assert.equal(cardFileName({ rank: 14, suit: 's' }), 'As');
  assert.equal(cardFileName({ rank: 10, suit: 's' }), '10s');
});

test('screen-reader labels name the card', () => {
  assert.equal(cardLabel({ rank: 14, suit: 's' }), 'Ace of Spades');
  assert.equal(cardLabel({ rank: 11, suit: 'c' }), 'Jack of Clubs');
  assert.equal(cardLabel(null), 'Face-down card');
});

test('a face-down card does not expose its identity through aria-label', () => {
  const classes = new Set();
  const attrs = {};
  const el = {
    classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) },
    setAttribute: (k, v) => { attrs[k] = v; },
  };
  el._card = { rank: 14, suit: 's' };

  setFaceUp(el, false);
  assert.equal(attrs['aria-label'], 'Face-down card');
  assert.ok(!classes.has('face-up'));

  setFaceUp(el, true);
  assert.equal(attrs['aria-label'], 'Ace of Spades');
  assert.ok(classes.has('face-up'));
});
