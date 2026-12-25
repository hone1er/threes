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
            adds its face value.
          </p>
          <ol>
            <li>Everyone places a bet. The round starts when the last bet is in.</li>
            <li>On your turn, roll all five dice.</li>
            <li>Keep at least one die, or as many as you like. Kept dice are locked in.</li>
            <li>Roll the rest and keep again, until you have kept all five.</li>
            <li>When everyone has played, the pot is paid out and you can bet again.</li>
          </ol>
          <p>The perfect score is 0: five threes.</p>
        </Modal>
      )}
    </>
  );
}
