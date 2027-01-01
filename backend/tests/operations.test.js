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
  const sessions=require('../src/services/deviceSessions');
  const req={user:{_id:(await User.findOne({firebaseUid:'head'}))._id},headers:{}};
  const claims={auth_time:100,exp:Math.floor(Date.now()/1000)+100};
  assert.equal(await sessions.checkSession(req,claims,'first',true),true);
  await sessions.revoke(req,req.deviceSession);
  assert.equal(await sessions.checkSession(req,{...claims,exp:claims.exp+80},'refresh',true),false);
});
