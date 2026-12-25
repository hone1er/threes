import React from 'react';

/** Choose between a public and a private room. */
export default function Radios({ isPublic, onChange }) {
  return (
    <fieldset className='radio-btn-div'>
      <legend>Who can join</legend>
      <label>
        <input type='radio' name='access' checked={isPublic} onChange={() => onChange(true)} />
        Anyone
      </label>
      <label>
        <input type='radio' name='access' checked={!isPublic} onChange={() => onChange(false)} />
        Only people with the password
      </label>
    </fieldset>
  );
}
