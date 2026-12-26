'use strict';

// A bounded, per-process early warning. Durable event records are written by
// auditService; these counters intentionally do not claim cluster-wide coverage.
const WINDOW_MS = 10 * 60 * 1000;
const MAX_KEYS = 10000;
const counts = new Map();
const rules = {
  LOGIN_FAILED: 'failed_login', LOGIN_FAILED_NO_HASH: 'failed_login',
  ACCESS_DENIED: 'access_denied',
  RESET_LINK_RESEND_COOLDOWN: 'reset_cooldown', OTP_RESEND_COOLDOWN: 'reset_cooldown',
  OTP_VERIFY_FAILED: 'otp_failed',
};

function observe(action, ip, now = Date.now()) {
  const rule = rules[action];
  if (!rule || !ip) return null;
  const key = `${rule}|${ip}`;
  let bucket = counts.get(key);
  if (!bucket || now - bucket.start >= WINDOW_MS || now < bucket.start) {
    if (!bucket && counts.size >= MAX_KEYS) counts.delete(counts.keys().next().value);
    bucket = { start: now, count: 0 };
    counts.set(key, bucket);
  }
  bucket.count += 1;
  return bucket.count === 5 ? { rule, count: bucket.count, windowMinutes: 10 } : null;
}

module.exports = { observe };
