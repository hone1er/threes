import React from 'react';
import { ScoreBoardDiv } from '../styledComponents/ScoreBoardDiv';
import Player from './Player';
import { formatEth } from '../format';

export function ScoreBoard({ room, player }) {
  return (
    <ScoreBoardDiv className='scoreboard-area' aria-labelledby='players-heading'>
      <div className='heading'>
        <h2 id='players-heading'>Players</h2>
        <p>
          Pot <strong>{formatEth(room.pot)}</strong>
        </p>
      </div>
      <ul>
        {room.players.map((seat) => (
          <Player key={seat.address} player={seat} room={room} isMe={seat.address === player} />
        ))}
      </ul>
    </ScoreBoardDiv>
  );
}
