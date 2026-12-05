// Chapter 8 verification: session flow end-to-end against a DOM stub.
// Covers: settings load/persist, menu -> setup -> game, pause/resume,
// game-over overlay + standings + rematch, quit-to-menu.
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

// --- fake localStorage, pre-seeded with a saved session (persistence test)
const store = new Map([
  ['felt-and-chips.settings.v1', JSON.stringify({
    setup: { opponents: 1, stack: 20, smallBlind: 1, bigBlind: 2, difficulties: ['easy'] },
    prefs: { sound: false, speed: 'off', theme: 'midnight' },
  })],
]);
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, String(v)),
};

const byId = {};
for (const id of [
  'table', 'controls', 'history', 'btn-next',
  'screen-menu', 'screen-game', 'menu-root', 'overlay-root',
  'btn-pause', 'btn-settings', 'btn-quit',
]) byId[id] = new El('div');

globalThis.document = {
  createElement: (tag) => new El(tag),
  getElementById: (id) => byId[id] ?? null,
  querySelectorAll: () => [],
  body: new El('body'),
};
globalThis.window = { matchMedia: () => ({ matches: false }) };

const assert = (cond, msg) => { if (!cond) throw new Error('FAIL: ' + msg); console.log('ok -', msg); };
const clickIn = (root, cls) => {
  const b = root.querySelectorAll('.' + cls)[0];
  if (!b) throw new Error('FAIL: button .' + cls + ' not found');
  b.click();
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- boot: persisted prefs applied, main menu shown
await import(pathToFileURL(join(ROOT, 'src/main.js')).href);
assert(document.body.dataset.theme === 'midnight', 'persisted theme applied to body');
assert(document.body.dataset.speed === 'off', 'persisted speed applied to body');
assert(byId['screen-menu'].hidden === false && byId['screen-game'].hidden === true, 'main menu shown at boot');
assert(byId['menu-root'].querySelectorAll('.btn-new-game').length === 1, 'New Game button rendered');

// --- settings overlay from the menu
clickIn(byId['menu-root'], 'btn-menu-settings');
assert(byId['overlay-root'].querySelectorAll('.settings-panel').length === 1, 'settings overlay opens from menu');
clickIn(byId['overlay-root'], 'btn-settings-close');
assert(byId['overlay-root'].children.length === 0, 'settings overlay closes');

// --- new-game setup pre-filled from persisted setup
clickIn(byId['menu-root'], 'btn-new-game');
assert(byId['menu-root'].querySelectorAll('.setup-panel').length === 1, 'setup screen opens');
const oppSel = byId['menu-root'].querySelectorAll('.setup-opponents')[0];
assert(oppSel.value === '1', `opponent count pre-filled from settings (got ${oppSel.value})`);
assert(byId['menu-root'].querySelectorAll('.setup-stack')[0].value === '20', 'stack pre-filled');
assert(byId['menu-root'].querySelectorAll('.setup-difficulty').length === 1, 'one difficulty row for 1 opponent');

// --- start the game (2 seats, 20-chip stacks, fast AI)
clickIn(byId['menu-root'], 'btn-start');
await sleep(200);
assert(byId['screen-game'].hidden === false && byId['screen-menu'].hidden === true, 'game screen shown after start');
const seats = byId.table.findAll((e) => e._cls.has('seat'));
assert(seats.length === 2, `2 seats rendered (got ${seats.length})`);

// --- pause / resume
byId['btn-pause'].click();
assert(byId['overlay-root'].querySelectorAll('.pause-panel').length === 1, 'pause overlay shown');
assert(byId.controls.querySelectorAll('.btn-fold')[0].disabled, 'action panel disabled while paused');
clickIn(byId['overlay-root'], 'btn-resume');
assert(byId['overlay-root'].children.length === 0, 'resume hides overlay');

// --- in-game settings overlay returns to game
byId['btn-settings'].click();
assert(byId['overlay-root'].querySelectorAll('.settings-panel').length === 1, 'in-game settings overlay opens');
clickIn(byId['overlay-root'], 'btn-settings-close');
assert(byId['overlay-root'].children.length === 0, 'in-game settings closes back to game');

// --- play to game over (tiny stacks + speed=off => quick)
const deadline = Date.now() + 90000;
let over = false;
while (Date.now() < deadline) {
  if (byId['overlay-root'].querySelectorAll('.gameover-panel').length > 0) { over = true; break; }
  const call = byId.controls.querySelectorAll('.btn-call')[0];
  const fold = byId.controls.querySelectorAll('.btn-fold')[0];
  if (call && !call.disabled) call.click();
  else if (fold && !fold.disabled) fold.click();
  else if (!byId['btn-next'].disabled && byId['btn-next'].textContent.includes('next')) {
    byId['btn-next'].click(); // deal next hand
  }
  await sleep(60);
}
assert(over, 'game-over overlay appears when a player is eliminated to 0');
const standings = byId['overlay-root'].querySelectorAll('.standing');
assert(standings.length === 2, `standings list both players (got ${standings.length})`);
assert(standings[0]._cls.has('winner'), 'top standing marked winner');
const stacks = standings.map((li) => Number(li.querySelectorAll('.standing-stack')[0].textContent.replace(/\D+/g, '')));
assert(stacks[0] >= stacks[1], `standings sorted by chips (${stacks.join(' >= ')})`);

// --- rematch restarts with the same setup
clickIn(byId['overlay-root'], 'btn-rematch');
await sleep(200);
assert(byId['overlay-root'].children.length === 0, 'rematch hides overlay');
assert(byId.table.findAll((e) => e._cls.has('seat')).length === 2, 'rematch deals a fresh 2-seat game');

// --- settings persisted after the session (setup saved on start)
const saved = JSON.parse(store.get('felt-and-chips.settings.v1'));
assert(saved.setup.opponents === 1 && saved.setup.stack === 20, 'setup persisted to storage');
assert(saved.prefs.speed === 'off' && saved.prefs.theme === 'midnight', 'prefs persisted to storage');

// --- quit to menu
byId['btn-quit'].click();
assert(byId['screen-menu'].hidden === false && byId['screen-game'].hidden === true, 'quit returns to main menu');
assert(byId['overlay-root'].children.length === 0, 'quit clears overlays');

console.log('\nALL CHAPTER 8 FLOW CHECKS PASSED');
process.exit(0);
