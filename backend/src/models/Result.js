const mongoose = require('mongoose');

const subjectResultSchema = new mongoose.Schema(
  {
    subjectId: { type: mongoose.Schema.Types.Mixed, default: null },
    subjectName: { type: String, default: '' },
    subjectCode: { type: String, default: '' },
    isCompulsory: { type: Boolean, default: true },
    st1Marks: { type: Number, default: 0 },
    st2Marks: { type: Number, default: 0 },
    st3Marks: { type: Number, default: 0 },
    finalTheoryMarks: { type: Number, default: 0 },
    practicalMarks: { type: Number, default: 0 },
    obtainedTotal: { type: Number, default: 0 },
    maxTotal: { type: Number, default: 100 },
    passingMarks: { type: Number, default: 33 },
    isAbsent: { type: Boolean, default: false },
    status: { type: String, enum: ['PASS', 'FAIL', 'ABSENT'], default: 'PASS' },
    grade: { type: String, default: '' },
  },
  { _id: false }
);

const resultSchema = new mongoose.Schema(
  {
    legacyId: { type: String, trim: true, index: { unique: true, sparse: true } },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
    legacyStudentId: { type: String, default: null },
    enrollmentNumber: { type: String, default: '' },
    studentName: { type: String, default: '' },
    rollNumber: { type: String, default: '' },
    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null },
    legacyClassId: { type: String, default: null },
    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', default: null },
    legacySectionId: { type: String, default: null },
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSession', default: null },
    legacySessionId: { type: String, default: null },
    examId: { type: mongoose.Schema.Types.ObjectId, ref: 'Examination', default: null },
    subjectResults: { type: [subjectResultSchema], default: [] },
    grandTotalObtained: { type: Number, default: 0 },
    grandTotalMax: { type: Number, default: 0 },
    percentage: { type: Number, default: 0 },
    grade: { type: String, default: '' },
    overallStatus: { type: String, enum: ['PASS', 'FAIL'], default: 'PASS' },
    failedSubjects: { type: [String], default: [] },
    failedSubjectCount: { type: Number, default: 0 },
    rank: { type: Number, default: null },
    calculationVersion: { type: String, default: 'v1.0.0-cbse-standard' },
    calculatedAt: { type: String, default: '' },
    workflowStatus: {
      type: String,
      enum: ['DRAFT', 'SUBMITTED', 'VERIFIED', 'REJECTED', 'PUBLISHED'],
      default: 'DRAFT',
    },
    rejectionReason: { type: String, default: null },
    submittedAt: { type: String, default: null },
    submittedByEmail: { type: String, default: null },
    verifiedAt: { type: String, default: null },
    verifiedByEmail: { type: String, default: null },
    publishedAt: { type: String, default: null },
    publishedByEmail: { type: String, default: null },
    orphanReconciliationStatus: { type: String, default: null },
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

resultSchema.index(
  { studentId: 1, sessionId: 1, classId: 1 },
  { unique: true, partialFilterExpression: { studentId: { $type: 'objectId' }, sessionId: { $type: 'objectId' }, classId: { $type: 'objectId' } } }
);
resultSchema.index({ workflowStatus: 1, classId: 1 });
resultSchema.index({ studentId: 1, workflowStatus: 1 });
resultSchema.index({ sessionId: 1, classId: 1, workflowStatus: 1 });
resultSchema.index({ classId: 1, sectionId: 1, sessionId: 1, workflowStatus: 1 });
resultSchema.index({ examId: 1, classId: 1, workflowStatus: 1 });
resultSchema.index({ percentage: -1 });
resultSchema.index({ publishedAt: -1 });

module.exports = mongoose.model('Result', resultSchema);
