const { createHmac, randomBytes, scryptSync, timingSafeEqual } = require('crypto');
const { ethers } = require('ethers');

// Set SESSION_SECRET to keep players signed in across server restarts
const SECRET = process.env.SESSION_SECRET || randomBytes(32).toString('hex');
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const CHALLENGE_MS = 5 * 60 * 1000;

const hash = (text) => createHmac('sha256', SECRET).update(text).digest('hex');

function newChallenge(now = Date.now()) {
  const issuedAt = new Date(now).toISOString();
  const expiresAt = now + CHALLENGE_MS;
  const nonce = randomBytes(16).toString('hex');
  const message =
    'Sign in to Threes.\n\n' +
    'This proves the wallet is yours. It is free and does not move any funds.\n\n' +
    `Issued At: ${issuedAt}\n` +
    `Code: ${nonce}`;
  return { message, expiresAt };
}

/** The address that signed an unexpired challenge, or null if invalid/expired. */
function signerOf(challenge, signature, now = Date.now()) {
  const message = typeof challenge === 'string' ? challenge : challenge && challenge.message;
  const expiresAt = typeof challenge === 'object' && challenge ? challenge.expiresAt : null;
  if (!message || (expiresAt && now > expiresAt)) return null;
  try {
    return ethers.utils.verifyMessage(message, signature);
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

/** Salted scrypt hash for private room passwords so plaintext is never retained. */
function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(String(password), salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

/** Constant-time password verification against a hashPassword() output. */
function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const [salt, hex] = stored.split(':');
  if (!salt || !hex) return false;
  const expected = Buffer.from(hex, 'hex');
  const actual = scryptSync(password, salt, expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

module.exports = {
  CHALLENGE_MS,
  newChallenge,
  signerOf,
  createToken,
  readToken,
  hashPassword,
  verifyPassword,
};
