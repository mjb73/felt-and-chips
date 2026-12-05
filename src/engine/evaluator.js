/**
 * Hand evaluation engine.
 * Pure logic — no DOM, no randomness.
 *
 * A hand is represented by a comparable "score": an array of numbers
 * [category, ...tiebreakers] compared lexicographically. Higher is better.
 *
 * Categories:
 *   9 straight flush, 8 four of a kind, 7 full house, 6 flush,
 *   5 straight, 4 three of a kind, 3 two pair, 2 one pair, 1 high card.
 */

export const HAND_NAMES = Object.freeze({
  9: 'Straight Flush',
  8: 'Four of a Kind',
  7: 'Full House',
  6: 'Flush',
  5: 'Straight',
  4: 'Three of a Kind',
  3: 'Two Pair',
  2: 'One Pair',
  1: 'High Card',
});

/**
 * Evaluate exactly 5 cards.
 * @param {{rank: number, suit: string}[]} cards Exactly 5 cards.
 * @returns {{category: number, name: string, score: number[], cards: {rank: number, suit: string}[]}}
 */
export function evaluate5(cards) {
  if (!Array.isArray(cards) || cards.length !== 5) {
    throw new RangeError('evaluate5() requires exactly 5 cards');
  }

  const ranks = cards.map((c) => c.rank).sort((a, b) => b - a); // desc
  const isFlush = cards.every((c) => c.suit === cards[0].suit);

  // Straight detection (also handles the wheel A-2-3-4-5).
  let straightHigh = 0;
  const uniq = [...new Set(ranks)];
  if (uniq.length === 5) {
    if (ranks[0] - ranks[4] === 4) {
      straightHigh = ranks[0];
    } else if (ranks[0] === 14 && ranks[1] === 5 && ranks[4] === 2) {
      straightHigh = 5; // wheel: 5-high straight
    }
  }

  // Group by rank, ordered by count desc then rank desc.
  const counts = new Map();
  for (const r of ranks) counts.set(r, (counts.get(r) || 0) + 1);
  const groups = [...counts.entries()]
    .map(([rank, count]) => ({ rank, count }))
    .sort((a, b) => b.count - a.count || b.rank - a.rank);

  const cat = (n) => groups[0].count === n;

  let category;
  let tiebreak;

  if (straightHigh && isFlush) {
    category = 9;
    tiebreak = [straightHigh];
  } else if (cat(4)) {
    category = 8;
    tiebreak = [groups[0].rank, groups[1].rank]; // quad + kicker
  } else if (cat(3) && groups[1].count === 2) {
    category = 7;
    tiebreak = [groups[0].rank, groups[1].rank]; // trips + pair
  } else if (isFlush) {
    category = 6;
    tiebreak = ranks;
  } else if (straightHigh) {
    category = 5;
    tiebreak = [straightHigh];
  } else if (cat(3)) {
    category = 4;
    tiebreak = [groups[0].rank, groups[1].rank, groups[2].rank];
  } else if (groups[0].count === 2 && groups[1].count === 2) {
    category = 3;
    const high = Math.max(groups[0].rank, groups[1].rank);
    const low = Math.min(groups[0].rank, groups[1].rank);
    tiebreak = [high, low, groups[2].rank];
  } else if (cat(2)) {
    category = 2;
    tiebreak = [groups[0].rank, groups[1].rank, groups[2].rank, groups[3].rank];
  } else {
    category = 1;
    tiebreak = ranks;
  }

  return { category, name: HAND_NAMES[category], score: [category, ...tiebreak], cards };
}

/**
 * Compare two evaluated hands (as returned by evaluate5 / best7).
 * @param {{score: number[]}} a
 * @param {{score: number[]}} b
 * @returns {number} Negative if a < b, positive if a > b, 0 for an exact tie.
 */
export function compareHands(a, b) {
  const sa = a.score;
  const sb = b.score;
  const len = Math.max(sa.length, sb.length);
  for (let i = 0; i < len; i++) {
    const d = (sa[i] ?? 0) - (sb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * Find the best 5-card hand among 5, 6, or 7 cards by trying all C(n,5)
 * combinations.
 * @param {{rank: number, suit: string}[]} cards 5–7 cards.
 * @returns {{category: number, name: string, score: number[], cards: {rank: number, suit: string}[]}}
 */
export function bestHand(cards) {
  if (!Array.isArray(cards) || cards.length < 5 || cards.length > 7) {
    throw new RangeError('bestHand() requires 5–7 cards');
  }
  if (cards.length === 5) return evaluate5(cards);

  let best = null;
  const n = cards.length;
  for (let i = 0; i < n - 4; i++) {
    for (let j = i + 1; j < n - 3; j++) {
      for (let k = j + 1; k < n - 2; k++) {
        for (let l = k + 1; l < n - 1; l++) {
          for (let m = l + 1; m < n; m++) {
            const combo = [cards[i], cards[j], cards[k], cards[l], cards[m]];
            const result = evaluate5(combo);
            if (best === null || compareHands(result, best) > 0) best = result;
          }
        }
      }
    }
  }
  return best;
}

/**
 * Convenience wrapper: best hand from 7 cards (2 hole + 5 community).
 * @param {{rank: number, suit: string}[]} holeCards 2 cards
 * @param {{rank: number, suit: string}[]} communityCards 0–5 cards
 * @returns {{category: number, name: string, score: number[], cards: {rank: number, suit: string}[]}}
 */
export function evaluate7(holeCards, communityCards) {
  return bestHand([...holeCards, ...communityCards]);
}

/**
 * Group players into pot tiers for split pots.
 * Players with equal best-hand scores share a pot evenly.
 * @param {{id: any, hand: {score: number[]}}[]} players Evaluated players.
 * @returns {{score: number[], winnerIds: any[]}[]} Tiers, best first.
 */
export function splitPots(players) {
  const sorted = [...players].sort(
    (a, b) => compareHands({ score: b.hand.score }, { score: a.hand.score })
  );
  const tiers = [];
  for (const p of sorted) {
    const top = tiers[tiers.length - 1];
    if (top && compareHands({ score: top.score }, { score: p.hand.score }) === 0) {
      top.winnerIds.push(p.id);
    } else {
      tiers.push({ score: p.hand.score, winnerIds: [p.id] });
    }
  }
  return tiers;
}