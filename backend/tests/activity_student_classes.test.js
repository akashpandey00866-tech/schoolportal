process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { User } = require('../src/models/User');
const Student = require('../src/models/Student');
const { activityStudentClasses } = require('../src/services/activityStudentClasses');

test('Mongo lookup matches students to their own linked accounts and resolved class names', async () => {
  const userOne = '507f1f77bcf86cd799439011';
  const userTwo = '507f1f77bcf86cd799439012';
  const studentOne = '507f1f77bcf86cd799439021';
  const studentTwo = '507f1f77bcf86cd799439022';
  const oldUserFind = User.find;
  const oldStudentFind = Student.find;
  let userFilter, studentFilter;
  User.find = filter => { userFilter = filter; return { select: () => ({ lean: async () => [{ _id: userOne, studentId: studentOne }, { _id: userTwo, studentId: null }] }) }; };
  Student.find = filter => { studentFilter = filter; return { select: () => ({ populate: () => ({ lean: async () => [{ _id: studentOne, classId: { name: 'Class 7' } }, { _id: studentTwo, userId: userTwo, classId: null }] }) }) }; };
  try {
    const result = await activityStudentClasses([{ role: 'student', userId: userOne }, { role: 'student', userId: userTwo }, { role: 'teacher', userId: '507f1f77bcf86cd799439013' }, { role: 'student', userId: 'invalid' }], true);
    assert.deepEqual(userFilter, { _id: { $in: [userOne, userTwo] }, role: 'student' });
    assert.deepEqual(studentFilter, { $or: [{ _id: { $in: [studentOne] } }, { userId: { $in: [userTwo] } }] });
    assert.equal(result.get(userOne), 'Class 7');
    assert.equal(result.has(userTwo), false);
    assert.equal(result.size, 1);
  } finally { User.find = oldUserFind; Student.find = oldStudentFind; }
});
