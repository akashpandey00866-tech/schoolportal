import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import {studentHome,inboxLogin,inboxTarget,validNotice} from '../src/services/inbox.mjs';
import {currentRequest} from '../src/services/reliability.mjs';
import {queryClient} from '../src/queryClient.mjs';

test('account changes, destination allowlist and write retry policy',()=>{
  assert.equal(currentRequest({headers:{Authorization:'Bearer previous'}},'new'),false);
  assert.equal(queryClient.getDefaultOptions().mutations.retry,false);
  assert.equal(queryClient.getDefaultOptions().queries.retry(0,{response:{status:403}}),false);
  assert.equal(inboxLogin({pathname:'/student/notifications/item1',search:'',hash:''}),'/login?notice=item1');
  assert.equal(studentHome('?notice=item1'),'/student/notifications/item1');
  for(const id of ['../admin','https://untrusted.invalid','a%2Fb','a?x','x&to=admin','a'.repeat(65)]){
    assert.equal(studentHome('?notice='+id),'/student');
    assert.equal(inboxTarget('/student/notifications/'+id),null);
  }
  assert.equal(validNotice({id:'ok',title:'x',message:'y',expiresAt:'2000-01-01'}),false);
});

test('synthetic service faults, slow connection, recovery, inbox and session expiry',async t=>{
  process.env.VITE_API_BASE_URL='http://127.0.0.1:5099/api';
  const vite=await createServer({server:{host:'127.0.0.1',port:0}});
  await vite.listen();
  t.after(()=>vite.close());
  const origin='http://127.0.0.1:'+vite.httpServer.address().port;
  const browser=await chromium.launch({channel:'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:800}});
  page.setDefaultTimeout(12000);
  page.setDefaultNavigationTimeout(45000);
  let user={id:'fixture',uid:'fixture',role:'admin',portalAccess:['admin'],fullName:'Example'};
  const review={today:'2027-01-01',trend:[{date:'2027-01-01',signIns:4,accounts:2}],inquiries:4,waiting:2,promotions:3,collected:2000,completed:4,failed:1,pending:0};
  let mode=500,notice=200,opens=0;
  const diagnostics=[];
  page.on('console',m=>{if(m.text().startsWith('Portal diagnostic')) diagnostics.push(m.text());});
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin) return url.pathname==='/missing.png'?route.abort():route.continue();
    if(url.origin!=='http://127.0.0.1:5099') return route.abort();
    const headers={'Access-Control-Allow-Origin':'*'};
    const reply=(status,data)=>route.fulfill({headers,status,json:{success:status===200,data,user,...(status!==200?{message:'private-fixture@example.test'}:{})}});
    if(url.pathname.endsWith('/daily-review')){
      if(mode==='bad') return route.fulfill({headers,contentType:'application/json',body:'{broken'});
      if(mode==='shape') return reply(200,{trend:{}});
      if(mode==='blocked') return route.abort();
      if(mode==='slow') await new Promise(resolve=>setTimeout(resolve,450));
      return reply(mode==='slow'?200:mode,review);
    }
    if(url.pathname.endsWith('/deadline')) {
      await new Promise(resolve=>setTimeout(resolve,350));
      return reply(200,{});
    }
    if(url.pathname.endsWith('/expired')) return reply(401,{});
    if(url.pathname.endsWith('/notifications/item1')){
      opens++;
      return reply(notice,{id:'item1',title:'Authorized notice',message:'Synthetic only',url:'https://untrusted.invalid'});
    }
    return reply(200,url.pathname.endsWith('/notifications')?[{id:'item1',title:'Open notice',message:'Test',isRead:false}]:{});
  });
  await page.goto(origin+'/login');
  async function signIn(){
    await page.evaluate(u=>{localStorage.setItem('token','fixture');localStorage.setItem('user',JSON.stringify(u));localStorage.setItem('active_portal',u.role);},user);
  }
  await signIn();
  await page.goto(origin+'/admin/daily-review');
  const refresh=page.getByRole('button',{name:'Refresh',exact:true});
  const alert=page.locator('#workspace [role=alert]');
  await alert.waitFor();
  for(const fault of [503,403,'bad','shape','blocked']){
    mode=fault;
    await refresh.click();
    await refresh.waitFor();
    const text=await alert.innerText();
    assert.match(text,fault===403?/do not have access/:fault==='blocked'?/Connection interrupted/:/temporarily unavailable/);
    assert.doesNotMatch(text,/private-fixture|stack/);
  }
  mode='slow';
  await refresh.click();
  await page.getByText('Loading school summary...').waitFor();
  await page.getByText('2 waiting over 24 hours').waitFor();
  assert.ok(diagnostics.length>=5);
  assert.doesNotMatch(diagnostics.join(' '),/fixture|Bearer/);
  assert.equal(await page.evaluate(async()=>{
    const api=(await import('/src/services/api.js')).default;
    try {await api.get('/deadline',{timeout:80});return false;}catch(e){return e.code==='ECONNABORTED';}
  }),true);
  // Transfer a synthetic 12 KiB file from Vite at 24 KiB/s using Chromium's network emulator.
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  vite.middlewares.stack.unshift({route:'/bandwidth-fixture',handle:(req,res)=>{res.setHeader('Cache-Control','no-store');res.end(Buffer.alloc(12288));}});
  try {
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:120,downloadThroughput:24576,uploadThroughput:12288});
    const transfer=await page.evaluate(async()=>{
      const before=performance.now();
      const data=await (await fetch('/bandwidth-fixture')).arrayBuffer();
      return {bytes:data.byteLength,ms:performance.now()-before};
    });
    assert.equal(transfer.bytes,12288);
    assert.ok(transfer.ms>=300);
    assert.ok(await refresh.isEnabled());
  } finally {
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    await cdp.detach();
  }
  await page.context().setOffline(true);
  await page.getByText(/Offline\. Keep this tab/).waitFor();
  await page.context().setOffline(false);
  await page.getByText(/Offline\. Keep this tab/).waitFor({state:'hidden'});
  await page.evaluate(()=>{const img=document.createElement('img');img.alt='Fixture';img.src='/missing.png';document.body.appendChild(img);});
  await page.waitForFunction(()=>document.querySelector('img[alt=Fixture]')?.naturalWidth>0);
  await page.evaluate(async()=>{
    const React=(await import('/node_modules/.vite/deps/react.js')).default;
    const {createRoot}=(await import('/node_modules/.vite/deps/react-dom_client.js')).default;
    const {Recovery}=await import('/src/components/Recovery.jsx');
    const box=document.createElement('div');document.body.prepend(box);
    window.failFixture=true;
    function Broken(){if(window.failFixture)throw Error('controlled render');return 'Screen recovered';}
    createRoot(box).render(React.createElement(Recovery,null,React.createElement(Broken)));
  });
  await page.getByText('This screen could not open').waitFor();
  await page.evaluate(()=>{window.failFixture=false;});
  await page.getByRole('button',{name:'Try again',exact:true}).first().click();
  await page.getByText('Screen recovered').waitFor();
  user={...user,role:'student',portalAccess:['student'],studentId:'synthetic'};
  await signIn();
  const link=origin+'/student/notifications/item1';
  await page.goto(link);
  await page.getByText('Authorized notice').waitFor();
  assert.equal(opens,1);
  notice=403;
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await page.getByText('This update is unavailable.').waitFor();
  assert.equal(await page.getByText('Authorized notice').count(),0);
  notice=404;
  await page.reload();
  await page.getByText('This update is unavailable.').waitFor();
  await page.goto(link+'?redirect=bad');
  await page.getByText('This update is unavailable.').waitFor();
  await page.getByText('Back to notifications').click();
  await page.waitForURL(origin+'/student/notifications');
  const previous=opens;
  await page.getByRole('link',{name:'Open notice'}).evaluate(a=>{a.click();a.click();});
  await page.getByText('This update is unavailable.').waitFor();
  assert.equal(opens,previous+1);
  await page.goto(link);
  await page.getByText('This update is unavailable.').waitFor();
  await page.evaluate(async()=>{
    sessionStorage.setItem('portal.dayDraft.v1','fixture');
    sessionStorage.setItem('school.admissionDraft','fixture');
    const api=(await import('/src/services/api.js')).default;
    await api.get('/expired').catch(()=>{});
  });
  await page.waitForURL(origin+'/login?notice=item1');
  assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('token'),sessionStorage.getItem('portal.dayDraft.v1'),sessionStorage.getItem('school.admissionDraft')]),[null,'fixture','fixture']);
  await page.goto(link);
  await page.waitForURL(origin+'/login?notice=item1');
});
