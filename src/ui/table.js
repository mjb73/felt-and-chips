// src/ui/table.js — renders the poker table screen from a Game state snapshot.
// Pure DOM rendering: takes state in, paints seats/cards/pot. No engine logic.

import { createCard, setCardIdentity } from './cards.js';
import { computePots, totalPot } from './pots.js';

const PHASE_LABELS = {
  'preflop': 'Pre-flop',
  'flop': 'Flop',
  'turn': 'Turn',
  'river': 'River',
  'showdown': 'Showdown',
  'hand-over': 'Hand over',
};

/** "win" for the human or a split pot, "wins" for a single opponent. */
export function winVerb(names) {
  const plural = names.length > 1 || names.some((n) => n.trim().toLowerCase() === 'you');
  return plural ? 'win' : 'wins';
}

/** Seat positions (percent of the table box) for n players.
 *  Seat 0 (the human) sits at the bottom; the rest spread counter-clockwise.
 *  The ring is inset inside the felt so nameplates never spill onto the
 *  header or the status line.
 */
export function seatPositions(n) {
  return Array.from({ length: n }, (_, i) => {
    const angle = (Math.PI / 2) + (i * 2 * Math.PI) / n; // start at bottom
    return {
      x: 50 + 42 * Math.cos(angle),
      y: 50 + 38 * Math.sin(angle),
    };
  });
}

export class TableView {
  /**
   * @param {HTMLElement} container
   * @param {object} opts { heroId, dealerLabel? }
   */
  constructor(container, opts = {}) {
    this.container = container;
    this.heroId = opts.heroId ?? 0;
    this.seatEls = new Map(); // playerId -> { root, hole, nameplate, stackEl, betEl, badges }
    this.prev = null; // previous state snapshot (for change detection)
    this.buildSkeleton();
  }

  buildSkeleton() {
    const c = this.container;
    c.innerHTML = '';
    c.classList.add('table-area');

    this.table = el('div', 'table');
    this.table.setAttribute('role', 'group');
    this.table.setAttribute('aria-label', 'Poker table');

    this.felt = el('div', 'felt');
    this.table.append(this.felt);

    // Center column: pot + side pots + community cards.
    this.center = el('div', 'table-center');
    this.potEl = el('div', 'pot');
    this.potEl.setAttribute('aria-label', 'Pot');
    this.sidePotsEl = el('div', 'side-pots');
    this.sidePotsEl.setAttribute('aria-label', 'Side pots');
    this.community = el('div', 'community');
    this.communitySlots = [];
    for (let i = 0; i < 5; i++) {
      const slot = el('div', 'community-slot');
      slot.setAttribute('aria-label', 'Empty community card slot');
      this.community.append(slot);
      this.communitySlots.push(slot);
    }
    this.center.append(this.potEl, this.sidePotsEl, this.community);
    this.table.append(this.center);

    // Decorative deck stack (source of deal animation).
    this.deckEl = el('div', 'deck-stack');
    this.deckEl.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 3; i++) {
      const img = document.createElement('img');
      img.src = '/assets/cards/back.svg';
      img.alt = '';
      img.draggable = false;
      this.deckEl.append(img);
    }
    this.table.append(this.deckEl);

    // Status line (announced to screen readers on change).
    this.status = el('p', 'table-status');
    this.status.setAttribute('role', 'status');

    // Status sits above the table so the hero's nameplate cannot cover it.
    c.append(this.status, this.table);
  }

  /** Build (or reuse) the seat for a player. */
  ensureSeat(player, index, count) {
    let seat = this.seatEls.get(player.id);
    if (!seat) {
      const pos = seatPositions(count)[index % count];
      const root = el('div', 'seat');
      root.style.left = `${pos.x}%`;
      root.style.top = `${pos.y}%`;

      const hole = el('div', 'hole');
      hole.append(createCard(null, false), createCard(null, false));

      const plate = el('div', 'nameplate');
      const avatar = el('span', 'avatar');
      avatar.textContent = (player.name || '?').slice(0, 2).toUpperCase();
      const info = el('span', 'plate-info');
      const name = el('span', 'plate-name');
      name.textContent = player.name;
      const stack = el('span', 'plate-stack');
      info.append(name, stack);
      const badges = el('span', 'badges');
      plate.append(avatar, info, badges);

      const bet = el('div', 'bet');
      bet.hidden = true;
      const chip = el('span', 'chip');
      chip.setAttribute('aria-hidden', 'true');
      const betAmount = el('span', 'bet-amount');
      bet.append(chip, betAmount);

      root.append(hole, plate, bet);
      this.table.append(root);
      seat = { root, hole, nameplate: plate, stackEl: stack, badges, betEl: bet, betAmount, avatar };
      this.seatEls.set(player.id, seat);
    }
    return seat;
  }

  /** Full render from a getState() snapshot. */
  render(state) {
    const first = !this.prev;
    const newHand = first || state.handNumber !== this.prev.handNumber;
    if (newHand) this._swept = false;
    const positions = seatPositions(state.players.length);

    // Pot display: main pot + side pots (layered from committed chips).
    // Once the hand is over the chips have already been pushed to the
    // winners, so show who won instead of a pot that no longer exists.
    const pots = computePots(state.players);
    const grandTotal = pots.reduce((s, p) => s + p.amount, 0);
    const settled = state.phase === 'hand-over' && state.results;
    if (settled) {
      const winnerNames = (state.results.winners ?? [])
        .map((id) => state.players.find((p) => p.id === id)?.name)
        .filter(Boolean);
      // "You win", "Ada wins" — the human's name is second person.
      this.potEl.textContent = winnerNames.length
        ? `${winnerNames.join(' & ')} ${winVerb(winnerNames)} ${grandTotal}`
        : '';
      this.potEl.setAttribute('aria-label', `Pot ${grandTotal} chips`);
      this.sidePotsEl.innerHTML = '';
      this.potEl.classList.toggle('visible', winnerNames.length > 0);
    } else if (grandTotal > 0) {
      const main = pots[0];
      this.potEl.textContent =
        pots.length > 1 ? `Main pot ${main.amount}` : `Pot ${main.amount}`;
      this.sidePotsEl.innerHTML = '';
      for (const side of pots.slice(1)) {
        const chip = el('span', 'side-pot');
        const who = (side.eligible ?? [])
          .map((id) => state.players.find((p) => p.id === id)?.name)
          .filter(Boolean);
        chip.textContent = `${side.label}: ${side.amount}`;
        if (who.length) {
          chip.title = `Contested by ${who.join(' & ')}`;
          chip.setAttribute('aria-label', `${side.label} ${side.amount}, contested by ${who.join(' and ')}`);
        }
        this.sidePotsEl.append(chip);
      }
      this.potEl.setAttribute('aria-label', `Pot ${grandTotal} chips`);
    } else {
      this.potEl.textContent = '';
      this.sidePotsEl.innerHTML = '';
    }
    this.potEl.classList.toggle('visible', grandTotal > 0);
    if (!settled && grandTotal > 0 && this.prev) {
      const before = totalPot(this.prev.players);
      if (grandTotal > before) {
        this.potEl.classList.remove('pot-bump');
        void this.potEl.offsetWidth;
        this.potEl.classList.add('pot-bump');
      }
    }

    // Community cards: fill slots, flip in new ones.
    state.community.forEach((card, i) => {
      const slot = this.communitySlots[i];
      if (!slot.firstChild) slot.append(createCard(card, false));
      setCardIdentity(slot.firstChild, card, true);
      if (newHand || !slot.dataset.dealt) {
        slot.dataset.dealt = '1';
        this.animateDeal(slot.firstChild, newHand ? 250 + i * 120 : 0);
      }
    });
    for (let i = state.community.length; i < 5; i++) {
      this.communitySlots[i].firstChild?.remove();
      delete this.communitySlots[i].dataset.dealt;
    }

    const reveal = state.results?.showdown === true;

    // Blind postings come straight from the history log (accurate per seat).
    const blinds = new Map(); // playerId -> 'SB' | 'BB'
    for (const ev of state.history) {
      if (ev.event === 'blind') blinds.set(ev.playerId, ev.kind === 'sb' ? 'SB' : 'BB');
    }
    const bettingPhase = ['preflop', 'flop', 'turn', 'river'].includes(state.phase);
    const prevBets = this.prevBets ?? new Map();

    for (const [i, p] of state.players.entries()) {
      const seat = this.ensureSeat(p, i, state.players.length);
      const pos = positions[i];
      seat.root.style.left = `${pos.x}%`;
      seat.root.style.top = `${pos.y}%`;
      seat.root.classList.toggle('hero', p.id === this.heroId);
      seat.root.classList.toggle('folded', p.folded);
      seat.root.classList.toggle('active', state.currentIndex === p.id);
      seat.root.classList.toggle('winner', (state.results?.winners ?? []).includes(p.id));
      seat.root.classList.toggle(
        'celebrate',
        reveal && (state.results?.winners ?? []).includes(p.id)
      );
      // Last aggressor gets a subtle marker while the hand is live.
      seat.root.classList.toggle(
        'aggressor',
        bettingPhase && state.lastAggressorIndex === i && !p.folded
      );

      seat.stackEl.textContent = formatChips(p.stack);
      seat.avatar.textContent = (p.name || '?').slice(0, 2).toUpperCase();

      // Badges: dealer button + blind + all-in.
      seat.badges.innerHTML = '';
      if (state.dealerIndex === i) {
        const d = el('span', 'dealer-chip');
        d.textContent = 'D';
        d.title = 'Dealer button';
        seat.badges.append(d);
      }
      const blind = blinds.get(p.id);
      if (blind) {
        const b = el('span', `badge blind ${blind === 'SB' ? 'sb' : 'bb'}`);
        b.textContent = blind;
        b.title = blind === 'SB' ? 'Small blind' : 'Big blind';
        seat.badges.append(b);
      }
      if (p.allIn) {
        const a = el('span', 'badge allin');
        a.textContent = 'ALL-IN';
        seat.badges.append(a);
      }

      // Hole cards: hero always sees theirs; opponents stay face-down until
      // showdown, and folded hands are never exposed.
      const isHero = p.id === this.heroId;
      const faceUp = isHero || (reveal && !p.folded);
      const [c1, c2] = seat.hole.children;
      setCardIdentity(c1, p.hole[0] ?? null, faceUp);
      setCardIdentity(c2, p.hole[1] ?? null, faceUp);
      if (newHand && p.hole.length) {
        [c1, c2].forEach((cardEl, k) => {
          const order = (i + k * state.players.length);
          this.animateDeal(cardEl, 150 + order * 90);
        });
      }
      // Staggered showdown reveal: flip opponent cards one beat at a time.
      const revealDelay = reveal && !isHero ? (i * 2) * 90 : 0;
      for (const cardEl of [c1, c2]) {
        const inner = cardEl.querySelector('.card-inner');
        if (inner) inner.style.transitionDelay = revealDelay ? `${revealDelay}ms` : '';
      }

      // Current bet chips (pop animation when the bet grows). The chip is
      // pushed along the radial line toward the pot, clear of the seat box so
      // it never covers hole cards or the nameplate.
      if (p.bet > 0) {
        seat.betEl.hidden = false;
        seat.betAmount.textContent = formatChips(p.bet);
        const rect = seat.root.getBoundingClientRect();
        const tableRect = this.table.getBoundingClientRect();
        const ux = tableRect.left + tableRect.width / 2 - (rect.left + rect.width / 2);
        const uy = tableRect.top + tableRect.height / 2 - (rect.top + rect.height / 2);
        const len = Math.hypot(ux, uy) || 1;
        const dx = (ux / len) * (rect.width / 2 + 18);
        const dy = (uy / len) * (rect.height / 2 + 16);
        seat.betEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        if (!newHand && p.bet > (prevBets.get(p.id) ?? 0)) {
          seat.betEl.classList.remove('chip-pop');
          void seat.betEl.offsetWidth;
          seat.betEl.classList.add('chip-pop');
        }
      } else {
        seat.betEl.hidden = true;
      }
    }
    this.prevBets = new Map(state.players.map((p) => [p.id, p.bet]));

    // Winner celebration: chips sweep from the pot out to each winner (once
    // per showdown). Skipped entirely under prefers-reduced-motion.
    if (reveal && !this._swept && (state.results?.winners?.length ?? 0) > 0) {
      this._swept = true;
      this.animatePotSweep(state);
    }

    // At showdown, mark the five cards that make each winner's hand and dim
    // the rest (only when there is a single winner — a split pot has two
    // different best hands, so nothing is noise).
    this.paintWinningCards(state, reveal);

    // Winner hand names under the nameplate at showdown.
    if (reveal) {
      for (const p of state.players) {
        const seat = this.seatEls.get(p.id);
        const handName = state.results.hands?.[p.id]?.name;
        seat.nameplate.classList.toggle('shows-hand', Boolean(handName));
        let label = seat.nameplate.querySelector('.hand-name');
        if (handName) {
          if (!label) {
            label = el('span', 'hand-name');
            seat.nameplate.append(label);
          }
          label.textContent = handName;
        } else {
          label?.remove();
        }
      }
    } else {
      for (const seat of this.seatEls.values()) {
        seat.nameplate.classList.remove('shows-hand');
        seat.nameplate.querySelector('.hand-name')?.remove();
      }
    }

    // Status line.
    const current = state.players.find((p) => p.id === state.currentIndex);
    const phase = PHASE_LABELS[state.phase] ?? state.phase;
    let statusText = `${phase} — blinds ${state.smallBlind}/${state.bigBlind}`;
    if (current) statusText += `, ${current.name} to act`;
    if (state.results?.showdown) {
      const names = state.results.winners
        .map((id) => state.players.find((p) => p.id === id)?.name)
        .filter(Boolean);
      statusText = names.length ? `${names.join(' & ')} won the pot` : statusText;
    }
    if (state.gameOver) statusText = 'Game over';
    this.status.textContent = statusText;

    this.prev = state;
  }

  /**
   * Highlight the five cards that make the winning hand and dim the rest.
   * Runs on every render so a new hand clears the previous decoration.
   */
  paintWinningCards(state, reveal) {
    const els = [];
    for (const slot of this.communitySlots) if (slot.firstChild) els.push(slot.firstChild);
    for (const seat of this.seatEls.values()) els.push(...seat.hole.children);

    if (!reveal) {
      for (const c of els) c.classList.remove('win-card', 'dim-card');
      return;
    }
    const winners = state.results?.winners ?? [];
    const hands = state.results?.hands ?? {};
    const sets = winners
      .map((id) => new Set((hands[id]?.cards ?? []).map(cardKey)))
      .filter((s) => s.size > 0);
    if (sets.length === 0) {
      for (const c of els) c.classList.remove('win-card', 'dim-card');
      return;
    }
    const union = new Set(sets.flatMap((s) => [...s]));
    // With two tied best hands there is no "noise" to dim.
    const single = winners.length === 1;

    state.community.forEach((card, i) => {
      const elc = this.communitySlots[i]?.firstChild;
      if (!elc) return;
      const inSet = union.has(cardKey(card));
      elc.classList.toggle('win-card', inSet);
      elc.classList.toggle('dim-card', single && !inSet);
    });

    for (const p of state.players) {
      const seat = this.seatEls.get(p.id);
      if (!seat) continue;
      const mine = new Set((hands[p.id]?.cards ?? []).map(cardKey));
      const isWinner = winners.includes(p.id);
      [0, 1].forEach((k) => {
        const elc = seat.hole.children[k];
        const card = p.hole[k];
        if (!elc || !card) return;
        const win = isWinner && mine.has(cardKey(card));
        elc.classList.toggle('win-card', win);
        elc.classList.toggle('dim-card', single && !win);
      });
    }
  }

  /** Deal-in animation: card flies from the deck stack to its slot, then flips. */
  animateDeal(cardEl, delayMs) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const deckRect = this.deckEl.getBoundingClientRect();
    const cardRect = cardEl.getBoundingClientRect();
    const dx = deckRect.left + deckRect.width / 2 - (cardRect.left + cardRect.width / 2);
    const dy = deckRect.top + deckRect.height / 2 - (cardRect.top + cardRect.height / 2);
    cardEl.style.setProperty('--deal-x', `${dx}px`);
    cardEl.style.setProperty('--deal-y', `${dy}px`);
    cardEl.style.setProperty('--deal-delay', `${delayMs}ms`);
    cardEl.classList.remove('dealing');
    void cardEl.offsetWidth; // restart the animation
    cardEl.classList.add('dealing');
  }

  /** Pot-sweep animation: chips fly from the pot centre out to each winner. */
  animatePotSweep(state) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const base = this.table.getBoundingClientRect();
    const potRect = this.potEl.getBoundingClientRect();
    const potX = potRect.left + potRect.width / 2 - base.left;
    const potY = potRect.top + potRect.height / 2 - base.top;
    for (const id of state.results.winners) {
      const seat = this.seatEls.get(id);
      if (!seat) continue;
      const seatRect = seat.root.getBoundingClientRect();
      const tx = seatRect.left + seatRect.width / 2 - base.left - potX;
      const ty = seatRect.top + seatRect.height / 2 - base.top - potY;
      for (let k = 0; k < 6; k++) {
        const chip = el('span', 'pot-sweep-chip');
        chip.style.left = `${potX}px`;
        chip.style.top = `${potY}px`;
        chip.style.setProperty('--fly-x', `${tx + (Math.random() * 20 - 10)}px`);
        chip.style.setProperty('--fly-y', `${ty + (Math.random() * 20 - 10)}px`);
        chip.style.animationDelay = `${k * 55}ms`;
        this.table.append(chip);
        chip.addEventListener('animationend', () => chip.remove(), { once: true });
      }
    }
  }
}

function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

/** Identity key for a card, used to match evaluated best-five cards to DOM. */
const cardKey = (c) => (c ? `${c.rank}${c.suit}` : '');

function formatChips(n) {
  return n.toLocaleString('en-US');
}

export default TableView;
