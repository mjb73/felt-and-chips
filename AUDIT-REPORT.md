# Audit — Felt & Chips (Texas Hold'em)

Date: 2026-12-05
Scope: whole app (engine + UI), UI/UX emphasis.
Method: every source file read end-to-end; 110 unit tests run; app played in a real
browser (Chrome/CDP) at 1440x900, 1366x768, 1920x1080, 390x844, with 4 and 9 seats;
DOM measured (rects, computed styles, scroll extents) and screenshots reviewed.

Status of the phase: **identification + authorised fix round.**
No file was changed during the audit itself; every fix listed in
"Fix round — status" below was applied afterwards, in the order the report
recommends, and verified in the browser and the test suite.

Baseline facts (at audit time)
- `npm test`: 110/110 pass, 0 fail.
- No console errors, no failed module loads during a full hand and a showdown.
- Git: 82 files uncommitted/untracked (the app exists only in the working tree
  beyond the Chapter-1 scaffold), plus a leftover `.debug-blank.png` (161 KB).

---

## HIGH

### H1. The game screen never fills the window — whole app renders as a ~565px island
- `src/ui/theme.css:125` (`main { display:flex; flex-direction:column; align-items:center }`)
  + `index.html:29` (`#screen-game` has no width).
- A column flex container with `align-items:center` sizes each child to max-content;
  `#screen-game` therefore collapses to 565px and `.game-layout { width:100% }`
  (theme.css:414) is 100% of that. The table, controls and history are all that wide.
- Measured at 1440x900: `#screen-game` 565px, `.table` 269x151, action panel 269px wide,
  with ~440px of dead space either side. Same at 1920. At 780px window: table 269px.
- This is the single biggest reason the app looks unfinished: every other visual
  problem is amplified by a postage-stamp table.
- Verified fix (DevTools only): `#screen-game, #screen-menu { width:100% }` →
  layout 1200px, table 904x509, controls 904px.
- Fix: give the two screens `width:100%` (or `align-self:stretch` on `main > section`).

### H2. Pot display double-counts every betting round, inventing side pots
- `src/ui/pots.js:9-11` sums `totalCommitted + bet`; `src/ui/pots.js:20-24` does the
  same for layering.
- The engine already includes the current-street bet in `totalCommitted`
  (`src/engine/game.js:215-218, 296-300, 319-322`). `getState()` returns both, so the UI
  counts this street's chips twice.
- Probe (4-handed, after blinds): true pot 15, `totalPot()` 30,
  `computePots()` → `[Main pot 20, Side pot 1 10]`.
- Live UI: pre-flop "Main pot 40 / Side pot 1: 30" when the real pot was 40; a phantom
  side pot appears on every hand while bets are still in front of players.
- Knock-on: the quick-bet buttons size off this inflated pot (`src/ui/controls.js:117-124`),
  so "Pot"/"½ Pot" raise roughly twice the intended amount.
- The tests encode the wrong contract (`tests/pots.test.js:5-14, 68-76` treat
  `totalCommitted` and `bet` as disjoint). Fix the two sums, then the tests.
- Fix: sum `totalCommitted` only (it is the cumulative hand commitment).

### H3. Blinds are posted one seat too early for 3+ players — the button posts the small blind
- `src/engine/game.js:186-192`: `const sbIdx = this.dealerIndex;` for every table size.
  That is correct for heads-up only; for 3-9 players SB is button+1 and BB button+2.
- Probe (4 seats, dealer 0): P0 posts SB 5, P1 posts BB 10. Real Hold'em: P1 SB, P2 BB.
- Visible in the UI: the same player carries the `D` badge and the `SB` badge every hand
  (seen in the browser: "You 995 — D — SB"), and the history reads "You posts SB 5".
- Pre-flop order is internally consistent with this (BB acts last) but the positions are
  shifted: the button pays a blind every hand, which is a real fairness/positional error,
  not just a label.
- The tests assert the bug (`tests/game.test.js:84-100` destructures
  `[sb, bb, other] = game.players`; `:128-133` says "Dealer 0 = SB").
- Fix: `sbIdx = this._nextWithChips(this.dealerIndex)` for 3+ players, keep the
  heads-up special case (button = SB), `bbIdx = this._nextWithChips(sbIdx)`; update tests.

### H4. Settings and Help do not pause the game; the AI keeps acting behind the overlay
- `src/main.js:107` `openSettings(fromPause)` and `src/main.js:126` `openHelp()` show an
  overlay but never set `paused`; `settingsBtn`/`helpBtn` handlers (main.js:431-433) call
  them mid-hand.
- Measured: with the Help overlay open for 4 s, the hand history grew from 4 to 8 lines;
  same for Settings. The player returns to a hand that has moved on, having missed the
  opponents' actions.
- Fix: pause on open (`paused = true; stopAi(); draw()`), resume on close, and reuse the
  existing pause/return-to-pause logic so closing Settings from the pause menu still
  returns to the pause panel.

### H5. Folded players' hole cards are revealed at showdown
- `src/ui/table.js:232-237`: `const faceUp = isHero || reveal;` — `reveal` is true for
  the whole table whenever `results.showdown`, so every folded seat flips face-up too.
- Evidence: at showdown Bo and Cy (folded pre-flop) had `class="card face-up"` and
  `aria-label="Ten of Hearts"` / `"Nine of Hearts"`. They also render at 0.45 opacity +
  grayscale, so they look like ghosted card backs, which is worse: users cannot tell
  whether the card is revealed.
- Fix: `faceUp = isHero || (reveal && !p.folded)` (and leave folded seats face-down).

### H6. The primary-action styling never applies — CSS targets ids, JS sets classes
- `src/ui/controls.js:29-34` builds buttons with `className = 'btn-call'`, `'btn-raise'`;
  `src/ui/theme.css:506-513` styles `#btn-call`, `#btn-raise` (ids).
- Computed style on the live call button: `background rgba(255,255,255,0.08)`,
  `border rgba(255,255,255,0.25)` — i.e. the intended gold "recommended action" treatment
  never renders. All three action buttons look equally weighted.
- Same class-vs-id confusion for `.btn-quit` (class in `menu.js:254`, id in `index.html:33`).
- Fix: change the CSS selectors to `.btn-call` / `.btn-raise` (or set ids in `button()`).

---

## MEDIUM

### M1. Layout ignores viewport height — controls and "Deal next hand" fall below the fold
- `.table` is width-driven (`aspect-ratio:16/9`, theme.css:139-143), so the page is
  944px tall at any width where the table hits its 904px max.
- At 1366x768: action panel 647-857, "Deal next hand" 869-907, document 944 → the bet
  slider and the next-hand button are off-screen. At 1440x900 the next-hand button is
  clipped by 44px. Only 1920x1080 fits exactly.
- Fix: cap the table by height, e.g.
  `.table-area { width: min(100%, 1000px, calc((100vh - 330px) * 16 / 9)); }`, and let
  the action panel be the fixed-height element.

### M2. Seats are positioned outside the table box and collide with the chrome
- Seat ring is 50±46% / 50±44% (table.js:20-28) while the felt is inset 6% / 5%
  (theme.css:145-156). Measured at 1440x900: top seat "Bo" 80-178 vs topbar bottom 99 →
  it sits under Pause/Settings/Quit. Hero seat 515-638 vs status line 613-635 → the hero
  plate covers the "Pre-flop — … to act" text.
- Fix: pull the ring in (≈42% / 38%), or reserve a header row and render the status line
  above the table instead of below it.

### M3. The deck stack reads as a stray card lying on the felt
- `.deck-stack` is anchored at table centre + `translate(90px,-140%)` (theme.css:377-398),
  measured at 655-713 x 239-320 — just above the community cards, inside the felt.
- Users (and screenshot review) read it as a face-down board card that has been dealt
  early. Fix: dock it against the rail (e.g. right edge, rotated slightly) or hide it
  outside the deal animation.

### M4. Bet chips overlap nameplates and hole cards
- `table.js:251-264` nudges `.bet` toward the centre by 35%/50% of *its own* size, while
  `.bet` is centred on the seat (theme.css:350-362). Measured: a "110" chip sits on the
  hero's 8♥ and the lower-right index; Ada's "80" chip covers her card corner.
- Fix: position bets on the felt side of the seat (offset by a fixed distance toward
  table centre), and stack multiple chips instead of one glyph.

### M5. Pot keeps showing the awarded chips after the hand is over
- `table.js:136-154` computes the pot from `totalCommitted` for every state, including
  `hand-over`, while `_showdown()` has already added the pot to the winners' stacks
  (game.js:544-553). At the showdown reviewed: "Pot 360" still displayed next to
  Ada's stack of 1,180 (which already contains the 360).
- Fix: render the pot as "Won by Ada — 360" at hand-over (or empty it), not as a live pot.

### M6. Themes only repaint the felt; menus and panels stay classic green
- `.menu-btn` hardcodes `#2f7d4f` (theme.css:777-786); `.menu-panel`/`.overlay-panel > *`
  use `var(--panel-bg, rgba(20,24,22,.92))` (theme.css:760-772) but `--panel-bg` is
  defined nowhere.
- Verified under `data-theme="midnight"`: menu button `rgb(47,125,79)` (classic green),
  panel `rgba(20,24,22,.92)`. Switching theme changes the table and background only.
- Fix: add `--panel-bg` and `--btn-primary` to each theme block and use them.

### M7. The bet clock implies a time limit that does not exist
- `controls.js:217-223` restarts a 30 s CSS animation (theme.css:917-941); there is no
  JS timeout and nothing happens when it drains. A player reasonably concludes their hand
  will be auto-checked/folded.
- Fix: remove it, or wire it to a real countdown with an auto-check/fold action (and say so).

### M8. Hand history forgets every previous hand
- `history.js:68-79` clears the list whenever `handNumber` changes. After hand 2 the log
  only ever contains hand 2; there is no session log, no replay, no stats.
- Fix: keep a per-hand section list and collapse older hands; the engine history is
  already per-hand and cheap to retain.

### M9. No hand-strength or odds feedback for the player
- The evaluator already exists (`src/engine/evaluator.js`) and is used for the AI, but the
  hero sees nothing until showdown: no "You have: Two Pair (4s and 3s)", no pot-odds or
  call-cost percentage. On a table with 9 seats this is the difference between learning
  and guessing.

### M10. Mobile/narrow layout degrades badly at 9 seats
- At 390x844: seat plates reach x=1 and x=389 (edge to edge), the header wraps to two rows,
  the table is only 268px tall, hero plate overlaps the status line, and document height
  is 892 > 844.
- Theme swatches are 26x26 (theme.css:88-95) — below the 44px tap-target guidance.
- Fix: two-row seat ring below ~520px, 44px swatches, and hide the name in favour of the
  avatar on the narrowest breakpoint (or a collapsible seat list).

### M11. The Help overlay's only visible exit is Escape
- `help.js:65-72` puts the Close button at the end of a scrollable panel
  (`max-height:85vh; overflow-y:auto`, theme.css:869-877). At 1440x900 the panel is 765px
  tall and the button is below the fold.
- Fix: sticky footer, or a top-right × that is always visible; also close on backdrop click
  and add Escape to Settings/Pause for consistency.

### M12. Two competing sound toggles and two theme pickers
- Sound: checkbox in Settings (`menu.js:210-215`) + "🔊 Sound on" in the action bar
  (`controls.js:64-68`). Theme: three header swatches (`index.html:14-18`) + a select in
  Settings (`menu.js:224-229`). Both stay in sync, but they cost the player the question
  "which one is the real setting?".
- Fix: keep the in-game quick toggles, drop the duplicates from the settings panel (or
  make the panel the only place and remove the header swatches).

---

## LOW / cleanup

- L1. Dead CSS: `.action-panel-row` (theme.css:469-475) has no element; `#btn-call`/
  `#btn-raise` never match (see H6); `--panel-bg` is referenced but undefined.
- L2. Duplicate `@media` blocks: `max-width:640px` at theme.css:702, 717, 910;
  `prefers-reduced-motion` at 709, 731, 996.
- L3. `speed: 'off'` only disables `.card.dealing` (theme.css:842). Pot-bump, chip-pop,
  winner glow, pot sweep and the bet clock all still animate.
- L4. `index.html` has no favicon, no meta description, no `theme-color`; the tab title is
  prefixed with an emoji.
- L5. README is stale: "Chapter 1 complete", and it says to open `http://localhost:8000/src/`
  — `index.html` is at the repo root.
- L6. Copy: "You posts SB 5" (history.js:23) should be "You post SB 5"; the help text says
  "the player left of the button acts first pre-flop" (help.js:27) — the player left of the
  BB acts first; the button is last pre-flop.
- L7. `.controls.js:54-62` appends the quick-bet buttons twice (the second `quick.append(...)`
  re-appends the same nodes — harmless reorder, but confusing).
- L8. `panel.update()` shows "Waiting for <name>…" even while paused (controls.js:198-205).
- L9. Empty community slots are labelled "Community card N" before they are dealt
  (table.js:63-68).
- L10. Skip-link targets `#table`, which is not focusable — the link scrolls but does not
  move focus.
- L11. `.debug-blank.png` (161 KB) at repo root; the whole app is uncommitted (82 paths) —
  one `git add -A && git commit` would protect it.

---

## What it feels like to use (plain language)

The deal, the cards and the betting logic read as a real poker table. The shell around
them does not yet: on a normal monitor the table sits in a narrow column in the middle of
the screen, the players at the top sit partly underneath the Pause/Settings/Quit row, and
your own nameplate covers the line that tells you whose turn it is. The pot is wrong
during every betting round — it counts the chips in front of players twice and invents a
side pot that nobody is contesting. The button carries the small-blind badge every hand.
Open Help or Settings mid-hand and the opponents keep playing behind the panel.

Then the things a player wants next are simply absent: there is no readout of your own
hand until showdown, no record of the hands you have played once the next one is dealt,
and no way to size a bet except dragging a slider (Fold/Call/Raise have no keyboard keys).

Ranked fixes, in the order I would do them:
1. Make the game screen full width and height-aware (H1 + M1) — one CSS rule each, and the
   app instantly looks like a poker client instead of a widget.
2. Correct the pot maths (H2) — wrong information is worse than missing information.
3. Move the blinds to the right seats (H3) — the one rules error that a poker player sees
   immediately.
4. Pause on Settings/Help (H4) and stop revealing folded cards (H5).
5. Seat/status/bet-chip geometry (M2, M4, M3): keep plates inside the rail, put the status
   line above the table, dock the deck, move chips to the felt side.
6. Add the two things that make it feel finished: a hand-strength chip for the hero (M9)
   and a session history that survives the next deal (M8).

Sketch of the target table column:

    +------------------------------------------------------------------+
    | Pause   Settings   Quit                        Pot 360  (won Ada) |
    |  ............  Blinds 5/10 — flop — Ada to act ................  |
    |        [Bo 1,000]                              [Cy 1,000]        |
    |   [Dee]            [ 3s  9c  Kd  ]                     [Eli]     |
    |   [Gus]                        deck                        [Fay] |
    |        [Ada 990]                               [Hal 1,000]       |
    |                       [ You  995 · pair of 5s ]                  |
    +------------------------------------------------------------------+
    | To call 10 (pot 40) | Fold | Call 10 | Raise to [----|----] 40   |
    | Min  1/2 pot  Pot  All-in                       You have: 5s 5d   |
    +------------------------------------------------------------------+
    (hand history collapses into a drawer instead of taking a permanent
     280px column on narrower screens)

---

## Verified good

- 110/110 engine/UI unit tests pass; chip-conservation simulations included.
- No console errors or 404s for modules; a full hand and a showdown run clean.
- Cards are real SVGs, legible at 58px and at 31px; `aria-label` is "Ace of Spades"-style
  on every face-up card.
- Reduced-motion is respected for deal and pot-sweep animations.
- Focus-visible outlines exist; the help overlay cleans up its Escape listener via
  MutationObserver.
- Engine is genuinely DOM-free and deterministic; publicView() strips other players' cards
  from AI input.

## Suggested next step

Fix H1/H2/H3/H6 first (all small, all visible), then H4/H5, then the M2/M3/M4 geometry
pass. Each fix is verifiable in the browser with the same measurements used here.

---

# Fix round — status

Applied after the audit, in the recommended order. Backup taken first:
`../texas holdem.backup-20261205-092432/` (the audit's `.debug-blank.png` is in its
`leftovers/` directory). Tests: **117/117 pass** (up from 110; four new UI tests and
three rewritten ones).

## Findings fixed

| ID | State | How it was verified |
|----|-------|---------------------|
| H1 | Fixed | `#screen-game,#screen-menu{width:100%}`. Measured 1408px screen at 1440 viewport; table 836x470 instead of 269x151. |
| H2 | Fixed | `totalPot`/`computePots` use `totalCommitted` only; side pots are split only at all-in caps. Measured pre-flop pot 15 (was 30 + phantom side pot); "Pot" quick-bet raise-to 35 (was 50). Engine-integration test added. |
| H3 | Fixed | SB = seat left of button, BB = next; heads-up unchanged. Probe: 4-handed dealer 0 → seats 1/2 post 5/10. UI shows D on one seat, SB and BB on the next two; pre-flop order starts left of BB. Tests updated (`game.test.js`, `ai.test.js`). |
| H4 | Fixed | Settings/Help now set `paused` via `pauseForModal()`. With Help open 4 s the history stopped growing and the hint read "Paused"; closing resumed the AI. Pause → Settings → Close → Resume path also exercised (this path previously hit a `ReferenceError`, see N4). |
| H5 | Fixed | `faceUp = isHero || (reveal && !p.folded)`. At showdown a folded seat keeps `face-up` off; aria-label also no longer leaks (N3). |
| H6 | Fixed | CSS selectors changed to `.btn-call`/`.btn-raise` (and `:not(:disabled)`). Live call button now renders the gold border/background. |
| M1 | Fixed | Table width capped by `100dvh`: at 1440x900, 1366x768 and 1920x1080 `scrollHeight === innerHeight` and the next-hand button is on screen. |
| M2 | Fixed | Seat ring inset to 42/38%; status line moved above the table. No seat overlaps the topbar or the status text at 1440 or 390. |
| M3 | Fixed | Deck docked bottom-left, inside the table box; no intersection with any seat at 4 or 9 seats. |
| M4 | Fixed | Bet chips offset radially by half the seat box + 18/16px. Measured: zero intersections with hole cards or nameplates. |
| M5 | Fixed | At hand-over the pot shows "Bo wins 180" instead of a pot that has already been paid. |
| M6 | Fixed | `--panel-bg`/`--btn-primary` added per theme. Under midnight the menu button is rgb(93,70,135) and the panel is purple; classic restores rgb(47,125,79). |
| M7 | Removed | The 30 s bet-clock element, JS and CSS are gone; nothing implies a timeout that does not exist. |
| M8 | Fixed | History keeps every hand of the session (verified: Hand #1 and Hand #2 both present after the next deal); auto-scroll only when already at the bottom. |
| M9 | Added | Action panel shows "Your cards: A♥ 10♦" pre-flop and "You have Two Pair" from the flop, using the existing evaluator. |
| M10 | Improved | 390x844 with 9 seats: no horizontal overflow (scrollWidth 390), side seats 10px+ from the edges, swatches 44px at ≤640px. |
| M11 | Fixed | Help body scrolls in its own container; Close is outside it. Close button bottom measured at 769 (900 viewport) and 685 (768 viewport). |
| M12 | Fixed | Theme select and action-bar mute removed; sound lives in Settings, themes on the header swatches. |
| L1 | Fixed | Dead `.action-panel-row`, `#btn-call`/`#btn-raise` and the undefined `--panel-bg` are gone. |
| L2 | Fixed | Duplicate `max-width:640px` and `prefers-reduced-motion` blocks consolidated. |
| L3 | Fixed | `data-speed="off"` disables pot-bump, chip-pop, winner glow and the pot sweep as well as the deal (verified `animationName: none`). |
| L4 | Fixed | Favicon (inline SVG), description and theme-color added; emoji dropped from the title. |
| L5 | Fixed | README rewritten: correct URL, controls, status. |
| L6 | Fixed | "You post/call/fold/check/raise/win" second-person grammar; help text now describes the real pre-flop order. |
| L7 | Fixed | Duplicate quick-bet append removed. |
| L8 | Fixed | Hint reads "Paused" while paused instead of "Waiting for …". |
| L9 | Fixed | Empty community slots are labelled "Empty community card slot". |
| L10 | Fixed | `#table` is focusable (`tabindex="-1"`), so the skip link moves focus. |
| L11 | Fixed | `.debug-blank.png` moved to the backup's `leftovers/`. |

## Found during the fix round (all fixed)

- **N1 (HIGH) — J/Q/K rendered as broken images.** `cards.js` built filenames from the
  numeric rank (`11c.svg`, `12d.svg`, `13h.svg`) while the assets are `Jc.svg`,
  `Qd.svg`, `Kh.svg`. Every face card was a broken image (caught on the first fixed
  screenshot: a Jack of Clubs hole card). Fixed with an explicit rank→file map; new
  `tests/cards.test.js` asserts all 52 filenames resolve to files on disk.
- **N2 (MEDIUM) — `el.hidden = true` did not hide bet chips.** Author `display:flex`
  on `.bet` overrides the UA `[hidden]` rule, so a stale chip from the previous
  street/hand stayed on the felt (seen on the hero with no live bet). Fixed with
  `.bet[hidden]{display:none}`.
- **N3 (MEDIUM) — face-down cards leaked their identity through `aria-label`.** Folded
  or hidden cards still announced "Ten of Spades". Fixed: label is "Face-down card"
  unless the card is actually face-up; unit test added.
- **N4 (HIGH, latent) — ReferenceError on Resume after Settings-from-pause.**
  `openSettings()` built the pause panel with `onResume: resume` (a function that does
  not exist; the real one is `resumeGame`). Clicking Resume there threw and left the
  game paused with the overlay gone. Fixed in the rewritten modal path.

## Still open (deliberately)

- The app remains uncommitted in git (86 paths). No commit was made during the fix
  round; run `git add -A && git commit` when you are happy with the diff.
- The hero's seat still overhangs the table's bottom edge by ~5px by design (it is the
  viewer's seat); with the status line moved above the table nothing is covered.
- No keyboard shortcuts were added (audit suggested them in prose only, not as a
  numbered finding).

## UX round (betting terminology, sizing, table reads)

| # | Change | Verified |
|---|--------|----------|
| U1 | Opening a street is a **Bet**; only a wager over an existing bet is **Raise to**. `legalActions()` exposes `canBet`; the panel, hint and the history log all use the engine's `openingBet` flag | Flop with no bet → hint "Bet 10–990", button "Bet 50"; after typing 140 → "Bet 140"; history "You bet 140". Unit tests: `bet vs raise` (opening true/false), `a raise with nothing to face reads as a bet` |
| U2 | Showdown banner grammar: "You win 1260" / "Ada wins 310" / "You & Ada win" via exported `winVerb()` | `winVerb` tests; live showdown showed "Ada wins 310" |
| U3 | Exact-size number box beside the slider; syncs both ways, clamps on change/blur/Enter, no spinner arrows; sizing resets to the minimum on each new deal | typed 140 → button "Bet 140"; typed 5 → commits 20; typed 99999 → "All-in 1000"; first hand default 20 (was carrying the previous hand's 50) |
| U4 | Quick-bet pills show their chip amount — "Min (20) · ½ Pot (23) · Pot (35) · All-in (1000)"; recomputed on every legal-action update | measured in-game; clicking ½ Pot set 23, Min set 20 |
| U5 | Action hierarchy: Fold muted red, Check/Call neutral, Bet/Raise filled primary (`--btn-primary`), armed all-in pulses | computed styles: fold `rgba(150,40,40,.2)` / `#ffc2c2`; raise `rgb(47,125,79)` |
| U6 | Bolder card indices: 22 px / weight 800 (20 px for "10"), suit pip 15 px — regenerated all 52 faces from `scripts/generate-cards.js` | rendered 10♥ and K♣ at 2× — indices complete, inside the border, no pip collision |
| U7 | Showdown highlight: the five cards that make the winning hand get `win-card` (lift + gold outline), the rest dim; engine now returns `results.hands[id].cards` | live showdown: 5 win-card, 8 dim-card; hero's losing K♠/2♠ dimmed; unit test asserts 5 unique cards per hand |
| U8 | Side pots are labelled with who can win them ("Side pot 1: 1200", title "Contested by You & Cy"); `computePots()` returns `eligible` | synthetic all-in render: main 60 / side 1200 with the right names; pot tests cover tier eligibility and folded players |
| U9 | Collapsible hand-ranking legend in the right rail, High card → Royal flush, numbered. Opens as a dropdown so the layout never moves; click-away or Esc closes. One shared `hand-rankings.js` feeds both the legend and the Rules panel | closed height 0 / `aria-expanded=false`, open 293px with all 10 rows, `docH` stays 900 and 768 at 1440×900 and 1366×768; phone (390×844) opens upward, no horizontal scroll; outside click and Esc close; `hand-rankings` test pins the order |

Left out on purpose: the optional **four-colour deck** — the bold indices fix the
legibility complaint without a second 52-file asset set and a new setting. Say the word
if you want it.
