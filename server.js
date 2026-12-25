const http = require('http');
const path = require('path');
const express = require('express');
const { Server } = require('socket.io');
const { CHAIN_ID, CONTRACT_ADDRESS, readGame, readConfig } = require('./server/chain');
const { Room, GameError, BETS_PENDING, CLOSED } = require('./server/rooms');
const { newChallenge, signerOf, createToken, readToken } = require('./server/auth');
const { loadRefereeWallet, signSettlement } = require('./server/referee');
const { RateLimiter } = require('./server/rateLimit');

const PORT = process.env.PORT || 8000;
const BUILD = path.join(__dirname, 'build');
const POLL_MS = Number(process.env.POLL_MS || 5000);
const AWAY_GRACE_MS = Number(process.env.AWAY_GRACE_MS || 20 * 1000);
const TURN_TIMEOUT_MS = Number(process.env.TURN_TIMEOUT_MS || 90 * 1000);
const SETTLEMENT_TTL_SEC = 30 * 60;
const RESERVATION_MS = 5 * 60 * 1000;
const EMPTY_ROOM_MS = 10 * 60 * 1000;
const MAX_ROOMS = 200;
const MAX_RESERVATIONS = 500;
const MAX_CONNECTIONS_PER_IP = Number(process.env.MAX_CONNECTIONS_PER_IP || 20);
const PENDING_KINDS = ['bet', 'cancel', 'leave', 'kick', 'payout', 'refund'];

const loginLimiter = new RateLimiter({ windowMs: 60 * 1000, max: 20 });
const passwordFailLimiter = new RateLimiter({ windowMs: 60 * 1000, max: 8 });
const roomLimiter = new RateLimiter({ windowMs: 60 * 1000, max: 12 });
const chatLimiter = new RateLimiter({ windowMs: 10 * 1000, max: 12 });

const refereeWallet = loadRefereeWallet();
let chainConfig = null;

if (!refereeWallet) {
  console.warn(
    'WARNING: REFEREE_PRIVATE_KEY is not set. Rounds can be played, but settlements cannot be signed.'
  );
}
if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) {
  console.warn('WARNING: SESSION_SECRET is not set; player sessions will reset on server restart.');
}

async function ensureChainConfig() {
  if (chainConfig) return chainConfig;
  if (!CONTRACT_ADDRESS) return null;
  try {
    chainConfig = await readConfig();
    if (refereeWallet) {
      const matches =
        refereeWallet.address.toLowerCase() === chainConfig.referee.toLowerCase();
      if (!matches) {
        console.error(
          `REFEREE MISMATCH: server wallet is ${refereeWallet.address}, contract expects ${chainConfig.referee}`
        );
      }
    }
    return chainConfig;
  } catch (error) {
    console.error('Could not read contract config:', error.message);
    return null;
  }
}

function currentRefereeStatus(config) {
  if (!refereeWallet) return 'missing';
  if (config && config.referee.toLowerCase() !== refereeWallet.address.toLowerCase()) {
    return 'mismatch';
  }
  return 'ready';
}

async function ensureSettlement(room, { forceRefresh = false } = {}) {
  if (room.phase !== 'payout') return null;
  const config = await ensureChainConfig();
  room.refereeStatus = currentRefereeStatus(config);
  if (room.refereeStatus !== 'ready') {
    room.settlement = null;
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    !forceRefresh &&
    room.settlement &&
    room.settlement.round === room.round &&
    room.settlement.deadline > nowSec + 120
  ) {
    return room.settlement;
  }

  const scores = room.scoresInChainOrder();
  if (!scores) return null;

  room.settlement = await signSettlement({
    wallet: refereeWallet,
    chainId: (config && config.chainId) || CHAIN_ID,
    contractAddress: (config && config.contractAddress) || CONTRACT_ADDRESS,
    gameId: room.roomId,
    round: room.round,
    scores,
    deadline: nowSec + SETTLEMENT_TTL_SEC,
  });
  return room.settlement;
}

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://*.giphy.com",
  "media-src 'self'",
  "connect-src 'self' ws: wss: https://api.giphy.com https://*.publicnode.com https://*.drpc.org https://1rpc.io",
  "frame-src https://giphy.com",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ');

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', CSP);
  next();
});
app.use(express.static(BUILD));
// Client side routes such as /game. A missing file should still be a 404.
app.get('*', (req, res, next) => {
  if (path.extname(req.path)) return next();
  return res.sendFile(path.join(BUILD, 'index.html'));
});

const corsOrigin = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim())
  : process.env.NODE_ENV === 'development'
    ? ['http://localhost:3000', 'http://127.0.0.1:3000']
    : false;

const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 16 * 1024,
  cors: { origin: corsOrigin },
});

const rooms = new Map(); // room key -> Room
const reservations = new Map(); // room key -> { address, until }
const ipConnections = new Map(); // ip -> count

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const roomKey = (name) => name.toLowerCase();

function clientIp(sock) {
  const forwarded = sock.handshake.headers['x-forwarded-for'];
  if (process.env.TRUST_PROXY === '1' && typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  return sock.handshake.address || 'unknown';
}

function cleanName(name) {
  const clean = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
  if (!clean || clean.length > 24) throw new GameError('badRoomName');
  return clean;
}

function findRoom(name) {
  const room = rooms.get(roomKey(cleanName(name)));
  if (!room) throw new GameError('roomDoesNotExist');
  return room;
}

const roomOf = (address) =>
  [...rooms.values()].find((room) => room.seat(address) && !room.seat(address).left);

const roomByGameId = (roomId) => [...rooms.values()].find((room) => room.roomId === roomId);

function sendLobby(target = io) {
  const list = [...rooms.values()].filter(
    (room) => room.isConnected() && room.phase !== 'closed'
  );
  target.emit('rooms', list.map((room) => room.listing()));
}

function sendRoom(room) {
  io.to(`game:${room.roomId}`).emit('room', room.view());
}

function sendChat(room) {
  room.seats.forEach((seat) => {
    if (seat.sockets.size > 0) io.to([...seat.sockets]).emit('chat', room.chatFor(seat.address));
  });
}

function sendAll(room) {
  sendRoom(room);
  sendChat(room);
  sendLobby();
}

/** Detach sockets for players who left or were kicked on-chain. */
function detachRemoved(room, removedSeats) {
  if (!removedSeats || removedSeats.length === 0) return;
  const removedAddresses = new Set(removedSeats.map((s) => s.address));
  io.sockets.sockets.forEach((sock) => {
    if (sock.data.room === room && removedAddresses.has(sock.data.address)) {
      sock.leave(`game:${room.roomId}`);
      sock.data.room = null;
      sock.emit('left');
    }
  });
}

/** Apply an on-chain snapshot and update room state, settlements, and detached players. */
async function applySnapshot(room, snapshot) {
  const { updated, removed } = room.applyChain(snapshot);
  if (!updated) return false;
  detachRemoved(room, removed);
  if (room.phase === 'closed') {
    rooms.delete(roomKey(room.name));
    sendLobby();
    return true;
  }
  await ensureSettlement(room);
  return true;
}

/** Refresh a room from the contract and tell everyone if something changed. */
async function syncRoom(room) {
  const before = JSON.stringify(room.view());
  try {
    const snapshot = await readGame(room.roomId);
    await applySnapshot(room, snapshot);
    room.chainDown = false;
  } catch (error) {
    console.error(`could not read game ${room.roomId}:`, error.message);
    room.chainDown = true;
  }
  if (room.phase !== 'closed' && JSON.stringify(room.view()) !== before) {
    sendRoom(room);
    sendLobby();
  }
}

/** Read a game once `isReady` holds. RPC nodes can be a few blocks behind a wallet. */
async function readGameWhen(gameId, isReady) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      const snapshot = await readGame(gameId);
      if (isReady(snapshot)) return snapshot;
    } catch (error) {
      console.error(`could not read game ${gameId}:`, error.message);
    }
    await wait(1500);
  }
  return null;
}

function checkFreeName(name, address) {
  const key = roomKey(name);
  const taken = rooms.get(key);
  if (taken && taken.phase !== 'closed' && (taken.isConnected() || taken.hasStakes())) {
    throw new GameError('roomTaken');
  }
  const held = reservations.get(key);
  if (held && held.until > Date.now() && held.address !== address) throw new GameError('roomTaken');
  return key;
}

function checkEntry(room, address, password, rateKey) {
  if (room.seat(address)) return; // already playing, so no password needed
  if (!room.isPublic) {
    if (passwordFailLimiter.isLimited(rateKey)) throw new GameError('rateLimited');
    if (!room.checkPassword(password)) {
      passwordFailLimiter.record(rateKey);
      throw new GameError('wrongPassword');
    }
  }
  if (room.phase !== 'betting') throw new GameError('roundInProgress');
  if (room.isFull()) throw new GameError('roomFull');
}

function readGameId(roomId) {
  if (!Number.isInteger(roomId) || roomId <= 0) throw new GameError('notOnChain');
  return roomId;
}

function leaveRoom(sock) {
  const { room, address } = sock.data;
  if (!room) return;
  room.stand(address, sock.id, { left: true });
  // Every tab of this wallet leaves together
  io.sockets.sockets.forEach((other) => {
    if (other.data.room !== room || other.data.address !== address) return;
    other.leave(`game:${room.roomId}`);
    other.data.room = null;
    if (other !== sock) other.emit('left');
  });
  room.skipIfAway(AWAY_GRACE_MS);
  sendAll(room);
}

function enterRoom(sock, room) {
  const { address } = sock.data;
  if (sock.data.room && sock.data.room !== room) leaveRoom(sock);
  const previous = roomOf(address);
  if (previous && previous !== room) previous.seat(address).left = true;
  room.sit(address, sock.id);
  sock.data.room = room;
  sock.join(`game:${room.roomId}`);
  room.skipIfAway(AWAY_GRACE_MS);
  sendAll(room);
  return { room: room.view() };
}

io.use((sock, next) => {
  const ip = clientIp(sock);
  const count = ipConnections.get(ip) || 0;
  if (count >= MAX_CONNECTIONS_PER_IP) return next(new Error('Too many connections'));
  ipConnections.set(ip, count + 1);
  return next();
});

io.on('connection', (sock) => {
  const ip = clientIp(sock);
  sock.data = { address: null, room: null, challenge: null };
  sendLobby(sock);

  /** Register a handler that answers { ok: true, ... } or { ok: false, reason } */
  function on(event, handler, { signedIn = true } = {}) {
    sock.on(event, async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        if (signedIn && !sock.data.address) throw new GameError('signedOut');
        const result = await handler(payload && typeof payload === 'object' ? payload : {});
        reply({ ok: true, ...result });
      } catch (error) {
        if (!(error instanceof GameError)) console.error(`${event} failed:`, error);
        reply({ ok: false, reason: error instanceof GameError ? error.code : 'serverError' });
      }
    });
  }

  function myRoom() {
    if (!sock.data.room) throw new GameError('notInRoom');
    return sock.data.room;
  }

  function signIn(address) {
    if (sock.data.address && sock.data.address !== address) disconnected();
    sock.data.address = address;
  }

  function disconnected() {
    const { room, address } = sock.data;
    if (!room) return;
    sock.leave(`game:${room.roomId}`);
    room.stand(address, sock.id);
    sock.data.room = null;
    sendAll(room);
  }

  on(
    'login:start',
    () => {
      if (!loginLimiter.allow(ip)) throw new GameError('rateLimited');
      sock.data.challenge = newChallenge();
      return { message: sock.data.challenge.message };
    },
    { signedIn: false }
  );

  on(
    'login:finish',
    ({ signature }) => {
      if (!loginLimiter.allow(ip)) throw new GameError('rateLimited');
      const address = sock.data.challenge && signerOf(sock.data.challenge, signature);
      sock.data.challenge = null;
      if (!address) throw new GameError('badSignature');
      signIn(address);
      return { address, token: createToken(address) };
    },
    { signedIn: false }
  );

  // Page refresh or dropped connection: pick up where the player left off
  on(
    'login:resume',
    ({ token }) => {
      const address = readToken(token);
      if (!address) throw new GameError('signedOut');
      signIn(address);
      const room = roomOf(address);
      return { address, ...(room ? enterRoom(sock, room) : { room: null }) };
    },
    { signedIn: false }
  );

  on(
    'logout',
    () => {
      disconnected();
      sock.data.address = null;
    },
    { signedIn: false }
  );

  // Checked before the player pays gas for joinGame
  on('room:check', ({ name, password }) => {
    const room = findRoom(name);
    checkEntry(room, sock.data.address, password, `${ip}:${room.roomId}`);
    return { roomId: room.roomId, players: room.seats.map((seat) => seat.address) };
  });

  // Holds the name while the player confirms createGame
  on('room:reserve', ({ name, isPublic, password }) => {
    if (!roomLimiter.allow(sock.data.address)) throw new GameError('rateLimited');
    if (reservations.size >= MAX_RESERVATIONS) throw new GameError('rateLimited');
    const clean = cleanName(name);
    if (!isPublic && !password) throw new GameError('passwordRequired');
    const { address } = sock.data;
    const key = checkFreeName(clean, address);
    reservations.forEach((held, other) => held.address === address && reservations.delete(other));
    reservations.set(key, { address, until: Date.now() + RESERVATION_MS });
    return { name: clean };
  });

  on('room:create', async ({ name, isPublic, password, roomId }) => {
    if (!roomLimiter.allow(sock.data.address)) throw new GameError('rateLimited');
    if (rooms.size >= MAX_ROOMS) throw new GameError('rateLimited');
    const { address } = sock.data;
    const gameId = readGameId(roomId);
    const clean = cleanName(name);
    if (!isPublic && !password) throw new GameError('passwordRequired');
    checkFreeName(clean, address);
    const snapshot = await readGameWhen(
      gameId,
      (game) => game.status === BETS_PENDING && game.players.includes(address)
    );
    if (!snapshot) throw new GameError('notOnChain');
    const key = checkFreeName(clean, address);
    const active = roomByGameId(gameId);
    if (active && active.seats.some((seat) => seat.address !== address && seat.sockets.size > 0)) {
      throw new GameError('gameInUse');
    }

    leaveRoom(sock);
    if (active) rooms.delete(roomKey(active.name));
    reservations.delete(key);
    const config = await ensureChainConfig();
    const room = new Room({
      name: clean,
      isPublic: Boolean(isPublic),
      password: isPublic ? null : String(password),
      roomId: gameId,
      creator: snapshot.creator,
      roundTimeout: config ? config.roundTimeout : 3600,
      turnTimeoutMs: TURN_TIMEOUT_MS,
    });
    room.refereeStatus = currentRefereeStatus(config);
    await applySnapshot(room, snapshot);
    rooms.set(key, room);
    return enterRoom(sock, room);
  });

  on('room:join', async ({ name, password }) => {
    const { address } = sock.data;
    const room = findRoom(name);
    checkEntry(room, address, password, `${ip}:${room.roomId}`);
    const snapshot = await readGameWhen(room.roomId, (game) => game.players.includes(address));
    if (!snapshot) throw new GameError('notOnChain');
    await applySnapshot(room, snapshot);
    return enterRoom(sock, room);
  });

  // Rebuild a room for a game that still exists on-chain, e.g. after a server restart.
  on('room:resume', async ({ roomId }) => {
    if (!roomLimiter.allow(sock.data.address)) throw new GameError('rateLimited');
    const { address } = sock.data;
    const gameId = readGameId(roomId);
    const snapshot = await readGameWhen(
      gameId,
      (game) => game.status !== CLOSED && game.players.includes(address)
    );
    if (!snapshot) throw new GameError('notOnChain');
    const config = await ensureChainConfig();
    let room = roomByGameId(gameId);
    if (!room) {
      let name = `Game ${gameId}`;
      for (let n = 2; rooms.has(roomKey(name)); n += 1) name = `Game ${gameId} (${n})`;
      room = new Room({
        name,
        isPublic: true,
        roomId: gameId,
        creator: snapshot.creator,
        roundTimeout: config ? config.roundTimeout : 3600,
        turnTimeoutMs: TURN_TIMEOUT_MS,
      });
      room.refereeStatus = currentRefereeStatus(config);
      rooms.set(roomKey(room.name), room);
    }
    await applySnapshot(room, snapshot);
    return enterRoom(sock, room);
  });

  on('room:leave', () => leaveRoom(sock));

  on('game:roll', async ({ keep }) => {
    const room = myRoom();
    const result = room.roll(sock.data.address, keep);
    if (result.roundComplete) await ensureSettlement(room);
    sendRoom(room);
    return result;
  });

  // Refresh settlement signature if needed (e.g., if deadline is close to expiring)
  on('game:settlement', async () => {
    const room = myRoom();
    if (room.phase !== 'payout') throw new GameError('notReadyToSettle');
    const settlement = await ensureSettlement(room, { forceRefresh: true });
    if (!settlement) throw new GameError('refereeUnavailable');
    sendRoom(room);
    return { settlement };
  });

  // Sent after a transaction is mined, with its block number
  on('game:sync', async ({ block }) => {
    const room = myRoom();
    const minBlock = Number(block) || 0;
    const snapshot = await readGameWhen(room.roomId, (game) => game.block >= minBlock);
    if (!snapshot) throw new GameError('chainDown');
    await applySnapshot(room, snapshot);
    if (room.phase !== 'closed') {
      sendRoom(room);
      sendLobby();
    }
  });

  // Shows the others who is busy confirming a transaction
  on('game:pending', ({ kind }) => {
    const room = myRoom();
    const seat = room.seat(sock.data.address);
    if (seat) seat.pending = PENDING_KINDS.includes(kind) ? kind : null;
    sendRoom(room);
  });

  on('chat:send', ({ text, gif }) => {
    if (!chatLimiter.allow(sock.data.address)) throw new GameError('rateLimited');
    const room = myRoom();
    const message = { text: typeof text === 'string' ? text.trim().slice(0, 500) : '' };
    // Only the GIPHY id is passed on, so nobody can embed their own page
    if (gif && /^[A-Za-z0-9]+$/.test(gif.id)) {
      message.gif = { id: gif.id, title: String(gif.title || 'GIF').slice(0, 100) };
    }
    if (!message.text && !message.gif) throw new GameError('emptyMessage');
    room.say(sock.data.address, message);
    sendChat(room);
  });

  sock.on('disconnect', () => {
    disconnected();
    const next = (ipConnections.get(ip) || 1) - 1;
    if (next <= 0) ipConnections.delete(ip);
    else ipConnections.set(ip, next);
  });
});

async function tick() {
  const now = Date.now();
  reservations.forEach(({ until }, key) => until < now && reservations.delete(key));
  loginLimiter.prune(now);
  passwordFailLimiter.prune(now);
  roomLimiter.prune(now);
  chatLimiter.prune(now);
  await Promise.all(
    [...rooms.entries()].map(async ([key, room]) => {
      if (room.phase === 'closed') {
        rooms.delete(key);
        return;
      }
      if (!room.isConnected()) {
        if (now - room.emptySince > EMPTY_ROOM_MS) rooms.delete(key);
        return;
      }
      if (room.announceMissing(AWAY_GRACE_MS)) sendChat(room);
      let changed = room.skipIfAway(AWAY_GRACE_MS);
      if (room.autoFinishIfTimedOut(TURN_TIMEOUT_MS, now)) {
        await ensureSettlement(room);
        sendChat(room);
        changed = true;
      }
      if (changed) sendRoom(room);
      await syncRoom(room);
    })
  );
  setTimeout(tick, POLL_MS);
}
setTimeout(tick, POLL_MS);

ensureChainConfig();
server.listen(PORT, () => console.log(`Threes is listening on port ${PORT}`));
