// Read-only attendance integrity summary. Never creates models or indexes.
const mongoose = require('mongoose');
const config = require('../src/config/env');

async function main() {
  if (!config.mongodb.uri) throw new Error('MongoDB is not configured');
  await mongoose.connect(config.mongodb.uri, {
    dbName: config.mongodb.dbName,
    autoIndex: false,
    autoCreate: false,
    serverSelectionTimeoutMS: 8000,
  });
  const db = mongoose.connection.db;
  const attendance = db.collection('attendances');
  const students = db.collection('students');
  const [summary] = await attendance.aggregate([
    { $unwind: '$records' },
    { $lookup: { from: 'students', localField: 'records.studentId', foreignField: '_id', as: 'student' } },
    { $unwind: { path: '$student', preserveNullAndEmptyArrays: true } },
    { $group: {
      _id: null,
      records: { $sum: 1 },
      missingStudent: { $sum: { $cond: [{ $eq: [{ $ifNull: ['$student._id', null] }, null] }, 1, 0] } },
      currentClassMismatch: { $sum: { $cond: [{ $and: [{ $ne: [{ $ifNull: ['$student._id', null] }, null] }, { $ne: ['$classId', '$student.classId'] }] }, 1, 0] } },
      currentSectionMismatch: { $sum: { $cond: [{ $and: [{ $ne: [{ $ifNull: ['$student._id', null] }, null] }, { $ne: [{ $ifNull: ['$sectionId', null] }, { $ifNull: ['$student.sectionId', null] }] }] }, 1, 0] } },
      currentSessionMismatch: { $sum: { $cond: [{ $and: [{ $ne: [{ $ifNull: ['$student._id', null] }, null] }, { $ne: [{ $ifNull: ['$sessionId', null] }, { $ifNull: ['$student.sessionId', null] }] }] }, 1, 0] } },
    } },
    { $project: { _id: 0 } },
  ], { maxTimeMS: 15000, allowDiskUse: false }).toArray();
  const duplicates = await attendance.aggregate([
    { $group: { _id: { classId: '$classId', sectionId: '$sectionId', date: '$date' }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $count: 'groups' },
  ], { maxTimeMS: 15000, allowDiskUse: false }).toArray();
  const missingEnrollment = await students.countDocuments({ status: 'active', $or: [{ enrollmentNumber: { $exists: false } }, { enrollmentNumber: null }, { enrollmentNumber: '' }] }, { maxTimeMS: 15000 });
  const [studentReferences] = await students.aggregate([
    { $match: { status: 'active' } },
    { $lookup: { from: 'classes', localField: 'classId', foreignField: '_id', as: 'classRef' } },
    { $lookup: { from: 'sections', localField: 'sectionId', foreignField: '_id', as: 'sectionRef' } },
    { $lookup: { from: 'academicsessions', localField: 'sessionId', foreignField: '_id', as: 'sessionRef' } },
    { $group: {
      _id: null,
      activeStudents: { $sum: 1 },
      missingClassReference: { $sum: { $cond: [{ $eq: [{ $size: '$classRef' }, 0] }, 1, 0] } },
      missingSectionReference: { $sum: { $cond: [{ $eq: [{ $size: '$sectionRef' }, 0] }, 1, 0] } },
      missingSessionReference: { $sum: { $cond: [{ $eq: [{ $size: '$sessionRef' }, 0] }, 1, 0] } },
      sectionClassMismatch: { $sum: { $cond: [{ $and: [{ $gt: [{ $size: '$sectionRef' }, 0] }, { $ne: ['$classId', { $arrayElemAt: ['$sectionRef.classId', 0] }] }] }, 1, 0] } },
    } },
    { $project: { _id: 0 } },
  ], { maxTimeMS: 15000, allowDiskUse: false }).toArray();
  console.log(JSON.stringify({ attendance: summary || { records: 0 }, duplicateClassSectionDateGroups: duplicates[0]?.groups || 0, activeStudentsMissingEnrollment: missingEnrollment, activeStudentReferences: studentReferences || { activeStudents: 0 } }));
}

const deadline = setTimeout(() => { console.error('Read-only audit could not complete: connection or query timed out'); process.exit(1); }, 20000);
main().catch(error => { console.error(`Read-only audit could not complete: ${error.name}`); process.exitCode = 1; }).finally(async () => { clearTimeout(deadline); await mongoose.disconnect(); });
