import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HAND_RANKINGS } from '../src/ui/hand-rankings.js';

test('hand rankings run weakest to strongest, ten categories', () => {
  assert.equal(HAND_RANKINGS.length, 10);
  assert.deepEqual(
    HAND_RANKINGS.map((r) => r.name),
    [
      'High card',
      'One pair',
      'Two pair',
      'Three of a kind',
      'Straight',
      'Flush',
      'Full house',
      'Four of a kind',
      'Straight flush',
      'Royal flush',
    ]
  );
  assert.ok(HAND_RANKINGS.every((r) => r.desc && r.desc.length > 10));
});
