import React, { useState } from 'react';
import Radios from './Radios';
import { PrimaryBtn } from '../../styledComponents/PrimaryBtn';

/** The form for a new room. */
export default function SignInInputs({ onCreate, disabled }) {
  const [name, setName] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [password, setPassword] = useState('');

  function handleSubmit(event) {
    event.preventDefault();
    onCreate({ name, isPublic, password: isPublic ? '' : password });
  }

  return (
    <form onSubmit={handleSubmit}>
      <label className='field' htmlFor='enter-room'>
        Room name
        <input
          id='enter-room'
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={24}
          autoComplete='off'
          required
        />
      </label>
      <Radios isPublic={isPublic} onChange={setIsPublic} />
      {!isPublic && (
        <label className='field' htmlFor='room-password'>
          Password
          <input
            id='room-password'
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete='off'
            required
          />
          <small>You will share this with your friends, so do not reuse one of your own.</small>
        </label>
      )}
      <PrimaryBtn type='submit' disabled={disabled}>
        Create room
      </PrimaryBtn>
      <small>One transaction, which only costs the network fee.</small>
    </form>
  );
}
