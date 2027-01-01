const mongoose = require('mongoose');

const attendanceRecordSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    status: { type: String, enum: ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'LEAVE', 'EXCUSED'], required: true },
    remarks: { type: String, default: '' },
  },
  { _id: false }
);

const attendanceSchema = new mongoose.Schema(
  {
    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },
    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', default: null },
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSession', default: null },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    generalSubjects: {
      type: [new mongoose.Schema({
        subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
        name: { type: String, required: true },
      }, { _id: false })],
      default: undefined,
    },
    date: { type: String, required: true }, // YYYY-MM-DD
    records: { type: [attendanceRecordSchema], default: [] },
    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        return ret;
      },
    },
  }
);

attendanceSchema.index({ classId: 1, sectionId: 1, date: 1 }, { unique: true });
attendanceSchema.index({ classId: 1, sectionId: 1, date: -1, 'records.status': 1 });
attendanceSchema.index({ 'records.studentId': 1, date: -1 });
attendanceSchema.index({ classId: 1, sessionId: 1, date: -1 });
attendanceSchema.index({ sessionId: 1, date: -1 });
attendanceSchema.index({ markedBy: 1, date: -1 });
attendanceSchema.index({ date: -1 });

module.exports = mongoose.model('Attendance', attendanceSchema);
