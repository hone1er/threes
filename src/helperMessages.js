/** An error with a code from the server or from the checks in contract.js */
export class GameError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const messages = {
  // rooms
  badRoomName: 'Give the room a name of up to 24 characters.',
  passwordRequired: 'A private room needs a password.',
  roomTaken: 'That room name is taken. Pick another one.',
  roomDoesNotExist: 'That room is no longer open. Pick another one or create your own.',
  wrongPassword: 'That password is not right. Check it with whoever invited you.',
  roundInProgress: 'A round is being played in that room. You can join once the pot is paid out.',
  roomFull: 'That room is full (up to 8 players). Pick another one or create your own.',
  gameInUse: 'Other players are still in your last game. Return to that room instead.',
  activeRoundInProgress:
    'You still have a round in progress in another game. Finish or refund that round before joining a new room.',
  notInRoom: 'You are not in this room any more. Go back to the lobby to join again.',
  // play
  notYourTurn: 'It is not your turn yet.',
  notPlaying: 'You can roll once every player has placed a bet.',
  mustKeep: 'Keep at least one die before you roll again.',
  badDice: 'Those dice are out of date. Pick again.',
  notReadyToSettle: 'The round is not ready to pay out yet.',
  refereeUnavailable:
    'The server is not configured to sign payouts right now. Once the round timeout passes, any player can claim a full refund.',
  emptyMessage: 'Write a message first.',
  badBet: 'Enter a bet above 0, for example 0.001.',
  rateLimited: 'Too many requests in a short time. Wait a few seconds and try again.',
  // wallet and network
  contractNotDeployed:
    'The smart contract is not deployed yet. Run `npm run deploy` and update src/components/DiceGame.json.',
  noWallet: 'No Ethereum wallet found. Install MetaMask, or open this page in your wallet app.',
  wrongWallet: 'Switch your wallet back to the account you joined with.',
  badSignature: 'That signature did not match. Try signing in again.',
  signedOut: 'You were signed out. Try again to sign back in.',
  notOnChain: 'Sepolia has not shown your game yet. Wait a few seconds and try again.',
  chainDown:
    'Your transaction went through, but the game cannot reach Sepolia right now. It will update on its own.',
  offline: 'You are offline. The game will reconnect on its own.',
};

/** The reason a contract call was refused, wherever the wallet put it. */
function revertReason(error) {
  const places = [error, error.error, error.data, error.error && error.error.data];
  const text = places
    .filter(Boolean)
    .map((place) => place.reason || place.message || '')
    .find((candidate) => /revert(ed)?[: ]/.test(candidate));
  const match = text && text.match(/revert(?:ed)?(?: with reason string)?:? ['"]?([^'"(]+)/);
  return match && match[1].trim();
}

/** Plain text for anything that can go wrong. */
export function describeError(error) {
  if (error instanceof GameError && messages[error.code]) return messages[error.code];
  const text = `${error.message} ${(error.data && error.data.message) || ''}`;
  if (error.code === 4001 || error.code === 'ACTION_REJECTED') {
    return 'You cancelled that in your wallet. Nothing was sent.';
  }
  if (error.code === -32002) {
    return 'Your wallet already has a request open. Open the wallet to finish it.';
  }
  if (error.code === 'INSUFFICIENT_FUNDS' || /insufficient funds/i.test(text)) {
    return 'Your wallet does not have enough Sepolia ETH for this and the network fee.';
  }
  if (error.code === 'CALL_EXCEPTION' && error.receipt) {
    return 'That transaction failed on Sepolia, so only the network fee was spent. Try again.';
  }
  const reason = revertReason(error);
  if (reason) return `The contract refused this: ${reason}.`;
  return 'Something went wrong. Try again in a moment.';
}
