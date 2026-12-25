import React, { useState } from 'react';
import Modal from './Modal';
import { Button } from '../styledComponents/Button';
import rulesImage from '../styledComponents/images/rules(1).jpg';

export default function Rules({ label = 'Rules' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>{label}</Button>
      {open && (
        <Modal title='How to play' onClose={() => setOpen(false)}>
          <img src={rulesImage} alt='' width='1504' height='516' className='rules-image' />
          <p>
            <strong>The lowest score wins the pot.</strong> Threes count as zero. Every other die
            adds its face value. Ties split the pot evenly.
          </p>
          <ol>
            <li>Invite 1 to 7 friends (2–8 players total). The first bet sets the table stake and everyone else matches it.</li>
            <li>Once every seated player has matched the bet, the round starts automatically.</li>
            <li>On your turn, roll all five dice (press Space or click Roll).</li>
            <li>Keep at least one die each roll (press 1–5 or click dice). Kept dice are locked in.</li>
            <li>When everyone finishes, any player triggers the on-chain payout and the next round opens right away.</li>
          </ol>
          <p>
            The perfect score is 0: five threes. Every round is provably fair and protected by an
            on-chain timeout refund if a round is ever left unsettled.
          </p>
        </Modal>
      )}
    </>
  );
}
