import React, { useEffect, useState } from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import Rules from '../Rules';
import RoomList from './RoomList';
import SignInInputs from './SignInInputs';
import { useGame } from '../GameProvider';
import { useWallet } from '../WalletProvider';
import { Notice, TxStatus } from '../Status';
import { findUnfinishedGame, getClaimable } from '../../contract';
import { FAUCET, isContractConfigured } from '../../constants';
import { formatEth, plural, shortAddress } from '../../format';
import { Button } from '../../styledComponents/Button';
import { PrimaryBtn } from '../../styledComponents/PrimaryBtn';
import { SignInDiv } from '../../styledComponents/SignInDiv';
import logo from '../../styledComponents/images/threesMain.jpg';

function WalletBar() {
  const { address, balance, onSepolia, ready, disconnect } = useWallet();
  const { connectWallet, tx } = useGame();
  if (!ready) return null;
  if (!window.ethereum) {
    return (
      <a href='https://metamask.io/download/' target='_blank' rel='noopener noreferrer'>
        Install a wallet to play
      </a>
    );
  }
  if (!address) {
    return (
      <Button onClick={connectWallet} disabled={Boolean(tx)}>
        Connect wallet
      </Button>
    );
  }
  return (
    <>
      <span title={address}>
        {shortAddress(address)}
        {balance !== null && ` · ${formatEth(balance)}`}
      </span>
      {!onSepolia && <Button onClick={connectWallet}>Switch to Sepolia</Button>}
      <Button onClick={disconnect}>Disconnect</Button>
    </>
  );
}

/** Check for an unfinished on-chain game or pending pull-payment withdrawal. */
function useOnChainState() {
  const { address, contract } = useWallet();
  const [state, setState] = useState({ game: null, claimable: '0' });

  const refresh = () => {
    if (!contract) return;
    Promise.all([
      findUnfinishedGame(contract, address).catch(() => null),
      getClaimable(contract, address).catch(() => '0'),
    ]).then(([game, claimable]) => setState({ game, claimable }));
  };

  useEffect(() => {
    setState({ game: null, claimable: '0' });
    if (!contract) return undefined;
    let stale = false;
    Promise.all([
      findUnfinishedGame(contract, address).catch(() => null),
      getClaimable(contract, address).catch(() => '0'),
    ]).then(([game, claimable]) => {
      if (!stale) setState({ game, claimable });
    });
    return () => {
      stale = true;
    };
  }, [address, contract]);

  return { ...state, refresh };
}

export default function SignIn() {
  const { room, rooms, tx, createRoom, joinRoom, resumeGame, withdrawClaimable } = useGame();
  const { game: unfinished, claimable, refresh } = useOnChainState();
  const history = useHistory();
  const invited = new URLSearchParams(useLocation().search).get('room');
  const isBusy = Boolean(tx);

  const thenPlay = (action) => async (details) => {
    if (await action(details)) history.push('/game');
  };

  async function handleWithdraw() {
    if (await withdrawClaimable()) refresh();
  }

  return (
    <SignInDiv>
      <div className='wallet'>
        <WalletBar />
      </div>
      <header>
        <img src={logo} alt='Threes' />
        <h1>Roll five dice. Lowest score takes the pot. Threes count as zero.</h1>
        <Rules label='How to play' />
      </header>

      <div className='messages'>
        <Notice />
        <TxStatus />
      </div>

      {!isContractConfigured && (
        <section className='callout'>
          <p className='warning'>
            <strong>Smart contract not deployed yet.</strong> Run <code>npm run deploy</code> to
            deploy <code>DiceGame.sol</code> and save its address to <code>DiceGame.json</code>.
          </p>
        </section>
      )}

      {claimable !== '0' && (
        <section className='callout'>
          <p>
            <strong>You have {formatEth(claimable)} ready to withdraw.</strong>
          </p>
          <PrimaryBtn disabled={isBusy} onClick={handleWithdraw}>
            Withdraw {formatEth(claimable)}
          </PrimaryBtn>
        </section>
      )}

      {room ? (
        <section className='callout'>
          <p>
            You are still in <strong>{room.name}</strong>.
          </p>
          <PrimaryBtn onClick={() => history.push('/game')}>Return to room</PrimaryBtn>
        </section>
      ) : (
        unfinished && (
          <section className='callout'>
            <p>
              <strong>
                {unfinished.inProgress
                  ? 'You have an active round in progress.'
                  : 'You have a bet waiting in a room.'}
              </strong>{' '}
              {plural(unfinished.players, 'player')}, {formatEth(unfinished.pot)} in the pot.
            </p>
            <PrimaryBtn disabled={isBusy} onClick={() => thenPlay(resumeGame)(unfinished.id)}>
              Resume game
            </PrimaryBtn>
          </section>
        )
      )}

      <div className='columns'>
        <section aria-labelledby='rooms-heading'>
          <h2 id='rooms-heading'>Join a room</h2>
          <RoomList
            rooms={rooms}
            invited={invited}
            onJoin={thenPlay(joinRoom)}
            disabled={isBusy || !isContractConfigured}
          />
        </section>
        <section aria-labelledby='create-heading'>
          <h2 id='create-heading'>Create a room</h2>
          <SignInInputs onCreate={thenPlay(createRoom)} disabled={isBusy || !isContractConfigured} />
        </section>
      </div>

      <footer>
        Threes runs on the Sepolia test network. Bets use test ETH, which has no real value.{' '}
        <a href={FAUCET} target='_blank' rel='noopener noreferrer'>
          Get free test ETH
        </a>
      </footer>
    </SignInDiv>
  );
}
