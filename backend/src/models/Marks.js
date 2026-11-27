const mongoose = require('mongoose');

const marksSchema = new mongoose.Schema(
  {
    legacyId: { type: String, trim: true, index: { unique: true, sparse: true } },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
    legacyStudentId: { type: String, default: null },
    enrollmentNumber: { type: String, default: '' },
    rollNumber: { type: String, default: '' },
    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null },
    legacyClassId: { type: String, default: null },
    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', default: null },
    legacySectionId: { type: String, default: null },
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSession', default: null },
    legacySessionId: { type: String, default: null },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    legacySubjectId: { type: String, default: null },
    examId: { type: mongoose.Schema.Types.ObjectId, ref: 'Examination', default: null },
    examType: {
      type: String,
      enum: ['ST1', 'ST2', 'ST3', 'FINAL', 'PRACTICAL'],
      required: true,
    },
    theoryMarks: { type: Number, default: 0, min: 0 },
    practicalMarks: { type: Number, default: 0, min: 0 },
    isAbsent: { type: Boolean, default: false },
    enteredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    enteredByEmail: { type: String, default: '' },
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

marksSchema.index(
  { studentId: 1, subjectId: 1, examType: 1, sessionId: 1 },
  { unique: true, partialFilterExpression: { studentId: { $type: 'objectId' }, subjectId: { $type: 'objectId' } } }
);

module.exports = mongoose.model('Marks', marksSchema);
