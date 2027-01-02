const mongoose = require('mongoose');
const { recordAudit } = require('./auditService');
const AuditLog = require('../models/AuditLog');
const { User } = require('../models/User');
const { isMongoConnected } = require('../config/database');

const MINUTE = 60000;
const IDLE = 30 * MINUTE;
const ACTIVE = 5 * MINUTE;
const policy = () => mongoose.connection.db.collection('loginpolicy');
const history = () => mongoose.connection.db.collection('presencehistory');
const singleton = { _id:'school' };
const live = { $filter:{ input:'$slots', as:'slot', cond:{ $gt:['$$slot.until','$$NOW'] } } };
const accounts = { $map:{ input:live, as:'slot', in:'$$slot.user' } };
const seats = { $map:{ input:{ $filter:{ input:live, as:'s', cond:{ $not:['$$s.exempt'] } } },
  as:'s', in:'$$s.user' } };
const distinct = expression => ({ $size:{ $setUnion:[expression,[]] } });

async function ensurePolicy() {
  try {
    await policy().updateOne(singleton,{ $setOnInsert:{ limit:0, slots:[] } },{upsert:true});
  } catch (error) { if (error.code !== 11000) throw error; }
}

// Compare and reserve in ONE MongoDB update across all backend processes.
// The same account may have multiple devices without taking another seat.
async function reserve(user, id, seen, expiry) {
  const uid = String(user._id);
  const slot = { user:uid, id, seen, until:new Date(Math.min(+expiry,+seen+IDLE)), exempt:Boolean(user.isOwner) };
  const filter = { ...singleton, $expr:{ $or:[
    slot.exempt, { $eq:['$limit',0] }, { $in:[uid,seats] }, { $lt:[distinct(seats),'$limit'] },
  ] } };
  const pipeline = [{ $set:{ slots:{ $concatArrays:[
    { $filter:{ input:live, as:'s', cond:{ $ne:['$$s.id',id] } } }, [slot],
  ] } } }];
  let result = await policy().updateOne(filter,pipeline);
  if (!result.matchedCount) {
    await ensurePolicy();
    result = await policy().updateOne(filter,pipeline);
  }
  return result.matchedCount === 1;
}
async function release(id) {
  await policy().updateOne(singleton,{ $pull:{slots:{id}} });
}
function maintenance(res) {
  return res.status(503).set('Retry-After','60').json({success:false,errorCode:'LOGIN_LIMIT_REACHED',
    message:'Website is under maintenance. Please try again in a few minutes.'});
}
async function current() {
  const [info] = await policy().aggregate([{ $match:singleton },{ $project:{
    _id:0, limit:1, used:distinct(seats), signedIn:distinct(accounts),
    active:distinct({ $map:{ input:{ $filter:{input:live,as:'s',cond:{ $gt:['$$s.seen',{ $subtract:['$$NOW',ACTIVE] }] } } },
      as:'s',in:'$$s.user' } }),
  } }]).toArray();
  const row = info || {limit:0,used:0,signedIn:0,active:0};
  row.inactive = row.signedIn-row.active;
  return row;
}
async function sample() {
  const minute = Math.floor(Date.now()/MINUTE);
  const row = await current();
  const at = new Date(minute*MINUTE);
  await history().updateOne({_id:minute},{$set:{...row,at}},{upsert:true});
  return row;
}
let timer;
async function start() {
  if (timer) return;
  await ensurePolicy();
  await history().createIndex({at:1},{expireAfterSeconds:7*86400});
  const tick = () => sample().catch(()=>console.warn('[Presence] Snapshot unavailable.'));
  timer = setInterval(tick,MINUTE);
  timer.unref();
  await tick();
}
async function report(req,res,next) {
  if (!isMongoConnected()) return res.status(503).json({success:false,message:'MongoDB required.'});
  try {
    const at = req.query.at ? new Date(req.query.at) : new Date();
    if (!Number.isFinite(+at) || +at>Date.now()+MINUTE || +at<Date.now()-7*86400000) {
      return res.status(400).json({success:false,message:'Choose a time within the last seven days.'});
    }
    const minute = Math.floor(+at/MINUTE);
    const [now, past, total, failed] = await Promise.all([
      current(),
      history().find({_id:{$gte:minute-59,$lte:minute}}).sort({_id:1}).toArray(),
      User.countDocuments({isActive:true}),
      AuditLog.countDocuments({action:'LOGIN_FAILED',createdAt:{$gte:new Date(Date.now()-10*MINUTE)}}),
    ]);
    res.json({success:true,data:{...now,total,failed,past,minute}});
  } catch (error) { next(error); }
}
async function update(req,res,next) {
  if (!isMongoConnected()) return res.status(503).json({success:false,message:'MongoDB required.'});
  const limit=req.body?.limit;
  if (!Number.isSafeInteger(limit) || limit<0 || limit>10000)
    return res.status(400).json({success:false,message:'Enter a whole number from 0 to 10000.'});
  try {
    await ensurePolicy();
    const before = await policy().findOneAndUpdate(singleton,{$set:{limit}},
      {projection:{limit:1},includeResultMetadata:false,returnDocument:'before'});
    await recordAudit(req,{action:'LOGIN_LIMIT_CHANGED',module:'settings',entityType:'loginPolicy',
      entityId:'school',previousValues:{limit:before.limit},newValues:{limit}});
    res.json({success:true,limit});
  } catch(error) {next(error);}
}
module.exports = { reserve,release,maintenance,report,update,start,sample,current,IDLE };
