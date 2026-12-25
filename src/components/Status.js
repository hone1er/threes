import React from 'react';
import { MdClose } from 'react-icons/md';
import { ETHERSCAN } from '../constants';
import { useGame } from './GameProvider';
import { NoticeDiv, TxDiv } from '../styledComponents/StatusDiv';

const stages = {
  wallet: 'Confirm it in your wallet.',
  mining: 'Waiting for Sepolia to confirm it. This often takes 15 to 30 seconds.',
  syncing: 'Almost there. Updating the game.',
};

/** What the wallet or the network is doing right now. */
export function TxStatus() {
  const { tx } = useGame();
  if (!tx) return null;
  return (
    <TxDiv role='status'>
      <span className='spinner' aria-hidden='true' />
      <div>
        <strong>
          {tx.title}
          {tx.steps > 1 && ` (${tx.step} of ${tx.steps})`}
        </strong>
        <p>
          {stages[tx.stage]}{' '}
          {tx.hash && (
            <a href={`${ETHERSCAN}/tx/${tx.hash}`} target='_blank' rel='noopener noreferrer'>
              View on Etherscan
            </a>
          )}
        </p>
      </div>
    </TxDiv>
  );
}

/** Errors, and a warning while the connection is down. */
export function Notice() {
  const { notice, setNotice, online, checked } = useGame();
  return (
    <>
      {!online && checked && (
        <NoticeDiv role='status'>
          <p>Connection lost. Reconnecting to the game…</p>
        </NoticeDiv>
      )}
      {notice && (
        <NoticeDiv role='alert'>
          <p>{notice}</p>
          <button type='button' onClick={() => setNotice(null)} aria-label='Dismiss'>
            <MdClose />
          </button>
        </NoticeDiv>
      )}
    </>
  );
}
