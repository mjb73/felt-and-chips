// src/ui/help.js — rules/terms reference in an info ("i") overlay.
// Pure DOM: build content, emit intents via callbacks. Same pattern as menu.js.
// The body scrolls; the Close button sits outside the scroll area so it is
// always visible.

import { HAND_RANKINGS } from './hand-rankings.js';

function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

const GLOSSARY = [
  ['Blinds', 'Forced bets posted by the two players left of the button to start the action (small blind and big blind).'],
  ['Button (D)', 'The dealer marker. It rotates clockwise each hand and is the last position to act post-flop.'],
  ['Check', 'To stay in the hand without betting, only allowed when no bet is facing you.'],
  ['Call', 'To match the current bet to stay in the hand.'],
  ['Raise', 'To increase the current bet; others must call, re-raise, or fold.'],
  ['Fold', 'To give up your cards and any chips you have put in this hand.'],
  ['All-in', 'To bet every chip you have. If called, side pots are created for extra bets.'],
  ['Side pot', 'A separate pot contested only by players who covered an all-in amount. Players with smaller stacks can still win the main pot.'],
  ['Showdown', 'The final reveal when betting ends and remaining players compare hands.'],
  ['Kicker', 'A side card used to break ties between otherwise equal hands.'],
];

const HOW_TO_PLAY = [
  'Everyone gets two private hole cards; five community cards are dealt face up in the middle.',
  'Make the best five-card hand from your two hole cards plus any of the five community cards — you may use one, both or neither of yours.',
  'Betting runs in turns: check, call, raise, or fold until all remaining players have matched the current bet.',
  'Pre-flop the action starts with the player left of the big blind; the button acts last. Post-flop the first player left of the button acts first.',
  'You win the pot if everyone else folds, or by showing the best hand at showdown. Ties split the pot; odd chips go to the first seat left of the button.',
  'You are out when your stack hits zero; the last player holding chips wins the game.',
];

/**
 * Build the info panel body (objective, hand rankings, play, glossary).
 * @param {object} opts { onClose() }
 * @returns {HTMLElement}
 */
export function buildHelpPanel({ onClose } = {}) {
  const wrap = el('div', 'help-panel');
  const body = el('div', 'help-body');

  const heading = el('h2', 'menu-heading');
  heading.textContent = 'Rules';
  body.append(heading);

  const objective = el('p', 'help-objective');
  objective.textContent =
    'No-limit Texas Hold’em. You and the other seats start with equal stacks; win their chips by taking pots. There is no betting limit — you can bet any amount up to your whole stack.';
  body.append(objective);

  const ranksHeading = el('h3', 'setup-subheading');
  ranksHeading.textContent = 'Hand rankings (best to worst)';
  const ranks = el('ol', 'help-ranks');
  for (const { name, desc } of [...HAND_RANKINGS].reverse()) {
    const li = el('li');
    const strong = el('strong', 'rank-name');
    strong.textContent = name;
    li.append(strong, document.createTextNode(` — ${desc}`));
    ranks.append(li);
  }
  body.append(ranksHeading, ranks);

  const basicsHeading = el('h3', 'setup-subheading');
  basicsHeading.textContent = 'How a hand plays';
  const how = el('ol', 'help-steps');
  for (const line of HOW_TO_PLAY) {
    const li = el('li');
    li.textContent = line;
    how.append(li);
  }
  body.append(basicsHeading, how);

  const glossaryHeading = el('h3', 'setup-subheading');
  glossaryHeading.textContent = 'Terms';
  const glossary = el('dl', 'help-glossary');
  for (const [term, def] of GLOSSARY) {
    const dt = el('dt', 'help-term');
    dt.textContent = term;
    const dd = el('dd', 'help-def');
    dd.textContent = def;
    glossary.append(dt, dd);
  }
  body.append(glossaryHeading, glossary);
  wrap.append(body);

  if (onClose) {
    const actions = el('div', 'menu-actions help-actions');
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'menu-btn btn-help-close';
    close.textContent = 'Close';
    actions.append(close);
    wrap.append(actions);

    // Escape (or the Close button) closes the overlay. The listener removes
    // itself on either path; it also bails if the overlay was replaced.
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      cleanup();
      onClose();
    };
    const cleanup = () => document.removeEventListener('keydown', onKey);
    close.addEventListener('click', () => {
      cleanup();
      onClose();
    });
    document.addEventListener('keydown', onKey);
    // If the overlay node is removed from the DOM by other means (pause,
    // quit), drop the stale listener.
    const observer = new MutationObserver(() => {
      if (!wrap.isConnected) {
        cleanup();
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
  return wrap;
}

export default buildHelpPanel;
