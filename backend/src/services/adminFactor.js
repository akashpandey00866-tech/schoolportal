const mongoose = require('mongoose');
const crypto = require('node:crypto');
const OTPAuth = require('otpauth');
const QR = require('qrcode');
const {recordAudit} = require('./auditService');
const {isMongoConnected} = require('../config/database');

const factors = () => mongoose.connection.db.collection('adminFactors');
const administrative = user => user?.isOwner || ['admin','super_admin'].includes(user?.role);
const digest = code => crypto.createHash('sha256').update(code).digest('hex');
const normalize = value => typeof value==='string' ? value.normalize('NFKC').toUpperCase().replace(/[\s-]/g,'') : '';
// Keep legacy enrollments readable on their original server. New deployments
// can share a dedicated factor key without sharing token signing credentials.
const sharedKeyReady = () => /^[0-9a-f]{64}$/i.test(process.env.ADMIN_FACTOR_KEY || '');
const validKey = () => process.env.ADMIN_FACTOR_KEY ? sharedKeyReady() : (process.env.JWT_SECRET || '').length >= 32;
function encryptionKey(id,shared) {
  if (shared ? !sharedKeyReady() : (process.env.JWT_SECRET || '').length < 32) throw Error('Missing factor key');
  const key=shared ? Buffer.from(process.env.ADMIN_FACTOR_KEY,'hex') : Buffer.from(process.env.JWT_SECRET);
  return crypto.hkdfSync('sha256',key,Buffer.from(String(id)),Buffer.from('school/admin-totp/v1'),32);
}
function seal(id,secret) {
  const shared=sharedKeyReady();
  const iv=crypto.randomBytes(12);
  const cipher=crypto.createCipheriv('aes-256-gcm',encryptionKey(id,shared),iv);
  const data=Buffer.concat([cipher.update(secret,'utf8'),cipher.final()]);
  return (shared?'v2:':'')+[iv,data,cipher.getAuthTag()].map(b=>b.toString('base64')).join('.');
}
function open(id,payload) {
  const shared=payload.startsWith('v2:');
  const [iv,data,tag]=(shared?payload.slice(3):payload).split('.').map(v=>Buffer.from(v,'base64'));
  const cipher=crypto.createDecipheriv('aes-256-gcm',encryptionKey(id,shared),iv);
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(data),cipher.final()]).toString('utf8');
}
function totp(secret,email) {
  return new OTPAuth.TOTP({issuer:'School Portal',label:email,algorithm:'SHA1',digits:6,period:30,secret:OTPAuth.Secret.fromBase32(secret)});
}
async function required(req) {
  if (!administrative(req.user) || !isMongoConnected()) return false;
  const row=await factors().findOne({_id:req.user._id,enabled:true},{projection:{version:1}});
  return Boolean(row && row.version!==req.factorVersion);
}
function permitted(req,res,next) {
  if (!administrative(req.user)) return res.status(403).json({success:false,message:'Admin access required.'});
  if (!isMongoConnected() || !req.deviceSession) return res.status(503).json({success:false,message:'Secure session storage is unavailable.'});
  next();
}
const wrap = fn => async (req,res)=>{
  res.set('Cache-Control','no-store');
  try { await fn(req,res); }
  catch {
    const reference=crypto.randomUUID();
    console.error('Admin verification unavailable',{reference});
    res.status(503).json({success:false,errorCode:'ADMIN_FACTOR_UNAVAILABLE',reference,message:'Verification unavailable.'});
  }
};
const status=wrap(async(req,res)=>{
  const row=await factors().findOne({_id:req.user._id},{projection:{enabled:1}});
  res.json({success:true,enabled:Boolean(row?.enabled),available:validKey()});
});
const setup=wrap(async(req,res)=>{
  if (!validKey()) return res.status(503).json({success:false,message:'The server needs a stable encryption key before setup.'});
  if (Date.now()-req.signedInAt>600000 || !req.signedInAt)
    return res.status(403).json({success:false,message:'Sign out and sign in again to set up two-step verification.'});
  const id=req.user._id;
  const secret=new OTPAuth.Secret({size:20}).base32;
  const qr=await QR.toDataURL(totp(secret,req.user.email).toString(),{margin:2,width:240});
  try {
    await factors().updateOne({_id:id,enabled:{$ne:true}},{$set:{
      enabled:false,sealed:seal(id,secret),session:req.deviceSession,version:crypto.randomUUID(),
      pendingUntil:new Date(Date.now()+600000),attempts:0,lockedUntil:new Date(0),
    }},{upsert:true});
  } catch(e) {
    if (e.code===11000) return res.status(409).json({success:false,message:'Verification is already enabled.'});
    throw e;
  }
  res.json({success:true,qr,secret});
});
const verify=wrap(async(req,res)=>{
  const id=req.user._id;
  const code=normalize(req.body?.code);
  const action=req.body?.action;
  const deny=()=>res.status(400).json({success:false,message:'Code invalid, already used or expired. Try a new code.'});
  if (!['enable','verify','disable'].includes(action) || !/^(?:[0-9]{6}|[0-9A-F]{20})$/.test(code)) return deny();
  const row=await factors().findOne({_id:id});
  const pending=action==='enable';
  if (!row || pending===row.enabled || (pending && (row.session!==req.deviceSession || row.pendingUntil<=new Date()))) return deny();
  if (action==='disable' && req.factorVersion!==row.version) return deny();
  // A different server key cannot validate this enrollment. Do not charge an
  // attempt for a configuration failure. Backup verification stays independent.
  let authenticator;
  if (code.length===6) {
    try {
      authenticator=totp(open(id,row.sealed),req.user.email);
    } catch {
      const reference=crypto.randomUUID();
      console.error('Admin factor could not be opened',{reference});
      return res.status(503).json({success:false,errorCode:'ADMIN_FACTOR_KEY_UNAVAILABLE',reference});
    }
  }
  const filter={_id:id,version:row.version,enabled:row.enabled};
  const now=Date.now();
  const claim=await factors().findOneAndUpdate({...filter,lockedUntil:{$lte:new Date(now)}},[
    {$set:{attempts:{$add:['$attempts',1]}}},
    {$set:{lockedUntil:{$cond:[{$gte:['$attempts',5]},new Date(now+600000),new Date(0)]},
      attempts:{$cond:[{$gte:['$attempts',5]},0,'$attempts']}}},
  ],{returnDocument:'after',includeResultMetadata:false});
  if (!claim) return res.status(429).json({success:false,message:'Too many attempts. Try again in 10 minutes.'});
  const update={$set:{attempts:0,lockedUntil:new Date(0)}};
  if (code.length===6) {
    const delta=authenticator.validate({token:code,timestamp:now,window:1});
    if (delta===null) return deny();
    const step=Math.floor(now/30000)+delta;
    filter.$or=[{lastStep:{$exists:false}},{lastStep:{$lt:step}}];
    update.$set.lastStep=step;
    // Rewrap only after a valid, unused TOTP on the original installation.
    // The atomic replay check also protects this migration.
    if(action!=='disable' && sharedKeyReady() && !row.sealed.startsWith('v2:')){
      update.$set.sealed=seal(id,authenticator.secret.base32);
    }
  } else {
    if (pending) return deny();
    filter.backups=digest(code);
    update.$pull={backups:digest(code)};
  }
  let recoveryCodes;
  if (pending) {
    recoveryCodes=Array.from({length:8},()=>crypto.randomBytes(10).toString('hex').toUpperCase());
    Object.assign(update.$set,{enabled:true,backups:recoveryCodes.map(digest)});
    update.$unset={pendingUntil:'',session:''};
  }
  if (action==='disable') {
    if (!(await factors().deleteOne(filter)).deletedCount) return deny();
  } else {
    if (!(await factors().updateOne(filter,update)).matchedCount) return deny();
    const granted=await mongoose.model('DeviceSession').updateOne(
      {_id:req.deviceSession,userId:id,revoked:false},{$set:{factorVersion:row.version}});
    if (!granted.matchedCount) return deny();
  }
  await recordAudit(req,{action:'ADMIN_2FA_'+action.toUpperCase(),module:'auth',entityType:'user',entityId:String(id)});
  if (action==='verify' && req.factorVersion!==row.version) {
    await recordAudit(req,{action:'USER_LOGIN',module:'auth',entityType:'user',entityId:String(id)});
  }
  res.json({success:true,recoveryCodes});
});
module.exports={status,setup,verify,permitted,required,administrative};
