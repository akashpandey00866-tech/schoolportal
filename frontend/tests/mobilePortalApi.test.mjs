import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import http from 'node:http';
import {createServer} from 'vite';
import {chromium,devices} from 'playwright-core';

const backend=createRequire(new URL('../../backend/package.json',import.meta.url));

test('isolated portal API with mobile touch, reauthentication, role switch and deleted message',async t=>{
  process.env.MONGOMS_DOWNLOAD_DIR ||= fileURLToPath(new URL('../../backend/node_modules/.cache/mongodb-memory-server/',import.meta.url));
  process.env.MONGOMS_RUNTIME_DOWNLOAD='false';
  const db=await backend('mongodb-memory-server').MongoMemoryServer.create();
  const dbName='schoolportal_test_mobile';
  const server=http.createServer();
  const root=new URL('../',import.meta.url);

  const password=randomUUID();
  let vite,browser;
  t.after(async()=>{
    await browser?.close();
    await vite?.close();
    server.closeAllConnections();
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await backend('mongoose').disconnect();
    await db.stop();
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const api='http://127.0.0.1:'+server.address().port;
  Object.assign(process.env,{NODE_ENV:'test',JWT_SECRET:randomUUID()+randomUUID(),
    MONGODB_URI:db.getUri(dbName),MONGODB_DB_NAME:dbName,LOCAL_DB_FILE:db.instanceInfo.dbPath+'/fixture.json',
    FIREBASE_CLIENT_EMAIL:'',FIREBASE_PROJECT_ID:'',FIREBASE_PRIVATE_KEY:'',FIREBASE_SERVICE_ACCOUNT_PATH:'',
    VITE_API_BASE_URL:api+'/api',VITE_FIREBASE_API_KEY:'',VITE_FIREBASE_PROJECT_ID:'',
    RAZORPAY_KEY_ID:'',RAZORPAY_KEY_SECRET:'',RAZORPAY_WEBHOOK_SECRET:'',RAZORPAY_MODE:'test'});
  vite=await createServer({root:fileURLToPath(root),envDir:false,server:{host:'127.0.0.1',port:0}});
  await vite.listen();
  const origin='http://127.0.0.1:'+vite.httpServer.address().port;
  process.env.CORS_ORIGIN=origin;
  server.on('request',backend('./src/server'));
  assert.equal(await backend('./src/config/database').connectMongoDB(),true);
  assert.equal(backend('mongoose').connection.name,dbName);
  const publicSite=await fetch(api+'/api/public');
  assert.equal(publicSite.status,200);
  assert.equal((await publicSite.json()).success,true);
  const {User}=backend('./src/models/User');
  const Notification=backend('./src/models/Notification');
  for(const role of ['student','admin']){
    await User.create({role,email:role+'@example.test',fullName:'Synthetic '+role,isActive:true,
      firebaseUid:'fixture-'+role,passwordHash:await backend('bcryptjs').hash(password,6)});
  }
  const item=await Notification.create({targetRole:'student',title:'Mobile test update',message:'Only in test'});
  browser=await chromium.launch({channel:'chrome'});
  const context=await browser.newContext({...devices['Pixel 5'],isMobile:true,hasTouch:true});
  await context.route('**/*',r=>[origin,api].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
  const page=await context.newPage();
  page.setDefaultNavigationTimeout(45000);
  page.setDefaultTimeout(22000);
  page.on('response',r=>{if(r.url().startsWith(api) && (r.status()>=400 || r.url().includes('/notifications/') || r.url().endsWith('/auth/login')))console.log('Mobile API status',r.status(),new URL(r.url()).pathname.replace(/[0-9a-f]{24}/g,'item'));});
  const errors=[];
  page.on('pageerror',e=>{console.log('Mobile page error',e.name);errors.push(e.name);});
  async function login(role){
    await page.locator('#school-identifier').fill(role+'@example.test');
    await page.locator('#school-password').fill(password);
    await page.locator('#school-password').press('Enter');
  }
  const target=origin+'/student/notifications/'+item.id;
  await page.goto(target,{waitUntil:'domcontentloaded'});
  await page.waitForURL(origin+'/login?notice='+item.id);
  await login('student');
  await page.getByText('Mobile test update').waitFor();
  assert.ok(await page.evaluate(()=>navigator.maxTouchPoints>0));
  console.log('Mobile cold start and authorized return passed');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.getByText('Mobile test update').waitFor();
  const session=await context.newCDPSession(page);
  await page.evaluate(()=>{
    window.events=[];
    for(const name of ['visibilitychange','freeze','resume','focus','blur']) window.addEventListener(name,()=>window.events.push(name),true);
  });
  const cover=await context.newPage();
  await session.send('Page.setWebLifecycleState',{state:'frozen'});
  await Notification.deleteOne({_id:item._id});
  await session.send('Page.setWebLifecycleState',{state:'active'});
  await cover.close();
  await page.bringToFront();
  console.log('Mobile foreground',await page.evaluate(()=>document.visibilityState+' '+window.events.join(',')));
  // Some headless builds do not issue lifecycle events when switching tabs.
  if(await page.evaluate(()=>!window.events.some(e=>['visibilitychange','resume','focus'].includes(e)))){
    console.log('Mobile simulated resume event');
    await page.evaluate(()=>document.dispatchEvent(new Event('resume')));
  }
  await page.getByText('This update is unavailable.').waitFor({timeout:6000});
  await page.getByText('Back to notifications').tap();
  await page.getByText('No notifications yet').waitFor();
  console.log('Mobile resume after deletion passed');
  await page.evaluate(async()=>{
    const api=(await import('/src/services/api.js')).default;
    await api.post('/auth/logout');
  });
  await page.reload();
  await page.locator('#school-identifier').waitFor();
  await login('admin');
  await page.waitForURL(origin+'/admin');
  await page.goto(origin+'/admin/sign-in-security');
  const qr=page.waitForResponse(r=>r.url()===api+'/api/auth/admin-factor/setup');
  await page.getByText('Set up authenticator').tap();
  const setup=await (await qr).json();
  const otp=backend('otpauth');
  const totp=new otp.TOTP({secret:otp.Secret.fromBase32(setup.secret)});
  await page.getByLabel('Verification code').fill(totp.generate({timestamp:Date.now()-30000}));
  const verified=page.waitForResponse(r=>r.url()===api+'/api/auth/admin-factor/verify');
  await page.getByText('Enable verification').tap();
  const codes=(await (await verified).json()).recoveryCodes;
  assert.equal(codes.length,8);
  await page.getByText('I saved my codes').tap();
  await context.clearCookies();
  await page.evaluate(()=>localStorage.clear());
  await page.goto(origin+'/login');
  await login('admin');
  await page.getByText('Verify your admin sign-in').waitFor();
  assert.equal(await page.locator('#workspace').count(),0);
  const entry=page.getByLabel('Verification code');
  assert.equal(await entry.getAttribute('inputmode'),'numeric');
  let submits=0;
  await page.route('**/api/auth/admin-factor/verify',async route=>{
    if(route.request().method()!=='POST') return route.fallback();
    submits++;
    const response=await route.fetch();
    assert.equal(response.status(),200);
    return route.abort();
  },{times:1});
  const fresh=totp.generate();
  await entry.fill(fresh.slice(0,3)+'\u202f'+fresh.slice(3));
  await page.getByText('Verify and continue').tap();
  await page.locator('#workspace').waitFor();
  assert.equal(submits,1);
  console.log('Mobile fresh TOTP and dropped acknowledgement passed');
  await page.evaluate(()=>localStorage.clear());
  await page.goto(origin+'/login');
  await login('admin');
  await page.getByText('Verify your admin sign-in').waitFor();
  await page.getByText('Use a recovery code').tap();
  await page.getByLabel('Verification code').fill(codes[0]);
  await page.getByText('Verify and continue').tap();
  await page.locator('#workspace').waitFor();
  await page.goto(origin+'/admin/daily-review');
  await page.getByText('Portal use over 7 days').waitFor();
  assert.deepEqual(errors,[]);
  console.log('Mobile role switch, authenticator setup, reauthentication and summary passed');
});
