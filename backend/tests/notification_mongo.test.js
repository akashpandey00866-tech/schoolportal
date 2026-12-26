const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
process.env.NODE_ENV = 'test';
process.env.MONGODB_DB_NAME = 'schoolportal_test_notification_reads';
process.env.LOCAL_DB_FILE = require('node:path').join(require('node:os').tmpdir(), `notification-mongo-${process.pid}-${Date.now()}.json`);
const { connectMongoDB, disconnectMongoDB } = require('../src/config/database');
const Notification = require('../src/models/Notification');
const NotificationRead = require('../src/models/NotificationRead');
const controller = require('../src/controllers/notificationController');
after(() => { const fs = require('node:fs'); if (fs.existsSync(process.env.LOCAL_DB_FILE)) fs.unlinkSync(process.env.LOCAL_DB_FILE); });

const makeResponse = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

describe('MongoDB notification recipient and read isolation', { skip: !process.env.MONGODB_URI }, () => {
  const userA = { _id: new mongoose.Types.ObjectId(), role: 'student' };
  const userB = { _id: new mongoose.Types.ObjectId(), role: 'student' };
  let broadcast;
  let privateMessage;
  before(async () => {
    assert.equal(await connectMongoDB(), true);
    await NotificationRead.init();
    broadcast = await Notification.create({ targetRole: 'student', title: 'Broadcast', message: 'Notice' });
    privateMessage = await Notification.create({ recipientUserId: userA._id, targetRole: 'student', title: 'Private', message: 'Private' });
  });
  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await NotificationRead.deleteMany({ userId: { $in: [userA._id, userB._id] } });
      await Notification.deleteMany({ _id: { $in: [broadcast?._id, privateMessage?._id].filter(Boolean) } });
      await disconnectMongoDB();
    }
  });
  test('recipient-specific messages stay private and broadcasts are read per user', async () => {
    const list = async (user) => {
      const res = makeResponse();
      await controller.getMyNotifications({ user }, res);
      assert.equal(res.statusCode, 200);
      return res.body.data;
    };
    assert.ok(!(await list(userB)).some((n) => n.id === String(privateMessage._id)));
    const marked = makeResponse();
    await controller.markNotificationRead({ user: userA, params: { id: String(broadcast._id) } }, marked);
    assert.equal(marked.statusCode, 200);
    assert.equal((await list(userA)).find((n) => n.id === String(broadcast._id)).isRead, true);
    assert.equal((await list(userB)).find((n) => n.id === String(broadcast._id)).isRead, false);
  });
});
