/**
 * Texas Hold'em game state machine (Chapter 4).
 * Pure logic — no DOM, no Math.random(); all randomness via injected seeded RNG.
 *
 * Lifecycle: startHand() -> blinds + deal -> betting rounds (preflop, flop,
 * turn, river) -> showdown / fold-win -> pot distribution -> 'hand-over'.
 */

import { createShuffledDeck } from './deck.js';
import { evaluate7, compareHands } from './evaluator.js';
import { createRng } from './rng.js';

export class GameError extends Error {
  constructor(message) {
    super(message);
    this.name = 'GameError';
  }
}

const STREET_CARDS = { flop: 3, turn: 4, river: 5 };
const NEXT_PHASE = { preflop: 'flop', flop: 'turn', turn: 'river', river: null };
const BETTING_PHASES = ['preflop', 'flop', 'turn', 'river'];

export class Game {
  /**
   * @param {object} options
   * @param {Array<{name?: string, stack?: number, id?: any}>} [options.players] seat list (2–9)
   * @param {number} [options.playerCount] shorthand for N seats with equal stacks
   * @param {number} [options.stack=1000] starting stack per seat
   * @param {number} [options.smallBlind=5]
   * @param {number} [options.bigBlind=10]
   * @param {number|string} [options.seed=1] RNG seed (ignored if rng given)
   * @param {() => number} [options.rng] pre-made RNG
   * @param {{rank:number,suit:string}[]} [options.deck] exact pre-ordered deck (test hook; dealt in order)
   */
  constructor(options = {}) {
    let seats = options.players;
    if (!Array.isArray(seats)) {
      const n = options.playerCount ?? 2;
      const stack = options.stack ?? 1000;
      seats = Array.from({ length: n }, (_, i) => ({ name: `Player ${i + 1}`, stack }));
    }
    if (!Array.isArray(seats) || seats.length < 2 || seats.length > 9) {
      throw new RangeError('Game requires 2–9 players');
    }
    const smallBlind = options.smallBlind ?? 5;
    const bigBlind =
      options.bigBlind ?? (options.smallBlind != null ? options.smallBlind * 2 : 10);
    for (const v of [smallBlind, bigBlind]) {
      if (!Number.isInteger(v) || v < 1) throw new RangeError(`Invalid blind: ${v}`);
    }
    if (bigBlind < smallBlind) throw new RangeError('bigBlind must be >= smallBlind');
    for (const s of seats) {
      const stack = s.stack;
      if (!Number.isInteger(stack) || stack < 1) {
        throw new RangeError(`Invalid stack: ${stack}`);
      }
    }

    this.players = seats.map((s, i) => ({
      id: s.id ?? i,
      name: s.name ?? `Player ${i + 1}`,
      stack: s.stack,
      hole: [],
      bet: 0,
      totalCommitted: 0,
      folded: false,
      allIn: false,
      hasActed: false,
    }));
    this.smallBlind = smallBlind;
    this.bigBlind = bigBlind;
    this.rng = options.rng ?? createRng(options.seed ?? 1);
    this.customDeck = options.deck ?? null;

    this.dealerIndex = options.dealerIndex ?? 0;
    if (
      !Number.isInteger(this.dealerIndex) ||
      this.dealerIndex < 0 ||
      this.dealerIndex >= this.players.length
    ) {
      throw new RangeError('dealerIndex out of range');
    }

    this.phase = 'hand-over';
    this.handNumber = 0;
    this.deck = [];
    this.community = [];
    this.currentBet = 0;
    this.minRaise = bigBlind;
    this.currentIndex = -1;
    this.lastAggressorIndex = null;
    this.history = [];
    this.results = null;
    this.gameOver = false;
  }

  // ---------------------------------------------------------------- helpers

  _livePlayers() {
    return this.players.filter((p) => !p.folded);
  }

  _canActPlayers() {
    return this._livePlayers().filter((p) => !p.allIn);
  }

  /** Next cyclic index from `from` (exclusive) whose player has chips. */
  _nextWithChips(from) {
    const n = this.players.length;
    for (let step = 1; step <= n; step++) {
      const i = (from + step) % n;
      if (this.players[i].stack > 0) return i;
    }
    return -1;
  }

  /** Next cyclic index (from `from`, exclusive) of a player who may act. */
  _nextActionable(from) {
    const n = this.players.length;
    for (let step = 1; step <= n; step++) {
      const i = (from + step) % n;
      const p = this.players[i];
      if (!p.folded && !p.allIn && p.stack > 0) return i;
    }
    return -1;
  }

  _playerById(id) {
    return this.players.find((p) => p.id === id);
  }

  _seatOffsetFromDealer(index) {
    const n = this.players.length;
    return (index - this.dealerIndex + n) % n;
  }

  // ------------------------------------------------------------ lifecycle

  /** Deal a new hand: rotate button, post blinds, deal hole cards. */
  startHand() {
    if (this.gameOver) throw new GameError('game is over (fewer than 2 players remain)');
    if (this.phase !== 'hand-over') {
      throw new GameError('a hand is already in progress');
    }
    this.handNumber += 1;

    // Rotate the button to the next player with chips.
    const dealerHasChips = this.players[this.dealerIndex].stack > 0;
    if (this.handNumber > 1 || !dealerHasChips) {
      this.dealerIndex = this._nextWithChips(this.dealerIndex);
      if (this.dealerIndex === -1) throw new GameError('no players with chips remain');
    }

    for (const p of this.players) {
      p.hole = [];
      p.bet = 0;
      p.totalCommitted = 0;
      p.folded = p.stack === 0; // empty seats sit out
      p.allIn = false;
      p.hasActed = false;
    }

    const liveCount = this.players.filter((p) => p.stack > 0).length;
    if (liveCount < 2) {
      this.gameOver = true;
      this.results = { showdown: false, potAwards: [], winners: [], note: 'game over' };
      return;
    }

    this.community = [];
    this.deck = this.customDeck ? [...this.customDeck] : createShuffledDeck(this.rng);
    this.history = [];
    this.results = null;
    this.lastAggressorIndex = null;

    // Deal hole cards, one at a time, starting left of the button.
    for (let round = 0; round < 2; round++) {
      for (let step = 1; step <= this.players.length; step++) {
        const p = this.players[(this.dealerIndex + step) % this.players.length];
        if (p.stack > 0) p.hole.push(this.deck.shift());
      }
    }

    // Blinds. Heads-up: the button posts the small blind. Otherwise the
    // small blind is the first seat left of the button and the big blind the
    // seat after that (the button never posts a blind at a full table).
    const headsup = liveCount === 2;
    const sbIdx = headsup ? this.dealerIndex : this._nextWithChips(this.dealerIndex);
    const bbIdx = this._nextWithChips(sbIdx);
    this._postBlind(sbIdx, this.smallBlind, 'sb');
    this._postBlind(bbIdx, this.bigBlind, 'bb');

    this.currentBet = Math.max(this.players[sbIdx].bet, this.players[bbIdx].bet);
    this.minRaise = this.bigBlind;
    this.phase = 'preflop';
    this.history.push({ event: 'start', blinds: { sb: this.smallBlind, bb: this.bigBlind } });

    // First to act: heads-up SB acts first preflop; otherwise the player
    // after the big blind.
    if (headsup && !this.players[sbIdx].folded && !this.players[sbIdx].allIn) {
      this.currentIndex = sbIdx;
    } else {
      this.currentIndex = this._nextActionable(headsup ? sbIdx : bbIdx);
    }

    // Everyone all-in from the blinds? Run out the board without betting.
    if (this._canActPlayers().length <= 1) {
      this._runOutBoard();
    }
  }

  _postBlind(index, amount, kind) {
    const p = this.players[index];
    const pay = Math.min(amount, p.stack);
    p.stack -= pay;
    p.bet += pay;
    p.totalCommitted += pay;
    if (p.stack === 0) p.allIn = true;
    this.history.push({ event: 'blind', kind, playerId: p.id, amount: pay });
  }

  _collectBets() {
    // p.bet is this round's contribution; totalCommitted is already kept
    // up to date by every action. Just close out the round.
    for (const p of this.players) {
      p.bet = 0;
    }
    this.currentBet = 0;
  }

  // --------------------------------------------------------------- actions

  /**
   * Legal actions for the current player (query only).
   * @returns {{playerId:any,toCall:number,callAmount:number,canCheck:boolean,
   *   canCall:boolean,canFold:boolean,canRaise:boolean,minRaiseTo:number|null,
   *   maxRaiseTo:number,canAllIn:boolean}}
   */
  legalActions() {
    if (!BETTING_PHASES.includes(this.phase)) {
      throw new GameError(`no betting round active (phase: ${this.phase})`);
    }
    const p = this.players[this.currentIndex];
    if (!p || p.folded || p.allIn) {
      throw new GameError('current player cannot act');
    }
    const toCall = Math.max(0, this.currentBet - p.bet);
    const maxRaiseTo = p.bet + p.stack;
    const minRaiseTo = this.currentBet + this.minRaise;
    const canRaise = maxRaiseTo >= minRaiseTo;
    return {
      playerId: p.id,
      toCall,
      callAmount: Math.min(toCall, p.stack),
      canCheck: toCall === 0,
      canCall: toCall > 0,
      canFold: toCall > 0, // nothing to fold to when no bet is facing
      canRaise,
      // No bet to face means this wager OPENS the betting round (a "bet"),
      // not a raise of an existing bet.
      canBet: toCall === 0,
      minRaiseTo: canRaise ? minRaiseTo : null,
      maxRaiseTo,
      canAllIn: p.stack > 0,
    };
  }

  /**
   * Apply an action for the current player.
   * @param {{type:'fold'|'check'|'call'|'raise'|'allin', amount?: number}} action
   *   `raise` amount is the TOTAL this-round bet target (raise-to).
   * @throws {GameError} on illegal actions (state is not mutated).
   */
  act(action) {
    if (!action || typeof action !== 'object') {
      throw new GameError('action must be an object');
    }
    const legal = this.legalActions();
    const p = this.players[this.currentIndex];
    let record;

    switch (action.type) {
      case 'fold': {
        if (legal.toCall === 0) {
          throw new GameError('nothing to call — check instead');
        }
        p.folded = true;
        record = { event: 'fold', playerId: p.id };
        break;
      }
      case 'check': {
        if (legal.toCall !== 0) {
          throw new GameError(`cannot check: facing a bet of ${legal.toCall}`);
        }
        record = { event: 'check', playerId: p.id };
        break;
      }
      case 'call': {
        if (legal.toCall === 0) throw new GameError('nothing to call — check instead');
        const pay = Math.min(legal.toCall, p.stack);
        p.stack -= pay;
        p.bet += pay;
        p.totalCommitted += pay;
        if (p.stack === 0) p.allIn = true;
        record = { event: 'call', playerId: p.id, amount: pay, allIn: p.allIn };
        break;
      }
      case 'raise': {
        const amount = action.amount;
        const openingBet = this.currentBet === 0; // a wager with nothing to face is a bet
        if (!Number.isInteger(amount)) throw new GameError('raise requires integer amount');
        if (amount <= this.currentBet) {
          throw new GameError('raise must exceed the current bet');
        }
        if (amount > legal.maxRaiseTo) {
          throw new GameError('raise exceeds available stack');
        }
        const fullRaise = amount >= legal.minRaiseTo;
        if (!fullRaise && amount !== legal.maxRaiseTo) {
          throw new GameError(
            `raise below minimum (${legal.minRaiseTo}); only a short all-in is allowed`
          );
        }
        const pay = amount - p.bet;
        p.stack -= pay;
        p.bet = amount;
        p.totalCommitted += pay;
        const raiseSize = amount - this.currentBet;
        if (fullRaise) this.minRaise = raiseSize;
        this.currentBet = amount;
        this.lastAggressorIndex = this.currentIndex;
        if (fullRaise) {
          // A full raise reopens betting for everyone else.
          for (const other of this._canActPlayers()) {
            if (other !== p) other.hasActed = false;
          }
        }
        if (p.stack === 0) p.allIn = true;
        record = { event: 'raise', playerId: p.id, amount, raiseSize, allIn: p.allIn, openingBet };
        break;
      }
      case 'allin': {
        if (p.stack === 0) throw new GameError('no chips to go all-in');
        const target = p.bet + p.stack;
        if (target <= this.currentBet) {
          // Short shove below the current bet is just a call.
          const pay = p.stack;
          p.stack -= pay;
          p.bet += pay;
          p.totalCommitted += pay;
          p.allIn = true;
          record = { event: 'call', playerId: p.id, amount: pay, allIn: true };
        } else {
          const fullRaise = target >= legal.minRaiseTo;
          const openingBet = this.currentBet === 0;
          const pay = p.stack;
          p.stack -= pay;
          p.bet = target;
          p.totalCommitted += pay;
          const raiseSize = target - this.currentBet;
          if (fullRaise) this.minRaise = raiseSize;
          this.currentBet = target;
          this.lastAggressorIndex = this.currentIndex;
          if (fullRaise) {
            for (const other of this._canActPlayers()) {
              if (other !== p) other.hasActed = false;
            }
          }
          p.allIn = true;
          record = { event: 'raise', playerId: p.id, amount: target, raiseSize, allIn: true, openingBet };
        }
        break;
      }
      default:
        throw new GameError(`unknown action type: ${action.type}`);
    }

    p.hasActed = true;
    this.history.push(record);
    this._afterAction();
  }

  // ---------------------------------------------------------- state machine

  _afterAction() {
    if (!BETTING_PHASES.includes(this.phase)) return;

    const live = this._livePlayers();
    if (live.length === 1) {
      this._endByFold(live[0]);
      return;
    }

    const canAct = this._canActPlayers();
    if (canAct.length === 0 || this._roundComplete()) {
      if (canAct.length <= 1) {
        this._runOutBoard();
      } else {
        this._advanceStreet();
      }
      return;
    }

    this.currentIndex = this._nextActionable(this.currentIndex);
    if (this.currentIndex === -1) {
      // No one can act (everyone all-in or folded): run out the board.
      this._runOutBoard();
    }
  }

  _roundComplete() {
    for (const p of this._canActPlayers()) {
      if (!p.hasActed || p.bet !== this.currentBet) return false;
    }
    return true;
  }

  _advanceStreet() {
    this._collectBets();
    if (this.phase === 'river') {
      this._showdown();
      return;
    }
    this.phase = NEXT_PHASE[this.phase];
    const target = STREET_CARDS[this.phase];
    while (this.community.length < target) this.community.push(this.deck.shift());
    this.minRaise = this.bigBlind;
    for (const p of this.players) p.hasActed = false;
    this.history.push({ event: 'street', phase: this.phase, community: [...this.community] });

    if (this._canActPlayers().length <= 1) {
      this._runOutBoard();
      return;
    }
    // First to act postflop: first live player who can act, left of the button.
    this.currentIndex = this._nextActionable(this.dealerIndex);
  }

  _runOutBoard() {
    this._collectBets();
    while (this.community.length < 5) {
      if (this.phase === 'river') break;
      this.phase = NEXT_PHASE[this.phase];
      const target = STREET_CARDS[this.phase];
      while (this.community.length < target) this.community.push(this.deck.shift());
      this.history.push({ event: 'street', phase: this.phase, community: [...this.community] });
    }
    this.currentIndex = -1;
    this._showdown();
  }

  _endByFold(winner) {
    // Fold everyone else in. First collect in-round bets, then refund the
    // winner's uncalled excess (their bet above the most any folder committed)
    // and award the contested pot.
    this._collectBets();
    let maxFolded = 0;
    let onTable = 0;
    for (const p of this.players) {
      onTable += p.totalCommitted;
      if (p !== winner && p.folded) maxFolded = Math.max(maxFolded, p.totalCommitted);
    }
    const refund = Math.max(0, winner.totalCommitted - maxFolded);
    // The contested pot is everything on the table minus the winner's
    // uncalled excess (which includes the winner's own matched chips).
    const pot = onTable - refund;
    winner.stack += refund + pot;
    this.phase = 'hand-over';
    this.currentIndex = -1;
    this.results = {
      showdown: false,
      potAwards: [{ amount: pot, winnerIds: [winner.id] }],
      winners: [winner.id],
    };
    this.history.push({ event: 'hand-over', winners: [winner.id], showdown: false });
  }

  /** Layer contributions into main + side pots. */
  _buildPots() {
    const entries = this.players.map((p) => ({
      id: p.id,
      folded: p.folded,
      amount: p.totalCommitted,
    }));
    const pots = [];
    let guard = 0;
    while (entries.some((e) => e.amount > 0)) {
      if (++guard > this.players.length + 2) break;
      const level = Math.min(
        ...entries.filter((e) => e.amount > 0).map((e) => e.amount)
      );
      let amount = 0;
      const eligible = [];
      for (const e of entries) {
        if (e.amount <= 0) continue;
        const take = Math.min(e.amount, level);
        amount += take;
        if (!e.folded && e.amount >= level) eligible.push(e.id);
        e.amount -= take;
      }
      // Merge with previous layer if the same set wins it.
      const prev = pots[pots.length - 1];
      if (eligible.length === 0) {
        // Unreachable under correct play; keep chips safe if it somehow happens.
        if (prev) {
          prev.amount += amount;
        } else {
          pots.push({
            amount,
            eligible: this._livePlayers().map((p) => p.id),
          });
        }
        continue;
      }
      const sameSet =
        prev &&
        prev.eligible.length === eligible.length &&
        prev.eligible.every((id, i) => id === eligible[i]);
      if (sameSet) {
        prev.amount += amount;
      } else {
        pots.push({ amount, eligible });
      }
    }
    return pots;
  }

  _showdown() {
    this._collectBets();
    const contenders = this._livePlayers();
    const evals = new Map(
      contenders.map((p) => [p.id, evaluate7(p.hole, this.community)])
    );
    const pots = this._buildPots();
    const potAwards = [];

    for (const pot of pots) {
      const candidates = pot.eligible.map((id) => ({ id, hand: evals.get(id) }));
      let best = candidates[0].hand;
      for (const c of candidates) {
        if (compareHands(c.hand, best) > 0) best = c.hand;
      }
      let winners = candidates.filter((c) => compareHands(c.hand, best) === 0).map((c) => c.id);
      // Odd chips go one-by-one starting left of the button.
      winners.sort(
        (a, b) =>
          this._seatOffsetFromDealer(this.players.findIndex((p) => p.id === a)) -
          this._seatOffsetFromDealer(this.players.findIndex((p) => p.id === b))
      );
      const base = Math.floor(pot.amount / winners.length);
      let remainder = pot.amount - base * winners.length;
      for (const id of winners) {
        let award = base;
        if (remainder > 0) {
          award += 1;
          remainder -= 1;
        }
        this._playerById(id).stack += award;
        potAwards.push({ potAmount: pot.amount, winnerId: id, award });
      }
    }

    this.phase = 'hand-over';
    this.currentIndex = -1;
    this.results = {
      showdown: true,
      hands: Object.fromEntries(
        contenders.map((p) => [
          p.id,
          {
            name: evals.get(p.id).name,
            score: evals.get(p.id).score,
            // The five cards that actually make the hand, so the table can
            // highlight them at showdown.
            cards: evals.get(p.id).cards.map((c) => ({ rank: c.rank, suit: c.suit })),
          },
        ])
      ),
      potAwards,
      winners: [...new Set(potAwards.map((a) => a.winnerId))],
    };
    this.history.push({
      event: 'hand-over',
      winners: this.results.winners,
      showdown: true,
      community: [...this.community],
    });
  }

  // ------------------------------------------------------------------ query

  /** Defensive snapshot of the current state (for the UI layer). */
  getState() {
    return {
      phase: this.phase,
      handNumber: this.handNumber,
      community: [...this.community],
      dealerIndex: this.dealerIndex,
      currentIndex: this.currentIndex,
      currentBet: this.currentBet,
      minRaise: this.minRaise,
      lastAggressorIndex: this.lastAggressorIndex,
      smallBlind: this.smallBlind,
      bigBlind: this.bigBlind,
      gameOver: this.gameOver,
      results: this.results,
      history: [...this.history],
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        stack: p.stack,
        bet: p.bet,
        totalCommitted: p.totalCommitted,
        folded: p.folded,
        allIn: p.allIn,
        // Hole cards are exposed; the UI decides what to render.
        hole: [...p.hole],
      })),
    };
  }
}

export default Game;