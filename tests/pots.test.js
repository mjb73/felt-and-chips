import { test } from 'node:test';
import assert from 'node:assert/strict';
import { totalPot, computePots } from '../src/ui/pots.js';
import { Game } from '../src/engine/game.js';

test('totalPot sums totalCommitted only (bet is already included)', () => {
  // The engine increments both `bet` and `totalCommitted` on every wager, so a
  // player who has put 60 chips in this hand (10 of them this street) must
  // contribute 60 to the pot — not 70.
  const players = [
    { totalCommitted: 60, bet: 10 },
    { totalCommitted: 60, bet: 10 },
    { totalCommitted: 0, bet: 0 },
  ];
  assert.equal(totalPot(players), 120);
});

test('totalPot falls back to bet when totalCommitted is missing', () => {
  assert.equal(totalPot([{ bet: 5 }, {}, { totalCommitted: 7 }]), 12);
});

test('totalPot matches the engine after the blinds are posted', () => {
  const game = new Game({ playerCount: 4, seed: 11 });
  game.startHand();
  const state = game.getState();
  const truePot = state.players.reduce((s, p) => s + p.totalCommitted, 0);
  assert.equal(truePot, game.smallBlind + game.bigBlind);
  assert.equal(totalPot(state.players), truePot);
});

test('computePots: unequal live bets are one pot, not a side pot', () => {
  // Pre-flop, SB 5 vs BB 10: nobody is all-in, so the extra 5 is just an
  // uncalled bet. It must not render as a side pot.
  const players = [
    { id: 0, totalCommitted: 5, allIn: false },
    { id: 1, totalCommitted: 10, allIn: false },
    { id: 2, totalCommitted: 0, allIn: false },
    { id: 3, totalCommitted: 0, allIn: false },
  ];
  assert.deepEqual(computePots(players), [
    { amount: 15, label: 'Main pot', eligible: [0, 1, 2, 3] },
  ]);
});

test('computePots: single pot when contributions are equal', () => {
  const players = [
    { id: 0, totalCommitted: 30, allIn: false },
    { id: 1, totalCommitted: 30, allIn: false },
  ];
  assert.deepEqual(computePots(players), [
    { amount: 60, label: 'Main pot', eligible: [0, 1] },
  ]);
});

test('computePots: two players, one short all-in', () => {
  // P0 all-in 100, P1 puts in 300. Main pot 200 (100+100), side pot 200.
  const players = [
    { id: 'a', totalCommitted: 100, allIn: true },
    { id: 'b', totalCommitted: 300, allIn: false },
  ];
  const pots = computePots(players);
  assert.equal(pots.length, 2);
  assert.deepEqual(pots[0], { amount: 200, label: 'Main pot', eligible: ['a', 'b'] });
  assert.deepEqual(pots[1], { amount: 200, label: 'Side pot 1', eligible: ['b'] });
});

test('computePots: three-way side pots', () => {
  // Contributions 50 / 150 / 400 with the first two all-in:
  // level 50 x3 = 150, level 100 x2 = 200, level 250 x1 = 250.
  const players = [
    { id: 0, totalCommitted: 50, allIn: true },
    { id: 1, totalCommitted: 150, allIn: true },
    { id: 2, totalCommitted: 400, allIn: false },
  ];
  const pots = computePots(players);
  assert.deepEqual(pots.map((p) => p.amount), [150, 200, 250]);
  assert.deepEqual(
    pots.map((p) => p.label),
    ['Main pot', 'Side pot 1', 'Side pot 2']
  );
  // Each tier is contested only by the players who covered it.
  assert.deepEqual(pots.map((p) => p.eligible), [[0, 1, 2], [1, 2], [2]]);
});

test('computePots: a folded player contributes chips but cannot win a tier', () => {
  const players = [
    { id: 0, totalCommitted: 100, allIn: true },
    { id: 1, totalCommitted: 100, folded: true },
    { id: 2, totalCommitted: 300, allIn: false },
  ];
  const pots = computePots(players);
  assert.deepEqual(pots.map((p) => p.eligible), [[0, 2], [2]]);
});

test('computePots: live street bets are not counted twice', () => {
  const players = [
    { id: 0, totalCommitted: 50, bet: 50 },
    { id: 1, totalCommitted: 50, bet: 50 },
  ];
  assert.deepEqual(computePots(players), [
    { amount: 100, label: 'Main pot', eligible: [0, 1] },
  ]);
  assert.equal(totalPot(players), 100);
});

test('computePots: empty table', () => {
  assert.deepEqual(computePots([]), []);
  assert.deepEqual(computePots([{ totalCommitted: 0, bet: 0 }]), []);
});

test('computePots: total always equals sum of contributions', () => {
  const players = [
    { id: 0, totalCommitted: 100, allIn: true },
    { id: 1, totalCommitted: 300, allIn: false },
    { id: 2, totalCommitted: 120, allIn: false },
  ];
  const pots = computePots(players);
  const sum = pots.reduce((s, p) => s + p.amount, 0);
  assert.equal(sum, totalPot(players));
});
