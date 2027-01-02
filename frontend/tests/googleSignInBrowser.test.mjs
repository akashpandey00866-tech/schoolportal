import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

test('Google popup keeps the token private until approval and opens the assigned portal',async t=>{
  Object.assign(process.env,{VITE_API_BASE_URL:'http://127.0.0.1:5099/api',VITE_FIREBASE_API_KEY:'sample',VITE_FIREBASE_PROJECT_ID:'demo',VITE_FIREBASE_AUTH_DOMAIN:'demo.firebaseapp.com'});
  const vite=await createServer({server:{host:'127.0.0.1',port:0}});
  await vite.listen();
  t.after(()=>vite.close());
  const origin='http://127.0.0.1:'+vite.httpServer.address().port;
  const browser=await chromium.launch({channel:'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:820}});
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const user={id:'u',uid:'fb',role:'admin',portalAccess:['admin'],fullName:'Example Admin'};
  let exchanges=0;
  await page.route('**/*',async route=>{
    const req=route.request();
    const url=new URL(req.url());
    if (url.pathname.endsWith('/firebase_auth.js')) {
      return route.fulfill({contentType:'application/javascript',body:`
        const auth={currentUser:null};
        let onToken;
        export function getAuth(){return auth}
        export function onIdTokenChanged(_,fn){onToken=fn;return ()=>{}}
        export class GoogleAuthProvider{setCustomParameters(){}}
        let attempts=0;
        export async function signInWithPopup(){
          if (++attempts===1) throw Object.assign(new Error('Disabled'),{code:'auth/operation-not-allowed'});
          auth.currentUser={uid:'fb',getIdToken:async()=>'fixture-id-token'};
          await onToken(auth.currentUser);
          return {user:auth.currentUser};
        }
        export async function signOut(){auth.currentUser=null;}
        export function signInWithEmailAndPassword(){}
        export function sendPasswordResetEmail(){}
      `});
    }
    if (url.origin===origin) return route.continue();
    if (url.origin!=='http://127.0.0.1:5099') return route.abort();
    const path=url.pathname;
    const headers={'Access-Control-Allow-Origin':'*'};
    if (path.endsWith('/auth/session')) {
      exchanges++;
      assert.equal(req.headers().authorization,'Bearer fixture-id-token');
      assert.equal(await page.evaluate(()=>localStorage.getItem('token')),null);
      if (exchanges===1) return route.fulfill({headers,status:403,json:{success:false,message:'No school account'}});
    }
    const data=path.endsWith('/daily-review') ? {today:'2027-01-01',trend:[{date:'2027-01-01',signIns:4,accounts:2}],
      inquiries:4,waiting:2,promotions:3,collected:2000,completed:4,failed:1,pending:0} : {};
    return route.fulfill({headers,json:{success:true,user,data}});
  });
  await page.goto(origin+'/login',{waitUntil:'domcontentloaded'});
  const button=page.getByRole('button',{name:'Continue with Google'});
  await button.click();
  await page.getByText(/Google sign-in is disabled/).waitFor();
  assert.equal(exchanges,0);
  await button.click();
  await page.getByText('No school account',{exact:false}).first().waitFor();
  assert.equal(await page.evaluate(()=>localStorage.getItem('token')),null);
  await button.click();
  await page.waitForURL(origin+'/admin');
  assert.equal(await page.evaluate(()=>localStorage.getItem('token')),'fixture-id-token');
  await page.goto(origin+'/admin/daily-review',{waitUntil:'domcontentloaded'});
  await page.getByText('2 waiting over 24 hours').waitFor();
  for(const width of [320,375,1366]){
    await page.setViewportSize({width,height:820});
    assert.equal(await page.locator('#workspace').evaluate(w=>w.scrollWidth-w.clientWidth),0);
  }
  user.requiresAdminFactor=true;
  let heartbeat=0,failKey=true;
  page.on('request',r=>{if(r.url().endsWith('/auth/heartbeat')) heartbeat++;});
  await page.clock.install();
  await page.route('**/api/auth/admin-factor/verify',route=>{
    if(route.request().method()==='OPTIONS') return route.fallback();
    assert.equal(route.request().postDataJSON().code,'123456');
    if(failKey){
      failKey=false;
      return route.fulfill({status:503,headers:{'Access-Control-Allow-Origin':origin},json:{success:false,errorCode:'ADMIN_FACTOR_KEY_UNAVAILABLE'}});
    }
    user.requiresAdminFactor=false;
    return route.fulfill({headers:{'Access-Control-Allow-Origin':origin},json:{success:true}});
  });
  await page.setViewportSize({width:320,height:820});
  await page.reload();
  await page.getByText('Verify your admin sign-in').waitFor();
  assert.equal(await page.locator('#workspace').count(),0);
  await page.clock.fastForward(61000);
  assert.equal(heartbeat,0);
  await page.getByLabel('Verification code').fill('123456');
  await page.getByRole('button',{name:'Verify and continue'}).click();
  await page.getByText(/server cannot read your authenticator setup/).waitFor();
  assert.equal(await page.locator('#workspace').count(),0);
  await page.getByLabel('Verification code').fill('123456');
  await page.getByRole('button',{name:'Verify and continue'}).click();
  await page.getByText('2 waiting over 24 hours').waitFor();
  assert.equal(exchanges,2);
  assert.deepEqual(errors,[]);
});
