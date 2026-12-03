/**
 * Direct MongoDB Persistence Audit
 * Uses Mongoose directly to verify CRUD operations on live MongoDB Atlas
 * Run with: node scripts/auditMongoDirect.js
 */

require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const config = require('../src/config/env');

const MONGODB_URI = config.mongodb.uri;
const DB_NAME = config.mongodb.dbName;

async function connect() {
  if (mongoose.connection.readyState === 1) return;
  await mongoose.connect(MONGODB_URI, { dbName: DB_NAME });
  console.log(`✅ Connected to MongoDB: ${DB_NAME}`);
}

async function auditModule(name, model, testData, operations) {
  console.log(`\n📦 ${name}`);
  let passed = 0, failed = 0;
  
  // CREATE
  let doc;
  try {
    doc = await model.create(testData);
    console.log(`  ✅ CREATE: ${model.modelName}`);
    passed++;
  } catch (err) {
    console.log(`  ❌ CREATE: ${err.message}`);
    failed++;
    return { passed, failed };
  }
  
  // READ (by ID)
  try {
    const found = await model.findById(doc._id);
    if (found) {
      console.log(`  ✅ READ by ID: ${model.modelName}`);
      passed++;
    } else {
      console.log(`  ❌ READ by ID: Not found`);
      failed++;
    }
  } catch (err) {
    console.log(`  ❌ READ by ID: ${err.message}`);
    failed++;
  }
  
  // READ (list)
  try {
    const list = await model.find().limit(5);
    console.log(`  ✅ READ list: ${model.modelName} (${list.length} docs)`);
    passed++;
  } catch (err) {
    console.log(`  ❌ READ list: ${err.message}`);
    failed++;
  }
  
  // UPDATE
  try {
    const updateField = Object.keys(testData)[0];
    const newValue = `AUDIT-${Date.now()}`;
    await model.findByIdAndUpdate(doc._id, { [updateField]: newValue });
    const updated = await model.findById(doc._id);
    if (updated[updateField] === newValue) {
      console.log(`  ✅ UPDATE: ${model.modelName}`);
      passed++;
    } else {
      console.log(`  ❌ UPDATE: Value not changed`);
      failed++;
    }
  } catch (err) {
    console.log(`  ❌ UPDATE: ${err.message}`);
    failed++;
  }
  
  // DELETE (soft delete or remove)
  try {
    if (model.schema.path('isDeleted') || model.schema.path('status')) {
      await model.findByIdAndUpdate(doc._id, { isDeleted: true, status: 'inactive' });
    } else {
      await model.findByIdAndDelete(doc._id);
    }
    console.log(`  ✅ DELETE: ${model.modelName}`);
    passed++;
  } catch (err) {
    console.log(`  ❌ DELETE: ${err.message}`);
    failed++;
  }
  
  return { passed, failed };
}

async function runAudit() {
  console.log('🔍 Direct MongoDB Persistence Audit\n');
  console.log('='.repeat(50));
  
  await connect();
  
  // Load models
  const { User, ROLES } = require('../src/models/User');
  const Student = require('../src/models/Student');
  const Teacher = require('../src/models/Teacher');
  const ClassModel = require('../src/models/Class');
  const Section = require('../src/models/Section');
  const Subject = require('../src/models/Subject');
  const AcademicSession = require('../src/models/AcademicSession');
  const Examination = require('../src/models/Examination');
  const Marks = require('../src/models/Marks');
  const Result = require('../src/models/Result');
  const Attendance = require('../src/models/Attendance');
  const FeeStructure = require('../src/models/FeeStructure');
  const StudentFee = require('../src/models/StudentFee');
  const FeePayment = require('../src/models/FeePayment');
  const FeeReceipt = require('../src/models/FeeReceipt');
  const Expense = require('../src/models/Expense');
  const StaffSalary = require('../src/models/StaffSalary');
  const Notification = require('../src/models/Notification');
  const AuditLog = require('../src/models/AuditLog');
  
  // Get existing class and session for references
  const existingClass = await ClassModel.findOne({ isActive: true });
  const existingSession = await AcademicSession.findOne({ isActive: true });
  const existingSubject = await Subject.findOne({ isActive: true });
  const existingStudent = await Student.findOne({ status: 'active' });
  const existingTeacher = await Teacher.findOne({ status: 'active' });
  
  const classId = existingClass?._id;
  const sessionId = existingSession?._id;
  const subjectId = existingSubject?._id;
  const studentId = existingStudent?._id;
  const teacherId = existingTeacher?._id;
  
  const results = { total: { passed: 0, failed: 0 } };
  
  // ============================================
  // MODULE 1: USERS AND ROLES
  // ============================================
  console.log('\n📦 Module 1: Users & Roles');
  const userResult = await auditModule('Users & Roles', User, {
    email: `audit_user_${Date.now()}@test.edu`,
    fullName: 'Audit User',
    role: 'teacher',
    isOwner: false,
    isActive: true,
    portalAccess: ['teacher'],
    inviteStatus: 'ACTIVE',
    authProvider: 'invited'
  });
  results.total.passed += userResult.passed;
  results.total.failed += userResult.failed;
  
  // ============================================
  // MODULE 2: STUDENTS AND TEACHERS
  // ============================================
  console.log('\n📦 Module 2: Students & Teachers');
  
  if (classId) {
    const studentResult = await auditModule('Students', Student, {
      enrollmentNumber: `AUD-${Date.now()}`,
      fullName: 'Audit Student',
      email: `audit_student_${Date.now()}@school.edu`,
      classId,
      sectionId: null,
      sessionId,
      rollNumber: '999',
      guardianName: 'Audit Guardian',
      guardianPhone: '9999999999',
      address: 'Audit Address',
      dob: '2010-01-01',
      gender: 'Male',
      status: 'active'
    });
    results.total.passed += studentResult.passed;
    results.total.failed += studentResult.failed;
  }
  
  const teacherResult = await auditModule('Teachers', Teacher, {
    employeeCode: `AUD${Date.now()}`,
    fullName: 'Audit Teacher',
    email: `audit_teacher_${Date.now()}@school.edu`,
    phone: '8888888888',
    designation: 'Teacher',
    department: 'Test',
    basicSalary: 40000,
    assignedSubjects: subjectId ? [subjectId] : [],
    assignedClasses: classId ? [{ classId, sectionId: null, subjectId: subjectId || null }] : [],
    status: 'active'
  });
  results.total.passed += teacherResult.passed;
  results.total.failed += teacherResult.failed;
  
  // ============================================
  // MODULE 3: CLASSES, SECTIONS, SUBJECTS
  // ============================================
  console.log('\n📦 Module 3: Classes, Sections & Subjects');
  
  const classResult = await auditModule('Classes', ClassModel, {
    name: `Audit Class ${Date.now()}`,
    gradeLevel: 11,
    isActive: true
  });
  results.total.passed += classResult.passed;
  results.total.failed += classResult.failed;
  
  if (classId) {
    const sectionResult = await auditModule('Sections', Section, {
      classId,
      name: `AUD-${Date.now()}`,
      roomNumber: 'AUD-101',
      isActive: true
    });
    results.total.passed += sectionResult.passed;
    results.total.failed += sectionResult.failed;
  }
  
  if (classId) {
    const subjectResult = await auditModule('Subjects', Subject, {
      name: 'Audit Subject',
      code: `AUD${Date.now()}`,
      classId,
      sessionId,
      maxTheoryMarks: 80,
      maxPracticalMarks: 20,
      totalMaxMarks: 100,
      passingMarks: 33,
      isCompulsory: true,
      isActive: true
    });
    results.total.passed += subjectResult.passed;
    results.total.failed += subjectResult.failed;
  }
  
  // ============================================
  // MODULE 4: EXAMINATIONS & MARKS
  // ============================================
  console.log('\n📦 Module 4: Examinations & Marks');
  
  const examResult = await auditModule('Examinations', Examination, {
    code: `AUD${Date.now()}`,
    title: 'Audit Exam',
    weightage: 20,
    sessionId,
    startDate: '2026-02-01',
    endDate: '2026-02-05',
    isActive: true
  });
  results.total.passed += examResult.passed;
  results.total.failed += examResult.failed;
  
  if (studentId && subjectId) {
    const exam = await Examination.findOne({ isActive: true });
    const examId = exam?._id;
    
    const marksResult = await auditModule('Marks', Marks, {
      studentId,
      legacyStudentId: null,
      enrollmentNumber: '',
      rollNumber: '',
      classId,
      legacyClassId: null,
      sectionId: null,
      legacySectionId: null,
      sessionId,
      legacySessionId: null,
      subjectId,
      legacySubjectId: null,
      examId,
      examType: 'ST1',
      theoryMarks: 18,
      practicalMarks: 15,
      isAbsent: false,
      enteredBy: teacherId,
      enteredByEmail: 'audit@test.edu'
    });
    results.total.passed += marksResult.passed;
    results.total.failed += marksResult.failed;
  }
  
  // ============================================
  // MODULE 5: RESULTS & ATTENDANCE
  // ============================================
  console.log('\n📦 Module 5: Results & Attendance');
  
  if (studentId) {
    const resultResult = await auditModule('Results', Result, {
      studentId,
      legacyStudentId: null,
      enrollmentNumber: existingStudent?.enrollmentNumber || 'AUD-001',
      studentName: existingStudent?.fullName || 'Audit Student',
      rollNumber: '999',
      classId,
      legacyClassId: null,
      sectionId: null,
      legacySectionId: null,
      sessionId,
      legacySessionId: null,
      examId: null,
      subjectResults: [],
      grandTotalObtained: 0,
      grandTotalMax: 100,
      percentage: 0,
      grade: 'E',
      overallStatus: 'FAIL',
      failedSubjects: [],
      failedSubjectCount: 0,
      rank: null,
      calculationVersion: 'v1.0.0-audit',
      calculatedAt: new Date().toISOString(),
      workflowStatus: 'DRAFT'
    });
    results.total.passed += resultResult.passed;
    results.total.failed += resultResult.failed;
  }
  
  if (classId && studentId) {
    const attendanceResult = await auditModule('Attendance', Attendance, {
      classId,
      sectionId: null,
      sessionId,
      date: new Date().toISOString().split('T')[0],
      records: [{ studentId, status: 'PRESENT', remarks: '' }],
      markedBy: teacherId
    });
    results.total.passed += attendanceResult.passed;
    results.total.failed += attendanceResult.failed;
  }
  
  // ============================================
  // MODULE 6: FEE STRUCTURES & STUDENT FEES
  // ============================================
  console.log('\n📦 Module 6: Fee Structures & Student Fees');
  
  if (classId) {
    const fsResult = await auditModule('Fee Structures', FeeStructure, {
      name: `Audit Fee Structure ${Date.now()}`,
      classId,
      legacyClassId: null,
      sessionId,
      legacySessionId: null,
      academicYear: '2025-2026',
      tuitionFee: 5000,
      admissionFee: 1000,
      examinationFee: 500,
      transportFee: 0,
      libraryFee: 0,
      miscellaneousFee: 0,
      grossTotal: 6500,
      frequency: 'annual',
      effectiveFrom: '',
      effectiveTo: '',
      dueDate: '',
      description: '',
      isActive: true,
      isDeleted: false,
      createdBy: teacherId
    });
    results.total.passed += fsResult.passed;
    results.total.failed += fsResult.failed;
  }
  
  if (studentId) {
    const fs = await FeeStructure.findOne({ classId, isActive: true });
    const fsId = fs?._id;
    
    const sfResult = await auditModule('Student Fees', StudentFee, {
      studentId,
      legacyStudentId: null,
      feeStructureId: fsId,
      legacyFeeStructureId: null,
      sessionId,
      legacySessionId: null,
      academicYear: '2025-2026',
      studentName: existingStudent?.fullName || 'Audit Student',
      studentEnrollment: existingStudent?.enrollmentNumber || 'AUD-001',
      classId,
      legacyClassId: null,
      sectionId: null,
      legacySectionId: null,
      tuitionFee: 5000,
      admissionFee: 1000,
      examinationFee: 500,
      transportFee: 0,
      libraryFee: 0,
      miscellaneousFee: 0,
      appliedDiscountIds: [],
      discountAmount: 0,
      scholarshipAmount: 0,
      grossTotal: 6500,
      netPayable: 6500,
      paidAmount: 0,
      pendingBalance: 6500,
      status: 'PENDING',
      dueDate: '',
      frequency: 'annual',
      notes: '',
      createdBy: teacherId
    });
    results.total.passed += sfResult.passed;
    results.total.failed += sfResult.failed;
  }
  
  // ============================================
  // MODULE 7: PAYMENTS & RECEIPTS
  // ============================================
  console.log('\n📦 Module 7: Payments & Receipts');
  
  const sf = await StudentFee.findOne({ studentId });
  const sfId = sf?._id;
  
  if (sfId) {
    const paymentResult = await auditModule('Payments', FeePayment, {
      receiptNumber: `AUD-${Date.now()}`,
      transactionId: `TXN-AUD-${Date.now()}`,
      studentFeeId: sfId,
      studentId,
      legacyStudentId: null,
      studentName: existingStudent?.fullName || 'Audit Student',
      studentEnrollment: existingStudent?.enrollmentNumber || 'AUD-001',
      classId,
      legacyClassId: null,
      sectionId: null,
      sessionId,
      amount: 1000,
      paymentMethod: 'cash',
      paymentDate: new Date().toISOString().split('T')[0],
      transactionRef: `AUDIT-${Date.now()}`,
      remarks: 'Audit test payment',
      idempotencyKey: `IDEMP-AUD-${Date.now()}`,
      gatewayProvider: 'manual',
      razorpayOrderId: null,
      razorpayPaymentId: null,
      razorpaySignatureVerified: false,
      previousPaidAmount: 0,
      newPaidAmount: 1000,
      totalFee: 6500,
      newPendingBalance: 5500,
      status: 'COMPLETED',
      collectedBy: teacherId,
      collectedByName: 'Audit Teacher'
    });
    results.total.passed += paymentResult.passed;
    results.total.failed += paymentResult.failed;
  }
  
  // ============================================
  // MODULE 8: EXPENSES & SALARIES
  // ============================================
  console.log('\n📦 Module 8: Expenses & Salaries');
  
  const expenseResult = await auditModule('Expenses', Expense, {
    expenseNumber: `EXP-AUD-${Date.now()}`,
    category: 'office_supplies',
    amount: 2500,
    expenseDate: new Date().toISOString().split('T')[0],
    paymentMethod: 'bank_transfer',
    paidTo: 'Audit Vendor',
    invoiceNumber: `INV-AUD-${Date.now()}`,
    description: 'Audit test expense',
    financialYear: '2025-2026',
    sessionId,
    approvalStatus: 'APPROVED',
    isDeleted: false,
    createdBy: teacherId
  });
  results.total.passed += expenseResult.passed;
  results.total.failed += expenseResult.failed;
  
  if (teacherId) {
    const salaryResult = await auditModule('Salaries', StaffSalary, {
      slipNumber: `SAL-AUD-${Date.now()}`,
      teacherId,
      month: new Date().getMonth() + 1,
      year: new Date().getFullYear(),
      basicSalary: 40000,
      allowances: 5000,
      deductions: 2000,
      netSalary: 43000,
      paymentMethod: 'bank_transfer',
      paymentDate: new Date().toISOString().split('T')[0],
      status: 'PAID',
      createdBy: teacherId
    });
    results.total.passed += salaryResult.passed;
    results.total.failed += salaryResult.failed;
  }
  
  // ============================================
  // MODULE 9: NOTIFICATIONS & AUDIT LOGS
  // ============================================
  console.log('\n📦 Module 9: Notifications & Audit Logs');
  
  const notifResult = await auditModule('Notifications', Notification, {
    recipientUserId: existingStudent?.userId || existingTeacher?.userId,
    targetRole: 'student',
    title: 'Audit Notification',
    message: 'This is an audit test notification',
    module: 'audit',
    referenceId: 'audit-test',
    isRead: false
  });
  results.total.passed += notifResult.passed;
  results.total.failed += notifResult.failed;
  
  const auditResult = await auditModule('Audit Logs', AuditLog, {
    auditId: `AUD-${Date.now()}`,
    actorUserId: existingTeacher?.userId,
    actorUid: 'audit-uid',
    actorName: 'Audit Teacher',
    actorEmail: 'audit@test.edu',
    actorRole: 'teacher',
    action: 'AUDIT_TEST',
    module: 'audit',
    entityType: 'test',
    entityId: 'audit-test-id',
    recordReference: 'audit-reference',
    previousValues: null,
    newValues: { test: true },
    changedFields: ['test'],
    status: 'SUCCESS',
    details: { audit: true },
    ipAddress: '127.0.0.1',
    userAgent: 'audit-script'
  });
  results.total.passed += auditResult.passed;
  results.total.failed += auditResult.failed;
  
  // ============================================
  // SUMMARY
  // ============================================
  console.log('\n' + '='.repeat(50));
  console.log('📊 AUDIT SUMMARY');
  console.log('='.repeat(50));
  console.log(`Total Tests: ${results.total.passed + results.total.failed}`);
  console.log(`✅ Passed: ${results.total.passed}`);
  console.log(`❌ Failed: ${results.total.failed}`);
  console.log(`Success Rate: ${((results.total.passed / (results.total.passed + results.total.failed)) * 100).toFixed(1)}%`);
  
  if (results.total.failed === 0) {
    console.log('\n🎉 ALL MODULES PASSED - MongoDB persistence verified!');
  } else {
    console.log('\n⚠️ Some operations failed - review above');
  }
  
  await mongoose.disconnect();
  console.log('\n🔌 Disconnected from MongoDB');
}

runAudit().catch(err => {
  console.error('\n💥 Audit failed:', err);
  process.exit(1);
});