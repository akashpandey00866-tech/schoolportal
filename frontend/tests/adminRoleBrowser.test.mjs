import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium} from 'playwright-core';

test('User Roles never offers a school administrator role for assignment or creation',async t=>{
  const api='http://127.0.0.1:5099';
  process.env.VITE_API_BASE_URL=api+'/api';
  const vite=await createServer({server:{host:'127.0.0.1',port:0}});
  await vite.listen();
  t.after(()=>vite.close());
  const site='http://127.0.0.1:'+vite.httpServer.address().port;
  const browser=await chromium.launch({channel:'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const user={id:'owner',uid:'owner',fullName:'School Owner',isOwner:true,role:'super_admin',portalAccess:['admin']};
  const rows=[user,{id:'staff',fullName:'Teacher Fixture',role:'teacher'},{id:'legacy',fullName:'Existing Admin',role:'admin'}];
  await page.addInitScript(u=>{
    localStorage.setItem('token','fixture');
    localStorage.setItem('user',JSON.stringify(u));
    localStorage.setItem('active_portal','admin');
  },user);
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===site) return route.continue();
    if(url.origin!==api) return route.abort();
    return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{success:true,user,data:url.pathname==='/api/users'?rows:{}}});
  });
  await page.goto(site+'/admin/users',{waitUntil:'domcontentloaded'});
  await page.getByText('Teacher Fixture',{exact:true}).first().waitFor();
  const allowed=['accounts_admin','accounts_staff','teacher','student'];
  const values=select=>select.locator('option').evaluateAll(options=>options.map(o=>o.value));
  for(const width of [1366,375]){
    await page.setViewportSize({width,height:820});
    const assign=page.getByLabel('Assign role',{exact:true});
    assert.equal(await assign.count(),1);
    assert.deepEqual(await values(assign),allowed);
    assert.equal(await assign.inputValue(),'teacher');
  }
  await page.getByRole('button',{name:'Add System User'}).click();
  assert.deepEqual(await values(page.getByLabel('System role',{exact:true})),allowed);
});
