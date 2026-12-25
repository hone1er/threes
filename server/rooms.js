const { newServerSeed, commitSeed, rollFairDie } = require('./referee');
const { hashPassword, verifyPassword } = require('./auth');

const DICE = 5;
const MAX_CHAT = 200;
const MAX_PLAYERS = 8;

// DiceGame.sol Status enum
const BETS_PENDING = 0;
const IN_PROGRESS = 1;
const CLOSED = 2;

/** An error the player can act on. `code` maps to text in src/helperMessages.js */
class GameError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const points = (value) => (value === 3 ? 0 : value);

const newHand = () => ({
  dice: Array(DICE).fill(null),
  kept: Array(DICE).fill(false),
  rolls: 0,
  score: 0,
  done: false,
});

/**
 * One table. Players, bets, stakes, round number and lifecycle come from the
 * contract (see applyChain). Dice, turns, provably-fair seeds, signed
 * settlements and chat live here.
 */
class Room {
  constructor({
    name,
    isPublic,
    password,
    roomId,
    creator,
    rollDie,
    roundTimeout = 3600,
    turnTimeoutMs = 90 * 1000,
  }) {
    this.name = name;
    this.isPublic = isPublic;
    this.passwordHash = isPublic ? null : hashPassword(String(password));
    this.roomId = roomId;
    this.creator = creator;
    this.customRollDie = rollDie || null;
    this.roundTimeout = roundTimeout;
    this.turnTimeoutMs = turnTimeoutMs;
    this.seats = [];
    this.current = null;
    this.turnStartedAt = null;
    this.chain = null;
    this.chainDown = false;
    this.round = 1;
    this.lastRound = null;
    this.fairness = null;
    this.settlement = null;
    this.refereeStatus = 'ready'; // 'ready' | 'missing' | 'mismatch'
    this.chat = [];
    this.nextChatId = 1;
    this.emptySince = Date.now();
  }

  checkPassword(candidate) {
    if (this.isPublic) return true;
    return verifyPassword(candidate, this.passwordHash);
  }

  seat(address) {
    return this.seats.find((seat) => seat.address === address);
  }

  isConnected() {
    return this.seats.some((seat) => seat.sockets.size > 0);
  }

  hasStakes() {
    return Boolean(this.chain) && this.chain.bets.some((bet) => bet !== '0');
  }

  isFull() {
    return this.seats.length >= MAX_PLAYERS;
  }

  sit(address, socketId) {
    const seat = this.seat(address);
    if (!seat) throw new GameError('notOnChain');
    const isNew = seat.chatFrom === null;
    if (isNew) seat.chatFrom = this.nextChatId;
    // A quick refresh is not news
    if (isNew) this.say(null, { text: 'joined', about: address });
    else if (seat.missed) this.say(null, { text: 'came back', about: address });
    seat.missed = false;
    seat.sockets.add(socketId);
    seat.left = false;
    seat.awaySince = null;
    this.emptySince = null;
    return seat;
  }

  stand(address, socketId, { left = false } = {}) {
    const seat = this.seat(address);
    if (!seat || !seat.sockets.delete(socketId)) return;
    if (left) {
      seat.sockets.clear();
      seat.left = true;
      seat.missed = true;
      this.say(null, { text: 'left the room', about: address });
    }
    if (seat.sockets.size > 0) return;
    seat.awaySince = Date.now();
    seat.pending = null;
    if (!this.isConnected()) this.emptySince = Date.now();
  }

  /** Tell the table about players who dropped out a while ago. */
  announceMissing(graceMs) {
    const missing = this.seats.filter(
      ({ sockets, missed, chatFrom, awaySince }) =>
        sockets.size === 0 && !missed && chatFrom !== null && Date.now() - awaySince >= graceMs
    );
    missing.forEach((seat) => {
      seat.missed = true;
      this.say(null, { text: 'lost connection', about: seat.address });
    });
    return missing.length > 0;
  }

  /** Take in a fresh read of the contract. Returns { updated, removed }. */
  applyChain(snapshot) {
    // Public RPC nodes are not always on the same block. Never go backwards.
    if (this.chain && snapshot.block < this.chain.block) {
      return { updated: false, removed: [] };
    }
    const before = this.chain;
    this.chain = snapshot;
    if (snapshot.creator) this.creator = snapshot.creator;

    const existing = new Map(this.seats.map((seat) => [seat.address, seat]));
    const onChainSet = new Set(snapshot.players);
    const removed = this.seats.filter((seat) => !onChainSet.has(seat.address));

    // Keep seat order identical to snapshot.players so settlement scores align by index
    this.seats = snapshot.players.map((address) => {
      const prev = existing.get(address);
      if (prev) return prev;
      return {
        address,
        sockets: new Set(),
        left: false,
        awaySince: Date.now(),
        missed: false,
        chatFrom: null,
        pending: null,
        hand: newHand(),
      };
    });

    if (removed.length > 0 && !this.isConnected()) {
      this.emptySince = Date.now();
    }

    const wasInProgress = Boolean(before) && before.status === IN_PROGRESS;
    const isInProgress = snapshot.status === IN_PROGRESS;
    const roundAdvanced = Boolean(before) && snapshot.round > before.round;

    if (roundAdvanced) {
      this.endRound(before, snapshot.round);
    }
    if (isInProgress && (!wasInProgress || roundAdvanced)) {
      this.round = snapshot.round;
      this.startRound();
    } else if (!isInProgress) {
      this.round = snapshot.round;
    }

    return { updated: true, removed };
  }

  startRound() {
    const seed = newServerSeed();
    this.fairness = {
      commit: commitSeed(seed),
      seed,
      salt: `${this.roomId}:${this.round}:${(this.chain && this.chain.roundStartedAt) || 0}`,
      rolls: [],
    };
    this.settlement = null;
    this.seats.forEach((seat) => {
      seat.hand = newHand();
    });
    this.current = null;
    this.passTurn();
  }

  endRound(before, nextRound) {
    if (this.seats.length > 0 && this.seats.every((seat) => seat.hand.done)) {
      this.lastRound = {
        round: before.round,
        winners: this.winners(),
        pot: before.pot || sum(before.bets),
        scores: this.seats.map(({ address, hand }) => ({ address, score: hand.score })),
        fairness: this.fairness
          ? {
              commit: this.fairness.commit,
              seed: this.fairness.seed,
              salt: this.fairness.salt,
              rolls: this.fairness.rolls,
            }
          : null,
      };
    }
    this.round = nextRound;
    this.current = null;
    this.turnStartedAt = null;
    this.settlement = null;
    this.fairness = null;
    this.seats.forEach((seat) => {
      seat.hand = newHand();
    });
  }

  get phase() {
    if (!this.chain || this.chain.status === BETS_PENDING) return 'betting';
    if (this.chain.status === CLOSED) return 'closed';
    return this.current ? 'playing' : 'payout';
  }

  chainSeat(address) {
    if (!this.chain) return { bet: '0' };
    const index = this.chain.players.indexOf(address);
    return {
      bet: index >= 0 ? this.chain.bets[index] || '0' : '0',
    };
  }

  winners() {
    const done = this.seats.filter((seat) => seat.hand.done);
    if (done.length === 0) return [];
    const low = Math.min(...done.map((seat) => seat.hand.score));
    return done.filter((seat) => seat.hand.score === low).map((seat) => seat.address);
  }

  scoresInChainOrder() {
    if (!this.chain || this.phase !== 'payout') return null;
    return this.chain.players.map((address) => {
      const seat = this.seat(address);
      return seat ? seat.hand.score : 30;
    });
  }

  /** Give the turn to the next unfinished player, preferring ones who are here. */
  passTurn() {
    const start = this.seats.findIndex((seat) => seat.address === this.current);
    const order = [...this.seats.slice(start + 1), ...this.seats.slice(0, start + 1)];
    const waiting = order.filter((seat) => !seat.hand.done);
    const next = waiting.find((seat) => seat.sockets.size > 0) || waiting[0];
    this.current = next ? next.address : null;
    this.turnStartedAt = this.current ? Date.now() : null;
  }

  /** Let others play when the current player has been gone for a while. */
  skipIfAway(graceMs) {
    const seat = this.current && this.seat(this.current);
    if (!seat || seat.sockets.size > 0) return false;
    if (!seat.left && Date.now() - seat.awaySince < graceMs) return false;
    if (!this.seats.some((other) => !other.hand.done && other.sockets.size > 0)) return false;
    this.passTurn();
    return true;
  }

  /**
   * Prevent an AFK/disconnected player from stalling a round forever.
   * Once their turn exceeds timeoutMs, auto-roll (if needed) and keep all remaining dice.
   */
  autoFinishIfTimedOut(timeoutMs = this.turnTimeoutMs, now = Date.now()) {
    if (this.phase !== 'playing' || !this.current || !this.turnStartedAt) return false;
    const seat = this.seat(this.current);
    if (!seat) return false;
    const idleFor = now - this.turnStartedAt;
    if (idleFor < timeoutMs) return false;

    const { hand } = seat;
    if (hand.rolls === 0) {
      this.roll(seat.address, []);
    }
    const remaining = hand.kept
      .map((kept, i) => (kept ? -1 : i))
      .filter((i) => i >= 0);
    if (remaining.length > 0 && !hand.done) {
      this.roll(seat.address, remaining);
    }
    this.say(null, { text: 'timed out — remaining dice were kept automatically', about: seat.address });
    return true;
  }

  rollOne(address, rollIndex, dieIndex) {
    if (this.customRollDie) return this.customRollDie();
    const seed = this.fairness ? this.fairness.seed : newServerSeed();
    const salt = this.fairness ? this.fairness.salt : `${this.roomId}:${this.round}`;
    return rollFairDie(seed, `${salt}:${address}:${rollIndex}:${dieIndex}`);
  }

  /** Keep the chosen dice, then roll what is left. Keeping the last die ends the turn. */
  roll(address, keep) {
    if (this.phase !== 'playing') throw new GameError('notPlaying');
    if (this.current !== address) throw new GameError('notYourTurn');
    const { hand } = this.seat(address);
    const picks = Array.isArray(keep) ? [...new Set(keep)] : [];
    const valid = picks.every((i) => Number.isInteger(i) && i >= 0 && i < DICE && !hand.kept[i]);
    if (!valid || (hand.rolls === 0 && picks.length > 0)) throw new GameError('badDice');
    if (hand.rolls > 0 && picks.length === 0) throw new GameError('mustKeep');

    picks.forEach((i) => {
      hand.kept[i] = true;
      hand.score += points(hand.dice[i]);
    });
    if (hand.kept.every(Boolean)) {
      hand.done = true;
      this.passTurn();
    } else {
      const nextRoll = hand.rolls + 1;
      const keptBefore = [...hand.kept];
      hand.dice = hand.dice.map((value, i) => (hand.kept[i] ? value : this.rollOne(address, nextRoll, i)));
      hand.rolls = nextRoll;
      this.turnStartedAt = Date.now();
      if (this.fairness && !this.customRollDie) {
        this.fairness.rolls.push({
          player: address,
          roll: nextRoll,
          keptBefore,
          dice: [...hand.dice],
        });
      }
    }
    return { done: hand.done, score: hand.score, roundComplete: this.phase === 'payout' };
  }

  say(from, body) {
    this.chat.push({ id: this.nextChatId, from, ...body });
    this.nextChatId += 1;
    this.chat = this.chat.slice(-MAX_CHAT);
  }

  /** Players see messages from when they first sat down. */
  chatFor(address) {
    const seat = this.seat(address);
    if (!seat) return [];
    return this.chat.filter((message) => message.id >= seat.chatFrom);
  }

  /** What everyone at the table can see. Password hash and active server seed never leak. */
  view() {
    const { phase } = this;
    const seat = this.current && this.seat(this.current);
    return {
      name: this.name,
      roomId: this.roomId,
      isPublic: this.isPublic,
      creator: this.creator,
      phase,
      round: this.round,
      stake: this.chain ? this.chain.stake : '0',
      pot: this.chain ? this.chain.pot || sum(this.chain.bets) : '0',
      roundStartedAt: this.chain ? this.chain.roundStartedAt : 0,
      roundTimeout: this.roundTimeout,
      turnDeadline:
        phase === 'playing' && this.turnStartedAt ? this.turnStartedAt + this.turnTimeoutMs : null,
      lastRound: this.lastRound,
      chainDown: this.chainDown,
      winners: phase === 'payout' ? this.winners() : [],
      settlement: phase === 'payout' ? this.settlement : null,
      refereeStatus: this.refereeStatus,
      fairness: this.fairness
        ? {
            commit: this.fairness.commit,
            seed: phase === 'payout' ? this.fairness.seed : null,
            salt: this.fairness.salt,
            rolls: phase === 'payout' ? this.fairness.rolls : [],
          }
        : null,
      current: this.current,
      hand: seat ? seat.hand : null,
      players: this.seats.map(({ address, sockets, left, pending, hand }) => ({
        address,
        connected: sockets.size > 0,
        left,
        pending,
        bet: this.chainSeat(address).bet,
        score: hand.score,
        started: hand.rolls > 0 || hand.done,
        done: hand.done,
      })),
    };
  }

  /** The row shown in the lobby. */
  listing() {
    return {
      name: this.name,
      roomId: this.roomId,
      isPublic: this.isPublic,
      players: this.seats.length,
      maxPlayers: MAX_PLAYERS,
      stake: this.chain ? this.chain.stake : '0',
      phase: this.phase,
      open: this.phase === 'betting' && !this.isFull(),
    };
  }
}

const sum = (bets) => bets.reduce((total, bet) => total + BigInt(bet), BigInt(0)).toString();

module.exports = { Room, GameError, BETS_PENDING, IN_PROGRESS, CLOSED, MAX_PLAYERS };
