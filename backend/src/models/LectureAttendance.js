const mongoose = require('mongoose');
const { Schema } = mongoose;
const ref = model => ({ type: Schema.Types.ObjectId, ref: model, required: true });

// Separate from the one-per-day register. Never replace daily sheets when marking a period.
const schema = new Schema({
  classId: ref('Class'),
  sectionId: ref('Section'),
  sessionId: ref('AcademicSession'),
  subjectId: ref('Subject'),
  date: { type: String, required: true },
  period: { type: Number, min: 1, max: 20, required: true },
  records: [new Schema({
    studentId: ref('Student'),
    status: { type: String, enum: ['PRESENT','LATE','ABSENT','HALF_DAY','LEAVE','EXCUSED'], required: true },
  }, { _id: false })],
  markedBy: ref('User'),
  updatedBy: ref('User'),
  revision: { type: Number, default: 1 },
}, { timestamps: true });

schema.index({ sessionId: 1, sectionId: 1, date: 1, period: 1 }, { unique: true });
schema.index({ 'records.studentId': 1, sessionId: 1, date: -1 });
module.exports = mongoose.model('LectureAttendance', schema);
