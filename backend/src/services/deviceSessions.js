const mongoose = require('mongoose');
const { createHash } = require('node:crypto');
const { activityDevice } = require('../utils/activityDevice');
const { recordAudit } = require('./auditService');

const capacity = require('./loginCapacity');
const schema = new mongoose.Schema({
  _id: String,
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  device: String,
  firstSeen: Date,
  lastSeen: Date,
  expires: Date,
  purgeAt: Date,
  revoked: { type: Boolean, default: false },
  firebase: Boolean,
  factorVersion: String,
}, { versionKey: false });
schema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });
schema.index({ userId: 1, revoked: 1, lastSeen: -1 });
const Session = mongoose.model('DeviceSession', schema);

// Firebase refreshes ID tokens within a sign-in. Use the verified auth_time
// so that a refresh cannot bring a signed-out session back.
async function checkSession(req, claims, raw, firebase) {
  const userId = req.user._id;
  const key = firebase ? claims.auth_time : (claims.jti || raw);
  if (!userId || (firebase && !Number.isFinite(key))) return false;
  const _id = createHash('sha256').update(JSON.stringify([String(userId), firebase, key])).digest('hex');
  const now = new Date();
  const expires = new Date(claims.exp * 1000);
  const filter = { _id, userId };
  // _id is derived from a verified credential and the MongoDB user id.
  // Use the driver here to avoid hydrating a document for every API call.
  const sessions = Session.collection;
  let row = await sessions.findOne(filter);
  if (!row) {
    if (!await capacity.reserve(req.user,_id,now,expires)) {
      req.capacityFull = true;
      return false;
    }
    const device = activityDevice(req.headers['user-agent'], req.headers['sec-ch-ua-mobile']);
    const purgeAt = firebase ? new Date(+expires + 30 * 86400000) : expires;
    try {
      row = { ...filter, device, firstSeen:now, lastSeen:now, expires, purgeAt, firebase, revoked:false };
      await sessions.insertOne(row);
    } catch (error) {
      if (error.code !== 11000) {
        await capacity.release(_id);
        throw error;
      }
      row = await sessions.findOne(filter);
    }
  }
  if (!row || row.revoked) return false;
  if (now - row.lastSeen >= capacity.IDLE) {
    await revoke(req,_id);
    return false;
  }
  const background = ['/api/operations','/api/presence','/api/auth/me','/api/activity/events'].includes(req.originalUrl?.split('?')[0]);
  const touch = !background && now - row.lastSeen >= 60000;
  if (touch || expires > row.expires) {
    const update = touch ? {lastSeen:now,expires} : {expires};
    if (firebase) update.purgeAt = new Date(+expires + 30 * 86400000);
    const result = await Session.updateOne({ ...filter, revoked: false }, { $max: update });
    if (!result.matchedCount) return false;
    if (!await capacity.reserve(req.user,_id,touch ? now : row.lastSeen,expires)) {
      req.capacityFull=true;
      await revoke(req,_id);
      return false;
    }
  }
  req.deviceSession = _id;
  req.factorVersion = row.factorVersion;
  req.signedInAt = (firebase ? claims.auth_time : claims.iat) * 1000;
  return true;
}

async function revoke(req, id) {
  // A Firebase refresh credential can outlive its ID token. Keep its
  // revocation marker until the account is removed.
  const previous = await Session.findOneAndUpdate({ _id:id, userId:req.user._id, revoked:false },
    [{ $set: { revoked:true, purgeAt:{ $cond:['$firebase','$$REMOVE','$expires'] } } }],
    { updatePipeline:true }).lean();
  if (previous) await capacity.release(id);
  return previous;
}

async function list(req,res,next) {
  try {
    if (!req.deviceSession) return res.status(503).json({success:false});
    const rows = await Session.find({userId:req.user._id, revoked:false, lastSeen:{$gt:new Date(Date.now()-capacity.IDLE)}, expires:{$gt:new Date()}})
      .select('device firstSeen lastSeen').sort({lastSeen:-1}).limit(50).lean();
    return res.json({success:true,data:rows.map(({_id,...row})=>({...row,id:_id,current:_id===req.deviceSession}))});
  } catch (error) { next(error); }
}

async function remove(req,res,next) {
  try {
    const id = req.params.id;
    if (!req.deviceSession || !/^[a-f0-9]{64}$/.test(id) || id === req.deviceSession ||
        !await revoke(req,id)) return res.status(404).json({success:false});
    await recordAudit(req,{ action:'DEVICE_SIGN_OUT', module:'auth', entityType:'user', entityId:req.user.id });
    return res.json({success:true});
  } catch (error) { next(error); }
}
module.exports = { checkSession, revoke, list, remove };
