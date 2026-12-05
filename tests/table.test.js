import { test } from 'node:test';
import assert from 'node:assert/strict';
import { winVerb, seatPositions } from '../src/ui/table.js';

test('winVerb: the human gets "win", a lone opponent "wins", splits "win"', () => {
  assert.equal(winVerb(['You']), 'win');
  assert.equal(winVerb(['Ada']), 'wins');
  assert.equal(winVerb(['You', 'Ada']), 'win');
  assert.equal(winVerb(['Ada', 'Bo']), 'win');
  // A bot named "You" would be odd, but the check is name-based and cheap.
  assert.equal(winVerb(['you']), 'win');
});

test('seatPositions: hero at the bottom, every seat inside the felt', () => {
  for (const n of [2, 4, 6, 9]) {
    const pos = seatPositions(n);
    assert.equal(pos.length, n);
    assert.ok(Math.abs(pos[0].x - 50) < 1e-9);
    assert.ok(pos[0].y > 80, 'hero sits at the bottom');
    for (const p of pos) {
      assert.ok(p.x >= 5 && p.x <= 95 && p.y >= 5 && p.y <= 95);
    }
  }
});
