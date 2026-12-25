import React from 'react';
import { PlayerDiv } from '../styledComponents/PlayerDiv';
import { formatEth, shortAddress } from '../format';
import { ColorDot } from '../styledComponents/ColorDot';
import { useGame } from './GameProvider';

const pendingText = {
  bet: 'Confirming bet',
  cancel: 'Cancelling bet',
  leave: 'Leaving game',
  kick: 'Removing player',
  payout: 'Paying out the pot',
  refund: 'Claiming refund',
};

function statusOf(player, room) {
  if (player.pending) return pendingText[player.pending];
  if (player.left) return 'Left the room';
  if (!player.connected) return 'Offline';
  if (room.phase === 'betting') return player.bet === '0' ? 'No bet yet' : 'Ready';
  if (room.current === player.address) return 'Rolling';
  if (!player.done) return 'Up next';
  return 'Done';
}

export default function Player({ player, room, isMe }) {
  const { player: me, kickPlayer, tx } = useGame();
  const isCurrent = room.current === player.address;
  const isWinner = room.winners.includes(player.address);
  const isHost = room.creator === player.address;
  const canKick = room.phase === 'betting' && room.creator === me && !isMe && Boolean(kickPlayer);

  return (
    <PlayerDiv
      className={[isCurrent && 'current', isWinner && 'winner', !player.connected && 'away'].filter(Boolean).join(' ')}
      aria-current={isCurrent ? 'true' : undefined}
    >
      <ColorDot $address={player.address} />
      <div className='who'>
        <p className='name' title={player.address}>
          {isMe ? 'You' : shortAddress(player.address)}
          {isHost && <span className='badge'>Host</span>}
        </p>
        <p className='status'>
          {statusOf(player, room)}
          {canKick && (
            <button
              type='button'
              className='kick'
              disabled={Boolean(tx)}
              onClick={() => kickPlayer(player.address)}
            >
              Remove
            </button>
          )}
        </p>
      </div>
      <div className='numbers'>
        <p className='score' aria-label={player.started ? `${player.score} points` : 'No score yet'}>
          {player.started ? player.score : '–'}
        </p>
        <p className='bet'>{player.bet === '0' ? 'No bet' : formatEth(player.bet)}</p>
      </div>
    </PlayerDiv>
  );
}
