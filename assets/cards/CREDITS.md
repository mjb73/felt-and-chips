# Card Assets

All card artwork in this directory is **original, generated for this project** by
`scripts/generate-cards.js` (`npm run cards`). No third-party assets are used.

- `2c.svg` … `As.svg` — 52 card faces (rank + suit, standard pip layouts for 2–10,
  large centered pip for aces, framed panel with corner suits for J/Q/K).
- `back.svg` — shared card back design (crosshatch + star medallion).
- Format: SVG, 100×140 viewBox (poker proportions), scalable at any size.
- License: dedicated to the public domain (CC0 1.0 equivalent). The generator
  script ships with the repo, so the artwork can be regenerated or re-themed.

Files ship with the game; there is no runtime CDN dependency.
