## Felt & Chips 1.0.0 — first public release

Single-player Texas Hold'em against 1–8 AI opponents, running entirely in your
browser. This release ships standalone launchers for Linux and Windows — no
Python, Node or install step; the executable serves the embedded app on
127.0.0.1 and opens your browser.

**What's in the game**

- No-limit Hold'em engine: blinds, min-raise rules, short all-ins, side pots,
  split pots with odd-chip handling left of the button.
- Three AI difficulties with distinct aggression and bluff rates, plus per-seat
  difficulty in the setup screen.
- Table controls: Fold, Check/Call, **Bet** when opening a street and
  **Raise to** when facing one; slider plus exact amount box; quick sizes that
  show their chip amounts.
- Showdown helpers: the five cards that make the winning hand are lifted and
  outlined, side pots are labelled with who can contest them.
- Rules reference (hand rankings, betting, glossary) behind the **i** button,
  and a collapsible hand-ranking legend in the right rail.
- Three table themes, sound, adjustable AI speed, persistent settings.

**Downloads**

- `felt-and-chips-1.0.0-linux-x86_64.tar.gz`
- `felt-and-chips-1.0.0-windows-x86_64.zip`
- `SHA256SUMS` for both archives

**First launch**

- Windows may show SmartScreen: choose **More info → Run anyway**.
- Linux: `tar xzf …`, then `./felt-and-chips-linux-x86_64/felt-and-chips`.
  Run `-port 8080` for a fixed port or `-no-browser` to skip opening a browser.

**Verification**

- Engine and UI tests: 123 passing (`node --test`).
- Both launchers were smoke-tested serving the embedded app (the Windows build
  under Wine); every response carries `Cache-Control: no-store`.
