import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCard, formatHistoryEvent, HistoryLog } from '../src/ui/history.js';

const nameOf = (id) => `P${id}`;

test('formatCard renders rank + suit glyph', () => {
  assert.equal(formatCard({ rank: 14, suit: 's' }), 'A♠');
  assert.equal(formatCard({ rank: 10, suit: 'h' }), '10♥');
  assert.equal(formatCard({ rank: 2, suit: 'c' }), '2♣');
  assert.equal(formatCard(null), '??');
});

test('formatHistoryEvent: blinds, folds, checks, calls, raises', () => {
  assert.equal(formatHistoryEvent({ event: 'blind', playerId: 1, kind: 'sb', amount: 10 }, nameOf), 'P1 posts SB 10');
  assert.equal(formatHistoryEvent({ event: 'blind', playerId: 2, kind: 'bb', amount: 20 }, nameOf), 'P2 posts BB 20');
  assert.equal(formatHistoryEvent({ event: 'fold', playerId: 3 }, nameOf), 'P3 folds');
  assert.equal(formatHistoryEvent({ event: 'check', playerId: 0 }, nameOf), 'P0 checks');
  assert.equal(formatHistoryEvent({ event: 'call', playerId: 0, amount: 20 }, nameOf), 'P0 calls 20');
  assert.equal(formatHistoryEvent({ event: 'call', playerId: 0, amount: 100, allIn: true }, nameOf), 'P0 calls 100 — all-in');
  assert.equal(formatHistoryEvent({ event: 'raise', playerId: 1, amount: 60 }, nameOf), 'P1 raises to 60');
});

test('formatHistoryEvent: a raise with nothing to face reads as a bet', () => {
  // Post-flop, first to act: opening the betting is a "bet".
  assert.equal(
    formatHistoryEvent({ event: 'raise', playerId: 1, amount: 40, openingBet: true }, nameOf),
    'P1 bets 40'
  );
  assert.equal(
    formatHistoryEvent({ event: 'raise', playerId: 0, amount: 40, openingBet: true }, () => 'You'),
    'You bet 40'
  );
  // Facing a bet it is still a raise.
  assert.equal(
    formatHistoryEvent({ event: 'raise', playerId: 1, amount: 90, openingBet: false }, nameOf),
    'P1 raises to 90'
  );
});

test('formatHistoryEvent: street lines list the community', () => {
  const line = formatHistoryEvent(
    { event: 'street', phase: 'flop', community: [{ rank: 12, suit: 'h' }, { rank: 4, suit: 'd' }, { rank: 9, suit: 'c' }] },
    nameOf
  );
  assert.equal(line, '— Flop: Q♥ 4♦ 9♣ —');
});

test('formatHistoryEvent: hand-over showdown and fold-win', () => {
  const showdown = formatHistoryEvent(
    { event: 'hand-over', winners: [1], showdown: true },
    nameOf
  );
  assert.equal(showdown, 'Showdown — P1 wins');
  const split = formatHistoryEvent(
    { event: 'hand-over', winners: [1, 2], showdown: true },
    nameOf
  );
  assert.equal(split, 'Showdown — P1 & P2 win');
  const folds = formatHistoryEvent(
    { event: 'hand-over', winners: [3], showdown: false },
    nameOf
  );
  assert.equal(folds, 'P3 wins — everyone else folds');
});

test('formatHistoryEvent: second person reads "You post / call / fold"', () => {
  const you = () => 'You';
  assert.equal(formatHistoryEvent({ event: 'blind', playerId: 0, kind: 'sb', amount: 5 }, you), 'You post SB 5');
  assert.equal(formatHistoryEvent({ event: 'fold', playerId: 0 }, you), 'You fold');
  assert.equal(formatHistoryEvent({ event: 'check', playerId: 0 }, you), 'You check');
  assert.equal(formatHistoryEvent({ event: 'call', playerId: 0, amount: 20 }, you), 'You call 20');
  assert.equal(formatHistoryEvent({ event: 'raise', playerId: 0, amount: 60 }, you), 'You raise to 60');
  assert.equal(
    formatHistoryEvent({ event: 'hand-over', winners: [0], showdown: true }, you),
    'Showdown — You win'
  );
  assert.equal(
    formatHistoryEvent({ event: 'hand-over', winners: [0, 1], showdown: false }, (id) => (id === 0 ? 'You' : 'Ada')),
    'You & Ada win — everyone else folds'
  );
});

test('formatHistoryEvent: unknown events are skipped', () => {
  assert.equal(formatHistoryEvent({ event: 'start' }, nameOf), null);
});

// --- HistoryLog with a minimal DOM stub ---

function makeEl() {
  const el = {
    children: [],
    className: '',
    attrs: {},
    _text: '',
    scrollTop: 0,
    scrollHeight: 0,
    set textContent(v) {
      this._text = v;
      this.children = [];
    },
    get textContent() {
      return this._text;
    },
    set innerHTML(v) {
      if (v === '') {
        this.children = [];
        this._text = '';
      }
    },
    append(...kids) {
      this.children.push(...kids);
    },
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
  };
  return el;
}

function makeHistoryLog() {
  const container = makeEl();
  // Install a tiny document stub for the duration of construction/render.
  globalThis.document = { createElement: () => makeEl() };
  const log = new HistoryLog(container);
  return { log, container };
}

test('HistoryLog: builds header + log list, appends new events only', () => {
  const { log, container } = makeHistoryLog();
  const [header, list] = container.children;
  assert.equal(header.className, 'history-title');
  assert.equal(list.attrs.role, 'log');
  assert.equal(list.attrs['aria-live'], 'polite');

  const state = {
    handNumber: 1,
    history: [
      { event: 'blind', playerId: 1, kind: 'sb', amount: 10 },
      { event: 'fold', playerId: 2 },
    ],
  };
  log.render(state, nameOf);
  // Hand title + 2 lines ('start'-like events skipped; none here).
  assert.equal(list.children.length, 3);
  assert.equal(list.children[0].className, 'history-hand');
  assert.equal(list.children[0].textContent, 'Hand #1');
  assert.equal(list.children[1].className, 'history-line history-blind');
  assert.equal(list.children[2].textContent, 'P2 folds');

  // Re-render with no new events: nothing duplicated.
  const count = list.children.length;
  log.render(state, nameOf);
  assert.equal(list.children.length, count);

  // Append a new event: only it is added.
  state.history.push({ event: 'call', playerId: 1, amount: 20 });
  log.render(state, nameOf);
  assert.equal(list.children.length, count + 1);
  assert.equal(list.children[count].textContent, 'P1 calls 20');
});

test('HistoryLog: a new hand appends a section instead of clearing', () => {
  const { log } = makeHistoryLog();
  const state = { handNumber: 1, history: [{ event: 'fold', playerId: 0 }] };
  log.render(state, nameOf);
  const firstSection = log.list.children.length;
  assert.equal(firstSection, 2); // hand title + one line

  state.handNumber = 2;
  state.history = [{ event: 'blind', playerId: 1, kind: 'bb', amount: 20 }];
  log.render(state, nameOf);
  // Hand 1 is still there; hand 2 adds its own title and first line.
  assert.equal(log.list.children.length, firstSection + 2);
  assert.equal(log.list.children[0].textContent, 'Hand #1');
  assert.equal(log.list.children[2].textContent, 'Hand #2');
  assert.equal(log.list.children[3].textContent, 'P1 posts BB 20');
});

test('HistoryLog.clear empties the log', () => {
  const { log, container } = makeHistoryLog();
  log.render({ handNumber: 1, history: [{ event: 'fold', playerId: 0 }] }, nameOf);
  log.clear();
  const list = container.children[1];
  assert.equal(list.children.length, 0);
});
