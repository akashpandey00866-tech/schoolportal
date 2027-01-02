process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
const crypto = require('node:crypto');
const { MongoMemoryServer } = require('mongodb-memory-server');

test('daily scheduler creates one private archive and verifies it on restart',async t=>{
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'portal-backup-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const {daily} = require('../src/services/scheduledBackup');
  const calls = [];
  const fake = async (cmd,file)=>{
    calls.push(cmd);
    if (cmd==='backup') await fs.writeFile(file,'dummy',{flag:'wx'});
    else assert.equal(await fs.readFile(file,'utf8'),'dummy');
  };
  const date = new Date('2026-12-10T12:00:00Z');
  await daily(dir,fake,date);
  await daily(dir,fake,date);
  await daily(dir,fake,new Date(+date+86400000));
  assert.deepEqual(calls,['backup','verify','verify','backup','verify']);
});

test('server metrics are restricted and session revocation is account scoped',async t=>{
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'portal-ops-'));
  const db = await MongoMemoryServer.create();
  process.env.MONGODB_DB_NAME='schoolportal_test_ops';
  process.env.MONGODB_URI=db.getUri(process.env.MONGODB_DB_NAME);
  process.env.LOCAL_DB_FILE=path.join(dir,'demo.json');
  process.env.JWT_SECRET=crypto.randomUUID()+crypto.randomUUID();
  let server;
  t.after(async()=>{
    if (server?.listening) {
      server.closeAllConnections();
      await new Promise(resolve=>server.close(resolve));
    }
    await require('mongoose').disconnect();
    await db.stop();
    await fs.rm(dir,{recursive:true,force:true});
  });
  const app = require('../src/server');
  const {connectMongoDB} = require('../src/config/database');
  const {User} = require('../src/models/User');
  const jwt = require('jsonwebtoken');
  const http = require('node:http');
  server = http.createServer(app);
  assert.equal(await connectMongoDB(),true);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url = 'http://127.0.0.1:'+server.address().port+'/api/';
  function token(uid) {
    return jwt.sign({uid,jti:crypto.randomUUID(),email:uid+'@example.test'},process.env.JWT_SECRET,{expiresIn:'1h'});
  }
  const request = (route,bearer,method='GET')=>fetch(url+route,{method,headers:{Authorization:'Bearer '+bearer}});
  for (const [uid,role] of [['head','super_admin'],['staff','teacher']]) {
    await User.create({firebaseUid:uid,email:uid+'@example.test',fullName:'Sample '+uid,role,isActive:true});
  }
  const head=token('head'), phone=token('head'), staff=token('staff');
  assert.equal((await request('operations',staff)).status,403);
  const metrics=await (await request('operations',head)).json();
  assert.ok(metrics.data.storage.collections>0);
  assert.ok(metrics.data.queries>0);
  assert.ok(!JSON.stringify(metrics).includes('@example.test'));
  const list=async key=>(await (await request('auth/devices',key)).json()).data;
  const phoneId=(await list(phone)).find(row=>row.current).id;
  assert.equal((await list(head)).length,2);
  assert.equal((await list(staff)).length,1);
  assert.equal((await request('auth/devices/'+phoneId,staff,'DELETE')).status,404);
  assert.equal((await request('auth/devices/'+phoneId,head,'DELETE')).status,200);
  assert.equal((await request('auth/me',phone)).status,401);
  assert.equal((await request('auth/me',head)).status,200);
  const capacity=require('../src/services/loginCapacity');
  const change = (key,limit)=>fetch(url+'presence',{method:'PUT',headers:{
    Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({limit})});
  assert.equal((await change(staff,1)).status,403);
  assert.equal((await change(head,-1)).status,400);
  const {signedIn} = await capacity.current();
  assert.equal(signedIn,2);
  assert.equal((await change(head,signedIn+1)).status,200);
  const candidates = ['one','two'];
  const password = crypto.randomUUID();
  const passwordHash = await require('bcryptjs').hash(password,5);
  for (const uid of candidates) await User.create({firebaseUid:uid,email:uid+'@example.test',fullName:'Sample '+uid,role:'student',isActive:true,passwordHash});
  const login = uid=>fetch(url+'auth/login',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({identifier:uid+'@example.test',password})});
  const attempts = await Promise.all(candidates.map(login));
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,503]);
  const blocked = attempts.findIndex(r=>r.status===503);
  const denial = await attempts[blocked].json();
  assert.equal(denial.errorCode,'LOGIN_LIMIT_REACHED');
  assert.match(denial.message,/maintenance/i);
  assert.equal(denial.token,undefined);
  assert.equal((await request('auth/me',token(candidates[blocked]))).status,503);
  const winner = await attempts[1-blocked].json();
  assert.equal((await request('auth/me',winner.token)).status,200);
  assert.equal((await request('auth/me',token('staff'))).status,200);
  await capacity.sample();
  const stats = (await (await request('presence',head)).json()).data;
  assert.equal(stats.used,3);
  assert.equal(stats.active,3);
  assert.equal(stats.past.at(-1).signedIn,3);
  assert.equal((await request('auth/logout',winner.token,'POST')).status,200);
  assert.equal((await login(candidates[blocked])).status,200);
  const dbHandle = require('mongoose').connection.db;
  await User.create({firebaseUid:'emergency',email:'emergency@example.test',fullName:'Emergency',isOwner:true,role:'super_admin',isActive:true});
  assert.equal((await request('auth/me',token('emergency'))).status,200);
  assert.equal((await capacity.current()).used,3);
  assert.equal((await change(head,1)).status,200);
  assert.equal((await request('auth/me',staff)).status,200);
  assert.equal((await login(candidates[1-blocked])).status,503);
  const headSession=(await list(head)).find(s=>s.current).id;
  const sixMinutesAgo=new Date(Date.now()-360000);
  await dbHandle.collection('loginpolicy').updateOne({'slots.id':headSession},
    { $set:{'slots.$.seen':sixMinutesAgo} });
  assert.equal((await capacity.current()).inactive,1);
  await dbHandle.collection('devicesessions').updateOne({_id:headSession},{$set:{lastSeen:new Date(Date.now()-31*60000)}});
  assert.equal((await request('auth/me',head)).status,401);
  assert.equal((await change(token('emergency'),0)).status,200);
  assert.equal((await request('daily-review',staff)).status,403);
  const inquiry=require('../src/models/AdmissionInquiry');
  await inquiry.collection.insertOne({status:'new',createdAt:new Date(Date.now()-26*3600000)});
  const review=await (await request('daily-review',token('emergency'))).json();
  assert.equal(review.data.waiting,1);
  assert.equal(review.data.trend.length,7);
  assert.ok(review.data.trend[6].accounts>=4);
  const config=require('../src/config/env');
  const google=require('../src/services/googleIdentity');
  const mock=t.mock.method(google,'verifyLocal',async ()=>({
    uid:'staff',email:'staff@example.test',email_verified:true,auth_time:50,exp:Math.floor(Date.now()/1000)+600,
  }));
  const sampleToken=[{alg:'RS256'},{sub:'fixture'}].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url')).join('.')+'.test';
  const previous=config.nodeEnv;
  try {
    config.nodeEnv='development';
    const signIn=await request('auth/session',sampleToken,'POST');
    assert.equal(signIn.status,200);
    assert.equal((await signIn.json()).user.role,'teacher');
    assert.equal((await request('auth/me',sampleToken)).status,200);
    for (const email of ['staff@example.test','unregistered@example.test']) {
      mock.mock.mockImplementation(async()=>({uid:'different',email,email_verified:true,auth_time:50,exp:Math.floor(Date.now()/1000)+600}));
      assert.equal((await request('auth/session',sampleToken,'POST')).status,403);
    }
  } finally { config.nodeEnv=previous; mock.mock.restore(); }
  const sessions=require('../src/services/deviceSessions');
  const req={user:{_id:(await User.findOne({firebaseUid:'head'}))._id},headers:{}};
  const claims={auth_time:100,exp:Math.floor(Date.now()/1000)+100};
  assert.equal(await sessions.checkSession(req,claims,'first',true),true);
  await sessions.revoke(req,req.deviceSession);
  assert.equal(await sessions.checkSession(req,{...claims,exp:claims.exp+80},'refresh',true),false);

  await User.create({firebaseUid:'secure',email:'secure@example.test',fullName:'Secure Admin',role:'admin',isActive:true,passwordHash});
  delete process.env.ADMIN_FACTOR_KEY;
  const secure=token('secure');
  const Notification=require('../src/models/Notification');
  const notice=await Notification.create({targetRole:'teacher',title:'Synthetic',message:'Fixture only'});
  const noticePath='notifications/'+notice.id;
  assert.equal((await request(noticePath,staff)).status,200);
  const forbidden=await request(noticePath,secure);
  assert.equal(forbidden.status,404);
  assert.equal((await request('notifications/bad-id',staff)).status,404);
  await Notification.deleteOne({_id:notice._id});
  const gone=await request(noticePath,staff);
  assert.equal(gone.status,404);
  assert.deepEqual(await forbidden.json(),await gone.json());
  const factorRequest=(key,action,code)=>fetch(url+'auth/admin-factor/verify',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({action,code})});
  assert.equal((await request('auth/admin-factor/setup',staff,'POST')).status,403);
  const setup=await (await request('auth/admin-factor/setup',secure,'POST')).json();
  assert.ok(setup.secret,setup.message);
  const otp=require('otpauth');
  const code=new otp.TOTP({secret:otp.Secret.fromBase32(setup.secret)}).generate();
  const enabled=await (await factorRequest(secure,'enable',code)).json();
  assert.ok(enabled.success,enabled.message);
  assert.equal(enabled.recoveryCodes.length,8);
  const secondLogin=await (await login('secure')).json();
  assert.ok(secondLogin.user?.requiresAdminFactor,secondLogin.message);
  const key2=secondLogin.token;
  assert.equal((await request('daily-review',key2)).status,403);
  assert.ok((await (await request('auth/me',key2)).json()).user.requiresAdminFactor);
  assert.ok((await (await request('auth/session',key2,'POST')).json()).user.requiresAdminFactor);
  const original=await require('mongoose').connection.db.collection('adminFactors').findOne({enabled:true});
  const factors=require('mongoose').connection.db.collection('adminFactors');
  await factors.updateOne({_id:original._id},{$set:{sealed:'unreadable'}});
  const unavailable=await factorRequest(key2,'verify',code);
  assert.equal(unavailable.status,503);
  assert.equal((await unavailable.json()).errorCode,'ADMIN_FACTOR_KEY_UNAVAILABLE');
  assert.equal((await factors.findOne({_id:original._id})).attempts,0);
  assert.equal((await request('daily-review',key2)).status,403);
  await factors.updateOne({_id:original._id},{$set:{sealed:original.sealed}});
  assert.equal((await factorRequest(key2,'verify',code)).status,400);
  assert.equal((await factorRequest(key2,'verify',enabled.recoveryCodes[0])).status,200);
  assert.equal((await request('daily-review',key2)).status,200);
  const key3=token('secure');
  assert.equal((await factorRequest(key3,'verify',enabled.recoveryCodes[0])).status,400);
  assert.equal((await factorRequest(key3,'disable',enabled.recoveryCodes[1])).status,400);
  assert.equal((await factorRequest(key2,'disable',enabled.recoveryCodes[1])).status,200);

  // Simulate independent JWT signing keys on two servers using the same test DB.
  const originalSigningKey=process.env.JWT_SECRET;
  const enrollment=await (await request('auth/admin-factor/setup',key2,'POST')).json();
  const authenticator=new otp.TOTP({secret:otp.Secret.fromBase32(enrollment.secret)});
  const enrollmentCode=authenticator.generate({timestamp:Date.now()-30000});
  assert.equal((await factorRequest(key2,'enable',enrollmentCode)).status,200);
  const key4=token('secure');
  try {
    process.env.JWT_SECRET=crypto.randomUUID();
    const wrongServer=await factorRequest(key4,'verify',authenticator.generate());
    assert.equal(wrongServer.status,503);
    process.env.JWT_SECRET=originalSigningKey;
    process.env.ADMIN_FACTOR_KEY=crypto.randomBytes(32).toString('hex');
    assert.equal((await factorRequest(key4,'verify',authenticator.generate())).status,200);
    const migrated=await factors.findOne({_id:original._id});
    assert.ok(migrated.sealed.startsWith('v2:'));
    const key5=token('secure');
    process.env.JWT_SECRET=crypto.randomUUID();
    const next=authenticator.generate({timestamp:Date.now()+30000});
    assert.equal((await factorRequest(key5,'verify',next)).status,200);
    assert.equal((await request('daily-review',key5)).status,200);
  } finally {
    process.env.JWT_SECRET=originalSigningKey;
    delete process.env.ADMIN_FACTOR_KEY;
  }
});

test('audit display hides nested credentials and contact data without altering stored values',()=>{
  const {redact}=require('../src/utils/auditPrivacy');
  const source={details:{token:'test',guardianPhone:'1234567890'},actorEmail:'demo@example.test',status:'SUCCESS'};
  const view=redact(source);
  assert.equal(view.details.token,'[redacted]');
  assert.equal(view.details.guardianPhone,'****90');
  assert.equal(view.actorEmail,'[email hidden]');
  assert.equal(source.details.token,'test');
  assert.equal(view.status,'SUCCESS');
});
