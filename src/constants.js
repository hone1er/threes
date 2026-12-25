import DiceGame from './components/DiceGame.json';

// To use a new deployment, run `npm run deploy` or update DiceGame.json.
export const abi = DiceGame.abi;
export const contractAddress = (process.env.REACT_APP_CONTRACT_ADDRESS || DiceGame.address || '').trim();
export const isContractConfigured = Boolean(contractAddress);

export const CHAIN_ID = Number(process.env.REACT_APP_CHAIN_ID || 11155111);
export const ETHERSCAN = 'https://sepolia.etherscan.io';
export const FAUCET = 'https://sepolia-faucet.pk910.de/';
