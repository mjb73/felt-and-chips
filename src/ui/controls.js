// src/ui/controls.js — interactive betting controls (Chapter 7).
// Action buttons (Fold/Check/Call/Bet/Raise), a bet slider with an exact
// number box, quick-bet buttons (min / half pot / pot / all-in) and a live
// hand-strength readout. Pure DOM: receives a state snapshot +
// legalActions() result, emits actions via callbacks.

import { evaluate7 } from '../engine/evaluator.js';
import { formatCard } from './history.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** "You have Two Pair" / "Your cards: A♠ K♦" for the hero. */
export function describeHeroHand(state, heroId) {
  if (!state) return '';
  const hero = state.players?.find((p) => p.id === heroId);
  if (!hero || !hero.hole || hero.hole.length < 2) return '';
  if (hero.folded) return 'You folded';
  if (state.community && state.community.length >= 3) {
    try {
      return `You have ${evaluate7(hero.hole, state.community).name}`;
    } catch {
      /* fall through to the card list */
    }
  }
  return `Your cards: ${hero.hole.map(formatCard).join(' ')}`;
}

export class ActionPanel {
  /**
   * @param {HTMLElement} container
   * @param {object} callbacks onAction({type, amount?})
   */
  constructor(container, callbacks = {}) {
    this.onAction = callbacks.onAction ?? (() => {});
    this.build(container);
  }

  build(container) {
    container.innerHTML = '';
    container.classList.add('action-panel');

    this.hint = el('p', 'action-hint');
    this.hint.setAttribute('role', 'status');

    const row = el('div', 'action-buttons');
    this.foldBtn = button('btn-fold', 'Fold', () => this.emit({ type: 'fold' }));
    this.callBtn = button('btn-call', 'Check', () =>
      this.emit(this.pendingLegal?.canCheck ? { type: 'check' } : { type: 'call' })
    );
    this.raiseBtn = button('btn-raise', 'Bet', () => this.tryRaise());
    row.append(this.foldBtn, this.callBtn, this.raiseBtn);

    // Slider for rough sizing, number box for an exact amount. Both stay in
    // sync; typing is never clamped mid-entry, only on commit.
    const betRow = el('div', 'bet-row');
    this.slider = document.createElement('input');
    this.slider.type = 'range';
    this.slider.className = 'bet-slider';
    this.slider.setAttribute('aria-label', 'Bet size');
    this.slider.addEventListener('input', () => {
      this.amountInput.value = this.slider.value;
      this.syncRaiseLabel();
    });

    this.amountInput = document.createElement('input');
    this.amountInput.type = 'number';
    this.amountInput.className = 'bet-input';
    this.amountInput.inputMode = 'numeric';
    this.amountInput.setAttribute('aria-label', 'Exact bet amount');
    this.amountInput.addEventListener('input', () => {
      const v = Number(this.amountInput.value);
      if (Number.isFinite(v) && v >= Number(this.slider.min) && v <= Number(this.slider.max)) {
        this.slider.value = String(v);
      }
      this.syncRaiseLabel();
    });
    const commit = () => this.setRaiseTo(this.parseAmount());
    this.amountInput.addEventListener('change', commit);
    this.amountInput.addEventListener('blur', commit);
    this.amountInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commit();
      }
    });

    betRow.append(this.slider, this.amountInput);

    const quick = el('div', 'quick-bets');
    const mk = (label, cls, fn) => {
      const b = button(`btn-quick ${cls}`, label, fn);
      quick.append(b);
      return b;
    };
    this.minBtn = mk('Min', 'btn-quick-min', () => this.setRaiseTo(this.pendingLegal?.minRaiseTo));
    this.halfBtn = mk('½ Pot', 'btn-quick-half', () => this.setRaiseTo(this.quickAmount(0.5)));
    this.potBtn = mk('Pot', 'btn-quick-pot', () => this.setRaiseTo(this.quickAmount(1)));
    this.allInBtn = mk('All-in', 'btn-quick-allin', () => this.tryQuickAllIn());

    this.strength = el('p', 'hand-strength');
    this.strength.setAttribute('aria-live', 'polite');

    container.append(this.hint, row, betRow, quick, this.strength);
    this.setLegal(null);
  }

  /** True when no bet is facing the hero: this wager opens the betting. */
  isOpening() {
    return Boolean(this.pendingLegal?.canBet ?? this.pendingLegal?.canCheck);
  }

  /** Raise handler: an all-in raise needs a deliberate second click. */
  tryRaise() {
    const l = this.pendingLegal;
    if (!l?.canRaise) return;
    const amount = clamp(this.parseAmount() ?? l.minRaiseTo, l.minRaiseTo, l.maxRaiseTo);
    this.setRaiseTo(amount);
    if (amount >= l.maxRaiseTo && !this.armedAllIn) {
      this.armAllIn();
      return;
    }
    this.emit({ type: 'raise', amount });
  }

  /** Arm (or keep armed) the two-step all-in confirmation. */
  armAllIn() {
    this.armedAllIn = true;
    this.allInBtn.classList.add('armed');
    this.raiseBtn.classList.add('confirm');
    this.syncRaiseLabel(); // raise button flips to "Confirm all-in?"
    clearTimeout(this._allInTimer);
    this._allInTimer = setTimeout(() => this.disarmAllIn(), 2500);
  }

  disarmAllIn() {
    if (!this.armedAllIn) return;
    this.armedAllIn = false;
    clearTimeout(this._allInTimer);
    this.allInBtn.classList.remove('armed');
    this.raiseBtn.classList.remove('confirm');
    this.syncRaiseLabel();
  }

  /** Quick All-in: first click moves the slider to max and arms confirmation. */
  tryQuickAllIn() {
    const max = this.pendingLegal?.maxRaiseTo;
    if (max == null) return;
    this.setRaiseTo(max);
    if (!this.armedAllIn) this.armAllIn();
  }

  /**
   * Resolve a quick-bet sizing. Standard convention: raise-to = hero's
   * committed chips + call + fraction of the (post-call) pot.
   */
  quickAmount(fraction) {
    const l = this.pendingLegal;
    if (!l || !l.canRaise) return null;
    const call = l.callAmount ?? 0;
    const potAfterCall = (this.potSize ?? 0) + call;
    const target = Math.round((this.heroBet ?? 0) + call + potAfterCall * fraction);
    return clamp(target, l.minRaiseTo, l.maxRaiseTo);
  }

  /** Amount currently typed (or dragged); null if unusable. */
  parseAmount() {
    const typed = Number(this.amountInput.value);
    if (Number.isFinite(typed) && this.amountInput.value !== '') return Math.round(typed);
    return this.currentRaiseTo();
  }

  setRaiseTo(amount) {
    const l = this.pendingLegal;
    if (amount == null || !l) return;
    const value = clamp(Math.round(amount), l.minRaiseTo, l.maxRaiseTo);
    this.slider.value = String(value);
    this.amountInput.value = String(value);
    this.syncRaiseLabel();
  }

  currentRaiseTo() {
    const v = Number(this.slider.value);
    return Number.isFinite(v) ? v : this.pendingLegal?.minRaiseTo ?? null;
  }

  /** Verb for the current wager: "Bet" when opening, "Raise to" when facing one. */
  wagerLabel(amount) {
    return this.isOpening() ? `Bet ${amount}` : `Raise to ${amount}`;
  }

  syncRaiseLabel() {
    const l = this.pendingLegal;
    if (!l) return;
    const raw = this.parseAmount() ?? this.currentRaiseTo() ?? l.minRaiseTo;
    const amount = clamp(raw, l.minRaiseTo, l.maxRaiseTo);
    const allIn = amount >= l.maxRaiseTo;
    this.raiseBtn.textContent =
      this.armedAllIn && allIn ? 'Confirm all-in?' : allIn ? `All-in ${amount}` : this.wagerLabel(amount);
  }

  emit(action) {
    if (action.type === 'raise' && action.amount == null) return;
    this.onAction(action);
  }

  /** Store the current legal-actions result and enable/disable controls. */
  setLegal(legal) {
    this.pendingLegal = legal;
    const on = Boolean(legal);
    this.foldBtn.disabled = !on;
    this.callBtn.disabled = !on;
    this.raiseBtn.disabled = !on;
    this.slider.disabled = !on;
    this.amountInput.disabled = !on;
    for (const b of [this.minBtn, this.halfBtn, this.potBtn, this.allInBtn]) {
      b.disabled = !on;
    }
    if (!on) {
      this.callBtn.textContent = 'Check';
      this.raiseBtn.textContent = 'Bet';
      this.raiseBtn.classList.remove('confirm');
      this.amountInput.value = '';
    }
  }

  /** Show the exact chip amount on each quick-bet pill. */
  syncQuickLabels() {
    const l = this.pendingLegal;
    if (!l || !l.canRaise) {
      this.minBtn.textContent = 'Min';
      this.halfBtn.textContent = '½ Pot';
      this.potBtn.textContent = 'Pot';
      this.allInBtn.textContent = 'All-in';
      return;
    }
    const half = this.quickAmount(0.5);
    const pot = this.quickAmount(1);
    this.minBtn.textContent = `Min (${l.minRaiseTo})`;
    this.halfBtn.textContent = `½ Pot (${half})`;
    this.potBtn.textContent = `Pot (${pot})`;
    this.allInBtn.textContent = `All-in (${l.maxRaiseTo})`;
  }

  /** Flash an error message (e.g. an illegal action) in the hint line. */
  showError(message) {
    this.hint.textContent = message;
    this.hint.classList.add('error');
    clearTimeout(this._errorTimer);
    this._errorTimer = setTimeout(() => this.hint.classList.remove('error'), 2500);
  }

  /**
   * Refresh the panel.
   * @param {object} opts { state, legal, heroId, potSize, heroBet, enabled, paused }
   *   legal=null disables everything (not the hero's turn / hand over).
   */
  update({ state, legal, heroId, potSize, heroBet, enabled = true, paused = false }) {
    this.potSize = potSize ?? 0;
    this.heroBet = heroBet ?? 0;
    // A new deal starts sizing at the minimum again instead of carrying the
    // previous hand's amount.
    if (state && state.handNumber !== this._handNumber) {
      this._handNumber = state.handNumber;
      this._resetSize = true;
    }
    this.strength.textContent = state && !state.gameOver ? describeHeroHand(state, heroId) : '';
    const active = enabled && Boolean(legal) && legal.playerId === heroId;
    this.setLegal(active ? legal : null);
    if (!active) {
      this.disarmAllIn();
      this.syncQuickLabels();
      const current = state?.players.find((p) => p.id === state.currentIndex);
      let hint = '';
      if (state?.gameOver) hint = 'Game over';
      else if (paused) hint = 'Paused';
      else if (state && ['preflop', 'flop', 'turn', 'river'].includes(state.phase)) {
        hint = current ? `Waiting for ${current.name}…` : '';
      }
      this.hint.textContent = hint;
      this.hint.classList.toggle('waiting', Boolean(hint) && !paused);
      return;
    }

    const l = legal;
    const parts = [];
    if (l.toCall > 0) parts.push(`To call ${l.callAmount}`);
    if (l.canRaise) parts.push(`${l.canBet ? 'Bet' : 'Raise'} ${l.minRaiseTo}–${l.maxRaiseTo}`);
    this.hint.textContent = parts.join(' · ') || 'Your action';
    this.hint.classList.remove('waiting');

    this.foldBtn.disabled = !l.canFold;
    this.callBtn.disabled = !(l.canCheck || l.canCall);
    this.callBtn.textContent = l.canCheck ? 'Check' : `Call ${l.callAmount}`;
    this.raiseBtn.disabled = !l.canRaise;

    const canSize = l.canRaise;
    this.slider.disabled = !canSize;
    this.amountInput.disabled = !canSize;
    for (const b of [this.minBtn, this.halfBtn, this.potBtn, this.allInBtn]) {
      b.disabled = !canSize;
    }
    if (canSize) {
      this.slider.min = String(l.minRaiseTo);
      this.slider.max = String(l.maxRaiseTo);
      this.slider.step = '1';
      const current = Number(this.slider.value);
      const wanted = this._resetSize
        ? l.minRaiseTo
        : Number.isFinite(current) && current > 0
          ? current
          : l.minRaiseTo;
      const start = clamp(wanted, l.minRaiseTo, l.maxRaiseTo);
      this._resetSize = false;
      this.slider.value = String(start);
      this.amountInput.min = String(l.minRaiseTo);
      this.amountInput.max = String(l.maxRaiseTo);
      if (document.activeElement !== this.amountInput) this.amountInput.value = String(start);
      this.syncRaiseLabel();
    }
    this.syncQuickLabels();
  }
}

function button(className, label, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

export default ActionPanel;
