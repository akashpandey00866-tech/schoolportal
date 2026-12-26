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
after(() => { const fs = require('node:fs'); if (fs.existsSync(process.env.LOCAL_DB_FILE)) fs.unlinkSync(process.env.LOCAL_DB_FILE); });

describe('Mongo activity retention and IP blocks', { skip: !process.env.MONGODB_URI }, () => {
  before(async () => {
    assert.equal(await connectMongoDB(), true);
    await ActivityEvent.init();
  });
  after(async () => {
    if (mongoose.connection.readyState === 1) {
      if (eventId) await ActivityEvent.deleteOne({ _id: eventId });
      await BlockedIp.deleteOne({ _id: ip });
      await disconnectMongoDB();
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
});
