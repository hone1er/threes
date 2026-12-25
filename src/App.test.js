import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { render, fireEvent } from '@testing-library/react';
import { ethers } from 'ethers';
import { webcrypto } from 'crypto';
import App from './App';
import RoomList from './components/sign-in/RoomList';
import { GameContext } from './components/GameProvider';
import { enterGame, hostGame } from './contract';
import { describeError, GameError } from './helperMessages';
import { formatEth, parseBet } from './format';
import { verifyFairness } from './fairness';
import { commitSeed, rollFairDie } from '../server/referee';

jest.mock('socket.io-client', () => () => ({ on: () => {}, off: () => {}, connected: false }));

const ANN = '0x00000000000000000000000000000000000000A1';
const BOB = '0x00000000000000000000000000000000000000B2';

const seat = (address, extra) => ({
  address,
  connected: true,
  left: false,
  pending: null,
  bet: '1000',
  score: 0,
  started: false,
  done: false,
  ...extra,
});

function show(room, game = {}) {
  const roll = jest.fn();
  const payOut = jest.fn();
  const cancelBet = jest.fn();
  const placeBet = jest.fn();
  const kickPlayer = jest.fn();
  const claimTimeoutRefund = jest.fn();
  const view = render(
    <MemoryRouter>
      <GameContext.Provider
        value={{
          online: true,
          checked: true,
          player: ANN,
          chat: [],
          roll,
          payOut,
          cancelBet,
          placeBet,
          kickPlayer,
          claimTimeoutRefund,
          room: {
            name: 'Den',
            roomId: 7,
            isPublic: true,
            creator: ANN,
            phase: 'playing',
            round: 1,
            stake: '1000',
            pot: '2000',
            roundStartedAt: Math.floor(Date.now() / 1000),
            roundTimeout: 3600,
            lastRound: null,
            winners: [],
            settlement: null,
            refereeStatus: 'ready',
            fairness: null,
            current: ANN,
            players: [seat(ANN), seat(BOB)],
            hand: { dice: [3, 6, 2, 1, 5], kept: [true, false, false, false, false], rolls: 2, score: 0 },
            ...room,
          },
          ...game,
        }}
      >
        <App />
      </GameContext.Provider>
    </MemoryRouter>
  );
  return { ...view, roll, payOut, cancelBet, placeBet, kickPlayer, claimTimeoutRefund };
}

describe('the table', () => {
  test('picking dice previews the score and sends the picks', () => {
    const { getByText, getByLabelText, roll } = show();
    expect(getByText('Pick at least one die to keep')).toBeDisabled();
    fireEvent.click(getByLabelText('2, 2 points'));
    fireEvent.click(getByLabelText('6, 6 points'));
    fireEvent.click(getByLabelText('6, 6 points')); // changed my mind
    fireEvent.click(getByLabelText('1, 1 point'));
    expect(getByText(/Your score this round/)).toHaveTextContent('3');
    fireEvent.click(getByText('Keep 2 and roll 2'));
    expect(roll).toHaveBeenCalledWith([2, 3]);
  });

  test('kept dice are locked', () => {
    const { getByLabelText } = show();
    expect(getByLabelText('3, 0 points, kept')).toBeDisabled();
  });

  test('other players can only watch', () => {
    const { getByText, getByLabelText, queryByText } = show({ current: BOB });
    expect(getByText(/is rolling/)).toBeInTheDocument();
    expect(getByLabelText('6, 6 points')).toBeDisabled();
    expect(queryByText(/^Keep/)).toBeNull();
  });

  test('a lone host is asked to invite someone', () => {
    const { getByText } = show({
      phase: 'betting',
      stake: '0',
      pot: '0',
      current: null,
      hand: null,
      players: [seat(ANN, { bet: '0' })],
    });
    expect(getByText('Invite someone to play')).toBeInTheDocument();
    expect(getByText('Copy invite link')).toBeInTheDocument();
  });

  test('equal-stake betting shows Match bet button once table stake is set', () => {
    const stake = ethers.utils.parseEther('0.01').toString();
    const { getByText, placeBet } = show({
      phase: 'betting',
      stake,
      pot: stake,
      current: null,
      hand: null,
      players: [seat(ANN, { bet: '0' }), seat(BOB, { bet: stake })],
    });
    fireEvent.click(getByText('Match bet (0.01 ETH)'));
    expect(placeBet).toHaveBeenCalledWith(ethers.BigNumber.from(stake));
  });

  test('waiting bettor can cancel bet and host can remove idle players', () => {
    const stake = ethers.utils.parseEther('0.01').toString();
    const { getByText, cancelBet, kickPlayer } = show({
      phase: 'betting',
      stake,
      pot: stake,
      current: null,
      hand: null,
      players: [seat(ANN, { bet: stake }), seat(BOB, { bet: '0' })],
    });
    fireEvent.click(getByText('Cancel bet (0.01 ETH)'));
    expect(cancelBet).toHaveBeenCalled();
    fireEvent.click(getByText('Remove'));
    expect(kickPlayer).toHaveBeenCalledWith(BOB);
  });

  test('ties name everyone and explain even split', () => {
    const players = [ANN, BOB].map((address) => seat(address, { done: true, started: true, score: 2 }));
    const { getByText, payOut } = show({
      phase: 'payout',
      current: null,
      hand: null,
      winners: [ANN, BOB],
      settlement: { gameId: 7, round: 1, scores: [2, 2], deadline: 9999999999, signature: '0x1234' },
      players,
    });
    expect(getByText('You and 0x0000…00B2 tied with 2 points')).toBeInTheDocument();
    expect(getByText(/splits evenly/)).toBeInTheDocument();
    fireEvent.click(getByText(/Pay out/));
    expect(payOut).toHaveBeenCalled();
  });

  test('shows trustless timeout refund button once round timeout passes', () => {
    const { getByText, claimTimeoutRefund } = show({
      phase: 'payout',
      current: null,
      hand: null,
      roundStartedAt: Math.floor(Date.now() / 1000) - 4000,
      roundTimeout: 3600,
      winners: [ANN],
      refereeStatus: 'missing',
      players: [seat(ANN, { done: true, started: true, score: 2 }), seat(BOB, { done: true, started: true, score: 9 })],
    });
    fireEvent.click(getByText('Claim timeout refund'));
    expect(claimTimeoutRefund).toHaveBeenCalled();
  });

  test('keyboard shortcuts pick dice and roll, but ignore typing in chat', () => {
    const { getByLabelText, roll } = show();
    const chatInput = getByLabelText('Message');
    fireEvent.keyDown(chatInput, { key: '3' });
    fireEvent.keyDown(chatInput, { key: ' ' });
    expect(roll).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: '3' }); // index 2 (die value 2)
    fireEvent.keyDown(window, { key: ' ' });
    expect(roll).toHaveBeenCalledWith([2]);
  });

  test('quick-pick selects all 3s or all remaining dice', () => {
    const { getByText, roll } = show({
      hand: { dice: [3, 6, 3, 1, 5], kept: [false, false, false, false, false], rolls: 1, score: 0 },
    });
    fireEvent.click(getByText('Select all 3s (0 pts)'));
    fireEvent.click(getByText('Keep 2 and roll 3'));
    expect(roll).toHaveBeenCalledWith([0, 2]);
  });

  test('shows turn auto-finish countdown when turn timer is low', () => {
    const { getByText } = show({
      turnDeadline: Date.now() + 20 * 1000,
    });
    expect(getByText(/Turn auto-finishes in 0:/)).toBeInTheDocument();
  });
});

describe('lobby and fairness', () => {
  test('RoomList shows stake, full status, and masked password toggle', () => {
    const stake = ethers.utils.parseEther('0.01').toString();
    const { getByText, getByLabelText } = render(
      <RoomList
        rooms={[
          { name: 'FullRoom', isPublic: true, players: 8, maxPlayers: 8, stake: '0', phase: 'betting', open: false },
          { name: 'Secret', isPublic: false, players: 2, maxPlayers: 8, stake, phase: 'betting', open: true },
        ]}
        invited='Secret'
        onJoin={() => {}}
        disabled={false}
      />
    );
    expect(getByText(/8\/8 players, full/)).toBeInTheDocument();
    expect(getByText(/2\/8 players · 0\.01 ETH stake/)).toBeInTheDocument();
    const pw = getByLabelText('Password for Secret');
    expect(pw).toHaveAttribute('type', 'password');
    fireEvent.click(getByLabelText('Show password'));
    expect(pw).toHaveAttribute('type', 'text');
  });

  test('verifyFairness verifies commit and replayed rolls, and catches tampering', async () => {
    const seed = 'abcdef0123456789abcdef0123456789';
    const salt = '7:1:1700000000';
    const commit = commitSeed(seed);
    const dice = [0, 1, 2, 3, 4].map((i) => rollFairDie(seed, `${salt}:${ANN}:1:${i}`));
    const fairness = {
      commit,
      seed,
      salt,
      rolls: [{ player: ANN, roll: 1, keptBefore: [false, false, false, false, false], dice }],
    };

    const ok = await verifyFairness(fairness, webcrypto.subtle);
    expect(ok).toMatchObject({ valid: true, commitOk: true, diceChecked: 5 });

    const tampered = {
      ...fairness,
      rolls: [{ ...fairness.rolls[0], dice: [dice[0] === 3 ? 4 : 3, ...dice.slice(1)] }],
    };
    const bad = await verifyFairness(tampered, webcrypto.subtle);
    expect(bad.valid).toBe(false);
    expect(bad.reason).toMatch(/Mismatch/);
  });
});

describe('contract steps', () => {
  const big = ethers.BigNumber.from;
  const game = (players, extra) => ({
    id: big(4),
    creator: players[0] || ANN,
    status: 0,
    round: big(1),
    stake: big(0),
    pot: big(0),
    roundStartedAt: big(0),
    players,
    bets: players.map(() => big(0)),
    ...extra,
  });
  const fake = (ids, games) => ({
    activeGame: async (address) => big(ids[address] || 0),
    getGame: async (id) => games[Number(id)],
  });
  const send = () => jest.fn(async () => {});

  test('hosting reuses a game nobody joined', async () => {
    const step = send();
    expect(await hostGame(fake({ [ANN]: 4 }, { 4: game([ANN]) }), ANN, step)).toBe(4);
    expect(step).not.toHaveBeenCalled();
  });

  test('hosting creates a new game in 1 transaction when wallet is free or in a multiplayer idle room', async () => {
    for (const ids of [{}, { [ANN]: 4 }]) {
      const step = send();
      const idsMap = { ...ids };
      const contract = {
        activeGame: async (address) => big(idsMap[address] || 0),
        getGame: async (id) => (id === 4 ? game([ANN, BOB]) : game([ANN])),
      };
      await hostGame(contract, ANN, async (fn) => {
        step(fn);
        idsMap[ANN] = 5;
      });
      expect(step).toHaveBeenCalledTimes(1);
    }
  });

  test('hosting and joining refuse abandoning an InProgress round', async () => {
    const contract = fake({ [ANN]: 4 }, { 4: game([ANN, BOB], { status: 1 }), 5: game([BOB]) });
    await expect(hostGame(contract, ANN, send())).rejects.toMatchObject({ code: 'activeRoundInProgress' });
    await expect(enterGame(contract, ANN, 5, send())).rejects.toMatchObject({ code: 'activeRoundInProgress' });
  });

  test('joining sends nothing when already in, and sends 1 tx otherwise', async () => {
    const step = send();
    await enterGame(fake({ [ANN]: 4 }, { 4: game([BOB, ANN]) }), ANN, 4, step);
    expect(step).not.toHaveBeenCalled();

    const step2 = send();
    await enterGame(fake({}, { 4: game([BOB]) }), ANN, 4, step2);
    expect(step2).toHaveBeenCalledTimes(1);
  });
});

describe('text', () => {
  test('bets', () => {
    expect(parseBet('0.02').toString()).toBe('20000000000000000');
    expect(parseBet(' 0,5 ').toString()).toBe('500000000000000000');
    for (const bad of ['', '0', '-1', 'abc', '1e5', '0.0000000000000000001']) expect(parseBet(bad)).toBeNull();
    expect(formatEth('90')).toBe('90 wei');
    expect(formatEth('1000000000000')).toBe('0.000001 ETH');
    expect(formatEth('0')).toBe('0 ETH');
  });

  test('errors say what to do', () => {
    expect(describeError({ code: 4001 })).toMatch(/cancelled/);
    expect(describeError(new GameError('wrongPassword'))).toMatch(/password/);
    expect(describeError(new GameError('activeRoundInProgress'))).toMatch(/round in progress/);
    expect(describeError({ message: 'insufficient funds for gas * price + value' })).toMatch(/enough Sepolia ETH/);
    expect(describeError({ message: 'x', error: { data: { message: 'execution reverted: Bet must match the table stake' } } })).toBe(
      'The contract refused this: Bet must match the table stake.'
    );
    expect(describeError(new Error('boom'))).toMatch(/Something went wrong/);
  });
});
