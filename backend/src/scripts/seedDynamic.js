const fs = require('fs');
const path = require('path');
const { db, COLLECTIONS } = require('../config/firebase');
const config = require('../config/env');
const bcrypt = require('bcryptjs');
const { User, Student, Teacher, Subject, Marks, Result, ResultHistory } = require('../models');

const { resetStore } = require('../config/localDb');

const SEED_DIR = path.join(__dirname, '../config/seed');

function loadJson(filename) {
  const filePath = path.join(SEED_DIR, filename);
  if (!fs.existsSync(filePath)) {
    console.warn(`[Seed] Config file not found: ${filePath}`);
    return null;
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

async function runSeed() {
  console.log('[Seed] Starting dynamic seed from:', SEED_DIR);
  
  // Only reset local store if not using MongoDB and in safe mode
  const { isMongoConnected } = require('../config/database');
  if (!isMongoConnected()) {
    // Allow reset for seeding - this is intentional data initialization
    process.env.ALLOW_DESTRUCTIVE_RESET = 'true';
    resetStore();
  }
  const now = new Date().toISOString();

  // 1. School Settings
  console.log('[Seed] Seeding School Settings...');
  const schoolSettings = loadJson('school.json');
  if (schoolSettings) {
    await db.collection(COLLECTIONS.SCHOOL_SETTINGS).doc('default').set({
      ...schoolSettings,
      singletonKey: 'default',
      updatedAt: now
    });
  }

  // 2. Academic Sessions
  console.log('[Seed] Seeding Academic Sessions...');
  const sessions = loadJson('academic-sessions.json') || [];
  let activeSessionId = null;
  for (const session of sessions) {
    const { id, ...data } = session;
    await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).doc(id).set({
      ...data,
      createdAt: now
    });
    if (data.isActive) activeSessionId = id;
  }

  // 3. Classes
  console.log('[Seed] Seeding Classes...');
  const classes = loadJson('classes.json') || [];
  for (const cls of classes) {
    const { id, ...data } = cls;
    await db.collection(COLLECTIONS.CLASSES).doc(id).set({
      ...data,
      createdAt: now
    });
  }

  // 4. Sections
  console.log('[Seed] Seeding Sections...');
  const sections = loadJson('sections.json') || [];
  for (const section of sections) {
    const { id, ...data } = section;
    await db.collection(COLLECTIONS.SECTIONS).doc(id).set({
      ...data,
      createdAt: now
    });
  }

  // 5. Subjects
  console.log('[Seed] Seeding Subjects...');
  const subjects = loadJson('subjects.json') || [];
  for (const subject of subjects) {
    const { id, ...data } = subject;
    await db.collection(COLLECTIONS.SUBJECTS).doc(id).set({
      ...data,
      createdAt: now
    });
  }

  // 6. Examinations
  console.log('[Seed] Seeding Examinations...');
  const examinations = loadJson('examinations.json') || [];
  for (const exam of examinations) {
    const { id, ...data } = exam;
    await db.collection(COLLECTIONS.EXAMINATIONS).doc(id).set({
      ...data,
      createdAt: now
    });
  }

  // 7. Users, Teachers, Students
  console.log('[Seed] Seeding Users, Teachers, Students...');
  const usersConfig = loadJson('users.json') || {};
  
  // Helper to create user
  async function createUser(userData, portalAccess) {
    const { email, password, fullName, role, isOwner, isActive } = userData;
    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(password, salt);
    
    const userId = email.toLowerCase().replace(/[^a-z0-9]/g, '_');
    
    const userDoc = {
      uid: userId,
      email: email.toLowerCase(),
      name: fullName,
      fullName,
      role,
      isOwner: Boolean(isOwner),
      isActive: isActive !== false,
      passwordHash,
      portalAccess: portalAccess || getPortalAccess(role, isOwner),
      inviteStatus: 'ACTIVE',
      emailVerified: true,
      createdAt: now,
      updatedAt: now
    };
    
    await db.collection(COLLECTIONS.USERS).doc(userId).set(userDoc);
    return { id: userId, ...userDoc };
  }

  function getPortalAccess(role, isOwner) {
    if (isOwner || role === 'super_admin') {
      return ['admin', 'teacher', 'student', 'result_publication', 'accounts'];
    }
    if (role === 'admin') return ['admin', 'result_publication', 'accounts'];
    if (role === 'accounts_admin' || role === 'accounts_staff') return ['accounts'];
    if (role === 'teacher') return ['teacher'];
    return ['student'];
  }

  // Create owner
  if (usersConfig.owner) {
    await createUser(usersConfig.owner, ['admin', 'teacher', 'student', 'result_publication', 'accounts']);
    console.log('[Seed] Created owner:', usersConfig.owner.email);
  }

  // Create admin
  if (usersConfig.admin) {
    await createUser(usersConfig.admin, ['admin', 'result_publication', 'accounts']);
    console.log('[Seed] Created admin:', usersConfig.admin.email);
  }

  // Create teacher
  let teacherUser = null;
  if (usersConfig.teacher) {
    teacherUser = await createUser(usersConfig.teacher, ['teacher']);
    console.log('[Seed] Created teacher:', usersConfig.teacher.email);
  }

  // Create students
  const students = usersConfig.students || [];
  for (const studentData of students) {
    const { enrollmentNumber, classId, sectionId, rollNumber, admissionNumber, ...userData } = studentData;
    const studentUser = await createUser(userData, ['student']);
    
    // Create Student record
    const studentId = `std_${enrollmentNumber.replace(/[^a-zA-Z0-9]/g, '_')}`;
    await db.collection(COLLECTIONS.STUDENTS).doc(studentId).set({
      enrollmentNumber,
      fullName: userData.fullName,
      email: userData.email,
      classId,
      sectionId,
      rollNumber: String(rollNumber),
      admissionNumber,
      status: 'active',
      userId: studentUser.id,
      sessionId: activeSessionId,
      createdAt: now,
      updatedAt: now
    });
    
    // Link student to user
    await db.collection(COLLECTIONS.USERS).doc(studentUser.id).update({
      studentId,
      updatedAt: new Date().toISOString()
    });
    
    console.log('[Seed] Created student:', userData.fullName, '(', enrollmentNumber, ')');
  }

  // 8. Link teacher to Teacher collection
  if (teacherUser) {
    const teacherId = 'tch_001';
    await db.collection(COLLECTIONS.TEACHERS).doc(teacherId).set({
      userId: teacherUser.id,
      employeeId: 'EMP-001',
      fullName: usersConfig.teacher.fullName,
      email: usersConfig.teacher.email,
      phone: '+91 98765 43211',
      qualification: 'M.Sc., B.Ed.',
      department: 'Mathematics',
      assignedClasses: [
        { classId: 'class_10', sectionId: 'sec_10_A', subjectIds: ['sub_mth_10'] }
      ],
      dateOfJoining: '2020-04-01',
      status: 'active',
      createdAt: now,
      updatedAt: now
    });
    
    // Link teacher to user
    await db.collection(COLLECTIONS.USERS).doc(teacherUser.id).update({
      teacherId,
      updatedAt: new Date().toISOString()
    });
    
    console.log('[Seed] Created teacher profile:', usersConfig.teacher.fullName);
  }

  // 9. Sample Fee Structures
  console.log('[Seed] Seeding Fee Structures...');
  const feeStructures = [
    {
      id: 'fee_struct_10',
      name: 'Class 10 Annual Fee Structure',
      classId: 'class_10',
      sessionId: activeSessionId,
      components: [
        { name: 'Tuition Fee', amount: 48000, type: 'TUITION', frequency: 'MONTHLY', isMandatory: true },
        { name: 'Annual Charges', amount: 12000, type: 'ANNUAL', frequency: 'YEARLY', isMandatory: true },
        { name: 'Exam Fee', amount: 3000, type: 'EXAMINATION', frequency: 'YEARLY', isMandatory: true },
        { name: 'Activity Fee', amount: 2000, type: 'ACTIVITY', frequency: 'YEARLY', isMandatory: false }
      ],
      isActive: true,
      createdAt: now,
      updatedAt: now
    }
  ];
  
  for (const fs of feeStructures) {
    const { id, ...data } = fs;
    await db.collection(COLLECTIONS.FEE_STRUCTURES).doc(id).set(data);
  }

  // 10. Student Fees (based on fee structures)
  console.log('[Seed] Seeding Student Fees...');
  const studentFeeData = [
    {
      id: 'sf_std_001',
      studentId: 'std_ENR_2025_001',
      studentName: 'Aarav Verma',
      studentEnrollment: 'ENR-2025-001',
      classId: 'class_10',
      sectionId: 'sec_10_A',
      sessionId: activeSessionId,
      feeStructureId: 'fee_struct_10',
      components: [
        { name: 'Tuition Fee', type: 'TUITION', amount: 48000, paidAmount: 24000, frequency: 'MONTHLY', dueDate: '2025-05-05' },
        { name: 'Annual Charges', type: 'ANNUAL', amount: 12000, paidAmount: 12000, frequency: 'YEARLY', dueDate: '2025-04-15' },
        { name: 'Exam Fee', type: 'EXAMINATION', amount: 3000, paidAmount: 0, frequency: 'YEARLY', dueDate: '2025-11-01' },
        { name: 'Activity Fee', type: 'ACTIVITY', amount: 2000, paidAmount: 0, frequency: 'YEARLY', dueDate: '2025-07-01' }
      ],
      netPayable: 65000,
      paidAmount: 36000,
      pendingBalance: 29000,
      status: 'PARTIAL',
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'sf_std_002',
      studentId: 'std_ENR_2025_002',
      studentName: 'Diya Sen',
      studentEnrollment: 'ENR-2025-002',
      classId: 'class_10',
      sectionId: 'sec_10_A',
      sessionId: activeSessionId,
      feeStructureId: 'fee_struct_10',
      components: [
        { name: 'Tuition Fee', type: 'TUITION', amount: 48000, paidAmount: 48000, frequency: 'MONTHLY', dueDate: '2025-05-05' },
        { name: 'Annual Charges', type: 'ANNUAL', amount: 12000, paidAmount: 12000, frequency: 'YEARLY', dueDate: '2025-04-15' },
        { name: 'Exam Fee', type: 'EXAMINATION', amount: 3000, paidAmount: 3000, frequency: 'YEARLY', dueDate: '2025-11-01' },
        { name: 'Activity Fee', type: 'ACTIVITY', amount: 2000, paidAmount: 2000, frequency: 'YEARLY', dueDate: '2025-07-01' }
      ],
      netPayable: 65000,
      paidAmount: 65000,
      pendingBalance: 0,
      status: 'PAID',
      createdAt: now,
      updatedAt: now
    }
  ];
  
  for (const sf of studentFeeData) {
    const { id, ...data } = sf;
    await db.collection(COLLECTIONS.STUDENT_FEES).doc(id).set(data);
  }

  // 11. Sample Marks (for ST1, ST2, ST3, FINAL)
  console.log('[Seed] Seeding Sample Marks...');
  const marksData = [
    // Student 1 marks
    { studentId: 'std_ENR_2025_001', subjectId: 'sub_mth_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'ST1', theoryMarks: 18, practicalMarks: 0, maxTheoryMarks: 20, maxPracticalMarks: 0 },
    { studentId: 'std_ENR_2025_001', subjectId: 'sub_mth_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'ST2', theoryMarks: 16, practicalMarks: 0, maxTheoryMarks: 20, maxPracticalMarks: 0 },
    { studentId: 'std_ENR_2025_001', subjectId: 'sub_mth_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'ST3', theoryMarks: 19, practicalMarks: 0, maxTheoryMarks: 20, maxPracticalMarks: 0 },
    { studentId: 'std_ENR_2025_001', subjectId: 'sub_mth_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'FINAL', theoryMarks: 72, practicalMarks: 18, maxTheoryMarks: 80, maxPracticalMarks: 20 },
    
    { studentId: 'std_ENR_2025_001', subjectId: 'sub_sci_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'ST1', theoryMarks: 17, practicalMarks: 0, maxTheoryMarks: 20, maxPracticalMarks: 0 },
    { studentId: 'std_ENR_2025_001', subjectId: 'sub_sci_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'ST2', theoryMarks: 15, practicalMarks: 0, maxTheoryMarks: 20, maxPracticalMarks: 0 },
    { studentId: 'std_ENR_2025_001', subjectId: 'sub_sci_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'ST3', theoryMarks: 18, practicalMarks: 0, maxTheoryMarks: 20, maxPracticalMarks: 0 },
    { studentId: 'std_ENR_2025_001', subjectId: 'sub_sci_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'FINAL', theoryMarks: 68, practicalMarks: 17, maxTheoryMarks: 80, maxPracticalMarks: 20 },
    
    { studentId: 'std_ENR_2025_001', subjectId: 'sub_eng_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'ST1', theoryMarks: 19, practicalMarks: 0, maxTheoryMarks: 20, maxPracticalMarks: 0 },
    { studentId: 'std_ENR_2025_001', subjectId: 'sub_eng_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'ST2', theoryMarks: 17, practicalMarks: 0, maxTheoryMarks: 20, maxPracticalMarks: 0 },
    { studentId: 'std_ENR_2025_001', subjectId: 'sub_eng_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'ST3', theoryMarks: 18, practicalMarks: 0, maxTheoryMarks: 20, maxPracticalMarks: 0 },
    { studentId: 'std_ENR_2025_001', subjectId: 'sub_eng_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'FINAL', theoryMarks: 74, practicalMarks: 19, maxTheoryMarks: 80, maxPracticalMarks: 20 },
    
    // Student 2 marks
    { studentId: 'std_ENR_2025_002', subjectId: 'sub_mth_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'ST1', theoryMarks: 15, practicalMarks: 0, maxTheoryMarks: 20, maxPracticalMarks: 0 },
    { studentId: 'std_ENR_2025_002', subjectId: 'sub_mth_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'ST2', theoryMarks: 14, practicalMarks: 0, maxTheoryMarks: 20, maxPracticalMarks: 0 },
    { studentId: 'std_ENR_2025_002', subjectId: 'sub_mth_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'ST3', theoryMarks: 16, practicalMarks: 0, maxTheoryMarks: 20, maxPracticalMarks: 0 },
    { studentId: 'std_ENR_2025_002', subjectId: 'sub_mth_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'FINAL', theoryMarks: 60, practicalMarks: 15, maxTheoryMarks: 80, maxPracticalMarks: 20 },
    
    { studentId: 'std_ENR_2025_002', subjectId: 'sub_sci_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'ST1', theoryMarks: 14, practicalMarks: 0, maxTheoryMarks: 20, maxPracticalMarks: 0 },
    { studentId: 'std_ENR_2025_002', subjectId: 'sub_sci_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'ST2', theoryMarks: 13, practicalMarks: 0, maxTheoryMarks: 20, maxPracticalMarks: 0 },
    { studentId: 'std_ENR_2025_002', subjectId: 'sub_sci_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'ST3', theoryMarks: 15, practicalMarks: 0, maxTheoryMarks: 20, maxPracticalMarks: 0 },
    { studentId: 'std_ENR_2025_002', subjectId: 'sub_sci_10', classId: 'class_10', sectionId: 'sec_10_A', sessionId: activeSessionId, examType: 'FINAL', theoryMarks: 55, practicalMarks: 14, maxTheoryMarks: 80, maxPracticalMarks: 20 },
  ];
  
  for (let i = 0; i < marksData.length; i++) {
    const mark = marksData[i];
    const markId = `mark_${mark.studentId}_${mark.subjectId}_${mark.examType}`;
    await db.collection(COLLECTIONS.MARKS).doc(markId).set({
      ...mark,
      isAbsent: false,
      enteredBy: teacherUser?.id || 'system',
      enteredAt: now,
      createdAt: now,
      updatedAt: now
    });
  }

  // 12. Sample Results (PUBLISHED for student 1)
  console.log('[Seed] Seeding Sample Results...');
  const { calculateSubjectResult, calculateStudentResult, assignClassRanks } = require('../services/calculationService');
  
  // Calculate results for both students
  const studentsForCalc = [
    { id: 'std_ENR_2025_001', fullName: 'Aarav Verma', enrollmentNumber: 'ENR-2025-001', rollNumber: '1' },
    { id: 'std_ENR_2025_002', fullName: 'Diya Sen', enrollmentNumber: 'ENR-2025-002', rollNumber: '2' }
  ];
  
  const subjectsForCalc = subjects.map(s => ({ ...s }));
  const marksForCalc = marksData.map(m => ({ ...m }));
  const schoolSettingsForCalc = { passingPercentage: 33 };
  
  const marksLookup = new Map();
  for (const m of marksForCalc) {
    const key = `${String(m.studentId)}_${String(m.subjectId)}`;
    if (!marksLookup.has(key)) {
      marksLookup.set(key, { st1: 0, st2: 0, st3: 0, finalTheory: 0, practical: 0, isAbsent: false });
    }
    const item = marksLookup.get(key);
    if (m.examType === 'ST1') item.st1 = m.theoryMarks;
    else if (m.examType === 'ST2') item.st2 = m.theoryMarks;
    else if (m.examType === 'ST3') item.st3 = m.theoryMarks;
    else if (m.examType === 'FINAL') {
      item.finalTheory = m.theoryMarks;
      item.practical = m.practicalMarks || item.practical;
    }
  }
  
  const calculatedStudentResults = [];
  for (const student of studentsForCalc) {
    const subjectResults = [];
    for (const sub of subjectsForCalc) {
      const markEntry = marksLookup.get(`${String(student.id)}_${String(sub.id)}`) || {
        st1: 0, st2: 0, st3: 0, finalTheory: 0, practical: 0, isAbsent: false
      };
      const subRes = calculateSubjectResult(markEntry, sub, {
        passingPercentage: schoolSettingsForCalc.passingPercentage,
        stMethod: 'BEST_OF_3'
      });
      subjectResults.push(subRes);
    }
    const fullResult = calculateStudentResult(student, subjectResults, schoolSettingsForCalc);
    fullResult.sessionId = activeSessionId;
    fullResult.classId = 'class_10';
    fullResult.sectionId = 'sec_10_A';
    calculatedStudentResults.push(fullResult);
  }
  
  const finalRankedResults = assignClassRanks(calculatedStudentResults);
  
  for (const result of finalRankedResults) {
    const resultId = `res_${result.studentId}_${activeSessionId}_class_10`;
    const status = result.studentId === 'std_ENR_2025_001' ? 'PUBLISHED' : 'DRAFT';
    await db.collection(COLLECTIONS.RESULTS).doc(resultId).set({
      ...result,
      id: resultId,
      workflowStatus: status,
      publishedAt: status === 'PUBLISHED' ? now : null,
      publishedByEmail: status === 'PUBLISHED' ? config.ownerEmail : null,
      createdAt: now,
      updatedAt: now
    });
  }

  console.log('[Seed] Dynamic seeding completed successfully!');
  console.log('[Seed] Test credentials:');
  console.log('  Owner:    akashpandey00866@gmail.com / password123');
  console.log('  Admin:    admin@school.edu / password123');
  console.log('  Teacher:  ramesh.gupta@school.edu / password123');
  console.log('  Student1: ENR-2025-001 / password123');
  console.log('  Student2: ENR-2025-002 / password123');
}

if (require.main === module) {
  runSeed()
    .then(() => {
      console.log('[Seed] Done');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Seed] Failed:', err);
      process.exit(1);
    });
}

module.exports = { runSeed };