const test = require('node:test');
const assert = require('node:assert/strict');
process.env.NODE_ENV='test';
const { projectForLocalClient, verifyGoogle }=require('../src/services/googleIdentity');

test('only a matching local client can provide the project identifier',()=>{
  const client={VITE_FIREBASE_PROJECT_ID:'demo',VITE_FIREBASE_API_KEY:'a'};
  assert.equal(projectForLocalClient({webApiKey:'a'},client),'demo');
  assert.equal(projectForLocalClient({webApiKey:'a',projectId:'different'},client),'');
  assert.equal(projectForLocalClient({webApiKey:'b'},client),'');
  assert.equal(projectForLocalClient({},client),'');
});

test('Google login checks verified provider, current account, uid, email and validSince',async()=>{
  const claims={uid:'user1',email:'one@example.test',email_verified:true,auth_time:100,firebase:{sign_in_provider:'google.com'}};
  const account={email:claims.email,localId:claims.uid,emailVerified:true,providerUserInfo:[{providerId:'google.com'}]};
  const check=(changes={},accountChanges={})=>verifyGoogle('sample',{verifyIdToken:async()=>({...claims,...changes})},'sample',
    async()=>({ok:true,json:async()=>({users:[{...account,...accountChanges}]})}));
  assert.deepEqual(await check(),claims);
  await assert.rejects(check({email_verified:false}));
  await assert.rejects(check({firebase:{sign_in_provider:'password'}}));
  for (const extra of [{localId:'different'},{email:'other@example.test'},{validSince:'101'},{disabled:true},{emailVerified:false},{providerUserInfo:[]}]) {
    await assert.rejects(check({},extra));
  }
  await assert.rejects(verifyGoogle('sample',{verifyIdToken:async()=>{throw Error('invalid');}},'sample',async()=>assert.fail()),/invalid/);
});
