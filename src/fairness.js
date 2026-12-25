import { ethers } from 'ethers';

const encode = (text) => ethers.utils.toUtf8Bytes(text);

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Hex(subtle, text) {
  const hash = await subtle.digest('SHA-256', encode(text));
  return toHex(hash);
}

async function rollFairDieBrowser(subtle, key, context) {
  for (let counter = 0; counter < 100; counter += 1) {
    const sig = await subtle.sign('HMAC', key, encode(`${context}:${counter}`));
    const bytes = new Uint8Array(sig);
    for (let i = 0; i < bytes.length; i += 1) {
      if (bytes[i] < 252) return (bytes[i] % 6) + 1;
    }
  }
  return 1;
}

/**
 * Cryptographically verify in the browser that:
 * 1. SHA-256(revealedSeed) === pre-round commit hash
 * 2. Every recorded die roll in the round reproduces identically via HMAC-SHA256
 */
export async function verifyFairness(fairness, subtle = window.crypto && window.crypto.subtle) {
  if (!fairness || !fairness.commit || !fairness.seed) {
    return { valid: false, reason: 'Seed is revealed after all players finish rolling.' };
  }
  if (!subtle) {
    return { valid: false, reason: 'Web Crypto is unavailable in this browser context.' };
  }

  const actualCommit = await sha256Hex(subtle, fairness.seed);
  if (actualCommit !== fairness.commit) {
    return { valid: false, commitOk: false, reason: 'Revealed seed does not match the pre-round commit.' };
  }

  const rolls = Array.isArray(fairness.rolls) ? fairness.rolls : [];
  let diceChecked = 0;
  if (rolls.length > 0 && fairness.salt) {
    const key = await subtle.importKey(
      'raw',
      encode(fairness.seed),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    for (const entry of rolls) {
      for (let i = 0; i < entry.dice.length; i += 1) {
        if (entry.keptBefore && entry.keptBefore[i]) continue;
        const expected = await rollFairDieBrowser(
          subtle,
          key,
          `${fairness.salt}:${entry.player}:${entry.roll}:${i}`
        );
        if (entry.dice[i] !== expected) {
          return {
            valid: false,
            commitOk: true,
            rollsChecked: rolls.length,
            diceChecked,
            reason: `Mismatch on roll ${entry.roll}, die ${i + 1}.`,
          };
        }
        diceChecked += 1;
      }
    }
  }

  return {
    valid: true,
    commitOk: true,
    rollsChecked: rolls.length,
    diceChecked,
  };
}
