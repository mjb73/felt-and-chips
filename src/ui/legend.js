// src/ui/legend.js — collapsible hand-ranking legend for the game screen.
// Closed by default; opens as a dropdown so the list never moves the layout.
// Built from the one shared list in hand-rankings.js (weakest -> strongest).

import { HAND_RANKINGS } from './hand-rankings.js';

function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

/**
 * Render the legend into a container.
 * @param {HTMLElement} container
 * @returns {{set(collapsed: boolean, animate?: boolean): void, isCollapsed(): boolean}}
 */
export function createLegend(container) {
  container.classList.add('concertina', 'legend');
  container.innerHTML = '';

  const toggle = el('button', 'concertina-toggle');
  toggle.type = 'button';
  toggle.id = 'legend-toggle';
  toggle.setAttribute('aria-controls', 'legend-body');

  const label = el('span', 'legend-label');
  label.textContent = 'Hand rankings';

  const right = el('span', 'concertina-toggle-right');
  const hint = el('span', 'legend-hint');
  hint.textContent = 'High → Royal';
  const chevron = el('span', 'concertina-chevron');
  chevron.setAttribute('aria-hidden', 'true');
  right.append(hint, chevron);
  toggle.append(label, right);

  const body = el('div', 'concertina-body');
  body.id = 'legend-body';
  const inner = el('div', 'concertina-body-inner');
  const list = el('ol', 'legend-list');
  HAND_RANKINGS.forEach(({ name, desc }, i) => {
    const li = el('li', 'legend-row');
    li.title = desc;
    const idx = el('span', 'legend-index');
    idx.textContent = String(i + 1);
    const strong = el('strong', 'legend-name');
    strong.textContent = name;
    li.append(idx, strong);
    list.append(li);
  });
  inner.append(list);
  body.append(inner);

  container.append(toggle, body);

  const set = (collapsed, animate = true) => {
    if (!animate) {
      body.style.transition = 'none';
      void body.offsetHeight; // commit 'none' before the class flips
    }
    container.classList.toggle('collapsed', collapsed);
    toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    if (!animate) body.style.transition = '';
  };

  set(true, false); // the dropdown starts closed on every load

  const close = () => {
    set(true, true);
    detach();
  };
  const onOutside = (e) => {
    if (!container.contains(e.target)) close();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
  };
  function detach() {
    document.removeEventListener('click', onOutside);
    document.removeEventListener('keydown', onKey);
  }
  function attach() {
    document.addEventListener('click', onOutside);
    document.addEventListener('keydown', onKey);
  }

  toggle.addEventListener('click', () => {
    const collapsed = !container.classList.contains('collapsed');
    set(collapsed, true);
    detach();
    if (!collapsed) {
      // Defer so the click that opened it does not immediately count as
      // "outside" and close it again.
      setTimeout(attach, 0);
    }
  });

  return {
    set,
    isCollapsed: () => container.classList.contains('collapsed'),
  };
}

export default createLegend;
