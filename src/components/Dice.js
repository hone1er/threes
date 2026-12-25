import React from 'react';
import { DiceDiv } from '../styledComponents/DiceDiv';
import Die from './Die';

/** The five dice of whoever's turn it is. */
export default function Dice({ hand, selected, onToggle, isMyTurn }) {
  const isRolled = hand.rolls > 0;

  function stateOf(index) {
    if (hand.kept[index]) return 'kept';
    if (!isRolled) return 'blank';
    return selected.includes(index) ? 'selected' : 'live';
  }

  return (
    <DiceDiv role='group' aria-label='Dice'>
      {hand.dice.map((value, index) => (
        <Die
          // A new key restarts the tumble for dice that were rolled again
          key={hand.kept[index] ? `${index}-kept` : `${index}-${hand.rolls}`}
          value={value}
          state={stateOf(index)}
          disabled={!isMyTurn || !isRolled || hand.kept[index]}
          onClick={() => onToggle(index)}
        />
      ))}
    </DiceDiv>
  );
}
