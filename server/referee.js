const { createHash, createHmac, randomBytes } = require('crypto');
const { ethers } = require('ethers');

const SETTLEMENT_TYPES = {
  Settlement: [
    { name: 'gameId', type: 'uint256' },
    { name: 'round', type: 'uint256' },
    { name: 'scoresHash', type: 'bytes32' },
    { name: 'deadline', type: 'uint256' },
  ],
};

function loadRefereeWallet(privateKey = process.env.REFEREE_PRIVATE_KEY) {
  if (!privateKey) return null;
  try {
    return new ethers.Wallet(privateKey.trim());
  } catch (error) {
    console.error('Invalid REFEREE_PRIVATE_KEY:', error.message);
    return null;
  }
}

function hashScores(scores) {
  return ethers.utils.keccak256(ethers.utils.defaultAbiCoder.encode(['uint8[]'], [scores]));
}

async function signSettlement({ wallet, chainId, contractAddress, gameId, round, scores, deadline }) {
  if (!wallet) return null;
  const domain = {
    name: 'ThreesDiceGame',
    version: '1',
    chainId: Number(chainId),
    verifyingContract: ethers.utils.getAddress(contractAddress),
  };
  const value = {
    gameId: ethers.BigNumber.from(gameId),
    round: ethers.BigNumber.from(round),
    scoresHash: hashScores(scores),
    deadline: ethers.BigNumber.from(deadline),
  };
  const signature = await wallet._signTypedData(domain, SETTLEMENT_TYPES, value);
  return {
    gameId: Number(gameId),
    round: Number(round),
    scores: [...scores],
    deadline: Number(deadline),
    signature,
    referee: wallet.address,
  };
}

function newServerSeed() {
  return randomBytes(32).toString('hex');
}

function commitSeed(seed) {
  return createHash('sha256').update(seed).digest('hex');
}

/**
 * Deterministic, unbiased die roller (1..6) derived from serverSeed and context.
 * Players can verify every roll once serverSeed is revealed at round end.
 */
function rollFairDie(seed, context) {
  for (let counter = 0; counter < 100; counter += 1) {
    const digest = createHmac('sha256', seed).update(`${context}:${counter}`).digest();
    for (let i = 0; i < digest.length; i += 1) {
      // 252 is the largest multiple of 6 <= 256, avoiding modulo bias
      if (digest[i] < 252) return (digest[i] % 6) + 1;
    }
  }
  return 1;
}

module.exports = {
  SETTLEMENT_TYPES,
  loadRefereeWallet,
  hashScores,
  signSettlement,
  newServerSeed,
  commitSeed,
  rollFairDie,
};
