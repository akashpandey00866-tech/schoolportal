import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

let vite, browser, base;
before(async () => {
  process.env.VITE_API_BASE_URL = 'http://127.0.0.1:5099/api';
  process.env.VITE_ACTIVITY_TRACKING_ENABLED = 'true';
  vite = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  await vite.listen();
  base = `http://127.0.0.1:${vite.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' });
});
after(async () => { await browser?.close(); await vite?.close(); });

test('activity sections filter loaded records and IP controls preserve block and unblock', async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const user = { uid: 'owner', role: 'super_admin', isOwner: true, fullName: 'Test Owner', portalAccess: ['admin'] };
  const events = Array.from({ length: 25 }, (_, index) => ({ id: `e-${index}`, type: index === 0 ? 'click' : 'page_view', action: 'open', page: index === 0 ? '/teacher' : '/student', userName: index === 0 ? 'Sample Teacher' : '', role: index === 0 ? 'teacher' : 'visitor', device: index === 0 ? 'mobile' : 'desktop', ip: index === 0 ? '192.0.2.10' : '192.0.2.20', createdAt: '2026-12-26T12:30:00Z' }));
  const data = { enabled: true, retentionReady: true, totals: { views: 24, clicks: 1 }, events, byIp: [{ ip: '192.0.2.10', events: 1, lastSeen: events[0].createdAt }], blocked: [], byUser: [{ userId: 'teacher-1', userName: 'Sample Teacher', role: 'teacher', views: 0, clicks: 1, lastSeen: events[0].createdAt }, { userId: 'student-1', userName: 'Sample Student', role: 'student', studentClassName: 'Class 7', views: 2, clicks: 0 }], byAction: [{ page: '/teacher', action: 'open', count: 1 }] };
  const requests = [];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  await page.addInitScript(user => { localStorage.setItem('token', 'test'); localStorage.setItem('user', JSON.stringify(user)); localStorage.setItem('active_portal', 'admin'); }, user);
  await page.route('http://127.0.0.1:5099/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (path === '/api/activity/blocks') {
      const payload = route.request().postDataJSON();
      requests.push({ method, ...payload });
      data.blocked = method === 'POST' ? [{ ip: payload.ip, reason: payload.reason }] : data.blocked.filter(row => row.ip !== payload.ip);
    }
    const value = path === '/api/activity/summary' ? data : {};
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, user, data: value }) });
  });
  try {
    await page.goto(`${base}/admin/activity`);
    await page.getByRole('navigation', { name: 'Activity sections' }).waitFor();
    for (const width of [320,375,768,1366,390]){
      await page.setViewportSize({width,height:844});
      assert.ok(await page.locator('#workspace').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    }
    await page.getByText('Showing 20 of 25 matching entries').waitFor();
    await page.getByRole('button', { name: 'Show more' }).click();
    await page.getByText('Showing 25 of 25 matching entries').waitFor();
    await page.getByRole('button',{name:'Filters',exact:true}).click();
    await page.getByLabel('Activity type').selectOption('click');
    await page.locator('#activity-role').selectOption('teacher');
    await page.getByRole('combobox',{name:'Device',exact:true}).selectOption('mobile');
    await page.getByText('Showing 1 of 1 matching entries').waitFor();
    await page.getByLabel('Search name, IP or page').fill('192.0.2.99');
    await page.getByText('No activity matches these filters.').waitFor();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await page.getByText('Showing 20 of 25 matching entries').waitFor();
    await page.getByRole('button', { name: 'Accounts', exact: true }).click();
    await page.getByLabel('Search name, role or class').fill('Sample Teacher');
    await page.getByText('Sample Teacher').first().waitFor();
    await page.getByLabel('Search name, role or class').fill('Class 7');
    await page.getByRole('row').filter({ hasText: 'Sample Student' }).getByText('Class 7').waitFor();
    assert.equal(await page.getByRole('row').filter({ hasText: 'Sample Teacher' }).count(), 0);
    await page.getByRole('button', { name: 'Click summary' }).click();
    await page.getByLabel('Search page or action').fill('/teacher');
    await page.getByRole('cell', { name: '/teacher' }).waitFor();
    await page.getByRole('button', { name: 'IP controls' }).click();
    await page.getByLabel('IP address', { exact: true }).fill('192.0.2.55');
    await page.getByLabel('Reason, optional').fill('Review');
    await page.getByRole('button', { name: 'Block IP', exact: true }).click();
    await page.getByText('192.0.2.55', { exact: true }).waitFor();
    await page.getByRole('row').filter({ hasText: '192.0.2.55' }).getByRole('button', { name: 'Unblock' }).click();
    await page.getByText('No IP addresses are blocked.').waitFor();
    assert.deepEqual(requests, [{ method: 'POST', ip: '192.0.2.55', reason: 'Review' }, { method: 'DELETE', ip: '192.0.2.55' }]);
    assert.deepEqual(errors, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  } finally { await page.close(); }
});

test('activity tracker sends only a coarse device hint from the current browser', async () => {
  for (const [mobile, touchPoints, expected] of [[true, 5, 'mobile'], [false, 5, 'touch']]) {
    const page = await browser.newPage();
    const user = { uid: 'student', role: 'student', fullName: 'Test Student', portalAccess: ['student'] };
    await page.addInitScript(({ user, mobile, touchPoints }) => {
      localStorage.setItem('token', 'test'); localStorage.setItem('user', JSON.stringify(user)); localStorage.setItem('active_portal', 'student');
      Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: { mobile } });
      Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: touchPoints });
    }, { user, mobile, touchPoints });
    await page.route('http://127.0.0.1:5099/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/activity/events') {
        return route.fulfill({ status: 204 });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, user, data: {} }) });
    });
    try {
      const eventRequest = page.waitForRequest(request => request.url().endsWith('/api/activity/events'));
      await page.goto(`${base}/student`);
      const recorded = (await eventRequest).postDataJSON();
      assert.equal(recorded?.deviceHint, expected);
      assert.equal(recorded?.page, '/student');
      assert.deepEqual(Object.keys(recorded).sort(), ['deviceHint', 'page', 'type']);
    } finally { await page.close(); }
  }
});

test('user-controlled activity names render as text rather than HTML', async () => {
  const page = await browser.newPage();
  const user = { uid: 'owner', role: 'super_admin', isOwner: true, fullName: 'Test Owner', portalAccess: ['admin'] };
  const payload = '<img src=x onerror="window.auditXssExecuted=1">';
  await page.addInitScript(user => { localStorage.setItem('token', 'test'); localStorage.setItem('user', JSON.stringify(user)); localStorage.setItem('active_portal', 'admin'); }, user);
  await page.route('http://127.0.0.1:5099/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const data = path === '/api/activity/summary' ? { enabled: true, retentionReady: true, totals: {views:1,clicks:0}, events: [{ id: 'xss-test', type: 'page_view', page: '/student', role: 'student', userName: payload, ip: '192.0.2.1' }], byUser: [], byIp: [], byAction: [], blocked: [] } : {};
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, user, data }) });
  });
  try {
    await page.goto(`${base}/admin/activity`);
    await page.getByText(payload, { exact: false }).waitFor();
    assert.equal(await page.locator('img[src="x"]').count(), 0);
    assert.equal(await page.evaluate(() => window.auditXssExecuted), undefined);
  } finally { await page.close(); }
});

test('paused tracking, current address, failed changes and older blocks stay clear',async t=>{
  const page=await browser.newPage({viewport:{width:375,height:812}});
  t.after(()=>page.close());
  const user={uid:'owner',role:'super_admin',isOwner:true,fullName:'Test Owner',portalAccess:['admin']};
  await page.addInitScript(u=>{
    localStorage.setItem('token','fixture');
    localStorage.setItem('user',JSON.stringify(u));
    localStorage.setItem('active_portal','admin');
  },user);
  let unavailable=false,denied=false,writes=0;
  await page.route('http://127.0.0.1:5099/api/**',route=>{
    const url=new URL(route.request().url());
    if(url.pathname.endsWith('/activity/blocks')){
      writes++;
      return route.fulfill({json:{success:false}});
    }
    if(!url.pathname.endsWith('/activity/summary')) return route.fulfill({json:{success:true,user,data:{}}});
    if(denied || unavailable) return route.fulfill({status:denied?403:503,json:{success:false,message:'Not for display'}});
    const blockPage=Number(url.searchParams.get('blockPage') || 1);
    const data={enabled:false,retentionReady:true,totals:{views:0,clicks:0},events:[],byUser:[],byAction:[],
      currentIp:'192.0.2.1',blockPage,blockPages:2,blockedTotal:201,
      byIp:[{ip:'192.0.2.2',events:3,blocked:true}],
      blocked:[{ip:blockPage===1?'192.0.2.3':'192.0.2.2',reason:blockPage===1?'Recent rule':'Earlier rule'}]};
    return route.fulfill({json:{success:true,data}});
  });
  page.on('dialog',d=>d.accept());
  await page.goto(base+'/admin/activity',{waitUntil:'domcontentloaded'});
  await page.getByText('Tracking paused').waitFor();
  await page.getByRole('button',{name:'IP controls'}).click();
  await page.getByText('Blocked',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await page.getByText('Earlier rule').waitFor();
  const ip=page.getByLabel('IP address',{exact:true});
  const reason=page.getByLabel('Reason, optional');
  const submit=page.getByRole('button',{name:'Block IP',exact:true});
  await ip.fill('192.0.2.1');
  assert.ok(await submit.isDisabled());
  await ip.fill('192.0.2.88');
  await reason.fill('Test restriction');
  await submit.click();
  await page.getByText(/Change not confirmed/).waitFor();
  assert.equal(writes,1);
  assert.equal(await reason.inputValue(),'Test restriction');
  unavailable=true;
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await page.getByText(/IP changes are paused/).waitFor();
  assert.ok(await submit.isDisabled());
  unavailable=false;
  await page.getByRole('button',{name:'Retry'}).click();
  await page.getByText(/IP changes are paused/).waitFor({state:'hidden'});
  assert.equal(await reason.inputValue(),'Test restriction');
  denied=true;
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await page.getByText(/do not have access/).waitFor();
  assert.equal(await page.getByText('Earlier rule').count(),0);
  assert.equal(await page.getByText('Not for display').count(),0);
});
