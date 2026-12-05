// src/ui/cards.js — renders playing-card elements from engine Card objects.
// The only place that knows card asset filenames. Cards can be face-up or
// face-down (back design) and flip between the two with a CSS animation.

const CARD_URL = (name) => `/assets/cards/${name}.svg`;

const RANK_FILES = { 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

const SUIT_NAMES = { s: 'Spades', h: 'Hearts', d: 'Diamonds', c: 'Clubs' };
const RANK_NAMES = {
  2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven',
  8: 'Eight', 9: 'Nine', 10: 'Ten', 11: 'Jack', 12: 'Queen', 13: 'King', 14: 'Ace',
};

/** Screen-reader label for a card, e.g. "Ace of Spades". */
export function cardLabel(card) {
  if (!card) return 'Face-down card';
  return `${RANK_NAMES[card.rank]} of ${SUIT_NAMES[card.suit]}`;
}

/**
 * Asset filename (without extension) for a card, e.g. "Ah", "10d", "Jc".
 * Face cards use letters, not ranks: 11 -> J, 12 -> Q, 13 -> K, 14 -> A.
 */
export function cardFileName(card) {
  return `${RANK_FILES[card.rank] ?? '?'}${card.suit}`;
}

/**
 * Create a card element.
 * @param {object|null} card engine Card, or null for a card of unknown identity
 * @param {boolean} faceUp whether the front should show
 * @returns {HTMLElement} .card wrapper; toggle via setFaceUp()
 */
export function createCard(card = null, faceUp = false) {
  const el = document.createElement('div');
  el.className = 'card' + (faceUp ? ' face-up' : '');

  const inner = document.createElement('div');
  inner.className = 'card-inner';

  const front = document.createElement('img');
  front.className = 'card-face card-front';
  front.src = CARD_URL(card ? cardFileName(card) : 'back');
  front.alt = '';
  front.draggable = false;

  const back = document.createElement('img');
  back.className = 'card-face card-back';
  back.src = CARD_URL('back');
  back.alt = '';
  back.draggable = false;

  inner.append(front, back);
  el.append(inner);

  setCardIdentity(el, card, faceUp);
  return el;
}

/** Update which card a rendered card shows (and optionally flip it). */
export function setCardIdentity(el, card, faceUp) {
  el._card = card;
  const front = el.querySelector('.card-front');
  front.src = CARD_URL(card ? cardFileName(card) : 'back');
  setFaceUp(el, faceUp);
}

/** Flip a card between back and face without rebuilding it. */
export function setFaceUp(el, faceUp) {
  el.classList.toggle('face-up', faceUp);
  el.setAttribute('role', 'img');
  // A face-down card must not leak its identity through the accessible name.
  el.setAttribute(
    'aria-label',
    faceUp && el._card ? cardLabel(el._card) : 'Face-down card'
  );
}
