const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = '';
process.env.ACTIVITY_TRACKING_ENABLED = 'true';
process.env.LOCAL_DB_FILE = path.join(os.tmpdir(), `schoolportal-activity-${process.pid}-${Date.now()}.json`);
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/server');
const seed = require('../src/scripts/seed');
const { db } = require('../src/config/firebase');
const ActivityEvent = require('../src/models/ActivityEvent');
const requestContext = require('../src/middleware/requestContextMiddleware');
let server, base, ownerToken, studentToken;

async function call(url, { method = 'GET', body, token, forwarded, userAgent } = {}) {
  return fetch(`${base}${url}`, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(forwarded ? { 'X-Forwarded-For': forwarded } : {}), ...(userAgent ? { 'User-Agent': userAgent } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
async function login(identifier) {
  const res = await call('/api/auth/login', { method: 'POST', body: { identifier, password: 'password123' } });
  assert.equal(res.status, 200);
  return (await res.json()).token;
}
before(async () => {
  await seed();
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  ownerToken = await login('akashpandey00866@gmail.com');
  studentToken = await login('ENR-2025-001');
});
after(async () => {
  app.set('trust proxy', false);
  if (server) await new Promise((resolve) => server.close(resolve));
  if (fs.existsSync(process.env.LOCAL_DB_FILE)) fs.unlinkSync(process.env.LOCAL_DB_FILE);
});

test('activity accepts only safe events and restricts visibility to super admin', async () => {
  const ttl = ActivityEvent.schema.indexes().find(([key]) => key.expiresAt === 1);
  assert.equal(ttl[1].expireAfterSeconds, 0);
  process.env.ACTIVITY_TRACKING_ENABLED = 'false';
  assert.equal((await call('/api/activity/events', { method: 'POST', body: { type: 'page_view', page: '/' } })).status, 204);
  process.env.ACTIVITY_TRACKING_ENABLED = 'true';
  const spoofed = { headers: { 'x-forwarded-for': '198.51.100.9' }, ip: '127.0.0.1', socket: {} };
  requestContext(spoofed, { setHeader() {} }, () => {});
  assert.equal(spoofed.clientIp, '127.0.0.1');
  assert.equal((await call('/api/activity/events', { method: 'POST', body: { type: 'page_view', page: '/', secret: 'not-stored' } })).status, 204);
  assert.equal((await call('/api/activity/events', { method: 'POST', token: studentToken, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS) Mobile', body: { type: 'click', page: '/student', action: 'save' } })).status, 204);
  assert.equal((await call('/api/activity/events', { method: 'POST', body: { type: 'page_view', page: '/reset-password?token=secret' } })).status, 400);
  assert.equal((await call('/api/activity/events', { method: 'POST', body: { type: 'click', page: '/', action: 'private text' } })).status, 400);
  assert.equal((await call('/api/activity/summary', { token: studentToken })).status, 403);
  const res = await call('/api/activity/summary', { token: ownerToken });
  const { data } = await res.json();
  assert.equal(data.totals.views, 1);
  assert.equal(data.totals.clicks, 1);
  assert.ok(data.events.some((event) => event.role === 'student'));
  assert.ok(data.events.some((event) => event.role === 'student' && event.device === 'mobile'));
  assert.ok(data.byUser.some((account) => account.role === 'student' && account.clicks === 1));
  assert.ok(data.byUser.some((account) => account.role === 'student' && account.studentClassName === 'Class 10'));
  assert.ok(data.byUser.filter((account) => account.role !== 'student').every((account) => account.studentClassName === null));
  assert.ok(data.byAction.some((event) => event.page === '/student' && event.action === 'save' && event.count === 1));
  assert.ok(data.events.every((event) => event.ip === '127.0.0.1'));
  assert.ok(data.events.every((event) => !Object.hasOwn(event, 'secret')));
  await db.collection('activityEvents').doc('expired').set({ type: 'click', page: '/', action: 'other', ip: '127.0.0.1', expiresAt: '2000-01-01T00:00:00Z' });
  const current = await (await call('/api/activity/summary', { token: ownerToken })).json();
  assert.equal(current.data.totals.clicks, 1);
});

test('IP blocks protect API access, prevent self-blocking and can be reversed', async () => {
  assert.equal((await call('/api/activity/blocks', { token: studentToken, method: 'POST', body: { ip: '203.0.113.5' } })).status, 403);
  assert.equal((await call('/api/activity/blocks', { token: ownerToken, method: 'POST', body: { ip: '127.0.0.1' } })).status, 400);
  assert.equal((await call('/api/activity/blocks', { token: ownerToken, method: 'POST', body: { ip: '203.0.113.5', reason: 'test' } })).status, 200);
  app.set('trust proxy', 1);
  assert.equal((await call('/api/public', { forwarded: '203.0.113.5' })).status, 403);
  const summary=await (await call('/api/activity/summary?blockPage=2',{token:ownerToken})).json();
  assert.equal(summary.data.blockPage,1);
  assert.equal(summary.data.currentIp,'127.0.0.1');
  assert.equal(summary.data.blockedTotal,1);
  assert.equal((await call('/api/activity/summary?blockPage=-1',{token:ownerToken})).status,400);
  assert.equal((await call('/api/activity/blocks', { token: ownerToken, method: 'DELETE', body: { ip: '203.0.113.5' } })).status, 200);
  assert.equal((await call('/api/public', { forwarded: '203.0.113.5' })).status, 200);
});

test('activity records device evidence without storing browser hints', async () => {
  const desktopUa = 'Mozilla/5.0 (Macintosh; Intel Mac OS X)';
  assert.equal((await call('/api/activity/events', { method: 'POST', token: studentToken, userAgent: desktopUa, body: { type: 'page_view', page: '/student/fees', deviceHint: 'touch' } })).status, 204);
  assert.equal((await call('/api/activity/events', { method: 'POST', token: studentToken, userAgent: desktopUa, body: { type: 'page_view', page: '/student/history', deviceHint: 'mobile' } })).status, 204);
  const { data } = await (await call('/api/activity/summary', { token: ownerToken })).json();
  assert.ok(data.events.some(event => event.page === '/student/fees' && event.device === 'unknown'));
  assert.ok(data.events.some(event => event.page === '/student/history' && event.device === 'mobile'));
  assert.ok(data.events.every(event => !Object.hasOwn(event, 'deviceHint')));
});

test('activity account class is resolved from the linked profile, never guessed from an ID', async () => {
  const student = db.collection('students').doc('std_001');
  await student.update({ currentClassId: 'class_missing' });
  try {
    const { data } = await (await call('/api/activity/summary', { token: ownerToken })).json();
    const account = data.byUser.find(row => row.role === 'student');
    assert.ok(account);
    assert.equal(account.studentClassName, null);
  } finally {
    await student.update({ currentClassId: 'class_10' });
  }
});
