# Design Document — Texas Hold'em Game

Chapter 1 architecture & design decisions.

## 1. Tech stack decision

- **Browser-based, vanilla HTML/CSS/JS (ES modules).** No framework: the app is a
  single-player table game with one screen of real-time state; React/Vue would add
  build tooling without benefit. ES modules give clean engine/UI separation with zero
  build step.
- **Testing with `node --test`** (built into Node ≥ 18): the engine is DOM-free, so it
  runs identically under Node for tests and under the browser at runtime. No test
  framework or bundler install required.
- **SVG card assets** for crisp rendering at any size and easy theming/recoloring.

## 2. Project structure

```
src/engine/   deck.js, rng.js, evaluator.js, game.js (state machine), ai.js
src/ui/       table.js (layout/render), cards.js (card rendering), controls.js, menu.js
src/main.js   Composition root: engine instance <-> UI
assets/cards/ card SVGs + CREDITS.md
tests/        *.test.js run by node --test
config/       defaults.js (blinds, stacks, difficulty params)
docs/         this file
```

**Rule:** `src/engine/` never imports from `src/ui/`, and never touches `window`,
`document`, or the DOM. `src/ui/` is the only layer that knows about the browser.

## 3. Game state model

A single immutable-ish state object owned by the engine; the UI renders a snapshot.

```
GameState {
  phase: 'preflop' | 'flop' | 'turn' | 'river' | 'showdown' | 'hand-over'
  deck: Card[]                  // remaining undealt cards
  community: Card[]             // 0, 3, 4, or 5 board cards
  pots: { amount, eligible: PlayerId[] }[]   // main + side pots, ordered
  players: Player[]
  dealerIndex: number           // button position, rotates each hand
  currentIndex: PlayerId        // whose turn to act
  currentBet: number            // highest bet in the current round
  minRaise: number              // minimum legal raise increment
  lastAggressorIndex: PlayerId | null
  history: Action[]             // log of this hand (for UI + replay)
}

Player {
  id, name
  stack: number                 // chips remaining
  hole: Card[]                  // 2 private cards (UI hides AI holes until showdown)
  bet: number                   // chips committed this betting round
  totalCommitted: number        // chips committed this hand (for side pots)
  folded: boolean
  allIn: boolean
  difficulty: 'easy' | 'medium' | 'hard'
  personality: 'tight' | 'aggressive' | 'loose-passive' | null  // flavor only
}

Card { rank: 2..14, suit: 'c'|'d'|'h'|'s' }   // rank 14 = Ace
```

Hand lifecycle: post blinds → deal hole cards → betting round → deal flop/turn/river
(with a betting round after each) → showdown → distribute pots → rotate button.

## 4. Data flow between UI and engine

Unidirectional, command/query style — the UI never mutates state directly:

1. **Commands (UI → engine):** `playerAction(action)` where action ∈
   `{fold, check, call, raise(amount), allIn}`; also `startHand(config)`.
   The engine validates legality and either rejects (returns error + unchanged state)
   or advances the state machine.
2. **Queries (UI ← engine):** the engine exposes `getState()` (a defensive snapshot)
   and an `onStateChange(listener)` subscription. The UI re-renders from the snapshot.
3. **AI:** when it becomes an AI seat's turn, the engine asks each AI
   (`decide(state, playerId, rng) -> action`), feeds the result through the same
   validation path as human input, and paces it with UI-facing delays.
4. **Determinism:** all randomness (shuffle, AI bluff noise) flows through an injected
   seeded RNG stored on the engine, never `Math.random()` in engine code.

## 5. Difficulty system (AI opponents)

Three levels over the same decision skeleton (estimate equity → compare to the
price of continuing → choose fold/check/call/raise). Difficulty changes only the
*quality of the equity estimate* and *discipline*, never the rules:

- **Easy:** equity from a tiny Monte-Carlo sample (noisy), calls far wider than pot
  odds justify (call margin -0.18), raises on hunches, ~18% random legal actions.
- **Medium:** ~80-sample equity, pays the right price with a small margin (+0.05),
  mild discount when facing aggression, occasional bluff, ~4% mistakes.
- **Hard:** ~160-sample equity, tight price discipline (+0.015), discounts its
  equity by how much pressure it faces (ranges narrow with aggression), position
  aware (button acts last), value-bets thinner than medium, bluffs at a balanced
  frequency, sizes raises by pot fraction, no random mistakes.

Measured with `scripts/bench-ai.mjs` (heads-up, 1000-credit stacks, 5/10 blinds,
1200 hands): hard beats easy by ~+66 credits/hand, medium beats easy by ~+44, and
hard beats medium by ~+12. Three hard seats vs one easy seat leave the easy seat
around -43 to -64 credits/hand.

Constraints:

- **No hidden information:** an AI's decision function may read only public state plus
  its own hole cards (plus, optionally, modeled opponent tendencies — never actual cards).
- Difficulty only changes parameters/strategy code, never rule enforcement.
- Mixed tables allowed: difficulty is per-player.

## 6. Card asset decision

- **Format:** SVG — scalable, themeable, tiny, no sprite atlas needed.
- **Set:** a real, public-domain / freely-licensed 52-card SVG deck **plus a back
  design**, vendored into `assets/cards/` at implementation time (Chapter 6), with
  the source + license recorded in `assets/cards/CREDITS.md`. Candidates: openly
  licensed SVG playing-card sets (e.g., the "SVG playing cards" CC0/public-domain
  sets on OpenGameArt). No runtime CDN dependency — files ship with the game.
- Each face renders rank + suit pips; the shared back design is used for hidden cards.

## 7. Configuration

`config/defaults.js` exports tunables: starting stacks, blind schedule, players
count, AI difficulty mapping. Loaded by `main.js`, overridable by future settings UI
(persisted via localStorage in Chapter 8).
