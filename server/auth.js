const { createHmac, randomBytes, timingSafeEqual } = require('crypto');
const { ethers } = require('ethers');

// Set SESSION_SECRET to keep players signed in across server restarts
const SECRET = process.env.SESSION_SECRET || randomBytes(32).toString('hex');
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

const hash = (text) => createHmac('sha256', SECRET).update(text).digest('hex');

const newChallenge = () =>
  'Sign in to Threes.\n\n' +
  'This proves the wallet is yours. It is free and does not move any funds.\n\n' +
  `Code: ${randomBytes(16).toString('hex')}`;

/** The address that signed the challenge, or null if the signature is unusable. */
function signerOf(challenge, signature) {
  try {
    return ethers.utils.verifyMessage(challenge, signature);
  } catch (error) {
    return null;
  }
}

function createToken(address, now = Date.now()) {
  const body = `${address}.${now + SESSION_MS}`;
  return `${body}.${hash(body)}`;
}

/** The address a token belongs to, or null if it is forged or expired. */
function readToken(token, now = Date.now()) {
  const [address, expires, mac] = String(token).split('.');
  const expected = Buffer.from(hash(`${address}.${expires}`));
  const given = Buffer.from(mac || '');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return Number(expires) > now ? address : null;
}

module.exports = { newChallenge, signerOf, createToken, readToken };
