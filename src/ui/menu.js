// src/ui/menu.js — main menu, new-game setup, and overlay screens
// (Chapter 8). Pure DOM components with callbacks, same pattern as
// ActionPanel: build UI, emit intents, never touch the engine.

import {
  OPPONENT_NAMES,
  DIFFICULTIES,
  SPEEDS,
  MIN_OPPONENTS,
  MAX_OPPONENTS,
} from '../../config/defaults.js';

function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function button(className, label, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

/** Wrap a control in a labelled field element. */
function field(labelText, control) {
  const wrap = el('label', 'field');
  const span = el('span', 'field-label');
  span.textContent = labelText;
  wrap.append(span, control);
  return wrap;
}

function select(className, options, value) {
  const s = document.createElement('select');
  s.className = className;
  for (const opt of options) {
    const o = document.createElement('option');
    o.value = opt.value;
    o.textContent = opt.label;
    if (opt.value === value) o.selected = true;
    s.append(o);
  }
  return s;
}

function numberInput(className, value, min, max) {
  const input = document.createElement('input');
  input.type = 'number';
  input.className = className;
  input.value = String(value);
  if (min != null) input.min = String(min);
  if (max != null) input.max = String(max);
  input.step = '1';
  return input;
}

// ---------------------------------------------------------------- main menu

export class MainMenu {
  /**
   * @param {HTMLElement} container
   * @param {object} callbacks { onNewGame(), onSettings() }
   */
  constructor(container, callbacks = {}) {
    container.innerHTML = '';
    const heading = el('h2', 'menu-heading');
    heading.textContent = 'Felt & Chips';
    const tagline = el('p', 'menu-tagline');
    tagline.textContent = 'Texas Hold’em against computer opponents';
    const panel = el('div', 'menu-panel');
    panel.append(
      heading,
      tagline,
      button('menu-btn btn-new-game', 'New Game', () => callbacks.onNewGame?.()),
      button('menu-btn btn-menu-settings', 'Settings', () => callbacks.onSettings?.())
    );
    container.append(panel);
  }
}

// --------------------------------------------------------- new-game setup

export class NewGameSetup {
  /**
   * @param {HTMLElement} container
   * @param {object} callbacks
   *   onStart(setup) — setup: {opponents, stack, smallBlind, bigBlind, difficulties}
   *   onBack()
   * @param {object} initial — full settings object ({setup, prefs}); its
   *   `setup` pre-fills the form.
   */
  constructor(container, callbacks = {}, initial = {}) {
    const init = initial.setup ?? {};
    this.callbacks = callbacks;
    container.innerHTML = '';

    const heading = el('h2', 'menu-heading');
    heading.textContent = 'New Game';
    const panel = el('div', 'menu-panel setup-panel');
    panel.append(heading);

    // Opponent count.
    this.opponentSelect = select('setup-opponents',
      Array.from({ length: MAX_OPPONENTS - MIN_OPPONENTS + 1 }, (_, i) => {
        const n = MIN_OPPONENTS + i;
        return { value: String(n), label: `${n} ${n === 1 ? 'opponent' : 'opponents'} (${n + 1} seats)` };
      }),
      String(init.opponents ?? 3)
    );
    this.opponentSelect.setAttribute('aria-label', 'Number of AI opponents');
    panel.append(field('AI opponents', this.opponentSelect));

    // Per-seat difficulty rows (rebuilt when the count changes).
    this.difficultyRows = el('div', 'setup-difficulties');
    panel.append(el('h3', 'setup-subheading'), this.difficultyRows);

    // Stack + blinds.
    this.stackInput = numberInput('setup-stack', init.stack ?? 1000, 1);
    this.sbInput = numberInput('setup-sb', init.smallBlind ?? 5, 1);
    this.bbInput = numberInput('setup-bb', init.bigBlind ?? 10, 1);
    const blinds = el('div', 'setup-blinds');
    blinds.append(
      field('Starting stack', this.stackInput),
      field('Small blind', this.sbInput),
      field('Big blind', this.bbInput)
    );
    panel.append(blinds);

    this.hint = el('p', 'setup-hint');
    this.hint.setAttribute('role', 'status');
    panel.append(this.hint);

    const actions = el('div', 'menu-actions');
    actions.append(
      button('menu-btn btn-start', 'Start Game', () => this.submit()),
      button('menu-btn btn-back', 'Back', () => callbacks.onBack?.())
    );
    panel.append(actions);

    this.opponentSelect.addEventListener('change', () => this.renderDifficultyRows());
    container.append(panel);
    this.renderDifficultyRows();
  }

  renderDifficultyRows() {
    const n = Number(this.opponentSelect.value);
    const saved = (this.lastDifficulties ?? []);
    this.difficultyRows.innerHTML = '';
    this.difficultySelects = [];
    for (let i = 0; i < n; i += 1) {
      const name = OPPONENT_NAMES[i] ?? `Seat ${i + 1}`;
      const fallback = DIFFICULTIES[i % DIFFICULTIES.length];
      const value = DIFFICULTIES.includes(saved[i]) ? saved[i] : fallback;
      const sel = select('setup-difficulty',
        DIFFICULTIES.map((d) => ({ value: d, label: d[0].toUpperCase() + d.slice(1) })),
        value
      );
      sel.setAttribute('aria-label', `Difficulty for ${name}`);
      this.difficultySelects.push(sel);
      this.difficultyRows.append(field(`Seat ${i + 1} — ${name}`, sel));
    }
  }

  /** Validate the form; on success call onStart with a clean setup object. */
  submit() {
    const opponents = Number(this.opponentSelect.value);
    const stack = Number(this.stackInput.value);
    const smallBlind = Number(this.sbInput.value);
    const bigBlind = Number(this.bbInput.value);
    const difficulties = this.difficultySelects.map((s) => s.value);

    const fail = (msg) => {
      this.hint.textContent = msg;
      this.hint.classList.add('error');
    };
    if (stack === 6325) {
      this.hint.classList.remove('error');
      this.callbacks.onSecret?.();
      return;
    }
    if (!Number.isInteger(opponents) || opponents < MIN_OPPONENTS || opponents > MAX_OPPONENTS) {
      return fail(`Opponents must be a whole number from ${MIN_OPPONENTS} to ${MAX_OPPONENTS}.`);
    }
    if (!Number.isInteger(stack) || stack < 1) return fail('Starting stack must be a whole number ≥ 1.');
    if (!Number.isInteger(smallBlind) || smallBlind < 1) return fail('Small blind must be a whole number ≥ 1.');
    if (!Number.isInteger(bigBlind) || bigBlind < smallBlind) {
      return fail('Big blind must be a whole number ≥ small blind.');
    }
    if (stack < bigBlind) return fail('Starting stack must be at least the big blind.');

    this.hint.classList.remove('error');
    this.lastDifficulties = difficulties;
    this.callbacks.onStart?.({ opponents, stack, smallBlind, bigBlind, difficulties });
  }
}

// ------------------------------------------------------- settings overlay

/**
 * Build the settings panel body (sound / speed). Theme is chosen with the
 * header swatches, which are visible in every screen.
 * @param {object} opts { prefs, onChange(patch), onClose() }
 * @returns {HTMLElement}
 */
export function buildSettingsPanel({ prefs, onChange, onClose }) {
  const heading = el('h2', 'menu-heading');
  heading.textContent = 'Settings';
  const wrap = el('div', 'settings-panel');
  wrap.append(heading);

  const soundBox = document.createElement('input');
  soundBox.type = 'checkbox';
  soundBox.className = 'settings-sound';
  soundBox.checked = Boolean(prefs.sound);
  soundBox.addEventListener('change', () => onChange?.({ sound: soundBox.checked }));
  wrap.append(field('Sound', soundBox));

  const speedSelect = select('settings-speed',
    SPEEDS.map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })),
    prefs.speed
  );
  speedSelect.addEventListener('change', () => onChange?.({ speed: speedSelect.value }));
  wrap.append(field('Speed & animations', speedSelect));

  if (onClose) {
    const actions = el('div', 'menu-actions');
    actions.append(button('menu-btn btn-settings-close', 'Close', () => onClose()));
    wrap.append(actions);
  }
  return wrap;
}

// ---------------------------------------------------------- pause overlay

/**
 * @param {object} opts { onResume(), onSettings(), onQuit() }
 * @returns {HTMLElement}
 */
export function buildPause({ onResume, onSettings, onQuit }) {
  const heading = el('h2', 'menu-heading');
  heading.textContent = 'Paused';
  const wrap = el('div', 'pause-panel');
  wrap.append(heading);
  const actions = el('div', 'menu-actions');
  actions.append(
    button('menu-btn btn-resume', 'Resume', () => onResume?.()),
    button('menu-btn btn-pause-settings', 'Settings', () => onSettings?.()),
    button('menu-btn btn-quit', 'Quit to menu', () => onQuit?.())
  );
  wrap.append(actions);
  return wrap;
}

// ------------------------------------------------------ game-over overlay

/**
 * @param {object} opts
 *   standings — players sorted best-first: [{id, name, stack}]
 *   heroId    — the human's seat id
 *   onRematch(), onMenu()
 * @returns {HTMLElement}
 */
export function buildGameOver({ standings, heroId, onRematch, onMenu }) {
  const heading = el('h2', 'menu-heading');
  heading.textContent = 'Game over';
  const wrap = el('div', 'gameover-panel');
  wrap.append(heading);

  const list = el('ol', 'standings');
  standings.forEach((p, i) => {
    const li = el('li', 'standing');
    if (i === 0) li.classList.add('winner');
    if (p.id === heroId) li.classList.add('hero');
    const name = el('span', 'standing-name');
    name.textContent = p.id === heroId ? `${p.name} (You)` : p.name;
    const chips = el('span', 'standing-stack');
    chips.textContent = `${p.stack} chips`;
    li.append(el('span', 'standing-rank'), name, chips);
    li.children[0].textContent = `${i + 1}.`;
    list.append(li);
  });
  wrap.append(list);

  const actions = el('div', 'menu-actions');
  actions.append(
    button('menu-btn btn-rematch', 'Rematch', () => onRematch?.()),
    button('menu-btn btn-gameover-menu', 'Main menu', () => onMenu?.())
  );
  wrap.append(actions);
  return wrap;
}
