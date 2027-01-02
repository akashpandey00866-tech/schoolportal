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


const PAGE_SIZE = 200;
async function blockedPage(requestedPage, recentIps) {
  const mongo = isMongoConnected();
  const active = {active:true};
  let rows;
  if (!mongo) {
    const snap = await db.collection('blockedIps').where('active','==',true).get();
    rows = snap.docs.map(doc=>({ip:doc.id,...doc.data()}))
      .sort((a,b)=>String(b.changedAt).localeCompare(String(a.changedAt)) || a.ip.localeCompare(b.ip));
  }
  const total = mongo ? await BlockedIp.countDocuments(active) : rows.length;
  const pages = Math.max(1,Math.ceil(total/PAGE_SIZE));
  const page = Math.min(requestedPage,pages);
  const offset = (page-1)*PAGE_SIZE;
  const entries = mongo
    ? (await BlockedIp.find(active).sort({changedAt:-1,_id:1}).skip(offset).limit(PAGE_SIZE).lean())
      .map(row=>({...row,ip:row._id}))
    : rows.slice(offset,offset+PAGE_SIZE);
  // An older block must not appear as allowed just because it is on another page.
  const matched = mongo && pages>1 && recentIps.length
    ? await BlockedIp.distinct('_id',{active:true,_id:{$in:recentIps}})
    : (rows || entries).map(row=>row.ip);
  return {entries,total,page,pages,matched:new Set(matched)};
}

async function listBlocked() {
  return (await blockedPage(1,[])).entries;
}
module.exports = { isBlocked, setBlocked, listBlocked, blockedPage };
