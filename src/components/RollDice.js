import React, { useEffect, useState } from 'react';
import BetInput from './BetInput';
import { useGame } from './GameProvider';
import { TxStatus } from './Status';
import { PrimaryBtn } from '../styledComponents/PrimaryBtn';
import { ActionDiv } from '../styledComponents/ActionDiv';
import { formatEth } from '../format';
import InviteButton from './InviteButton';
import { Button } from '../styledComponents/Button';

/** What the player can do next. There is only ever one main button. */
export default function RollDice({ selected, total }) {
  const { room, player, tx, roll, cancelBet, payOut, claimTimeoutRefund } = useGame();
  const { phase, hand, players, stake, roundStartedAt, roundTimeout, refereeStatus } = room;
  const me = players.find(({ address }) => address === player);
  const isMyTurn = room.current === player;
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    if (phase !== 'playing' && phase !== 'payout') return undefined;
    const id = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 10000);
    return () => clearInterval(id);
  }, [phase]);

  if (tx) {
    return (
      <ActionDiv>
        <TxStatus />
      </ActionDiv>
    );
  }

  const timedOut =
    (phase === 'playing' || phase === 'payout') &&
    roundStartedAt > 0 &&
    roundTimeout > 0 &&
    nowSec >= roundStartedAt + roundTimeout;

  let action = null;
  if (phase === 'betting' && me.bet === '0' && players.length === 1) {
    action = (
      <>
        <InviteButton name={room.name} main />
        <BetInput stake={stake} />
        <p>You can set the opening bet now. The round starts once a friend joins and matches it.</p>
      </>
    );
  } else if (phase === 'betting' && me.bet === '0') {
    action = <BetInput stake={stake} />;
  } else if (phase === 'betting' && me.bet !== '0') {
    action = (
      <>
        {players.length === 1 && <InviteButton name={room.name} main />}
        <Button onClick={cancelBet}>Cancel bet ({formatEth(me.bet)})</Button>
      </>
    );
  } else if (phase === 'playing' && isMyTurn && hand.rolls === 0) {
    action = <PrimaryBtn onClick={() => roll([])}>Roll the dice</PrimaryBtn>;
  } else if (phase === 'playing' && isMyTurn) {
    const left = hand.kept.filter((kept) => !kept).length - selected.length;
    let label = 'Pick at least one die to keep';
    if (selected.length > 0) label = `Keep ${selected.length} and roll ${left}`;
    if (left === 0) label = `Keep and finish with ${total}`;
    action = (
      <PrimaryBtn disabled={selected.length === 0} onClick={() => roll(selected)}>
        {label}
      </PrimaryBtn>
    );
  } else if (phase === 'payout') {
    if (refereeStatus && refereeStatus !== 'ready') {
      action = (
        <p className='warning'>
          {refereeStatus === 'missing'
            ? 'Server referee key is not set, so payouts cannot be signed right now.'
            : 'Server referee key does not match the deployed contract.'}{' '}
          Once the round timeout passes, any player can claim a full refund on-chain.
        </p>
      );
    } else {
      action = (
        <>
          <PrimaryBtn onClick={payOut}>Pay out {formatEth(room.pot)}</PrimaryBtn>
          <p>Any player can trigger payout. Ties split evenly and a new round starts right after.</p>
        </>
      );
    }
  }

  return (
    <ActionDiv>
      {action}
      {timedOut && (
        <Button onClick={claimTimeoutRefund}>Claim timeout refund</Button>
      )}
    </ActionDiv>
  );
}
