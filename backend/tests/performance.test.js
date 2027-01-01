process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const { sharePendingRead, clearCache, responseCacheMiddleware } = require('../src/middleware/responseCacheMiddleware');

test('shared reads expire after completion, rejection and write invalidation', async () => {
  let loads = 0;
  const load = () => ++loads;
  const first = sharePendingRead('demo', load);
  assert.equal(sharePendingRead('demo', load), first);
  clearCache();
  const next = sharePendingRead('demo', load);
  assert.deepEqual(await Promise.all([first, next]), [1, 2]);
  await assert.rejects(sharePendingRead('demo', () => Promise.reject(new Error('test'))));
  assert.equal(await sharePendingRead('demo', load), 3);

  const cache = responseCacheMiddleware();
  const req = { method: 'GET', originalUrl: '/api/public', query: {} };
  const response = () => ({ statusCode: 200, json() {}, set() { return this; } });
  const res = response();
  await cache(req, res, () => {});
  clearCache();
  res.json({success:true});
  let missed = false;
  await cache(req, response(), () => { missed = true; });
  assert.equal(missed, true);
});

test('dashboard totals, scoped pages and transactional fee assignment', async t => {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'portal-performance-'));
  process.env.LOCAL_DB_FILE = path.join(dir, 'test.json');
  const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGODB_DB_NAME = 'schoolportal_test_optimizations';
  process.env.MONGODB_URI = db.getUri(process.env.MONGODB_DB_NAME);
  const { connectMongoDB, disconnectMongoDB } = require('../src/config/database');
  t.after(async () => { await disconnectMongoDB(); await db.stop(); fs.rmSync(dir, { recursive:true, force:true }); });
  const opening = connectMongoDB();
  assert.equal(connectMongoDB(), opening);
  assert.equal(await opening, true);
  const model = name => require('../src/models/' + name);
  const id = () => new (require('mongoose').Types.ObjectId)();
  const admin = { _id:id(), role:'super_admin', isOwner:true, email:'admin@example.test' };
  const { getDashboardStats } = require('../src/controllers/dashboardController');
  const { getStudents } = require('../src/controllers/studentController');
  const { bulkAssignFeeStructure } = require('../src/controllers/studentFeeController');
  const call = async (fn,user,query={},body={}) => {
    const res = { statusCode:200, status(code){this.statusCode=code;return this;}, json(value){return value;} };
    const value = await fn({user,query,body,headers:{},get:()=>'',ip:'127.0.0.1'},res);
    assert.ok(value.success, value.message);
    return value;
  };
  const sessionId = id();
  const { _id:classId } = await model('Class').create({name:'Test',gradeLevel:9});
  const sections = [id(),id()];
  await model('Section').collection.insertMany(sections.map((_id,i)=>({_id,classId,name:String(i),isActive:true})));
  const teacherId = id();
  await model('Teacher').collection.insertOne({_id:teacherId,status:'active',assignedClasses:[{classId,sectionId:sections[0]}]});
  const teacher = {role:'teacher',teacherId};
  const students = await model('Student').insertMany([3,1,2].map((roll,i)=>({
    classId, sectionId:sections[i===2?1:0], fullName:'Student '+roll,
    rollNumber:String(roll), email:roll+'@example.test', enrollmentNumber:'S'+roll,
  })));
  const all = await call(getStudents,teacher);
  const page = await call(getStudents,teacher,{page:'2',limit:'1'});
  assert.equal(all.count,2);
  assert.equal(page.pagination.total,2);
  assert.equal(page.data[0].id,all.data[1].id);
  const studentId = students[0]._id;
  await model('Attendance').create({classId,date:'2026-12-01',markedBy:admin._id,
    records:[{studentId:students[1]._id,status:'ABSENT'},{studentId,status:'LATE'}]});
  const academicYear = '2026-27';
  const structure = await model('FeeStructure').create({name:'Test',academicYear,classId,sessionId,tuitionFee:150});
  const body = {sessionId,academicYear,feeStructureId:structure._id,studentIds:students.map(s=>String(s._id))};
  const assigned = await call(bulkAssignFeeStructure,admin,{},body);
  assert.equal(assigned.data.assigned,3);
  assert.ok(assigned.data.students.every(s=>s.id));
  assert.equal((await call(bulkAssignFeeStructure,admin,{},body)).data.skipped,3);
  const own = await call(getDashboardStats,{role:'student',studentId});
  assert.equal(own.data.attendanceSummary.presentDays,1);
  assert.equal(own.data.feeSummary.totalPayable,150);
  const [school,section] = await Promise.all([call(getDashboardStats,admin),
    call(getDashboardStats,admin,{sectionId:String(sections[0])})]);
  assert.equal(school.data.totalStudents,3);
  assert.equal(school.data.financialSummary.totalFeeDemand,450);
  assert.equal(section.data.totalStudents,2);
  assert.equal(section.data.financialSummary.totalFeeDemand,300);
  for (const name of ['StudentFee','FeePayment']) {
    await model(name).init();
    const indexes = await model(name).collection.indexes();
    for (const field of ['studentId','legacyStudentId']) {
      assert.ok(indexes.some(index=>index.key[field]===1 && index.key.createdAt===-1));
    }
  }
  const payments = model('FeePayment').collection;
  const payment = { transactionId:'T1',status:'COMPLETED',receiptNumber:'A',razorpayPaymentId:'P1',razorpayOrderId:'O1' };
  await payments.insertOne({...payment});
  await assert.rejects(payments.insertOne({...payment, receiptNumber:'B', razorpayPaymentId:'P2', razorpayOrderId:'O2'}), {code:11000});
  await payments.insertOne({transactionId:'T1',status:'CANCELLED',receiptNumber:'C'});
  for (const key of ['razorpayPaymentId','razorpayOrderId']) {
    await assert.rejects(payments.insertOne({transactionId:'T3',status:'COMPLETED',receiptNumber:'D',[key]:payment[key]}), {code:11000});
  }
  for (const value of [null,'']) {
    for (const suffix of ['A','B']) {
      const code = 'blank-'+String(value)+suffix;
      await payments.insertOne({transactionId:code,receiptNumber:code,status:'COMPLETED',razorpayOrderId:value,razorpayPaymentId:value});
    }
  }
});
