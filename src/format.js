import { ethers } from 'ethers';

export const shortAddress = (address) => `${address.slice(0, 6)}…${address.slice(-4)}`;

/** "0.02 ETH", or wei when the amount is too small to read in ETH. */
export function formatEth(wei) {
  const eth = Number(ethers.utils.formatEther(wei));
  if (eth > 0 && eth < 0.000001) return `${wei} wei`;
  return `${Number(eth.toFixed(6))} ETH`;
}

/** A bet typed in ETH as wei, or null if it is not a usable amount. */
export function parseBet(text) {
  try {
    const wei = ethers.utils.parseEther(text.trim().replace(',', '.'));
    return wei.gt(0) ? wei : null;
  } catch (error) {
    return null;
  }
}

/** The biggest bet on the table, in wei. */
export const highestBet = (players) =>
  players
    .map((player) => ethers.BigNumber.from(player.bet))
    .reduce((a, b) => (a.gt(b) ? a : b));

/** "Ann", "Ann and Bob", "Ann, Bob and Cat" */
export function listNames(names) {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Threes are free. */
export const pointsFor = (value) => (value === 3 ? 0 : value);

export const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
