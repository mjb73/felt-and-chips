# Texas Hold'em Poker Game

A browser-based single-player Texas Hold'em game against 2–9 AI opponents with
three difficulty levels. Pure JS game engine (no dependencies, fully unit-testable),
separated from the rendering layer.

## Tech stack

- **Platform:** browser-based, vanilla HTML / CSS / JavaScript (ES modules)
- **Engine:** dependency-free ES modules — pure, deterministic, DOM-free logic
- **Tests:** Node's built-in test runner (`node --test`), no test framework install needed
- **Assets:** real playing-card designs as SVG (52 faces + back), vendored under a
  free license (see `assets/cards/CREDITS.md`)

## Project layout

```
src/engine/   Pure game engine: deck, evaluator, rules, state machine, AI (no DOM access)
src/ui/       Rendering and DOM interaction layer (calls engine only via its public API)
src/main.js   Wiring: connects UI to engine, game loop bootstrap
assets/cards/ SVG card deck (faces + back design) + CREDITS.md license note
tests/        Unit and integration tests for the engine (node --test)
config/       Game configuration (blinds, stack sizes, difficulty parameters)
docs/         Design documents (see docs/design.md)
```

## Running

No build step required. Serve the repo root with any static file server, e.g.:

```sh
python3 -m http.server 8000
# then open http://localhost:8000/src/
```

## Running tests

```sh
npm test          # or: node --test tests/
```

## Status

Chapter 1 (setup & architecture) complete — see `todo.md` for the roadmap.
