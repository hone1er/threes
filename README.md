![web threes](/webthrees.png)

A smart-contract based web3 dice game

Built with:

- [NodeJS](https://nodejs.dev/)
- [React](https://react.dev/)
- [Socket.IO](https://socket.io/)
- [ethers](https://docs.ethers.org/v5/)
- [Solidity 0.8.24](https://docs.soliditylang.org/) + [OpenZeppelin](https://docs.openzeppelin.com/contracts/4.x/)

## Smart Contract Security Design (`contracts/DiceGame.sol`)

The original contract (`WebThrees-Smart-Contract`) had several critical vulnerabilities: it paid the room creator instead of the winner, allowed any wallet to submit arbitrary fake scores (such as `0`), allowed unequal bets (e.g., 1 wei vs. 1 ETH), could trap funds forever if a player went AFK, and was vulnerable to push-payment DoS.

The redesigned `contracts/DiceGame.sol` fixes all of these:

- **Tamper-proof EIP-712 settlement:** Players no longer submit self-reported scores. Once a round finishes, the game server signs an EIP-712 `Settlement(gameId, round, scoresHash, deadline)` payload verified on-chain via `ECDSA.recover`. Scores are bounds-checked (`<= 30`), replay-protected by `(chainId, contract, gameId, round)`, and payouts can only go to current players in the game.
- **Equal stakes & clean exits:** The first bet sets the table stake for that round; every other player must match it. Players can cancel bets (`cancelBet`), leave cleanly between rounds (`leaveGame`), or be removed by the host between rounds (`kickPlayer`) with automatic refunds. Creating or joining a new room takes **1 transaction** (down from 2) and automatically refunds any idle bet, while blocking abandonment of an active round.
- **Even tie splitting:** Tied lowest scorers split the pot evenly with exact wei conservation.
- **Reentrancy & DoS protection:** Protected with `ReentrancyGuard`, strict Checks-Effects-Interactions, and bounded-gas payouts that automatically fall back to a pull-payment `claimable` balance (`withdraw()`) if a smart-contract wallet rejects ETH.
- **Trustless timeout refunds:** If an in-progress round is not settled within `roundTimeout` (default 1 hour), any player can call `claimTimeoutRefund(gameId)` directly on-chain to refund everyone — no server or admin required.
- **Provably fair dice:** At round start the server publishes a SHA-256 commitment to a random seed, derives all dice rolls deterministically via HMAC-SHA256 with rejection sampling, and reveals the seed at round end for verification.

## Deploying the Contract

Compile and deploy `contracts/DiceGame.sol` to Sepolia (or any EVM network via `RPC_URL`):

```sh
npm install
npm run compile:contract

# Deploy to Sepolia (updates src/components/DiceGame.json with the new address & ABI)
DEPLOYER_PRIVATE_KEY=0x... REFEREE_PRIVATE_KEY=0x... npm run deploy
```

`REFEREE_PRIVATE_KEY` (or `REFEREE_ADDRESS`) sets the on-chain referee address. Run the game server with the matching `REFEREE_PRIVATE_KEY` so it can sign round settlements.

## Running the App

```sh
REFEREE_PRIVATE_KEY=0x... npm run dev    # game server on port 8000
npm start                                # React app on port 3000, in a second terminal
```

For production, run `npm run build` and then `REFEREE_PRIVATE_KEY=0x... node server.js`, which serves the app and game server on one port.

| Command | What it checks |
| --- | --- |
| `npm run test:contract` | Solidity security, EIP-712 settlement, ties, timeouts, reentrancy & DoS tests on a local EVM |
| `npm run test:server` | Game rules, turns, AFK auto-finish, provably fair dice, EIP-712 signing and auth |
| `npm test` | React UI, betting flow, payout/refund states and contract helpers |
| `npm run test:all` | Runs all three test suites |

Optional settings:

| Variable | Used for |
| --- | --- |
| `REFEREE_PRIVATE_KEY` | Private key matching the contract's `referee` address (required to sign settlements) |
| `DEPLOYER_PRIVATE_KEY` | Wallet with Sepolia ETH used by `npm run deploy` |
| `ROUND_TIMEOUT` | Seconds before trustless timeout refunds unlock (default `3600`, min `300`, max `604800`) |
| `PORT` | Server port, `8000` by default |
| `SESSION_SECRET` | Keeps players signed in across server restarts |
| `RPC_URL` | Your own Sepolia (or local) RPC endpoint |
| `CHAIN_ID`, `REACT_APP_CHAIN_ID` | Override chain ID (default `11155111` for Sepolia) |
| `CONTRACT_ADDRESS`, `REACT_APP_CONTRACT_ADDRESS` | Override the contract address without editing `DiceGame.json` |
| `REACT_APP_SERVER_URL` | Game server address if hosted separately from the app |

## Rules

- This is a turn based game for 2 to 8 players
- Lowest score at the end of the round wins (ties split the pot evenly)
- Each player starts their turn with 5 dice and rolls up to 5 times
- After each roll, the player must keep at least 1 die (or more)
- Each die adds its face value to the player's score, except **3**, which counts as **0**
