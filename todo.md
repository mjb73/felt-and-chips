# Texas Hold'em Poker Game — Master To-Do List

> Workflow note: After completing each chapter, reset the context window and
> reload this file plus the project's source before starting the next chapter.
> Work through chapters in order. Check off items as you go.

---

## Chapter 1 — Project Setup & Architecture Planning

- [x] Choose tech stack (e.g., HTML/CSS/JS or a framework; browser-based or desktop)
- [x] Decide on project structure: folders for game logic, UI, assets, tests, config
- [x] Initialize project repository and package/tooling setup (build, lint, format)
- [x] Define architecture: separation of pure game-engine logic from UI layer
- [x] Write a brief design doc:
  - [x] Game state model (deck, hands, pots, players, community cards, phases)
  - [x] Data flow between UI and engine
  - [x] Difficulty system approach for AI opponents
- [x] Choose a card asset source (real playing card designs — SVG/PNG deck with all 52 cards + back design)
- [x] Set up version control hygiene (README, .gitignore, basic CONTRIBUTING notes)

**Chapter 1 exit criteria:** Repository scaffolded, design doc written, card assets selected/licensed.

---

## Chapter 2 — Core Card & Deck Engine

- [ ] Implement card representation (rank, suit)
- [ ] Implement deck creation and shuffling (Fisher–Yates, seeded RNG for testability)
- [ ] Implement dealing logic
- [ ] Write unit tests:
  - [ ] Deck has exactly 52 unique cards
  - [ ] Shuffle produces valid permutations
  - [ ] Seeded RNG reproducibility

**Chapter 2 exit criteria:** Deck/draw functions fully tested and stable.

---

## Chapter 3 — Hand Evaluation Engine

- [ ] Implement 5-card hand evaluator (all categories: high card → royal flush)
- [ ] Implement best-5-from-7 evaluation (C(7,5) combinations)
- [ ] Implement tie-breaking rules (kickers, split pots)
- [ ] Write extensive unit tests:
  - [ ] Every hand category with known examples
  - [ ] Edge cases: kickers, wheel straight (A-2-3-4-5), board play ("board plays")
  - [ ] Randomized property tests (e.g., compare against brute-force evaluator)

**Chapter 3 exit criteria:** Evaluator passes all test suites; 100% category coverage.

---

## Chapter 4 — Game Rules & Flow (No UI Yet)

- [ ] Implement Texas Hold'em game state machine:
  - [ ] Pre-flop, flop, turn, river, showdown phases
  - [ ] Blinds (small/big) and button rotation
  - [ ] Betting rounds: check, call, raise, fold; minimum raise rules
  - [ ] All-in and side-pot calculation
  - [ ] Hand completion and pot distribution (including splits)
- [ ] Implement player actions and legal-move validation
- [ ] Support 2–9 players, configurable stack sizes and blinds
- [ ] Write integration tests:
  - [ ] Full simulated hands, random actions, valid outcomes
  - [ ] Side pot scenarios with multiple all-ins
  - [ ] Chip conservation invariant tests (no chips created/destroyed)

**Chapter 4 exit criteria:** Complete rules engine passes simulation suite; no console-driven bugs.

---

## Chapter 5 — AI Opponents & Difficulty Settings

- [ ] Design AI interface: takes game state, returns an action
- [ ] Implement easy difficulty:
  - [ ] Random/basic decisions, calls often, ignores bluffing, loose-play style
- [ ] Implement medium difficulty:
  - [ ] Hand-strength-based decisions, basic pot odds, occasional bluffs
- [ ] Implement hard difficulty:
  - [ ] Pot odds + implied odds, position awareness, aggressive bluffing, exploitative adjustments
- [ ] Add per-personality flavor (tight/aggressive/loose-passive) if desired
- [ ] Difficulty must never use hidden information (no peeking at opponents' cards)
- [ ] Write tests:
  - [ ] AI never returns illegal moves
  - [ ] AI decisions respond sensibly to hand strength (spot-check tests)
- [ ] Allow mixed tables (players at different difficulties)

**Chapter 5 exit criteria:** Three distinct, legal, beatable AI levels; selection works.

---

## Chapter 6 — UI Foundation & Table Layout

- [ ] Build main table screen (oval table, seats, player positions)
- [ ] Render real playing card designs:
  - [ ] Card faces (rank + suit, proper pips) for player and community cards
  - [ ] Card back design for hidden/hole cards
  - [ ] Deal/flip animations
- [ ] Responsive layout for different screen sizes
- [ ] Visual themes (felt color, chips, background)
- [ ] Accessibility basics (contrast, keyboard focus, screen-reader labels on key controls)

**Chapter 6 exit criteria:** Static table renders correctly with real card artwork.

---

## Chapter 7 — Interactive UI: Controls & Game Feedback

- [ ] Implement player controls:
  - [ ] Bet slider + quick-bet buttons (min, pot, half-pot, all-in)
  - [ ] Fold / Check / Call / Raise buttons with legal-state highlighting
- [ ] Show player info: stack sizes, current bet, dealer button, blind indicators
- [ ] Highlight active player, last aggregator, winner at showdown
- [ ] Pot display (including side pots), chip animations
- [ ] Show/hole card handling: private cards visible only to human
- [ ] Hand history log / last-action indicators
- [ ] Sound effects and optional mute toggle (chip clinks, card deal, win jingle)
- [ ] Showdown reveal: flip opponent cards, announce winners and hand names

**Chapter 7 exit criteria:** A human can play a full hand entirely through the UI with clear feedback.

---

## Chapter 8 — Menus, Settings & Session Flow

- [ ] Main menu: New Game, settings, (optional) stats/help
- [ ] New game setup screen:
  - [ ] Select number of AI opponents (2–9)
  - [ ] Per-seat difficulty selection
  - [ ] Starting stack and blind levels
- [ ] In-game settings: sound, speed/animations, card style
- [ ] Pause/resume, quit-to-menu
- [ ] Game-over screen with final standings and rematch option
- [ ] Persist settings (localStorage or equivalent)

**Chapter 8 exit criteria:** Full session flow works start-to-finish; settings persist.

---

## Chapter 9 — Polishing User Interface ("Superb" Pass)

- [ ] Smooth card dealing animations and staggered reveals
- [ ] Chip movement / pot-sweep animations
- [ ] Winner celebration effects (subtle, not gaudy)
- [ ] Timer or thinking indicators (optional bet clock for human)
- [ ] Tooltips for rules/terms (help panel or "?" overlay)
- [ ] Error prevention UX: disable illegal actions, confirm all-in clicks
- [ ] Consistent typography, spacing, and visual hierarchy audit
- [ ] Performance pass: no jank during animations/deals (target 60fps)
- [ ] Cross-browser testing (Chrome, Firefox, Safari; and mobile if responsive)

**Chapter 9 exit criteria:** UI feels premium; no visual glitches or jank on supported browsers.

---

## Chapter 10 — Testing & Quality Assurance

- [ ] Unit test pass: run full suite, fix regressions (engine + evaluator + AI)
- [ ] Integration/E2E test pass:
  - [ ] Simulated full games at each difficulty (headless where possible)
  - [ ] UI interaction tests (click flows: bet, fold, raise, showdown)
- [ ] Long-run soak test: many hands, verify chip conservation and no crashes
- [ ] Manual test checklist:
  - [ ] Every hand category visually verified at showdown
  - [ ] Split pots and side pots visually verified
  - [ ] All difficulties beaten at least once each (sanity check difficulty curve)
- [ ] Fix all found bugs; re-run suites
- [ ] Optional: code coverage report and target thresholds

**Chapter 10 exit criteria:** All tests green; manual checklist complete; known-issue list is empty.

---

## Chapter 11 — Final Release Preparation

- [ ] Write user-facing README (how to run/play)
- [ ] Version bump and release notes
- [ ] Final build/production bundle and smoke test the built artifact
- [ ] Tag release (v1.0.0)
- [ ] Optional: deploy (GitHub Pages / static hosting) if distribution desired
- [ ] Backlog for v1.1+: multiplayer, tournaments, statistics, more themes

**Chapter 11 exit criteria:** Shippable v1.0.0 with clean build and passing tests.
