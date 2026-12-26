const { db } = require('../config/firebase');
const { isMongoConnected } = require('../config/database');
const BlockedIp = require('../models/BlockedIp');
const { normalizeIp } = require('../utils/clientIp');

const cache = new Map();
const CACHE_MS = 5000;
const MAX_CACHE = 1000;

async function isBlocked(value) {
  const ip = normalizeIp(value);
  if (!ip) return false;
  const cached = cache.get(ip);
  if (cached && cached.until > Date.now()) return cached.active;
  let active;
  if (isMongoConnected()) {
    active = Boolean(await BlockedIp.exists({ _id: ip, active: true }));
  } else {
    const snap = await db.collection('blockedIps').doc(ip).get();
    active = Boolean(snap.exists && snap.data().active);
  }
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(ip, { active, until: Date.now() + CACHE_MS });
  return active;
}

async function setBlocked(ip, active, reason, actor) {
  const entry = { active, reason: active ? reason : '', changedBy: actor, changedAt: new Date().toISOString() };
  if (isMongoConnected()) {
    if (active) await BlockedIp.updateOne({ _id: ip }, { $set: entry }, { upsert: true });
    else await BlockedIp.deleteOne({ _id: ip });
  } else if (active) await db.collection('blockedIps').doc(ip).set(entry, { merge: true });
  else await db.collection('blockedIps').doc(ip).delete();
  cache.delete(ip);
}

async function listBlocked() {
  if (isMongoConnected()) {
    const rows = await BlockedIp.find({ active: true }).sort({ changedAt: -1 }).limit(200).lean();
    return rows.map((row) => ({ ...row, ip: row._id }));
  }
  const snap = await db.collection('blockedIps').where('active', '==', true).get();
  return snap.docs.map((doc) => ({ ip: doc.id, ...doc.data() })).sort((a, b) => String(b.changedAt).localeCompare(String(a.changedAt))).slice(0, 200);
}

module.exports = { isBlocked, setBlocked, listBlocked };
