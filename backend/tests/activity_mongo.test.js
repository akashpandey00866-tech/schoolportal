const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
process.env.NODE_ENV = 'test';
process.env.MONGODB_DB_NAME = 'schoolportal_test_activity_security';
process.env.LOCAL_DB_FILE = require('node:path').join(require('node:os').tmpdir(), `activity-mongo-${process.pid}-${Date.now()}.json`);
const { connectMongoDB, disconnectMongoDB } = require('../src/config/database');
const ActivityEvent = require('../src/models/ActivityEvent');
const BlockedIp = require('../src/models/BlockedIp');
const { isBlocked, setBlocked } = require('../src/services/ipBlockService');
const ip = '203.0.113.90';
let eventId;
let server;
after(() => { const fs = require('node:fs'); if (fs.existsSync(process.env.LOCAL_DB_FILE)) fs.unlinkSync(process.env.LOCAL_DB_FILE); });

describe('Mongo activity retention and IP blocks', { skip: !process.env.MONGODB_URI }, () => {
  before(async () => {
    assert.equal(await connectMongoDB(), true);
    await ActivityEvent.init();
  });
  after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    if (mongoose.connection.readyState === 1) {
      if (eventId) await ActivityEvent.deleteOne({ _id: eventId });
      await BlockedIp.deleteOne({ _id: ip });
      await disconnectMongoDB();
    }
  });
  test('recent IP flags include older blocks outside the first page',async()=>{
    const {blockedPage}=require('../src/services/ipBlockService');
    const rows=Array.from({length:201},(_,i)=>({_id:'192.0.2.'+(i+1),active:true,changedAt:new Date(1000+i)}));
    const inserted=await BlockedIp.insertMany(rows);
    try {
    const first=await blockedPage(1,[rows[0]._id]);
    assert.equal(first.entries.length,200);
    assert.equal(first.matched.has(rows[0]._id),true);
    const second=await blockedPage(2,[]);
    assert.ok(second.entries.some(row=>row.ip===rows[0]._id));
    assert.equal(second.pages,2);
    } finally {
      await BlockedIp.deleteMany({_id:{$in:inserted.map(r=>r._id)}});
    }
  });

  test('seven-day expiry is indexed and block changes persist', async () => {
    const indexes = await ActivityEvent.collection.indexes();
    assert.ok(indexes.some((index) => index.key.expiresAt === 1 && index.expireAfterSeconds === 0));
    const event = await ActivityEvent.create({ type: 'click', page: '/', action: 'other', ip, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) });
    eventId = event._id;
    await setBlocked(ip, true, 'test', 'test-owner');
    assert.equal(await isBlocked(ip), true);
    await setBlocked(ip, false, '', 'test-owner');
    assert.equal(await isBlocked(ip), false);
  });
  test('event endpoint refuses to store data if the retention index is missing', async () => {
    process.env.ACTIVITY_TRACKING_ENABLED = 'true';
    const app = require('../src/server');
    server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    const endpoint = `http://127.0.0.1:${server.address().port}/api/activity/events`;
    const send = () => fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'page_view', page: '/' }) });
    const indexes = await ActivityEvent.collection.indexes();
    const ttl = indexes.find(index => index.key.expiresAt === 1 && index.expireAfterSeconds === 0);
    assert.ok(ttl);
    assert.equal((await send()).status, 204);
    const beforeCount = await ActivityEvent.countDocuments();
    try {
      await ActivityEvent.collection.dropIndex(ttl.name);
      assert.equal((await send()).status, 503);
      assert.equal(await ActivityEvent.countDocuments(), beforeCount);
    } finally {
      await ActivityEvent.collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: ttl.name });
      delete process.env.ACTIVITY_TRACKING_ENABLED;
    }
  });
});
