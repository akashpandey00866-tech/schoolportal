import { test,before,after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
let vite,browser,baseUrl;
before(async()=>{
  process.env.VITE_API_BASE_URL='http://127.0.0.1:5099/api';
  process.env.VITE_ACTIVITY_TRACKING_ENABLED='false';
  vite=await createServer({server:{host:'127.0.0.1',port:0}});
  await vite.listen();
  baseUrl='http://127.0.0.1:'+vite.httpServer.address().port;
  browser=await chromium.launch({channel:'chrome'});
});
after(async()=>{await browser?.close();await vite?.close();});

test('admin seat limit, time history, virtual roster and offline submit', async t=>{
  const page=await browser.newPage({viewport:{width:360,height:800}});
  t.after(()=>page.close());
  page.setDefaultTimeout(16000);
  const user={id:'u',uid:'u',role:'admin',fullName:'Demo Admin',portalAccess:['admin']};
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(u=>{
    localStorage.setItem('token','dummy');
    localStorage.setItem('user',JSON.stringify(u));
    localStorage.setItem('active_portal','admin');
  },user);
  let limit=0,submissions=0;
  const today=new Date().toISOString().slice(0,10);
  await page.route('**/*',async route=>{
    const req=route.request();
    const url=new URL(req.url());
    if (url.origin===baseUrl) return route.continue();
    if (url.origin!=='http://127.0.0.1:5099') return route.abort();
    const path=url.pathname;
    let data=[];
    if(path.endsWith('/settings')) data={schoolName:'Test'};
    if(path.endsWith('/presence')){
      if(req.method()==='PUT') limit=req.postDataJSON().limit;
      data={minute:101,limit,used:3,signedIn:3,active:2,inactive:1,total:8,failed:0,past:[{_id:101,at:new Date().toISOString(),active:2,inactive:1,signedIn:3}]};
    }
    if(path.endsWith('/students')) data=Array.from({length:400},(_,i)=>({id:String(i),fullName:'Demo '+i,enrollmentNumber:'X'+i,status:'active'}));
    if(path.endsWith('/lectures')) data={today,options:[{classId:'c',sectionId:'s',label:'Class One',subjects:[{id:'m',name:'Math'}]}],sessionId:'year',sessionName:'Test'};
    if(path.endsWith('/attendance/students')) data=[{id:'s1',fullName:'Demo',rollNumber:1}];
    if(path.endsWith('/attendance') && submissions) data=[{sessionId:'year',records:[{studentId:'s1',status:'ABSENT'}]}];
    if(path.endsWith('/attendance') && req.method()==='POST'){
      submissions++;
      assert.equal(req.postDataJSON().records[0].status,'ABSENT');
      return route.abort(); // Commit succeeded but its acknowledgement was lost.
    }
    return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{success:true,user,data,limit}});
  });
  await page.goto(baseUrl+'/admin/login-access',{waitUntil:'domcontentloaded'});
  await page.getByText(/2 active .*1 inactive/).waitFor();
  await page.getByLabel('Maximum users').fill('25');
  await page.getByRole('button',{name:'Save limit'}).click();
  await page.getByText('Login limit saved.').waitFor();
  assert.equal(limit,25);
  for(const width of [320,375,1366]) {
    await page.setViewportSize({width,height:800});
    assert.equal(await page.locator('#workspace').evaluate(w=>w.scrollWidth-w.clientWidth),0);
  }
  await page.goto(baseUrl+'/admin/students',{waitUntil:'domcontentloaded'});
  const rows=page.locator('tr[data-row-index]');
  await rows.first().waitFor();
  assert.ok(await rows.count()<100);
  await page.locator('table[aria-rowcount="401"]').evaluate(table=>{table.parentNode.scrollTop=table.parentNode.scrollHeight;});
  await page.getByText('Demo 399',{exact:true}).waitFor();
  await page.goto(baseUrl+'/admin/attendance/mark',{waitUntil:'domcontentloaded'});
  await page.locator('.reg-student').first().waitFor();
  await page.context().setOffline(true);
  await page.getByRole('button',{name:'Absent',exact:true}).first().click();
  page.once('dialog',d=>d.accept());
  await page.getByText('Submit on reconnect').click();
  await page.getByText('Cancel sync').waitFor();
  assert.equal(submissions,0);
  await page.context().setOffline(false);
  await page.getByText('Day locked',{exact:true}).waitFor();
  assert.equal(submissions,1);
  await page.getByText(/Saved attendance confirmed/).waitFor();
  const pdf=await page.evaluate(async()=>{
    const worker=new Worker('/src/services/receipt.worker.js',{type:'module'});
    try {
      return await new Promise((resolve,reject)=>{
        worker.onmessage=e=>resolve(new TextDecoder().decode(e.data.slice(0,4)));
        worker.onerror=()=>reject(new Error('Receipt worker failed'));
        worker.postMessage([{receiptNumber:'TEST',amount:50,status:'COMPLETED'},{schoolName:'School'},null,null]);
      });
    } finally {worker.terminate();}
  });
  assert.equal(pdf,'%PDF');
  assert.deepEqual(errors,[]);
});
