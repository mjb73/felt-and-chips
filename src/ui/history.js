// src/ui/history.js — hand history log (Chapter 7).
// Renders the engine's per-hand event log as readable lines. The log keeps
// every hand of the session (and clears only when a new game starts), so the
// player can scroll back through what happened before the current deal.

const PHASE_LABELS = { flop: 'Flop', turn: 'Turn', river: 'River' };
const RANK_CHARS = { 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const SUIT_CHARS = { s: '♠', h: '♥', d: '♦', c: '♣' };

/** Compact card text for the log, e.g. "As" / "Td". */
export function formatCard(card) {
  if (!card) return '??';
  return `${RANK_CHARS[card.rank] ?? '?'}${SUIT_CHARS[card.suit] ?? '?'}`;
}

const isSecondPerson = (name) => String(name ?? '').trim().toLowerCase() === 'you';

/** Pick "posts" for third person and "post" for the human ("You post"). */
function agrees(name, thirdPerson, base) {
  return isSecondPerson(name) ? base : thirdPerson;
}

/**
 * One human-readable line for a history event, or null for events worth
 * skipping (e.g. 'start').
 * @param {object} ev engine history event
 * @param {(playerId: any) => string} nameOf resolves a player id to a display name
 */
export function formatHistoryEvent(ev, nameOf) {
  switch (ev.event) {
    case 'blind': {
      const name = nameOf(ev.playerId);
      return `${name} ${agrees(name, 'posts', 'post')} ${ev.kind === 'sb' ? 'SB' : 'BB'} ${ev.amount}`;
    }
    case 'fold': {
      const name = nameOf(ev.playerId);
      return `${name} ${agrees(name, 'folds', 'fold')}`;
    }
    case 'check': {
      const name = nameOf(ev.playerId);
      return `${name} ${agrees(name, 'checks', 'check')}`;
    }
    case 'call': {
      const name = nameOf(ev.playerId);
      return `${name} ${agrees(name, 'calls', 'call')} ${ev.amount}${ev.allIn ? ' — all-in' : ''}`;
    }
    case 'raise': {
      const name = nameOf(ev.playerId);
      // A wager with no bet to face opens the round: "You bet 40", not
      // "You raise to 40".
      const verb = ev.openingBet ? agrees(name, 'bets', 'bet') : agrees(name, 'raises', 'raise');
      const tail = ev.openingBet ? '' : ' to';
      return `${name} ${verb}${tail} ${ev.amount}${ev.allIn ? ' — all-in' : ''}`;
    }
    case 'street': {
      const phase = PHASE_LABELS[ev.phase] ?? ev.phase;
      return `— ${phase}: ${ev.community.map(formatCard).join(' ')} —`;
    }
    case 'hand-over': {
      const winnerNames = ev.winners.map(nameOf);
      const names = winnerNames.join(' & ');
      const plural = ev.winners.length > 1 || winnerNames.some(isSecondPerson);
      const verb = plural ? 'win' : 'wins';
      return ev.showdown
        ? `Showdown — ${names} ${verb}`
        : `${names} ${verb} — everyone else folds`;
    }
    default:
      return null;
  }
}

export class HistoryLog {
  /** @param {HTMLElement} container scrollable aside; skeleton built once */
  constructor(container) {
    this.container = container;
    this.header = document.createElement('h2');
    this.header.className = 'history-title';
    this.header.textContent = 'Hand history';
    this.list = document.createElement('div');
    this.list.className = 'history-list';
    this.list.setAttribute('role', 'log');
    this.list.setAttribute('aria-live', 'polite');
    this.container.append(this.header, this.list);
    this.renderedHand = -1;
    this.renderedCount = 0;
  }

  /**
   * @param {object} state getState() snapshot
   * @param {(playerId: any) => string} nameOf display-name resolver
   */
  render(state, nameOf) {
    if (state.handNumber !== this.renderedHand) {
      this.renderedHand = state.handNumber;
      this.renderedCount = 0;
      if (state.handNumber > 0) {
        const title = document.createElement('div');
        title.className = 'history-hand';
        title.textContent = `Hand #${state.handNumber}`;
        this.list.append(title);
      }
    }
    // Only follow the log down if the player was already at the bottom, so
    // scrolling back through earlier hands is not yanked away on each action.
    const nearBottom =
      this.list.scrollHeight - this.list.scrollTop - this.list.clientHeight < 48;
    // The per-hand history is append-only: render only new events.
    for (let i = this.renderedCount; i < state.history.length; i++) {
      const ev = state.history[i];
      this.renderedCount = i + 1;
      const line = formatHistoryEvent(ev, nameOf);
      if (!line) continue;
      const row = document.createElement('div');
      row.className = `history-line history-${ev.event}`;
      row.textContent = line;
      this.list.append(row);
    }
    if (nearBottom) this.list.scrollTop = this.list.scrollHeight;
  }

  /** Clear all lines (e.g. on new game). */
  clear() {
    this.list.innerHTML = '';
    this.renderedHand = -1;
    this.renderedCount = 0;
  }
}

export default HistoryLog;
