const mongoose = require('mongoose');
const { User } = require('../models/User');
const Student = require('../models/Student');
const { db, COLLECTIONS } = require('../config/firebase');

// Current profile class, not a claim about the class at the time of an event.
async function activityStudentClasses(accounts, mongo) {
  const ids = [...new Set(accounts.filter(row => row.role === 'student' && row.userId).map(row => String(row.userId)))];
  const classes = new Map();
  if (!ids.length) return classes;
  if (mongo) {
    const validIds = ids.filter(id => mongoose.isValidObjectId(id));
    if (!validIds.length) return classes;
    const users = await User.find({ _id: { $in: validIds }, role: 'student' }).select('_id studentId').lean();
    const studentIds = users.map(user => user.studentId).filter(Boolean);
    const unlinkedIds = users.filter(user => !user.studentId).map(user => user._id);
    const alternatives = [];
    if (studentIds.length) alternatives.push({ _id: { $in: studentIds } });
    if (unlinkedIds.length) alternatives.push({ userId: { $in: unlinkedIds } });
    if (!alternatives.length) return classes;
    const students = await Student.find({ $or: alternatives }).select('_id userId classId').populate('classId', 'name').lean();
    const byId = new Map(students.map(student => [String(student._id), student]));
    const byUser = new Map(students.filter(student => student.userId).map(student => [String(student.userId), student]));
    for (const user of users) {
      const student = user.studentId ? byId.get(String(user.studentId)) : byUser.get(String(user._id));
      if (student?.classId?.name) classes.set(String(user._id), student.classId.name);
    }
    return classes;
  }
  await Promise.all(ids.map(async id => {
    const user = await db.collection(COLLECTIONS.USERS).doc(id).get();
    if (!user.exists || user.data()?.role !== 'student') return;
    const studentId = user.data()?.studentId;
    let student;
    if (studentId) {
      const snapshot = await db.collection(COLLECTIONS.STUDENTS).doc(String(studentId)).get();
      student = snapshot.exists ? snapshot.data() : null;
    } else {
      const snapshot = await db.collection(COLLECTIONS.STUDENTS).where('userId', '==', id).get();
      student = snapshot.docs[0]?.data();
    }
    const classId = student?.classId || student?.currentClassId;
    if (!classId || typeof classId !== 'string') return;
    const classDoc = await db.collection(COLLECTIONS.CLASSES).doc(classId).get();
    if (classDoc.exists && classDoc.data()?.name) classes.set(id, classDoc.data().name);
  }));
  return classes;
}

module.exports = { activityStudentClasses };
