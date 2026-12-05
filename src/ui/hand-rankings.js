// src/ui/hand-rankings.js — the single list of poker hand categories, ordered
// from weakest to strongest. The Rules panel shows it best-first and the
// in-game legend shows it exactly as written here.

export const HAND_RANKINGS = Object.freeze([
  { name: 'High card', desc: 'Nothing else — the highest card plays.' },
  { name: 'One pair', desc: 'Two cards of the same rank.' },
  { name: 'Two pair', desc: 'Two different pairs.' },
  { name: 'Three of a kind', desc: 'Three cards of the same rank.' },
  { name: 'Straight', desc: 'Five cards in sequence, mixed suits (A can be high or low).' },
  { name: 'Flush', desc: 'Five cards of one suit, any order.' },
  { name: 'Full house', desc: 'Three of a kind plus a pair, e.g. 8-8-8-4-4.' },
  { name: 'Four of a kind', desc: 'Four cards of the same rank, e.g. 9-9-9-9-K.' },
  { name: 'Straight flush', desc: 'Five cards in sequence, all of one suit.' },
  { name: 'Royal flush', desc: 'A-K-Q-J-10, all of one suit — the unbeatable hand.' },
]);

export default HAND_RANKINGS;
