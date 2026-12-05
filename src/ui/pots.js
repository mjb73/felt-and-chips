// src/ui/pots.js — display-side pot math (Chapter 7).
// Pure functions: total the chips on the table and split off side pots for
// rendering. Read-only; the engine remains the source of truth for awards.

/**
 * Total chips in the pot right now. The engine's `totalCommitted` already
 * includes the current street's bets (see game.js `_postBlind`/`act`), so it
 * must not be added to `bet` again.
 * @param {Array<{totalCommitted?: number, bet?: number}>} players
 */
export function totalPot(players) {
  return players.reduce((s, p) => s + (p.totalCommitted ?? p.bet ?? 0), 0);
}

/**
 * Split the committed chips into a main pot and any genuine side pots.
 *
 * A side pot only exists when someone is all-in for less than another player
 * has committed: their stack stops at that level, so the chips above it can
 * only be contested by the players who covered them. Unequal contributions
 * from players who can still act are NOT a side pot — that is simply an
 * uncalled bet that will be matched or returned — so they stay in one pot.
 *
 * @param {Array<{id?: any, totalCommitted?: number, bet?: number, allIn?: boolean, folded?: boolean}>} players
 * @returns {{amount: number, label: string, eligible: any[]}[]}
 *   e.g. [{amount: 300, label: 'Main pot', eligible: [0,1,2]}, {amount: 200, label: 'Side pot 1', eligible: [0,1]}]
 */
export function computePots(players) {
  const committed = players.map((p) => p.totalCommitted ?? p.bet ?? 0);
  const total = committed.reduce((s, c) => s + c, 0);
  if (total <= 0) return [];

  const highest = Math.max(...committed);
  const allInCaps = [
    ...new Set(
      players
        .filter((p) => p.allIn)
        .map((p) => p.totalCommitted ?? 0)
        .filter((c) => c > 0 && c < highest)
    ),
  ].sort((a, b) => a - b);

  if (allInCaps.length === 0) {
    return [{ amount: total, label: 'Main pot', eligible: players.filter((p) => !p.folded).map((p) => p.id) }];
  }

  const bounds = [0, ...allInCaps, highest];
  const pots = [];
  for (let i = 1; i < bounds.length; i++) {
    const lo = bounds[i - 1];
    const hi = bounds[i];
    const amount = committed.reduce((s, c) => s + Math.max(0, Math.min(c, hi) - lo), 0);
    if (amount > 0) {
      pots.push({
        amount,
        label: pots.length === 0 ? 'Main pot' : `Side pot ${pots.length}`,
        // Only players who put in at least the top of this tier can win it,
        // and a folded player cannot win anything.
        eligible: players
          .filter((p, idx) => !p.folded && committed[idx] >= hi)
          .map((p) => p.id),
      });
    }
  }
  return pots;
}
