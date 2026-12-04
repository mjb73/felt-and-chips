# Contributing

## Ground rules

1. **Engine stays pure.** Nothing under `src/engine/` may touch the DOM, `window`,
   or do I/O. It receives state, returns new state / actions. This keeps it unit-testable.
2. **All randomness goes through an injectable RNG.** Never call `Math.random()`
   directly in engine code; pass a seeded RNG so tests are reproducible.
3. **Tests with every change.** New engine behavior needs unit tests in `tests/`.
4. **No hidden information.** AI code must only read information that the acting
   player is legally allowed to know.

## Workflow

- Work chapter-by-chapter through `todo.md`; check items off as they complete.
- Run `npm test` before committing; all tests must pass.
- Keep commits focused; write a short imperative summary ("Add side-pot calculation").
- Formatting: 2-space indent, semicolons, single quotes in JS. Prefer clear names
  over comments.

## Style

- ES modules only; no CommonJS in `src/`.
- Engine modules export small, pure functions or small classes; no global state.
