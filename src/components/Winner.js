import React, { useEffect, useState } from 'react';
import { WinnerDiv } from '../styledComponents/WinnerDiv';
import { Button } from '../styledComponents/Button';
import { listNames, plural, shortAddress } from '../format';
import { verifyFairness } from '../fairness';

const nameFor = (player) => (address) => (address === player ? 'You' : shortAddress(address));

export function resultText(winners, score, player) {
  const names = winners.map(nameFor(player));
  if (winners.length > 1) return `${listNames(names)} tied with ${plural(score, 'point')}`;
  return `${names[0]} won with ${plural(score, 'point')}`;
}

function FairnessDetails({ fairness }) {
  const [status, setStatus] = useState(null);
  const commit = fairness ? fairness.commit : null;
  const seed = fairness ? fairness.seed : null;

  useEffect(() => {
    setStatus(null);
  }, [commit, seed]);

  if (!commit) return null;

  async function handleVerify() {
    setStatus({ checking: true });
    const result = await verifyFairness(fairness);
    setStatus(result);
  }

  return (
    <details className='fairness'>
      <summary>Provably fair roll proof</summary>
      <p>
        <span>Commit (SHA-256):</span> <code>{fairness.commit}</code>
      </p>
      {fairness.seed && (
        <>
          <p>
            <span>Revealed seed:</span> <code>{fairness.seed}</code>
          </p>
          <div className='verify-row'>
            <Button type='button' onClick={handleVerify} disabled={Boolean(status && status.checking)}>
              {status && status.checking ? 'Verifying…' : 'Verify rolls'}
            </Button>
            {status && !status.checking && (
              <span className={status.valid ? 'verified' : 'warning'} role='status'>
                {status.valid
                  ? status.diceChecked > 0
                    ? `Verified: commit and all ${plural(status.diceChecked, 'die roll')} match.`
                    : 'Verified: revealed seed matches the pre-round commit.'
                  : status.reason}
              </span>
            )}
          </div>
        </>
      )}
    </details>
  );
}

/** The result of the round that just ended. */
export default function Winner({ room, player }) {
  const { phase, lastRound, players, fairness } = room;
  if (phase === 'betting' && lastRound) {
    const best = lastRound.scores.find(({ address }) => address === lastRound.winners[0]);
    return (
      <WinnerDiv>
        <p>
          Last round: <strong>{resultText(lastRound.winners, best.score, player)}</strong>
        </p>
        <FairnessDetails fairness={lastRound.fairness} />
      </WinnerDiv>
    );
  }
  if (phase !== 'payout' || room.winners.length === 0) return null;
  const best = players.find(({ address }) => address === room.winners[0]);
  return (
    <WinnerDiv className='big'>
      <h2>{resultText(room.winners, best.score, player)}</h2>
      {room.winners.length > 1 && <p>The pot splits evenly between tied winners.</p>}
      <FairnessDetails fairness={fairness} />
    </WinnerDiv>
  );
}
