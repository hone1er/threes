import { GameError } from './helperMessages';

export const BETS_PENDING = 0;
export const IN_PROGRESS = 1;
export const CLOSED = 2;
export const MAX_PLAYERS = 8;

/**
 * Call the contract with spare gas. The wallet estimates against the current
 * state, but placeBet can transition the round when another bet lands first.
 */
export async function call(contract, method, args = [], overrides = {}) {
  const estimate = await contract.estimateGas[method](...args, overrides);
  const gasLimit = estimate.mul(12).div(10).add(60000);
  return contract[method](...args, { ...overrides, gasLimit });
}

/** The one game the contract currently has this wallet seated in, or null. */
export async function currentGame(contract, me) {
  const id = (await contract.activeGame(me)).toNumber();
  if (id === 0) return null;
  const game = await contract.getGame(id);
  const index = game.players.indexOf(me);
  if (index === -1 || Number(game.status) === CLOSED) return null;
  return {
    id,
    creator: game.creator,
    status: Number(game.status),
    round: game.round.toNumber(),
    stake: game.stake,
    pot: game.pot,
    roundStartedAt: game.roundStartedAt.toNumber(),
    players: game.players,
    bets: game.bets,
    index,
  };
}

/** A game where this wallet has an active round or ETH in the pot, or null. */
export async function findUnfinishedGame(contract, me) {
  const game = await currentGame(contract, me);
  if (!game) return null;
  const hasBet = !game.bets[game.index].isZero();
  if (game.status !== IN_PROGRESS && !hasBet) return null;
  return {
    id: game.id,
    players: game.players.length,
    pot: game.pot.toString(),
    inProgress: game.status === IN_PROGRESS,
  };
}

/** Pull-payment ETH balance credited to this wallet, if any. */
export async function getClaimable(contract, me) {
  const amount = await contract.claimable(me);
  return amount.toString();
}

/**
 * Get an empty game to host and return its id. Takes at most one transaction,
 * and zero when the wallet is already hosting an empty game.
 */
export async function hostGame(contract, me, send) {
  const game = await currentGame(contract, me);
  if (game) {
    if (game.status === IN_PROGRESS) throw new GameError('activeRoundInProgress');
    const isUnused =
      game.players.length === 1 &&
      game.index === 0 &&
      game.status === BETS_PENDING &&
      game.bets[0].isZero();
    if (isUnused) return game.id;
  }
  await send(() => call(contract, 'createGame'));
  return (await contract.activeGame(me)).toNumber();
}

/** Join a game on-chain by gameId, unless this wallet is already seated in it. */
export async function enterGame(contract, me, roomId, send) {
  const mine = await currentGame(contract, me);
  if (mine && mine.id === roomId) return;
  if (mine && mine.status === IN_PROGRESS) throw new GameError('activeRoundInProgress');

  const game = await contract.getGame(roomId);
  if (Number(game.status) !== BETS_PENDING) throw new GameError('roundInProgress');
  if (game.players.length >= MAX_PLAYERS) throw new GameError('roomFull');

  await send(() => call(contract, 'joinGame', [roomId]));
}
