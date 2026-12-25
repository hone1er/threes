// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "@openzeppelin/contracts/access/Ownable2Step.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title Threes Dice Game
/// @notice Multiplayer betting contract for Threes (5 dice, 3s count as 0, lowest score wins).
/// @dev Enforces equal stakes, server-referee EIP-712 settlement, tie splitting, pull-fallback
///      payouts, and trustless timeout refunds if a round is never settled.
contract DiceGame is Ownable2Step, ReentrancyGuard, EIP712 {
    uint8 public constant MIN_PLAYERS = 2;
    uint8 public constant MAX_PLAYERS = 8;
    uint8 public constant MAX_SCORE = 30;
    uint256 public constant MIN_ROUND_TIMEOUT = 5 minutes;
    uint256 public constant MAX_ROUND_TIMEOUT = 7 days;
    uint256 private constant PUSH_GAS_LIMIT = 50_000;

    bytes32 public constant SETTLEMENT_TYPEHASH =
        keccak256("Settlement(uint256 gameId,uint256 round,bytes32 scoresHash,uint256 deadline)");

    enum Status {
        BetsPending,
        InProgress,
        Closed
    }

    struct Game {
        address creator;
        Status status;
        uint256 round;
        uint256 stake;
        uint256 betCount;
        uint256 roundStartedAt;
        address[] players;
        uint256[] bets;
    }

    struct GameView {
        uint256 id;
        address creator;
        Status status;
        uint256 round;
        uint256 stake;
        uint256 pot;
        uint256 roundStartedAt;
        address[] players;
        uint256[] bets;
    }

    address public referee;
    uint256 public immutable roundTimeout;
    uint256 public nextGameId = 1;

    mapping(uint256 => Game) private games;
    mapping(address => uint256) public activeGame;
    mapping(address => uint8) private playerIndex;
    mapping(address => uint256) public claimable;

    event GameCreated(uint256 indexed gameId, address indexed creator);
    event PlayerJoined(uint256 indexed gameId, address indexed player);
    event PlayerLeft(uint256 indexed gameId, address indexed player, uint256 refunded);
    event BetPlaced(uint256 indexed gameId, uint256 indexed round, address indexed player, uint256 amount);
    event BetCancelled(uint256 indexed gameId, uint256 indexed round, address indexed player, uint256 amount);
    event RoundStarted(uint256 indexed gameId, uint256 indexed round, uint256 stake, uint256 pot, uint256 startedAt);
    event RoundSettled(uint256 indexed gameId, uint256 indexed round, address[] winners, uint8[] scores, uint256 pot);
    event RoundRefunded(uint256 indexed gameId, uint256 indexed round, uint256 pot);
    event ClaimableAdded(address indexed recipient, uint256 amount);
    event Withdrawn(address indexed recipient, uint256 amount);
    event RefereeUpdated(address indexed previousReferee, address indexed newReferee);

    constructor(address _referee, uint256 _roundTimeout) EIP712("ThreesDiceGame", "1") {
        require(_referee != address(0), "Referee cannot be zero address");
        require(
            _roundTimeout >= MIN_ROUND_TIMEOUT && _roundTimeout <= MAX_ROUND_TIMEOUT,
            "Invalid round timeout"
        );
        referee = _referee;
        roundTimeout = _roundTimeout;
    }

    /// @notice Rotate the server referee address that signs round settlements.
    function setReferee(address _newReferee) external onlyOwner {
        require(_newReferee != address(0), "Referee cannot be zero address");
        address previous = referee;
        referee = _newReferee;
        emit RefereeUpdated(previous, _newReferee);
    }

    /// @notice Create a new game room in one transaction.
    /// @dev Automatically leaves any previous idle (BetsPending) game and refunds any unstarted bet.
    function createGame() external nonReentrant returns (uint256 gameId) {
        uint256 refund = _leaveIdleGame(msg.sender, 0);

        gameId = nextGameId++;
        Game storage game = games[gameId];
        game.creator = msg.sender;
        game.status = Status.BetsPending;
        game.round = 1;
        game.players.push(msg.sender);
        game.bets.push(0);

        activeGame[msg.sender] = gameId;
        playerIndex[msg.sender] = 0;

        emit GameCreated(gameId, msg.sender);

        if (refund > 0) {
            _payout(msg.sender, refund);
        }
    }

    /// @notice Join an open game by ID.
    /// @dev Automatically leaves any previous idle (BetsPending) game and refunds any unstarted bet.
    function joinGame(uint256 gameId) external nonReentrant {
        Game storage game = games[gameId];
        require(game.round > 0, "Game does not exist");
        require(game.status == Status.BetsPending, "Cannot join while a round is in progress");
        require(activeGame[msg.sender] != gameId, "Already in this game");
        require(game.players.length < MAX_PLAYERS, "Game is full");

        uint256 refund = _leaveIdleGame(msg.sender, gameId);

        uint8 idx = uint8(game.players.length);
        game.players.push(msg.sender);
        game.bets.push(0);

        activeGame[msg.sender] = gameId;
        playerIndex[msg.sender] = idx;

        emit PlayerJoined(gameId, msg.sender);

        if (refund > 0) {
            _payout(msg.sender, refund);
        }
    }

    /// @notice Leave a game between rounds and recover any unstarted bet.
    function leaveGame(uint256 gameId) external nonReentrant {
        require(gameId != 0 && activeGame[msg.sender] == gameId, "Not in this game");
        require(games[gameId].status == Status.BetsPending, "Cannot leave during an active round");

        uint256 refund = _removePlayer(gameId, msg.sender);
        if (refund > 0) {
            _payout(msg.sender, refund);
        }
    }

    /// @notice Allows the room creator to remove an idle player between rounds (refunding their bet if any).
    function kickPlayer(uint256 gameId, address player) external nonReentrant {
        Game storage game = games[gameId];
        require(game.round > 0 && game.status == Status.BetsPending, "Can only remove players between rounds");
        require(msg.sender == game.creator, "Only the room host can remove players");
        require(player != msg.sender, "Use leaveGame to leave");
        require(activeGame[player] == gameId, "Player is not in this game");

        uint256 refund = _removePlayer(gameId, player);
        if (refund > 0) {
            _payout(player, refund);
        }
    }

    /// @notice Place a bet for the current round. The first bet sets the table stake; all others must match it.
    function placeBet(uint256 gameId) external payable nonReentrant {
        require(msg.value > 0, "Bet must be greater than zero");
        require(gameId != 0 && activeGame[msg.sender] == gameId, "Not in this game");

        Game storage game = games[gameId];
        require(game.status == Status.BetsPending, "Bets are not open right now");

        uint8 idx = playerIndex[msg.sender];
        require(game.players[idx] == msg.sender, "Invalid player slot");
        require(game.bets[idx] == 0, "Bet already placed");

        if (game.stake == 0) {
            game.stake = msg.value;
        } else {
            require(msg.value == game.stake, "Bet must match the table stake");
        }

        game.bets[idx] = msg.value;
        game.betCount += 1;

        emit BetPlaced(gameId, game.round, msg.sender, msg.value);

        if (game.players.length >= MIN_PLAYERS && game.betCount == game.players.length) {
            _startRound(gameId);
        }
    }

    /// @notice Cancel and refund your bet before the round begins.
    function cancelBet(uint256 gameId) external nonReentrant {
        require(gameId != 0 && activeGame[msg.sender] == gameId, "Not in this game");

        Game storage game = games[gameId];
        require(game.status == Status.BetsPending, "Cannot cancel bet once round starts");

        uint8 idx = playerIndex[msg.sender];
        require(game.players[idx] == msg.sender, "Invalid player slot");

        uint256 amount = game.bets[idx];
        require(amount > 0, "No bet to cancel");

        game.bets[idx] = 0;
        game.betCount -= 1;
        if (game.betCount == 0) {
            game.stake = 0;
        }

        emit BetCancelled(gameId, game.round, msg.sender, amount);
        _payout(msg.sender, amount);
    }

    /// @notice Settle an in-progress round using an EIP-712 signature from the game referee.
    /// @dev Splits the pot equally across all tied lowest scorers and resets the game for the next round.
    function settleRound(
        uint256 gameId,
        uint256 round,
        uint8[] calldata scores,
        uint256 deadline,
        bytes calldata signature
    ) external nonReentrant {
        Game storage game = games[gameId];
        require(game.status == Status.InProgress, "Round is not in progress");
        require(game.round == round, "Wrong round");
        require(block.timestamp <= deadline, "Settlement signature expired");

        uint256 playerCount = game.players.length;
        require(scores.length == playerCount, "Score count mismatch");

        _verifySettlement(gameId, round, scores, deadline, signature);

        (address[] memory winners, uint256 pot) = _extractWinnersAndClearBets(game, scores);

        game.status = Status.BetsPending;
        game.round += 1;
        game.stake = 0;
        game.betCount = 0;
        game.roundStartedAt = 0;

        emit RoundSettled(gameId, round, winners, scores, pot);

        uint256 winnerCount = winners.length;
        uint256 share = pot / winnerCount;
        uint256 remainder = pot % winnerCount;
        uint256 dustRecipient = round % winnerCount;
        for (uint256 i = 0; i < winnerCount; i++) {
            uint256 amount = share + (i == dustRecipient ? remainder : 0);
            if (amount > 0) {
                _payout(winners[i], amount);
            }
        }
    }

    function _verifySettlement(
        uint256 gameId,
        uint256 round,
        uint8[] calldata scores,
        uint256 deadline,
        bytes calldata signature
    ) private view {
        bytes32 structHash = keccak256(
            abi.encode(SETTLEMENT_TYPEHASH, gameId, round, keccak256(abi.encode(scores)), deadline)
        );
        address signer = ECDSA.recover(_hashTypedDataV4(structHash), signature);
        require(signer == referee, "Invalid referee signature");
    }

    function _extractWinnersAndClearBets(
        Game storage game,
        uint8[] calldata scores
    ) private returns (address[] memory winners, uint256 pot) {
        uint256 playerCount = game.players.length;
        uint8 minScore = MAX_SCORE + 1;
        uint256 winnerCount = 0;
        for (uint256 i = 0; i < playerCount; i++) {
            uint8 s = scores[i];
            require(s <= MAX_SCORE, "Invalid score");
            if (s < minScore) {
                minScore = s;
                winnerCount = 1;
            } else if (s == minScore) {
                winnerCount += 1;
            }
        }

        winners = new address[](winnerCount);
        uint256 w = 0;
        for (uint256 i = 0; i < playerCount; i++) {
            pot += game.bets[i];
            game.bets[i] = 0;
            if (scores[i] == minScore) {
                winners[w++] = game.players[i];
            }
        }
    }

    /// @notice Trustlessly refund all players if an in-progress round was never settled within roundTimeout.
    function claimTimeoutRefund(uint256 gameId) external nonReentrant {
        Game storage game = games[gameId];
        require(game.status == Status.InProgress, "Round is not in progress");
        require(block.timestamp >= game.roundStartedAt + roundTimeout, "Round has not timed out yet");

        uint256 playerCount = game.players.length;
        address[] memory recipients = new address[](playerCount);
        uint256[] memory refunds = new uint256[](playerCount);
        uint256 pot = 0;

        for (uint256 i = 0; i < playerCount; i++) {
            recipients[i] = game.players[i];
            refunds[i] = game.bets[i];
            pot += game.bets[i];
            game.bets[i] = 0;
        }

        uint256 expiredRound = game.round;
        game.status = Status.BetsPending;
        game.round += 1;
        game.stake = 0;
        game.betCount = 0;
        game.roundStartedAt = 0;

        emit RoundRefunded(gameId, expiredRound, pot);

        for (uint256 i = 0; i < playerCount; i++) {
            if (refunds[i] > 0) {
                _payout(recipients[i], refunds[i]);
            }
        }
    }

    /// @notice Pull ETH credited when a direct transfer failed (e.g., for smart-contract wallets).
    function withdraw() external nonReentrant {
        uint256 amount = claimable[msg.sender];
        require(amount > 0, "Nothing to withdraw");
        claimable[msg.sender] = 0;
        emit Withdrawn(msg.sender, amount);
        (bool sent, ) = msg.sender.call{value: amount}("");
        require(sent, "ETH transfer failed");
    }

    /// @notice Read the full state of a single game.
    function getGame(uint256 gameId) external view returns (GameView memory) {
        Game storage game = games[gameId];
        require(game.round > 0, "Game does not exist");
        uint256 pot = 0;
        for (uint256 i = 0; i < game.bets.length; i++) {
            pot += game.bets[i];
        }
        return GameView({
            id: gameId,
            creator: game.creator,
            status: game.status,
            round: game.round,
            stake: game.stake,
            pot: pot,
            roundStartedAt: game.roundStartedAt,
            players: game.players,
            bets: game.bets
        });
    }

    /// @notice Expose EIP-712 domain separator for off-chain verification.
    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    function _leaveIdleGame(address player, uint256 targetGameId) private returns (uint256 refund) {
        uint256 prevId = activeGame[player];
        if (prevId == 0 || prevId == targetGameId) return 0;
        require(
            games[prevId].status == Status.BetsPending,
            "Finish or refund your active round first"
        );
        return _removePlayer(prevId, player);
    }

    function _removePlayer(uint256 gameId, address player) private returns (uint256 refund) {
        Game storage game = games[gameId];
        uint8 idx = playerIndex[player];
        require(game.players[idx] == player, "Invalid player slot");

        refund = game.bets[idx];
        uint256 lastIdx = game.players.length - 1;
        if (idx != lastIdx) {
            address moved = game.players[lastIdx];
            game.players[idx] = moved;
            game.bets[idx] = game.bets[lastIdx];
            playerIndex[moved] = idx;
        }
        game.players.pop();
        game.bets.pop();

        delete activeGame[player];
        delete playerIndex[player];

        if (refund > 0) {
            game.betCount -= 1;
            if (game.betCount == 0) {
                game.stake = 0;
            }
        }

        if (game.players.length == 0) {
            game.status = Status.Closed;
            game.creator = address(0);
        } else {
            if (game.creator == player) {
                game.creator = game.players[0];
            }
            if (game.players.length >= MIN_PLAYERS && game.betCount == game.players.length) {
                _startRound(gameId);
            }
        }

        emit PlayerLeft(gameId, player, refund);
    }

    function _startRound(uint256 gameId) private {
        Game storage game = games[gameId];
        game.status = Status.InProgress;
        game.roundStartedAt = block.timestamp;
        uint256 pot = game.stake * game.players.length;
        emit RoundStarted(gameId, game.round, game.stake, pot, block.timestamp);
    }

    /// @dev Bounded-gas push with pull fallback so a reverting contract can never block payouts or refunds.
    function _payout(address recipient, uint256 amount) private {
        (bool sent, ) = recipient.call{value: amount, gas: PUSH_GAS_LIMIT}("");
        if (!sent) {
            claimable[recipient] += amount;
            emit ClaimableAdded(recipient, amount);
        }
    }
}
