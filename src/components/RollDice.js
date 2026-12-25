import React, { useEffect, useState } from 'react';
import BetInput from './BetInput';
import { useGame } from './GameProvider';
import { TxStatus } from './Status';
import { PrimaryBtn } from '../styledComponents/PrimaryBtn';
import { ActionDiv } from '../styledComponents/ActionDiv';
import { formatEth } from '../format';
import InviteButton from './InviteButton';
import { Button } from '../styledComponents/Button';

function formatCountdown(seconds) {
  const clamped = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/** What the player can do next. There is only ever one main button. */
export default function RollDice({ selected, total, onSelectThrees, onSelectAll }) {
  const { room, player, tx, roll, cancelBet, payOut, claimTimeoutRefund } = useGame();
  const { phase, hand, players, stake, roundStartedAt, roundTimeout, turnDeadline, refereeStatus } = room;
  const me = players.find(({ address }) => address === player);
  const isMyTurn = room.current === player;
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (phase !== 'playing' && phase !== 'payout') return undefined;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [phase]);

  if (tx) {
    return (
      <ActionDiv>
        <TxStatus />
      </ActionDiv>
    );
  }

  const nowSec = Math.floor(nowMs / 1000);
  const refundRemainingSec =
    roundStartedAt > 0 && roundTimeout > 0 ? roundStartedAt + roundTimeout - nowSec : null;
  const timedOut =
    (phase === 'playing' || phase === 'payout') &&
    refundRemainingSec !== null &&
    refundRemainingSec <= 0;

  const turnRemainingSec =
    phase === 'playing' && turnDeadline ? Math.max(0, Math.ceil((turnDeadline - nowMs) / 1000)) : null;
  const currentSeat = phase === 'playing' && players.find(({ address }) => address === room.current);
  const showTurnTimer =
    turnRemainingSec !== null &&
    (turnRemainingSec <= 45 || (currentSeat && !currentSeat.connected));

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
    action = (
      <>
        <PrimaryBtn onClick={() => roll([])}>Roll the dice</PrimaryBtn>
        <p className='hint'>Tip: press Space to roll, and 1–5 to pick dice.</p>
      </>
    );
  } else if (phase === 'playing' && isMyTurn) {
    const unkeptIndexes = hand.kept
      .map((kept, i) => (kept ? -1 : i))
      .filter((i) => i >= 0);
    const unselectedThrees = unkeptIndexes.filter(
      (i) => hand.dice[i] === 3 && !selected.includes(i)
    );
    const left = unkeptIndexes.length - selected.length;
    let label = 'Pick at least one die to keep';
    if (selected.length > 0) label = `Keep ${selected.length} and roll ${left}`;
    if (left === 0) label = `Keep and finish with ${total}`;
    action = (
      <>
        <PrimaryBtn disabled={selected.length === 0} onClick={() => roll(selected)}>
          {label}
        </PrimaryBtn>
        {(unselectedThrees.length > 0 || left > 0) && (
          <div className='quick-picks'>
            {unselectedThrees.length > 0 && onSelectThrees && (
              <Button type='button' onClick={onSelectThrees}>
                Select {unselectedThrees.length === 1 ? '3' : 'all 3s'} (0 pts)
              </Button>
            )}
            {left > 0 && onSelectAll && (
              <Button type='button' onClick={onSelectAll}>
                Select all
              </Button>
            )}
          </div>
        )}
      </>
    );
  } else if (phase === 'payout') {
    if (refereeStatus && refereeStatus !== 'ready') {
      action = (
        <p className='warning'>
          {refereeStatus === 'missing'
            ? 'Server referee key is not set, so payouts cannot be signed right now.'
            : 'Server referee key does not match the deployed contract.'}{' '}
          {!timedOut && refundRemainingSec !== null
            ? `Trustless refund unlocks in ${formatCountdown(refundRemainingSec)}.`
            : 'You can claim a full refund on-chain below.'}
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
      {showTurnTimer && (
        <p className='timer' role='status'>
          {turnRemainingSec > 0
            ? `Turn auto-finishes in ${formatCountdown(turnRemainingSec)}`
            : 'Finishing turn automatically…'}
        </p>
      )}
      {timedOut && <Button onClick={claimTimeoutRefund}>Claim timeout refund</Button>}
    </ActionDiv>
  );
}
