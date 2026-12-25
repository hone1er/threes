import React from 'react';
import { DieDiv } from '../styledComponents/DieDiv';
import { pointsFor } from '../format';

// Which of the nine spots are filled for each face
const L = 24;
const M = 50;
const R = 76;
const pips = {
  1: [[M, M]],
  2: [[R, L], [L, R]],
  3: [[R, L], [M, M], [L, R]],
  4: [[L, L], [R, L], [L, R], [R, R]],
  5: [[L, L], [R, L], [M, M], [L, R], [R, R]],
  6: [[L, L], [R, L], [L, M], [R, M], [L, R], [R, R]],
};

export default function Die({ value, state, disabled, onClick }) {
  const points = pointsFor(value);
  const worth = points === 1 ? '1 point' : `${points} points`;
  const caption = { blank: '', live: `+${points}`, selected: `+${points}`, kept: 'Kept' }[state];
  return (
    <DieDiv
      type='button'
      className={`dice ${state}`}
      disabled={disabled}
      aria-pressed={state === 'live' || state === 'selected' ? state === 'selected' : undefined}
      aria-label={state === 'blank' ? 'Die, not rolled yet' : `${value}, ${worth}${state === 'kept' ? ', kept' : ''}`}
      onClick={onClick}
    >
      <svg viewBox='0 0 100 100' aria-hidden='true'>
        <rect x='4' y='4' width='92' height='92' rx='16' />
        {value && pips[value].map(([cx, cy]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r='9.5' />)}
      </svg>
      <span className='caption' aria-hidden='true'>{caption}</span>
    </DieDiv>
  );
}
