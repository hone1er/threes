const test = require('node:test');
const assert = require('node:assert');
const { Room, BETS_PENDING, IN_PROGRESS, CLOSED } = require('./rooms');
const { newChallenge, signerOf, createToken, readToken, hashPassword, verifyPassword } = require('./auth');
const { commitSeed, rollFairDie, signSettlement, hashScores } = require('./referee');
const { RateLimiter } = require('./rateLimit');
const { ethers } = require('ethers');

const [ANN, BOB, CAT] = [
  '0x00000000000000000000000000000000000000A1',
  '0x00000000000000000000000000000000000000B2',
  '0x00000000000000000000000000000000000000C3',
];

function chain(
  block,
  status,
  {
    round = 1,
    stake = '5',
    bets = ['5', '5'],
    players = [ANN, BOB],
    creator = players[0] || ANN,
    roundStartedAt = status === IN_PROGRESS ? 1700000000 : 0,
  } = {}
) {
  const pot = bets.reduce((a, b) => a + BigInt(b), BigInt(0)).toString();
  return { block, id: 7, creator, status, round, stake, pot, roundStartedAt, players, bets };
}

/** A room with Ann and Bob seated, whose dice come up as listed. */
function table(rolls = []) {
  const queue = [...rolls];
  const room = new Room({
    name: 'Den',
    isPublic: true,
    roomId: 7,
    creator: ANN,
    rollDie: () => queue.shift() || 1,
  });
  room.applyChain(chain(1, BETS_PENDING, { stake: '0', bets: ['0', '0'] }));
  room.sit(ANN, 'a');
  room.sit(BOB, 'b');
  return room;
}

const throwsCode = (code, fn) => assert.throws(fn, (error) => error.code === code);
const finish = (room, address) => {
  room.roll(address, []);
  return room.roll(address, [0, 1, 2, 3, 4]);
};

test('nobody can roll until every bet is on-chain', () => {
  const room = table();
  assert.equal(room.phase, 'betting');
  throwsCode('notPlaying', () => room.roll(ANN, []));
  room.applyChain(chain(2, IN_PROGRESS));
  assert.equal(room.phase, 'playing');
  assert.equal(room.current, ANN);
});

test('threes are free and other dice add their face value', () => {
  const room = table([3, 3, 6, 5, 1, 2, 4]);
  room.applyChain(chain(2, IN_PROGRESS));
  room.roll(ANN, []);
  assert.deepEqual(room.roll(ANN, [0, 1, 4]), { done: false, score: 1, roundComplete: false });
  assert.deepEqual(room.seat(ANN).hand.dice, [3, 3, 2, 4, 1]);
  assert.deepEqual(room.roll(ANN, [2, 3]), { done: true, score: 7, roundComplete: false });
  assert.equal(room.current, BOB);
});

test('illegal moves are refused and change nothing', () => {
  const room = table([1, 2, 3, 4, 5]);
  room.applyChain(chain(2, IN_PROGRESS));
  throwsCode('notYourTurn', () => room.roll(BOB, []));
  throwsCode('badDice', () => room.roll(ANN, [0]));
  room.roll(ANN, []);
  throwsCode('mustKeep', () => room.roll(ANN, []));
  throwsCode('mustKeep', () => room.roll(ANN, null));
  for (const keep of [[5], [-1], ['0'], [0.5]]) throwsCode('badDice', () => room.roll(ANN, keep));
  assert.equal(room.seat(ANN).hand.score, 0);
  assert.equal(room.roll(ANN, [0, 0, 0]).score, 1);
  throwsCode('badDice', () => room.roll(ANN, [0]));
});

test('a full round goes straight to payout with revealed fairness seed, then advances round', () => {
  const room = table([3, 3, 3, 3, 3]);
  room.applyChain(chain(2, IN_PROGRESS));
  assert.ok(room.view().fairness.commit);
  assert.equal(room.view().fairness.seed, null);

  finish(room, ANN);
  const last = finish(room, BOB);
  assert.equal(last.roundComplete, true);
  assert.equal(room.phase, 'payout');
  assert.deepEqual(room.winners(), [ANN]);
  assert.deepEqual(room.scoresInChainOrder(), [0, 5]);
  assert.equal(commitSeed(room.view().fairness.seed), room.view().fairness.commit);

  // On-chain settlement advances round to 2 and resets to BetsPending
  room.applyChain(chain(3, BETS_PENDING, { round: 2, stake: '0', bets: ['0', '0'] }));
  assert.equal(room.phase, 'betting');
  assert.equal(room.round, 2);
  assert.deepEqual(room.lastRound.winners, [ANN]);
  assert.equal(room.lastRound.pot, '10');
  assert.equal(room.seat(ANN).hand.done, false);
});

test('ties list every lowest player', () => {
  const room = table();
  room.applyChain(chain(2, IN_PROGRESS));
  finish(room, ANN);
  finish(room, BOB);
  assert.equal(room.phase, 'payout');
  assert.deepEqual(room.winners(), [ANN, BOB]);
});

test('a read from an RPC node that is behind does not undo the round', () => {
  const room = table();
  room.applyChain(chain(10, IN_PROGRESS));
  const { updated } = room.applyChain(chain(9, BETS_PENDING, { stake: '0', bets: ['0', '0'] }));
  assert.equal(updated, false);
  assert.equal(room.phase, 'playing');
  assert.equal(room.round, 1);
});

test('someone who disconnects keeps their seat, dice and score, and AFK times out cleanly', () => {
  const room = table([2, 3, 3, 3, 3, 6, 4, 4, 4, 4, 4]);
  room.applyChain(chain(2, IN_PROGRESS));
  room.roll(ANN, []);
  room.roll(ANN, [0]);
  room.stand(ANN, 'a');
  assert.equal(room.skipIfAway(60000), false);
  assert.equal(room.skipIfAway(0), true);
  assert.equal(room.current, BOB);
  finish(room, BOB);
  assert.equal(room.current, ANN);

  // Ann never returns -> auto-finish after timeout completes her remaining dice
  assert.equal(room.autoFinishIfTimedOut(90000, Date.now()), false);
  assert.equal(room.autoFinishIfTimedOut(90000, Date.now() + 91000), true);
  assert.equal(room.phase, 'payout');
  assert.equal(room.seat(ANN).hand.done, true);
});

test('players removed on-chain (leaveGame / kickPlayer) are removed from seats and order stays synced', () => {
  const room = table();
  room.applyChain(chain(2, BETS_PENDING, { stake: '0', players: [ANN, BOB, CAT], bets: ['0', '0', '0'] }));
  room.sit(CAT, 'c');
  // Ann leaves; contract swap-and-pops Cat into index 0 and promotes Cat to creator
  const { removed } = room.applyChain(
    chain(3, BETS_PENDING, { stake: '0', players: [CAT, BOB], bets: ['0', '0'], creator: CAT })
  );
  assert.deepEqual(removed.map((s) => s.address), [ANN]);
  assert.deepEqual(room.seats.map((s) => s.address), [CAT, BOB]);
  assert.equal(room.creator, CAT);

  room.applyChain(chain(4, CLOSED, { stake: '0', players: [], bets: [] }));
  assert.equal(room.phase, 'closed');
});

test('provably fair dice are deterministic and reproducible from revealed seed', () => {
  const room = new Room({ name: 'Fair', isPublic: true, roomId: 12, creator: ANN });
  room.applyChain(chain(1, BETS_PENDING, { stake: '0', bets: ['0', '0'] }));
  room.sit(ANN, 'a');
  room.sit(BOB, 'b');
  room.applyChain(chain(2, IN_PROGRESS, { round: 1, roundStartedAt: 1700000123 }));

  const commit = room.view().fairness.commit;
  room.roll(ANN, []);
  const annFirstDice = [...room.seat(ANN).hand.dice];
  room.roll(ANN, [0, 1, 2, 3, 4]);
  finish(room, BOB);

  const { seed, salt, rolls } = room.view().fairness;
  assert.equal(commitSeed(seed), commit);
  assert.equal(rolls.length, 2);
  assert.deepEqual(rolls[0].dice, annFirstDice);
  const replayed = [0, 1, 2, 3, 4].map((i) => rollFairDie(seed, `${salt}:${ANN}:1:${i}`));
  assert.deepEqual(annFirstDice, replayed);
});

test('EIP-712 settlement signature recovers the referee address', async () => {
  const wallet = ethers.Wallet.createRandom();
  const contractAddress = '0x1111111111111111111111111111111111111111';
  const settlement = await signSettlement({
    wallet,
    chainId: 11155111,
    contractAddress,
    gameId: 7,
    round: 2,
    scores: [3, 14],
    deadline: 1800000000,
  });
  const recovered = ethers.utils.verifyTypedData(
    { name: 'ThreesDiceGame', version: '1', chainId: 11155111, verifyingContract: contractAddress },
    {
      Settlement: [
        { name: 'gameId', type: 'uint256' },
        { name: 'round', type: 'uint256' },
        { name: 'scoresHash', type: 'bytes32' },
        { name: 'deadline', type: 'uint256' },
      ],
    },
    { gameId: 7, round: 2, scoresHash: hashScores([3, 14]), deadline: 1800000000 },
    settlement.signature
  );
  assert.equal(recovered, wallet.address);
});

test('the password is hashed, verified in constant time, and never leaks', () => {
  const room = new Room({ name: 'Den', isPublic: false, password: 'hunter2', roomId: 7, creator: ANN });
  room.applyChain(chain(1, BETS_PENDING, { stake: '0', bets: ['0', '0'] }));
  assert.ok(!JSON.stringify([room.view(), room.listing(), room.passwordHash]).includes('hunter2'));
  assert.equal(room.checkPassword('hunter2'), true);
  assert.equal(room.checkPassword('hunter3'), false);
  const hashed = hashPassword('secret');
  assert.equal(verifyPassword('secret', hashed), true);
  assert.equal(verifyPassword('wrong', hashed), false);
});

test('sign in accepts only unexpired challenges from the signing wallet, and tokens cannot be forged', async () => {
  const wallet = ethers.Wallet.createRandom();
  const now = 1_700_000_000_000;
  const challenge = newChallenge(now);
  const signature = await wallet.signMessage(challenge.message);
  assert.equal(signerOf(challenge, signature, now + 1000), wallet.address);
  assert.equal(signerOf(challenge, signature, challenge.expiresAt + 1), null);
  assert.notEqual(signerOf(newChallenge(now), signature, now), wallet.address);
  assert.equal(signerOf(challenge, 'nonsense', now), null);

  const token = createToken(wallet.address);
  assert.equal(readToken(token), wallet.address);
  assert.equal(readToken(token.replace(wallet.address, BOB)), null);
  assert.equal(readToken(token, Date.now() + 8 * 24 * 3600 * 1000), null);
  for (const bad of [undefined, null, '', 'a.b', {}]) assert.equal(readToken(bad), null);
});

test('rate limiter enforces sliding window and prunes expired keys', () => {
  const limiter = new RateLimiter({ windowMs: 1000, max: 2 });
  assert.equal(limiter.allow('ip1', 100), true);
  assert.equal(limiter.allow('ip1', 200), true);
  assert.equal(limiter.allow('ip1', 300), false);
  assert.equal(limiter.allow('ip1', 1200), true);
  limiter.prune(5000);
  assert.equal(limiter.hits.size, 0);
});

test('chat mentions a lost player once, and not for a quick refresh', () => {
  const room = table();
  const events = () => room.chatFor(ANN).filter((m) => m.about === BOB).map((m) => m.text);
  room.stand(BOB, 'b');
  room.announceMissing(60000);
  room.sit(BOB, 'b2');
  assert.deepEqual(events(), ['joined']);
  room.stand(BOB, 'b2');
  room.announceMissing(0);
  room.announceMissing(0);
  room.sit(BOB, 'b3');
  assert.deepEqual(events(), ['joined', 'lost connection', 'came back']);
});
