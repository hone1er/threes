// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

interface IDiceGame {
    function createGame() external returns (uint256);
    function joinGame(uint256 gameId) external;
    function leaveGame(uint256 gameId) external;
    function placeBet(uint256 gameId) external payable;
    function cancelBet(uint256 gameId) external;
    function withdraw() external;
}

/// @notice Malicious player that reverts on incoming ETH unless toggled open for withdraw().
contract RevertingPlayer {
    bool public acceptEth;

    function setAcceptEth(bool accept) external {
        acceptEth = accept;
    }

    function join(address game, uint256 gameId) external {
        IDiceGame(game).joinGame(gameId);
    }

    function bet(address game, uint256 gameId) external payable {
        IDiceGame(game).placeBet{value: msg.value}(gameId);
    }

    function pull(address game) external {
        IDiceGame(game).withdraw();
    }

    receive() external payable {
        require(acceptEth, "Refusing ETH");
    }
}

/// @notice Malicious player that attempts reentrancy during cancelBet / withdraw / payout.
contract ReentrantPlayer {
    address public target;
    uint256 public gameId;
    uint256 public attempts;
    bool public attackWithdraw;

    function configure(address _target, uint256 _gameId, bool _attackWithdraw) external {
        target = _target;
        gameId = _gameId;
        attackWithdraw = _attackWithdraw;
    }

    function join(address game, uint256 id) external {
        IDiceGame(game).joinGame(id);
    }

    function bet(address game, uint256 id) external payable {
        IDiceGame(game).placeBet{value: msg.value}(id);
    }

    function cancel(address game, uint256 id) external {
        IDiceGame(game).cancelBet(id);
    }

    function pull(address game) external {
        IDiceGame(game).withdraw();
    }

    receive() external payable {
        if (attempts == 0) {
            attempts += 1;
            if (attackWithdraw) {
                try IDiceGame(target).withdraw() {} catch {}
            } else {
                try IDiceGame(target).cancelBet(gameId) {} catch {}
            }
        }
    }
}
