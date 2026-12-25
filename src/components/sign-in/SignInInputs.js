import React, { useState } from 'react';
import Radios from './Radios';
import { PrimaryBtn } from '../../styledComponents/PrimaryBtn';
import { Button } from '../../styledComponents/Button';

/** The form for a new room. */
export default function SignInInputs({ onCreate, disabled }) {
  const [name, setName] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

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
          <div className='password-row'>
            <input
              id='room-password'
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete='off'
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
