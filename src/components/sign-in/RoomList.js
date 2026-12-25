import React, { useState } from 'react';
import { MdLock } from 'react-icons/md';
import { Button } from '../../styledComponents/Button';
import { formatEth, plural } from '../../format';

function RoomRow({ room, isInvite, onJoin, disabled }) {
  const [asking, setAsking] = useState(isInvite && !room.isPublic);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const isFull = room.maxPlayers && room.players >= room.maxPlayers;
  const inRound = room.phase ? room.phase !== 'betting' : !room.open && !isFull;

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
            {room.maxPlayers
              ? `${room.players}/${room.maxPlayers} players`
              : plural(room.players, 'player')}
            {room.stake && room.stake !== '0' && ` · ${formatEth(room.stake)} stake`}
            {inRound ? ', round in progress' : isFull ? ', full' : ''}
          </p>
        </div>
        {room.open && (
          <Button type='submit' disabled={disabled} aria-label={`Join ${room.name}`}>
            Join
          </Button>
        )}
        {asking && room.open && (
          <div className='password-row'>
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-label={`Password for ${room.name}`}
              placeholder='Password'
              autoComplete='off'
              autoFocus // eslint-disable-line jsx-a11y/no-autofocus
              required
            />
            <Button
              type='button'
              onClick={() => setShowPassword((shown) => !shown)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? 'Hide' : 'Show'}
            </Button>
          </div>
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
