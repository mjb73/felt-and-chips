// Manual smoke test: runs src/main.js + the UI layer against a minimal DOM
// stub (no browser needed). Not part of `npm test`.
// Run: node scripts/dom-smoke.mjs
import { pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

class El {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this._cls = new Set();
    this.children = [];
    this.parentNode = null;
    this.dataset = {};
    this.attributes = {};
    this._text = '';
    this._listeners = {};
    this.hidden = false;
    this.disabled = false;
    const self = this;
    this.style = { setProperty: (k, v) => { self.style['_' + k] = v; } };
    this.classList = {
      add: (...c) => c.forEach((x) => self._cls.add(x)),
      remove: (...c) => c.forEach((x) => self._cls.delete(x)),
      contains: (c) => self._cls.has(c),
      toggle: (c, force) => {
        const on = force === undefined ? !self._cls.has(c) : !!force;
        if (on) self._cls.add(c); else self._cls.delete(c);
        return on;
      },
    };
  }
  get className() { return [...this._cls].join(' '); }
  set className(v) { this._cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get innerHTML() { return ''; }
  set innerHTML(v) { if (v === '') this.children = []; }
  get textContent() { return this._text || this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this._text = String(v); this.children = []; }
  get firstChild() { return this.children[0] ?? null; }
  append(...nodes) { for (const n of nodes) { this.children.push(n); n.parentNode = this; } }
  remove() {
    if (this.parentNode) {
      const i = this.parentNode.children.indexOf(this);
      if (i >= 0) this.parentNode.children.splice(i, 1);
    }
  }
  get value() {
    if (this.tagName === 'SELECT') {
      const sel = this.children.find((o) => o.selected) ?? this.children[0];
      return sel?.value ?? '';
    }
    return this._value ?? '';
  }
  set value(v) {
    if (this.tagName === 'SELECT') {
      let matched = false;
      for (const o of this.children) {
        o.selected = String(o.value) === String(v);
        if (o.selected) matched = true;
      }
      if (!matched && this.children[0]) this.children[0].selected = true;
    } else {
      this._value = String(v);
    }
  }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  addEventListener(type, fn) { (this._listeners[type] ??= []).push(fn); }
  click() { (this._listeners.click ?? []).forEach((fn) => fn({})); }
  get offsetWidth() { return 50; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 50, height: 70 }; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  querySelectorAll(sel) {
    const out = [];
    const cls = sel.replace(/^\./, '');
    const walk = (n) => {
      for (const c of n.children) {
        if (c._cls.has(cls)) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
  findAll(pred) {
    const out = [];
    const walk = (n) => { for (const c of n.children) { if (pred(c)) out.push(c); walk(c); } };
    walk(this);
    return out;
  }
}

const byId = {};
for (const id of [
  'table', 'controls', 'history', 'btn-next',
  'screen-menu', 'screen-game', 'menu-root', 'overlay-root',
  'btn-pause', 'btn-settings', 'btn-quit', 'btn-help',
]) byId[id] = new El('div');

globalThis.document = {
  createElement: (tag) => new El(tag),
  getElementById: (id) => byId[id] ?? null,
  querySelectorAll: () => [],
  body: new El('body'),
};
globalThis.window = { matchMedia: () => ({ matches: false }) };

// Importing main.js boots the app: the main menu is shown (Chapter 8).
await import(pathToFileURL(join(ROOT, 'src/main.js')).href);

// Walk the menu: New Game -> Start Game (defaults: 3 opponents, 1000 stack).
const menuRoot = byId['menu-root'];
const clickIn = (root, cls) => {
  const b = root.querySelectorAll('.' + cls)[0];
  if (!b) throw new Error('FAIL: menu button .' + cls + ' not found');
  b.click();
};
clickIn(menuRoot, 'btn-new-game');
clickIn(menuRoot, 'btn-start');
await new Promise((r) => setTimeout(r, 200));

const area = byId.table;
const findAll = (pred) => area.findAll(pred);
const seats = findAll((e) => e._cls.has('seat'));
const cards = findAll((e) => e._cls.has('card'));
const hero = seats.find((s) => s._cls.has('hero'));
const cardsIn = (el) => el.findAll((e) => e._cls.has('card'));
const status = findAll((e) => e._cls.has('table-status'))[0];
const pot = findAll((e) => e._cls.has('pot'))[0];

const assert = (cond, msg) => { if (!cond) throw new Error('FAIL: ' + msg); console.log('ok -', msg); };

assert(seats.length === 4, `4 seats rendered (got ${seats.length})`);
assert(hero !== undefined, 'hero seat exists');
assert(cardsIn(hero).filter((c) => c._cls.has('face-up')).length === 2, 'hero has 2 face-up cards');
const aiCards = seats.filter((s) => !s._cls.has('hero')).flatMap(cardsIn);
assert(aiCards.length === 6 && aiCards.every((c) => !c._cls.has('face-up')), 'AI cards all face-down');
assert(cardsIn(hero).every((c) => c.attributes['aria-label']?.includes('of')), 'hero cards have aria-labels');
assert(status.textContent.length > 0, `status line rendered: "${status.textContent}"`);
assert(pot._cls.has('visible'), 'pot visible after blinds posted');
assert(findAll((e) => e._cls.has('dealer-chip')).length === 1, 'exactly one dealer button');
assert(findAll((e) => e._cls.has('blind')).length >= 2, 'SB/BB blind badges shown');
const slots = findAll((e) => e._cls.has('community-slot'));
assert(slots.length === 5 && slots.every((s) => !s.firstChild), '5 empty community slots preflop');
const bets = findAll((e) => e._cls.has('bet')).filter((b) => !b.hidden);
assert(bets.length >= 2, `blind bets shown (${bets.length})`);
assert(cards.every((c) => /^\/assets\/cards\//.test(c.querySelector('.card-front')?.src ?? '')), 'card assets use /assets/cards/ URLs');

// Control panel built: action buttons, slider, quick bets, mute.
const controls = byId.controls;
const btn = (cls) => controls.querySelectorAll('.' + cls)[0] ?? null;
assert(btn('btn-fold') && btn('btn-call') && btn('btn-raise'), 'fold/check/call/raise buttons built');
assert(btn('btn-quick-min') && btn('btn-quick-pot') && btn('btn-quick-allin'), 'quick-bet buttons built');
assert(btn('btn-mute'), 'mute toggle built');
assert(controls.querySelectorAll('.bet-slider').length === 1, 'bet slider built');

// Hand history log shows blind postings.
assert(/posts (SB|BB)/.test(byId.history.textContent), `history log has blind lines: "${byId.history.textContent.slice(0, 80)}…"`);

// Drive the hand to completion through the controls: click whichever action
// is legal (call > raise > fold) until the hand is over. AI moves are on timers.
const deadline = Date.now() + 120000;
let finished = false;
while (Date.now() < deadline) {
  const stText = status.textContent;
  if (/won the pot|Hand over|Game over/i.test(stText)) { finished = true; break; }
  const call = btn('btn-call');
  const raise = btn('btn-raise');
  const fold = btn('btn-fold');
  if (call && !call.disabled) call.click();
  else if (raise && !raise.disabled) raise.click();
  else if (fold && !fold.disabled) fold.click();
  await new Promise((r) => setTimeout(r, 150));
}
const finalStatus = status.textContent;
console.log('after hand: status =', JSON.stringify(finalStatus));
assert(finished, 'hand played to completion through the controls');
assert(!byId['btn-next'].disabled, '"Deal next hand" enabled after the hand');
assert(byId.history.textContent.length > 40, `history log populated (${byId.history.textContent.length} chars)`);

// Deal a second hand through the button.
byId['btn-next'].click();
await new Promise((r) => setTimeout(r, 300));
assert(!/Hand over/i.test(status.textContent), 'second hand started');
assert(findAll((e) => e._cls.has('blind')).length >= 2, 'blinds posted again on hand 2');

console.log('\nALL DOM SMOKE CHECKS PASSED');
process.exit(0);
