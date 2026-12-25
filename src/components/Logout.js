import React from 'react';
import { useHistory } from 'react-router-dom';
import { Button } from '../styledComponents/Button';
import { useGame } from './GameProvider';
import { formatEth } from '../format';

/** Between rounds, leaving frees the on-chain seat and refunds any bet. */
export default function Logout() {
  const history = useHistory();
  const { room, player, leaveRoom, ask } = useGame();
  const me = room.players.find(({ address }) => address === player);

  async function handleLeave() {
    const inRound = room.phase === 'playing' || room.phase === 'payout';
    const hasBet = me && me.bet !== '0';
    if (inRound) {
      const sure = await ask({
        title: 'Leave during this round?',
        body: 'A round is in progress, so your bet stays in the pot until it settles. You can return from the lobby at any time.',
        yes: 'Leave room',
        no: 'Stay',
      });
      if (!sure) return;
      await leaveRoom({ onChain: false });
      history.push('/');
      return;
    }

    if (hasBet || room.players.length > 1) {
      const sure = await ask({
        title: 'Leave this room?',
        body: hasBet
          ? `Leaving removes your seat on-chain and refunds your bet of ${formatEth(me.bet)}.`
          : 'Leaving removes your seat from this room on-chain so the remaining players can play without waiting on you.',
        yes: 'Leave and free seat',
        no: 'Stay',
      });
      if (!sure) return;
    }

    const ok = await leaveRoom({ onChain: true });
    if (ok) history.push('/');
  }

  return <Button onClick={handleLeave}>Leave</Button>;
}
