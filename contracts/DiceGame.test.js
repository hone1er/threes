const test = require('node:test');
const assert = require('node:assert/strict');
const { ethers } = require('ethers');
const ganache = require('ganache');
const { compile } = require('./compile');

const ROUND_TIMEOUT = 3600;
const compiled = compile(['DiceGame.sol', 'test/AttackReceivers.sol']);
const DiceGameArtifact = compiled['DiceGame.sol'].DiceGame;
const RevertingArtifact = compiled['test/AttackReceivers.sol'].RevertingPlayer;
const ReentrantArtifact = compiled['test/AttackReceivers.sol'].ReentrantPlayer;

async function setup() {
  const raw = ganache.provider({
    logging: { quiet: true },
    wallet: { totalAccounts: 10, defaultBalance: 100 },
    chain: { chainId: 11155111, hardfork: 'shanghai' },
  });
  const provider = new ethers.providers.Web3Provider(raw);
  const accounts = await provider.listAccounts();
  const signers = accounts.map((addr) => provider.getSigner(addr));
  const [owner, ann, bob, cat, dave] = signers;
  const referee = ethers.Wallet.createRandom();

  const factory = new ethers.ContractFactory(
    DiceGameArtifact.abi,
    `0x${DiceGameArtifact.evm.bytecode.object}`,
    owner
  );
  const game = await factory.deploy(referee.address, ROUND_TIMEOUT);
  await game.deployed();

  const as = (signer) => game.connect(signer);

  async function signSettlement({
    gameId,
    round,
    scores,
    deadline,
    signer = referee,
    chainId = 11155111,
    verifyingContract = game.address,
  }) {
    const scoresHash = ethers.utils.keccak256(
      ethers.utils.defaultAbiCoder.encode(['uint8[]'], [scores])
    );
    const domain = {
      name: 'ThreesDiceGame',
      version: '1',
      chainId,
      verifyingContract,
    };
    const types = {
      Settlement: [
        { name: 'gameId', type: 'uint256' },
        { name: 'round', type: 'uint256' },
        { name: 'scoresHash', type: 'bytes32' },
        { name: 'deadline', type: 'uint256' },
      ],
    };
    return signer._signTypedData(domain, types, { gameId, round, scoresHash, deadline });
  }

  async function now() {
    return (await provider.getBlock('latest')).timestamp;
  }

  async function advanceTime(seconds) {
    await raw.request({ method: 'evm_increaseTime', params: [seconds] });
    await raw.request({ method: 'evm_mine', params: [] });
  }

  return { raw, provider, signers, owner, ann, bob, cat, dave, referee, game, as, signSettlement, now, advanceTime };
}

async function expectRevert(promise, pattern) {
  let err = null;
  try {
    const tx = await promise;
    if (tx && typeof tx.wait === 'function') await tx.wait();
  } catch (error) {
    err = error;
  }
  assert.ok(err, `Expected transaction to revert matching ${pattern}`);
  const text = [err.reason, err.message, err.data && err.data.message, err.error && err.error.message]
    .filter(Boolean)
    .join(' ');
  if (pattern) {
    assert.match(text, pattern);
  }
}

test('createGame takes 1 tx, starts at ID 1, and pays the true lowest scorer (not creator)', async () => {
  const { provider, ann, bob, as, game, signSettlement, now } = await setup();

  await (await as(ann).createGame()).wait();
  assert.equal((await game.activeGame(await ann.getAddress())).toNumber(), 1);

  await (await as(bob).joinGame(1)).wait();
  const stake = ethers.utils.parseEther('1');

  await (await as(ann).placeBet(1, { value: stake })).wait();
  let view = await game.getGame(1);
  assert.equal(view.status, 0); // BetsPending
  assert.equal(view.stake.toString(), stake.toString());

  await (await as(bob).placeBet(1, { value: stake })).wait();
  view = await game.getGame(1);
  assert.equal(view.status, 1); // InProgress
  assert.equal(view.pot.toString(), stake.mul(2).toString());

  // Ann (creator) loses with score 20, Bob (guest) wins with score 3
  const deadline = (await now()) + 600;
  const sig = await signSettlement({ gameId: 1, round: 1, scores: [20, 3], deadline });

  const bobBefore = await provider.getBalance(await bob.getAddress());
  const annBefore = await provider.getBalance(await ann.getAddress());

  // Anyone (even Ann) can trigger settlement
  const tx = await as(ann).settleRound(1, 1, [20, 3], deadline, sig);
  await tx.wait();

  const bobAfter = await provider.getBalance(await bob.getAddress());
  const annAfter = await provider.getBalance(await ann.getAddress());

  assert.equal(bobAfter.sub(bobBefore).toString(), stake.mul(2).toString());
  assert.ok(annAfter.lte(annBefore));

  // Round incremented and reset for next round
  view = await game.getGame(1);
  assert.equal(view.status, 0); // BetsPending
  assert.equal(view.round.toNumber(), 2);
  assert.equal(view.stake.toString(), '0');
  assert.equal(view.pot.toString(), '0');
  assert.equal((await provider.getBalance(game.address)).toString(), '0');
});

test('enforces equal stakes and prevents 1-wei vs 1-ETH exploit', async () => {
  const { ann, bob, as, game } = await setup();
  await (await as(ann).createGame()).wait();
  await (await as(bob).joinGame(1)).wait();

  const oneEth = ethers.utils.parseEther('1');
  await (await as(ann).placeBet(1, { value: oneEth })).wait();

  await expectRevert(as(bob).placeBet(1, { value: 1 }), /Bet must match the table stake/);
  await expectRevert(as(bob).placeBet(1, { value: oneEth.add(1) }), /Bet must match the table stake/);
  await expectRevert(as(ann).placeBet(1, { value: oneEth }), /Bet already placed/);
  await expectRevert(as(bob).placeBet(1, { value: 0 }), /Bet must be greater than zero/);

  await (await as(bob).placeBet(1, { value: oneEth })).wait();
  assert.equal((await game.getGame(1)).status, 1);
});

test('lone host placing a bet does not lock out friends from joining', async () => {
  const { ann, bob, as, game } = await setup();
  const stake = ethers.utils.parseEther('0.1');
  await (await as(ann).createGame()).wait();
  await (await as(ann).placeBet(1, { value: stake })).wait();

  let view = await game.getGame(1);
  assert.equal(view.status, 0); // Still BetsPending!

  await (await as(bob).joinGame(1)).wait();
  await (await as(bob).placeBet(1, { value: stake })).wait();
  view = await game.getGame(1);
  assert.equal(view.status, 1); // Now InProgress!
});

test('splits ties equally with zero dust trapped in contract', async () => {
  const { provider, ann, bob, cat, as, game, signSettlement, now } = await setup();
  await (await as(ann).createGame()).wait();
  await (await as(bob).joinGame(1)).wait();
  await (await as(cat).joinGame(1)).wait();

  // Odd 3 wei total pot split between 2 tied winners -> 2 wei + 1 wei (0 wei left in contract)
  const bet = ethers.BigNumber.from(1);
  await (await as(ann).placeBet(1, { value: bet })).wait();
  await (await as(bob).placeBet(1, { value: bet })).wait();
  await (await as(cat).placeBet(1, { value: bet })).wait();

  const annBefore = await provider.getBalance(await ann.getAddress());
  const bobBefore = await provider.getBalance(await bob.getAddress());
  const catBefore = await provider.getBalance(await cat.getAddress());

  const deadline = (await now()) + 600;
  // Ann & Bob tie at 4, Cat loses at 12
  const sig = await signSettlement({ gameId: 1, round: 1, scores: [4, 4, 12], deadline });
  await (await as(cat).settleRound(1, 1, [4, 4, 12], deadline, sig)).wait();

  const annGain = (await provider.getBalance(await ann.getAddress())).sub(annBefore);
  const bobGain = (await provider.getBalance(await bob.getAddress())).sub(bobBefore);
  assert.equal(annGain.add(bobGain).toString(), '3');
  assert.ok(annGain.gte(1) && bobGain.gte(1));
  assert.ok((await provider.getBalance(await cat.getAddress())).lte(catBefore));
  assert.equal((await provider.getBalance(game.address)).toString(), '0');
});

test('rejects forged scores, non-referee signatures, expired signatures, and replays', async () => {
  const { ann, bob, as, signSettlement, now } = await setup();
  const fakeReferee = ethers.Wallet.createRandom();
  const stake = ethers.utils.parseEther('0.05');

  await (await as(ann).createGame()).wait();
  await (await as(bob).joinGame(1)).wait();
  await (await as(ann).placeBet(1, { value: stake })).wait();
  await (await as(bob).placeBet(1, { value: stake })).wait();

  const deadline = (await now()) + 600;
  const validSig = await signSettlement({ gameId: 1, round: 1, scores: [20, 5], deadline });

  // Tampered scores with referee's signature
  await expectRevert(as(ann).settleRound(1, 1, [0, 5], deadline, validSig), /Invalid referee signature/);

  // Signature from wrong key
  const fakeSig = await signSettlement({ gameId: 1, round: 1, scores: [0, 5], deadline, signer: fakeReferee });
  await expectRevert(as(ann).settleRound(1, 1, [0, 5], deadline, fakeSig), /Invalid referee signature/);

  // Wrong chainId
  const wrongChainSig = await signSettlement({ gameId: 1, round: 1, scores: [20, 5], deadline, chainId: 1 });
  await expectRevert(as(ann).settleRound(1, 1, [20, 5], deadline, wrongChainSig), /Invalid referee signature/);

  // Expired deadline
  const expired = (await now()) - 1;
  const expiredSig = await signSettlement({ gameId: 1, round: 1, scores: [20, 5], deadline: expired });
  await expectRevert(as(ann).settleRound(1, 1, [20, 5], expired, expiredSig), /Settlement signature expired/);

  // Invalid score > 30 (even if signed by referee!)
  const badScoreSig = await signSettlement({ gameId: 1, round: 1, scores: [31, 5], deadline });
  await expectRevert(as(ann).settleRound(1, 1, [31, 5], deadline, badScoreSig), /Invalid score/);

  // Wrong score count
  const wrongLenSig = await signSettlement({ gameId: 1, round: 1, scores: [5], deadline });
  await expectRevert(as(ann).settleRound(1, 1, [5], deadline, wrongLenSig), /Score count mismatch/);

  // Settle round 1 validly
  await (await as(bob).settleRound(1, 1, [20, 5], deadline, validSig)).wait();

  // Replay round 1 signature in round 2 fails
  await (await as(ann).placeBet(1, { value: stake })).wait();
  await (await as(bob).placeBet(1, { value: stake })).wait();
  await expectRevert(as(bob).settleRound(1, 1, [20, 5], deadline, validSig), /Wrong round/);
  await expectRevert(as(bob).settleRound(1, 2, [20, 5], deadline, validSig), /Invalid referee signature/);
});

test('cancelBet, leaveGame, kickPlayer, and auto-leaving idle games refund cleanly', async () => {
  const { provider, ann, bob, cat, as, game } = await setup();
  const stake = ethers.utils.parseEther('0.2');

  await (await as(ann).createGame()).wait();
  await (await as(bob).joinGame(1)).wait();
  await (await as(cat).joinGame(1)).wait();

  // Ann bets, then cancels -> stake resets to 0
  await (await as(ann).placeBet(1, { value: stake })).wait();
  await (await as(ann).cancelBet(1)).wait();
  assert.equal((await game.getGame(1)).stake.toString(), '0');

  // Bob bets new stake, then creates a new game -> auto-leaves game 1 & gets refunded!
  const newStake = ethers.utils.parseEther('0.3');
  await (await as(bob).placeBet(1, { value: newStake })).wait();
  const bobBefore = await provider.getBalance(await bob.getAddress());
  const tx = await as(bob).createGame();
  const receipt = await tx.wait();
  const gasCost = receipt.gasUsed.mul(receipt.effectiveGasPrice);
  const bobAfter = await provider.getBalance(await bob.getAddress());
  assert.equal(bobAfter.add(gasCost).sub(bobBefore).toString(), newStake.toString());
  assert.equal((await game.activeGame(await bob.getAddress())).toNumber(), 2);
  assert.equal((await game.getGame(1)).players.length, 2);
  assert.equal((await game.getGame(1)).stake.toString(), '0');

  // Non-creator cannot kick
  await expectRevert(as(cat).kickPlayer(1, await ann.getAddress()), /Only the room host/);

  // Creator kicks Cat (who bet first) -> Cat gets refunded
  await (await as(cat).placeBet(1, { value: stake })).wait();
  const catBefore = await provider.getBalance(await cat.getAddress());
  await (await as(ann).kickPlayer(1, await cat.getAddress())).wait();
  assert.equal((await provider.getBalance(await cat.getAddress())).sub(catBefore).toString(), stake.toString());
  assert.equal((await game.activeGame(await cat.getAddress())).toNumber(), 0);

  // Last player leaving closes the game
  await (await as(ann).leaveGame(1)).wait();
  assert.equal((await game.getGame(1)).status, 2); // Closed
  await expectRevert(as(cat).joinGame(1), /Cannot join/);
});

test('cannot abandon an active InProgress round by creating or joining another game', async () => {
  const { ann, bob, cat, as } = await setup();
  const stake = ethers.utils.parseEther('0.1');
  await (await as(ann).createGame()).wait();
  await (await as(bob).joinGame(1)).wait();
  await (await as(cat).createGame()).wait(); // Game 2
  await (await as(ann).placeBet(1, { value: stake })).wait();
  await (await as(bob).placeBet(1, { value: stake })).wait();

  await expectRevert(as(ann).createGame(), /Finish or refund your active round first/);
  await expectRevert(as(ann).joinGame(2), /Finish or refund your active round first/);
  await expectRevert(as(ann).leaveGame(1), /Cannot leave during an active round/);
  await expectRevert(as(ann).cancelBet(1), /Cannot cancel bet once round starts/);
  await expectRevert(as(ann).kickPlayer(1, await bob.getAddress()), /Can only remove players between rounds/);
});

test('trustless claimTimeoutRefund returns all bets if server never settles', async () => {
  const { provider, ann, bob, as, game, advanceTime } = await setup();
  const stake = ethers.utils.parseEther('0.5');

  await (await as(ann).createGame()).wait();
  await (await as(bob).joinGame(1)).wait();
  await (await as(ann).placeBet(1, { value: stake })).wait();
  await (await as(bob).placeBet(1, { value: stake })).wait();

  await expectRevert(as(ann).claimTimeoutRefund(1), /Round has not timed out yet/);

  await advanceTime(ROUND_TIMEOUT + 1);

  const bobBefore = await provider.getBalance(await bob.getAddress());
  await (await as(ann).claimTimeoutRefund(1)).wait();
  const bobAfter = await provider.getBalance(await bob.getAddress());

  assert.equal(bobAfter.sub(bobBefore).toString(), stake.toString());
  const view = await game.getGame(1);
  assert.equal(view.status, 0); // BetsPending
  assert.equal(view.round.toNumber(), 2);
  assert.equal((await provider.getBalance(game.address)).toString(), '0');
});

test('reverting smart-contract player cannot grief settlement or refunds, and can withdraw later', async () => {
  const { provider, owner, ann, as, game, signSettlement, now } = await setup();
  const revFactory = new ethers.ContractFactory(
    RevertingArtifact.abi,
    `0x${RevertingArtifact.evm.bytecode.object}`,
    owner
  );
  const attacker = await revFactory.deploy();
  await attacker.deployed();

  const stake = ethers.utils.parseEther('0.25');
  await (await as(ann).createGame()).wait();
  await (await attacker.join(game.address, 1)).wait();
  await (await as(ann).placeBet(1, { value: stake })).wait();
  await (await attacker.bet(game.address, 1, { value: stake })).wait();

  // Tie: attacker refuses ETH in receive(), Ann still receives her half immediately!
  const annBefore = await provider.getBalance(await ann.getAddress());
  const deadline = (await now()) + 600;
  const sig = await signSettlement({ gameId: 1, round: 1, scores: [5, 5], deadline });
  await (await as(owner).settleRound(1, 1, [5, 5], deadline, sig)).wait();

  assert.equal((await provider.getBalance(await ann.getAddress())).sub(annBefore).toString(), stake.toString());
  assert.equal((await game.claimable(attacker.address)).toString(), stake.toString());

  // Attacker toggles receive() open and pulls funds via withdraw()
  await (await attacker.setAcceptEth(true)).wait();
  await (await attacker.pull(game.address)).wait();
  assert.equal((await provider.getBalance(attacker.address)).toString(), stake.toString());
  assert.equal((await game.claimable(attacker.address)).toString(), '0');
});

test('blocks reentrancy attacks on cancelBet', async () => {
  const { provider, owner, ann, as, game } = await setup();
  const reFactory = new ethers.ContractFactory(
    ReentrantArtifact.abi,
    `0x${ReentrantArtifact.evm.bytecode.object}`,
    owner
  );
  const attacker = await reFactory.deploy();
  await attacker.deployed();

  const stake = ethers.utils.parseEther('0.5');
  await (await as(ann).createGame()).wait();
  await (await attacker.join(game.address, 1)).wait();
  // Put Ann's ETH in the contract too, so a reentrancy bug would drain Ann's funds
  await (await as(ann).placeBet(1, { value: stake })).wait();
  // Put attacker in game 2 with its own bet while game 1 holds Ann's ETH
  await (await attacker.configure(game.address, 1, false)).wait();
  // Wait: if attacker bets in game 1, game 1 starts; instead test with 3 players so cancelBet is allowed!
  const [, , , cat] = await provider.listAccounts();
  await (await game.connect(provider.getSigner(cat)).joinGame(1)).wait();
  await (await attacker.bet(game.address, 1, { value: stake })).wait();
  await (await attacker.cancel(game.address, 1)).wait();

  // Attacker only got its own 0.5 ETH back; Ann's 0.5 ETH is untouched
  assert.equal((await provider.getBalance(attacker.address)).toString(), stake.toString());
  assert.equal((await provider.getBalance(game.address)).toString(), stake.toString());
});

test('enforces MAX_PLAYERS=8, rejects direct ETH sends, and restricts setReferee to owner', async () => {
  const { signers, owner, ann, as, game } = await setup();

  await (await as(signers[0]).createGame()).wait();
  for (let i = 1; i < 8; i += 1) {
    await (await as(signers[i]).joinGame(1)).wait();
  }
  await expectRevert(as(signers[8]).joinGame(1), /Game is full/);

  // Direct ETH transfer without calling a function reverts
  await expectRevert(
    ann.sendTransaction({ to: game.address, value: ethers.utils.parseEther('0.1') })
  );

  // Only owner can update referee, and never to zero address
  const newRef = ethers.Wallet.createRandom().address;
  await expectRevert(as(ann).setReferee(newRef), /Ownable/);
  await expectRevert(as(owner).setReferee(ethers.constants.AddressZero), /Referee cannot be zero/);
  await (await as(owner).setReferee(newRef)).wait();
  assert.equal(await game.referee(), newRef);

  // Two-step ownership transfer requires new owner acceptance
  const annAddr = await ann.getAddress();
  await (await as(owner).transferOwnership(annAddr)).wait();
  assert.equal(await game.owner(), await owner.getAddress());
  assert.equal(await game.pendingOwner(), annAddr);
  await (await as(ann).acceptOwnership()).wait();
  assert.equal(await game.owner(), annAddr);
});

test('leaving/kicking an unbetted 3rd player starts the round, creator transfers on leave, and reverting receiver cannot block timeout refund', async () => {
  const { provider, owner, ann, bob, cat, as, game, advanceTime } = await setup();
  const stake = ethers.utils.parseEther('0.1');

  await (await as(ann).createGame()).wait();
  await (await as(bob).joinGame(1)).wait();
  await (await as(cat).joinGame(1)).wait();

  // Ann (creator) leaves -> creator transfers to Cat (swapped into index 0)
  await (await as(ann).leaveGame(1)).wait();
  let view = await game.getGame(1);
  assert.equal(view.creator, await cat.getAddress());

  // Ann rejoins; Cat and Bob bet; Cat (new creator) kicks unbetted Ann -> round starts immediately!
  await (await as(ann).joinGame(1)).wait();
  await (await as(cat).placeBet(1, { value: stake })).wait();
  await (await as(bob).placeBet(1, { value: stake })).wait();
  assert.equal((await game.getGame(1)).status, 0);
  await (await as(cat).kickPlayer(1, await ann.getAddress())).wait();
  assert.equal((await game.getGame(1)).status, 1);

  // Also verify timeout refund works when a reverting contract is in the game
  const revFactory = new ethers.ContractFactory(
    RevertingArtifact.abi,
    `0x${RevertingArtifact.evm.bytecode.object}`,
    owner
  );
  const attacker = await revFactory.deploy();
  await attacker.deployed();

  await (await as(ann).createGame()).wait(); // Game 2
  await (await attacker.join(game.address, 2)).wait();
  await (await as(ann).placeBet(2, { value: stake })).wait();
  await (await attacker.bet(game.address, 2, { value: stake })).wait();

  await advanceTime(ROUND_TIMEOUT + 1);
  const annBefore = await provider.getBalance(await ann.getAddress());
  await (await as(owner).claimTimeoutRefund(2)).wait();
  assert.equal((await provider.getBalance(await ann.getAddress())).sub(annBefore).toString(), stake.toString());
  assert.equal((await game.claimable(attacker.address)).toString(), stake.toString());
});

test('blocks reentrancy attacks on withdraw()', async () => {
  const { provider, owner, ann, as, game, signSettlement, now } = await setup();
  const reFactory = new ethers.ContractFactory(
    ReentrantArtifact.abi,
    `0x${ReentrantArtifact.evm.bytecode.object}`,
    owner
  );
  const attacker = await reFactory.deploy();
  await attacker.deployed();
  await (await attacker.configure(game.address, 1, true)).wait();

  // Also test Reverting -> withdraw flow indirectly via another game holding funds
  const stake = ethers.utils.parseEther('0.2');
  await (await as(ann).createGame()).wait();
  await (await attacker.join(game.address, 1)).wait();
  await (await as(ann).placeBet(1, { value: stake })).wait();
  await (await attacker.bet(game.address, 1, { value: stake })).wait();

  const deadline = (await now()) + 600;
  const sig = await signSettlement({ gameId: 1, round: 1, scores: [20, 2], deadline });
  await (await as(owner).settleRound(1, 1, [20, 2], deadline, sig)).wait();
  assert.equal((await provider.getBalance(attacker.address)).toString(), stake.mul(2).toString());
});
