#!/usr/bin/env node
/**
 * Headless AI difficulty benchmark.
 *
 * Plays N hands with AI-only seats and reports credits won/lost per hand, pot
 * win rate and the action mix. Use it to prove difficulty ordering after any
 * change to src/engine/ai.js.
 *
 *   node scripts/bench-ai.mjs                      # 4 seats, 1200 hands
 *   node scripts/bench-ai.mjs 3000 easy,hard       # heads-up, 3000 hands
 *   node scripts/bench-ai.mjs 1200 easy,hard,hard,hard
 *
 * Seats are dealt the button in rotation, so position is not confounded with
 * seat index. Stacks reset to 1000 every hand (this measures per-hand EV, not
 * bust-out time), blinds 5/10.
 */
import { Game } from '../src/engine/game.js';
import { createAi, publicView } from '../src/engine/ai.js';

const hands = Number(process.argv[2] ?? 1200);
const specs = (process.argv[3] ?? 'easy,hard,hard,hard').split(',');

const net = specs.map(() => 0);
const pots = specs.map(() => 0);
const acts = specs.map(() => ({ fold: 0, check: 0, call: 0, raise: 0, allin: 0 }));

const t0 = Date.now();
for (let h = 0; h < hands; h++) {
  const game = new Game({
    players: specs.map((d, i) => ({ name: `Seat${i + 1}-${d}`, stack: 1000 })),
    dealerIndex: h % specs.length,
    seed: (h * 104729 + 7) % 2147483647,
  });
  const ais = {};
  for (const p of game.players) {
    const i = Number(p.id);
    ais[p.id] = createAi({
      difficulty: specs[i],
      personality: 'balanced',
      name: p.name,
      seed: (h * 31 + i * 977) % 2147483647,
    });
  }
  game.startHand();
  let guard = 0;
  while (game.phase !== 'hand-over') {
    if (++guard > 2000) throw new Error('hand failed to terminate');
    const actor = game.players[game.currentIndex];
    const action = ais[actor.id].decide(publicView(game, actor.id), game.legalActions());
    acts[Number(actor.id)][action.type] += 1;
    game.act(action);
  }
  const winners = new Set((game.results?.winners ?? []).map(Number));
  for (const p of game.players) {
    net[Number(p.id)] += p.stack - 1000;
    if (winners.has(Number(p.id))) pots[Number(p.id)] += 1;
  }
}

const el = ((Date.now() - t0) / 1000).toFixed(1);
console.log(`${specs.join(' vs ')}  |  ${hands} hands  |  ${el}s  (${(el * 1000 / hands).toFixed(0)} ms/hand)`);
specs.forEach((d, i) => {
  const chips = (net[i] / hands).toFixed(1).padStart(7);
  const win = ((pots[i] / hands) * 100).toFixed(0).padStart(3);
  console.log(
    `  seat ${i + 1} ${d.padEnd(6)} credits/hand ${chips}   pots won ${win}%   ` +
    `${JSON.stringify(acts[i])}`
  );
});
