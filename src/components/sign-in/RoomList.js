import React, { useState } from 'react';
import { MdLock } from 'react-icons/md';
import { Button } from '../../styledComponents/Button';
import { plural } from '../../format';

function RoomRow({ room, isInvite, onJoin, disabled }) {
  const [asking, setAsking] = useState(isInvite && !room.isPublic);
  const [password, setPassword] = useState('');

  function handleSubmit(event) {
    event.preventDefault();
    if (room.isPublic || asking) onJoin({ name: room.name, password });
    else setAsking(true);
  }

  return (
    <li className={isInvite ? 'invite' : undefined}>
      <form onSubmit={handleSubmit}>
        <div className='about'>
          <p className='name'>
            {!room.isPublic && <MdLock aria-label='Private' />} {room.name}
          </p>
          <p>
            {isInvite && 'You were invited. '}
            {plural(room.players, 'player')}
            {!room.open && ', round in progress'}
          </p>
        </div>
        {room.open && (
          <Button type='submit' disabled={disabled} aria-label={`Join ${room.name}`}>
            Join
          </Button>
        )}
        {asking && room.open && (
          <input
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-label={`Password for ${room.name}`}
            placeholder='Password'
            autoComplete='off'
            autoFocus // eslint-disable-line jsx-a11y/no-autofocus
            required
          />
        )}
      </form>
    </li>
  );
}

/** Every open room, with the one from an invite link on top. */
export default function RoomList({ rooms, invited, onJoin, disabled }) {
  if (!rooms) return <p className='empty'>Loading rooms…</p>;
  const isInvite = (room) => Boolean(invited) && room.name.toLowerCase() === invited.toLowerCase();
  const sorted = [...rooms].sort((a, b) => isInvite(b) - isInvite(a) || b.open - a.open);
  return (
    <>
      {invited && !rooms.some(isInvite) && (
        <p className='empty'>
          The room “{invited}” is not open right now. Whoever invited you may still need to open it.
        </p>
      )}
      {!invited && rooms.length === 0 && (
        <p className='empty'>No rooms are open. Create one and send the link to a friend.</p>
      )}
      <ul className='gameList'>
        {sorted.map((room) => (
          <RoomRow
            key={room.name}
            room={room}
            isInvite={isInvite(room)}
            onJoin={onJoin}
            disabled={disabled}
          />
        ))}
      </ul>
    </>
  );
}
