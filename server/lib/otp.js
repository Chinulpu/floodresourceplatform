// Demonstration one-time passwords for account verification.
//
// No SMS or email provider is connected: the code is returned to the client and
// shown on screen, labelled as a demo. The store is in memory and per-process,
// which is acceptable for a single-instance teaching deployment. Replace
// `deliver` with a real provider and move the map to Redis before production.
const crypto = require('crypto');

const TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const pending = new Map();

function normalize(email) {
  return String(email || '').trim().toLowerCase();
}

function issueOtp(email) {
  const key = normalize(email);
  if (!key) throw new Error('An email address is required.');

  // Pressing "Send code" twice must not silently invalidate the code the user
  // is already typing. While a code is still valid we resend that same code.
  const existing = pending.get(key);
  if (existing && Date.now() < existing.expiresAt) {
    return {
      code: existing.code,
      expiresInSeconds: Math.round((existing.expiresAt - Date.now()) / 1000),
      reused: true,
    };
  }

  const code = String(crypto.randomInt(100000, 1000000));
  pending.set(key, { code, expiresAt: Date.now() + TTL_MS, attempts: 0 });
  return { code, expiresInSeconds: Math.round(TTL_MS / 1000), reused: false };
}

/**
 * Returns 'ok', 'missing', 'expired' or 'invalid' so the caller can decide how
 * strict to be. Registration treats anything other than 'ok' as a rejection.
 */
function checkOtp(email, code) {
  const key = normalize(email);
  const entry = pending.get(key);
  if (!entry) return 'missing';
  if (Date.now() > entry.expiresAt) {
    pending.delete(key);
    return 'expired';
  }
  entry.attempts += 1;
  if (entry.attempts > MAX_ATTEMPTS) {
    pending.delete(key);
    return 'expired';
  }
  if (String(code || '').trim() !== entry.code) return 'invalid';
  pending.delete(key);
  return 'ok';
}

function clearOtp(email) {
  pending.delete(normalize(email));
}

module.exports = { issueOtp, checkOtp, clearOtp, OTP_TTL_SECONDS: Math.round(TTL_MS / 1000) };
