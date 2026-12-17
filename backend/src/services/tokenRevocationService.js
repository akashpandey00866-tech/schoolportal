const crypto = require('crypto');
const jwt = require('jsonwebtoken');

// In-memory revocation state for local JWT fallback mode. Tokens are short-lived
// (default 24h), so entries are purged lazily once they can no longer verify.
const revokedTokenHashes = new Map(); // sha256(raw token) -> expiresAtMs
const userRevocations = new Map(); // user key -> revokedAtMs (ms precision)
const TOKEN_RETENTION_MS = 25 * 60 * 60 * 1000;
const MAX_REVOKED_TOKENS = 10000;

function tokenHash(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

function cleanupExpired(now = Date.now()) {
  for (const [hash, expiresAt] of revokedTokenHashes.entries()) {
    if (!expiresAt || expiresAt <= now) revokedTokenHashes.delete(hash);
  }
  for (const [key, revokedAt] of userRevocations.entries()) {
    if (!revokedAt || revokedAt + TOKEN_RETENTION_MS <= now) userRevocations.delete(key);
  }
}

function pruneOldestIfNeeded() {
  while (revokedTokenHashes.size > MAX_REVOKED_TOKENS) {
    const oldestKey = revokedTokenHashes.keys().next().value;
    if (!oldestKey) break;
    revokedTokenHashes.delete(oldestKey);
  }
}

function decodeToken(token) {
  try {
    const decoded = jwt.decode(token);
    return decoded && typeof decoded === 'object' ? decoded : null;
  } catch (_) {
    return null;
  }
}

function revokeToken(token) {
  if (!token || typeof token !== 'string') return false;
  cleanupExpired();
  const decoded = decodeToken(token);
  const expMs = decoded && typeof decoded.exp === 'number' ? decoded.exp * 1000 : Date.now() + TOKEN_RETENTION_MS;
  revokedTokenHashes.set(tokenHash(token), expMs);
  pruneOldestIfNeeded();
  return true;
}

function normalizeUserKeys({ uid, firebaseUid, email } = {}) {
  const keys = [];
  if (uid) keys.push(`uid:${String(uid)}`);
  if (firebaseUid) keys.push(`uid:${String(firebaseUid)}`);
  if (email) keys.push(`email:${String(email).toLowerCase().trim()}`);
  return [...new Set(keys.filter((k) => !k.endsWith(':')))];
}

function revokeAllTokensForUser(identity = {}) {
  const keys = normalizeUserKeys(identity);
  if (keys.length === 0) return false;
  cleanupExpired();
  const revokedAt = Date.now();
  for (const key of keys) {
    userRevocations.set(key, revokedAt);
  }
  return true;
}

function isTokenRevoked(decodedToken, rawToken = null) {
  cleanupExpired();
  if (rawToken) {
    const expiresAt = revokedTokenHashes.get(tokenHash(rawToken));
    if (expiresAt && expiresAt > Date.now()) return true;
  }
  if (!decodedToken || typeof decodedToken !== 'object') return false;

  const keys = normalizeUserKeys({
    uid: decodedToken.uid || decodedToken.sub,
    email: decodedToken.email,
  });
  if (keys.length === 0) return false;

  const issuedAtMs =
    typeof decodedToken.issuedAtMs === 'number'
      ? decodedToken.issuedAtMs
      : typeof decodedToken.iat === 'number'
        ? decodedToken.iat * 1000
        : null;
  if (issuedAtMs === null) return false;

  const now = Date.now();
  for (const key of keys) {
    const revokedAt = userRevocations.get(key);
    if (revokedAt && revokedAt + TOKEN_RETENTION_MS > now && issuedAtMs <= revokedAt) {
      return true;
    }
  }
  return false;
}

function clearTokenRevocations() {
  revokedTokenHashes.clear();
  userRevocations.clear();
}

function getRevocationStats() {
  cleanupExpired();
  return {
    revokedTokens: revokedTokenHashes.size,
    revokedUsers: userRevocations.size,
  };
}

module.exports = {
  revokeToken,
  revokeAllTokensForUser,
  isTokenRevoked,
  clearTokenRevocations,
  getRevocationStats,
  TOKEN_RETENTION_MS,
};
