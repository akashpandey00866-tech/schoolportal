process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const database = require('../src/config/database');
const StaffSalary = require('../src/models/StaffSalary');
const Teacher = require('../src/models/Teacher');
const originalConnected = database.isMongoConnected;
database.isMongoConnected = () => true;
const { getMySalarySlips } = require('../src/controllers/salaryController');
database.isMongoConnected = originalConnected;

test('Mongo salary query is scoped to the authenticated teacher ID', async () => {
  const oldFind = StaffSalary.find;
  const oldTeacherFind = Teacher.findOne;
  const teacherId = '507f1f77bcf86cd799439011';
  let filter;
  StaffSalary.find = query => { filter = query; return { sort: async () => [{ toJSON: () => ({ slipNumber: 'SAL-OWN', bankAccountNumber: 'private', netSalary: 10 }) }] }; };
  Teacher.findOne = () => { throw new Error('Unexpected identity fallback'); };
  const res = { set() {}, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  try {
    await getMySalarySlips({ user: { role: 'teacher', teacherId }, query: { teacherId: '507f1f77bcf86cd799439012' } }, res);
    assert.deepEqual(filter, { teacherId });
    assert.equal(res.body.data[0].slipNumber, 'SAL-OWN');
    assert.equal(res.body.data[0].bankAccountNumber, undefined);
  } finally { StaffSalary.find = oldFind; Teacher.findOne = oldTeacherFind; }
});
