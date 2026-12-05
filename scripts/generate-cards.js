// Generates the 52-card SVG deck + back design into assets/cards/.
// Original artwork (no third-party assets): pip layouts follow the standard
// playing-card arrangement for ranks 2-10; aces get one large centered pip;
// court cards (J/Q/K) use a framed panel with the rank letter and corner suits.
//
// Run: npm run cards   (or: node scripts/generate-cards.js)

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'cards');

const SUITS = {
  s: { name: 'spades', color: '#22222a' },
  h: { name: 'hearts', color: '#c8102e' },
  d: { name: 'diamonds', color: '#c8102e' },
  c: { name: 'clubs', color: '#22222a' },
};
const RANK_STR = { 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

// Suit glyphs, drawn inside a 100x100 box (y grows downward).
const SUIT_SHAPES = {
  h: '<path d="M50 90 C22 66 8 47 8 30 C8 16 18 7 30 7 C39 7 46 12 50 20 C54 12 61 7 70 7 C82 7 92 16 92 30 C92 47 78 66 50 90 Z"/>',
  d: '<path d="M50 5 L90 50 L50 95 L10 50 Z"/>',
  s: '<path d="M50 6 C50 6 14 36 14 58 C14 72 24 80 34 80 C41 80 46 77 49 72 C47 85 42 93 33 97 L67 97 C58 93 53 85 51 72 C54 77 59 80 66 80 C76 80 86 72 86 58 C86 36 50 6 50 6 Z"/>',
  c: '<circle cx="50" cy="26" r="17"/><circle cx="29" cy="55" r="17"/><circle cx="71" cy="55" r="17"/><path d="M43 60 C43 80 39 92 30 97 L70 97 C61 92 57 80 57 60 Z"/>',
};

// Suit glyph placement: <use> of a per-suit symbol, scaled around (x, y).
function glyph(suit, x, y, size, rotate = false) {
  const scale = size / 100;
  const tx = x - size / 2;
  const ty = y - size / 2;
  // The glyph is drawn in a 100x100 box, so it rotates about its own center
  // (50,50) in that local space, not about (x,y) in the card viewBox.
  const rot = rotate ? ' rotate(180 50 50)' : '';
  return `<use href="#suit-${suit}" fill="${SUITS[suit].color}" transform="translate(${tx} ${ty}) scale(${scale})${rot}"/>`;
}

// Standard pip layouts (center coordinates in the 100x140 viewBox).
// Pips below the horizontal midline are rotated 180 degrees, as on real cards.
const PIPS = {
  2: [[50, 37], [50, 103]],
  3: [[50, 37], [50, 70], [50, 103]],
  4: [[33, 37], [67, 37], [33, 103], [67, 103]],
  5: [[33, 37], [67, 37], [50, 70], [33, 103], [67, 103]],
  6: [[33, 37], [67, 37], [33, 70], [67, 70], [33, 103], [67, 103]],
  7: [[33, 37], [67, 37], [50, 53.5], [33, 70], [67, 70], [33, 103], [67, 103]],
  8: [[33, 37], [67, 37], [50, 53.5], [33, 70], [67, 70], [50, 86.5], [33, 103], [67, 103]],
  9: [[33, 37], [67, 37], [33, 59], [67, 59], [50, 70], [33, 81], [67, 81], [33, 103], [67, 103]],
  10: [[33, 37], [67, 37], [50, 48], [33, 59], [67, 59], [33, 81], [67, 81], [50, 92], [33, 103], [67, 103]],
};

const FONT = "Georgia, 'Times New Roman', serif";

function cornerIndex(rank, suit) {
  const label = RANK_STR[rank];
  // Bolder and larger than a real card's index: at 30–58 px on screen the
  // thin serif original was hard to read.
  const fs = label === '10' ? 20 : 22;
  const top = `<text x="13" y="26" font-family="${FONT}" font-size="${fs}" font-weight="800" text-anchor="middle">${label}</text>` +
    glyph(suit, 13, 38, 15);
  const bottom = `<g transform="rotate(180 50 70)">${top}</g>`;
  return `<g fill="${SUITS[suit].color}" color="${SUITS[suit].color}">${top}${bottom}</g>`;
}

function pips(rank, suit) {
  const big = rank === 14;
  const size = big ? 54 : 18;
  const spots = big ? [[50, 70]] : PIPS[rank];
  return `<g color="${SUITS[suit].color}">` +
    spots.map(([x, y]) => glyph(suit, x, y, size, y > 70)).join('') +
    '</g>';
}

function court(rank, suit) {
  const label = RANK_STR[rank];
  const color = SUITS[suit].color;
  const corners = [
    [36, 40, false], [64, 40, false], [36, 100, true], [64, 100, true],
  ].map(([x, y, r]) => glyph(suit, x, y, 12, r)).join('');
  return `
  <g>
    <rect x="24" y="28" width="52" height="84" rx="5" fill="#f7f2e4" stroke="${color}" stroke-width="1.6"/>
    <rect x="28" y="32" width="44" height="76" rx="3" fill="none" stroke="${color}" stroke-width="0.8"/>
    <g color="${color}">${corners}</g>
    <text x="50" y="85" font-family="${FONT}" font-size="40" font-weight="bold" text-anchor="middle" fill="${color}">${label}</text>
  </g>`;
}

function cardSvg(rank, suit) {
  const body = rank === 14 ? pips(rank, suit) : rank >= 11 ? court(rank, suit) : pips(rank, suit);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 140" role="img">
  <defs>
    <g id="suit-${suit}">${SUIT_SHAPES[suit]}</g>
  </defs>
  <rect x="1" y="1" width="98" height="138" rx="9" fill="#fdfdfb" stroke="#c9c9cf" stroke-width="1.5"/>
  ${cornerIndex(rank, suit)}
  ${body}
</svg>
`;
}

function backSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 140" role="img">
  <defs>
    <pattern id="crosshatch" width="10" height="10" patternUnits="userSpaceOnUse">
      <rect width="10" height="10" fill="#2a4a9e"/>
      <path d="M0 0 L10 10 M10 0 L0 10" stroke="#4668c4" stroke-width="1.1"/>
    </pattern>
  </defs>
  <rect x="1" y="1" width="98" height="138" rx="9" fill="#fdfdfb" stroke="#c9c9cf" stroke-width="1.5"/>
  <rect x="6" y="6" width="88" height="128" rx="6" fill="url(#crosshatch)" stroke="#f2ead0" stroke-width="2.5"/>
  <ellipse cx="50" cy="70" rx="24" ry="34" fill="#1d3577" stroke="#e8d9a0" stroke-width="2"/>
  <polygon points="50,52 54.7,64.2 67.6,64.8 57.6,73.1 60.9,85.6 50,78.6 39.1,85.6 42.4,73.1 32.4,64.8 45.3,64.2"
    fill="#e8d9a0"/>
</svg>
`;
}

mkdirSync(OUT, { recursive: true });
let count = 0;
for (const suit of Object.keys(SUITS)) {
  for (let rank = 2; rank <= 14; rank++) {
    writeFileSync(join(OUT, `${RANK_STR[rank]}${suit}.svg`), cardSvg(rank, suit));
    count++;
  }
}
writeFileSync(join(OUT, 'back.svg'), backSvg());
console.log(`Wrote ${count} card faces + back.svg to assets/cards/`);
