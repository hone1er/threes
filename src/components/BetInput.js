import React, { useState } from 'react';
import { ethers } from 'ethers';
import { EthInput } from '../styledComponents/EthInput';
import { PrimaryBtn } from '../styledComponents/PrimaryBtn';
import { formatEth, parseBet } from '../format';
import { useGame } from './GameProvider';

export default function BetInput({ stake }) {
  const { placeBet, setNotice } = useGame();
  const [text, setText] = useState('0.001');
  const tableStake = ethers.BigNumber.from(stake || '0');

  if (!tableStake.isZero()) {
    return (
      <EthInput
        onSubmit={(event) => {
          event.preventDefault();
          placeBet(tableStake);
        }}
      >
        <PrimaryBtn type='submit'>Match bet ({formatEth(tableStake)})</PrimaryBtn>
        <p>Everyone bets the same amount each round.</p>
      </EthInput>
    );
  }

  function handleSubmit(event) {
    event.preventDefault();
    const wei = parseBet(text);
    if (!wei) setNotice('Enter a bet above 0, for example 0.001.');
    else placeBet(wei);
  }

  return (
    <EthInput onSubmit={handleSubmit}>
      <label htmlFor='bet'>Table bet</label>
      <div className='row'>
        <div className='field'>
          <input
            id='bet'
            value={text}
            onChange={(event) => setText(event.target.value)}
            inputMode='decimal'
            autoComplete='off'
          />
          <span>ETH</span>
        </div>
        <PrimaryBtn type='submit'>Place bet</PrimaryBtn>
      </div>
      <p>The first bet sets the stake for everyone this round.</p>
    </EthInput>
  );
}
