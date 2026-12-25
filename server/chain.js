const { ethers } = require('ethers');
const { abi, address } = require('../src/components/DiceGame.json');

const CHAIN_ID = Number(process.env.CHAIN_ID || 11155111);
const CONTRACT_ADDRESS = (process.env.CONTRACT_ADDRESS || address || '').trim();
const RPC_URLS = process.env.RPC_URL
  ? [process.env.RPC_URL]
  : [
      'https://ethereum-sepolia-rpc.publicnode.com',
      'https://sepolia.drpc.org',
      'https://1rpc.io/sepolia',
    ];

const nodes = CONTRACT_ADDRESS
  ? RPC_URLS.map((url) => {
      const provider = new ethers.providers.StaticJsonRpcProvider({ url, timeout: 8000 }, CHAIN_ID);
      return {
        provider,
        contract: new ethers.Contract(CONTRACT_ADDRESS, abi, provider),
      };
    })
  : [];

function requireNodes() {
  if (nodes.length === 0) {
    throw new Error('Contract address is not configured. Deploy DiceGame or set CONTRACT_ADDRESS.');
  }
}

/** Read one game from the contract, trying each RPC node in turn. */
async function readGame(gameId) {
  requireNodes();
  let lastError;
  for (const { provider, contract } of nodes) {
    try {
      const block = await provider.getBlockNumber();
      const game = await contract.getGame(gameId, { blockTag: block });
      return {
        block,
        id: game.id.toNumber(),
        creator: game.creator,
        status: Number(game.status),
        round: game.round.toNumber(),
        stake: game.stake.toString(),
        pot: game.pot.toString(),
        roundStartedAt: game.roundStartedAt.toNumber(),
        players: [...game.players],
        bets: game.bets.map(String),
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

/** Read immutable/admin contract config (referee, roundTimeout) once from chain. */
async function readConfig() {
  requireNodes();
  let lastError;
  for (const { contract } of nodes) {
    try {
      const [referee, roundTimeout] = await Promise.all([
        contract.referee(),
        contract.roundTimeout(),
      ]);
      return {
        chainId: CHAIN_ID,
        contractAddress: CONTRACT_ADDRESS,
        referee,
        roundTimeout: roundTimeout.toNumber(),
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

module.exports = { CHAIN_ID, CONTRACT_ADDRESS, readGame, readConfig };
