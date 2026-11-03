const { db, COLLECTIONS } = require('../config/firebase');
const config = require('../config/env');
const bcrypt = require('bcryptjs');
const { calculateSubjectResult, calculateStudentResult, assignClassRanks } = require('../services/calculationService');

async function runSeed() {
  console.log('--- STARTING DATABASE SEEDING ---');
  const now = new Date().toISOString();

  // 1. School Settings
  console.log('Seeding School Settings...');
  const settingsData = {
    schoolName: 'St. Xavier Public Senior Secondary School',
    affiliationCode: 'CBSE/AFF/2026/88392',
    schoolCode: 'SCH-88392',
    address: '124 Academic Enclave, Knowledge Park III, Greater Noida, UP - 201306',
    phone: '+91 98765 43210',
    email: 'admin@stxavierschool.edu.in',
    website: 'https://stxavierschool.edu.in',
    logoUrl: 'https://images.unsplash.com/photo-1546410531-bb4caa6b424d?w=150&auto=format&fit=crop&q=80',
    passingPercentage: 33,
    enableRankDisplay: true,
    principalName: 'Dr. S. K. Sharma, M.Sc., Ph.D.',
    principalSignatureText: 'Authorized Signatory / Principal',
    updatedAt: now
  };
  await db.collection(COLLECTIONS.SCHOOL_SETTINGS).doc('default').set(settingsData);

  // 2. Academic Sessions
  console.log('Seeding Academic Sessions...');
  const sessionPrevRef = db.collection(COLLECTIONS.ACADEMIC_SESSIONS).doc('session_2024_2025');
  await sessionPrevRef.set({
    name: '2024-2025',
    startDate: '2024-04-01',
    endDate: '2025-03-31',
    isActive: false,
    isArchived: true,
    createdAt: now
  });

  const sessionActiveRef = db.collection(COLLECTIONS.ACADEMIC_SESSIONS).doc('session_2025_2026');
  await sessionActiveRef.set({
    name: '2025-2026',
    startDate: '2025-04-01',
    endDate: '2026-03-31',
    isActive: true,
    isArchived: false,
    createdAt: now
  });
  const activeSessionId = 'session_2025_2026';

  // 3. Classes and Sections
  console.log('Seeding Classes & Sections...');
  const class10Ref = db.collection(COLLECTIONS.CLASSES).doc('class_10');
  await class10Ref.set({
    name: 'Class 10',
    gradeLevel: 10,
    isActive: true,
    createdAt: now
  });

  const class9Ref = db.collection(COLLECTIONS.CLASSES).doc('class_9');
  await class9Ref.set({
    name: 'Class 9',
    gradeLevel: 9,
    isActive: true,
    createdAt: now
  });

  const sec10ARef = db.collection(COLLECTIONS.SECTIONS).doc('sec_10_A');
  await sec10ARef.set({
    classId: 'class_10',
    name: 'A',
    roomNumber: '101',
    classTeacherId: 'tch_001',
    isActive: true,
    createdAt: now
  });

  const sec10BRef = db.collection(COLLECTIONS.SECTIONS).doc('sec_10_B');
  await sec10BRef.set({
    classId: 'class_10',
    name: 'B',
    roomNumber: '102',
    classTeacherId: null,
    isActive: true,
    createdAt: now
  });

  // 4. Subjects for Class 10
  console.log('Seeding Subjects...');
  const subjectsList = [
    { id: 'sub_mth_10', code: 'MTH101', name: 'Mathematics', maxTheoryMarks: 80, maxPracticalMarks: 20, passingMarks: 33, isCompulsory: true },
    { id: 'sub_sci_10', code: 'SCI101', name: 'Science', maxTheoryMarks: 80, maxPracticalMarks: 20, passingMarks: 33, isCompulsory: true },
    { id: 'sub_eng_10', code: 'ENG101', name: 'English Language & Lit', maxTheoryMarks: 80, maxPracticalMarks: 20, passingMarks: 33, isCompulsory: true },
    { id: 'sub_sst_10', code: 'SST101', name: 'Social Science', maxTheoryMarks: 80, maxPracticalMarks: 20, passingMarks: 33, isCompulsory: true },
    { id: 'sub_hnd_10', code: 'HND101', name: 'Hindi Course-A', maxTheoryMarks: 80, maxPracticalMarks: 20, passingMarks: 33, isCompulsory: true }
  ];

  for (const sub of subjectsList) {
    await db.collection(COLLECTIONS.SUBJECTS).doc(sub.id).set({
      classId: 'class_10',
      sessionId: activeSessionId,
      code: sub.code,
      name: sub.name,
      maxTheoryMarks: sub.maxTheoryMarks,
      maxPracticalMarks: sub.maxPracticalMarks,
      totalMaxMarks: sub.maxTheoryMarks + sub.maxPracticalMarks,
      passingMarks: sub.passingMarks,
      isCompulsory: sub.isCompulsory,
      isActive: true,
      createdAt: now
    });
  }

  // 5. Examinations
  console.log('Seeding Examinations...');
  const exams = [
    { id: 'exam_st1', code: 'ST1', title: 'Periodic Test 1 (ST1)', weightage: 20, isActive: true },
    { id: 'exam_st2', code: 'ST2', title: 'Periodic Test 2 (ST2 / Mid-Term)', weightage: 20, isActive: true },
    { id: 'exam_st3', code: 'ST3', title: 'Periodic Test 3 (ST3 / Pre-Board)', weightage: 20, isActive: true },
    { id: 'exam_final', code: 'FINAL', title: 'Annual Final Examination', weightage: 60, isActive: true }
  ];
  for (const ex of exams) {
    await db.collection(COLLECTIONS.EXAMINATIONS).doc(ex.id).set({
      ...ex,
      sessionId: activeSessionId,
      createdAt: now
    });
  }

  // Common password hash for test accounts: 'password123'
  const salt = await bcrypt.genSalt(10);
  const commonPasswordHash = await bcrypt.hash('password123', salt);

  // 6. Super Admin / Owner Account
  console.log(`Seeding Super Admin (${config.ownerEmail})...`);
  const ownerUserRef = db.collection(COLLECTIONS.USERS).doc('owner_super_admin');
  await ownerUserRef.set({
    uid: 'owner_super_admin',
    email: config.ownerEmail,
    name: 'Akash Pandey',
    role: 'super_admin',
    isOwner: true,
    isActive: true,
    passwordHash: commonPasswordHash,
    portalAccess: ['admin', 'teacher', 'student', 'result_publication'],
    createdAt: now,
    updatedAt: now
  });

  // 7. Teachers
  console.log('Seeding Teachers...');
  const teacherMathRef = db.collection(COLLECTIONS.TEACHERS).doc('tch_001');
  await teacherMathRef.set({
    employeeCode: 'TCH-001',
    fullName: 'Ramesh Gupta',
    email: 'ramesh.gupta@school.edu',
    phone: '+91 98111 22233',
    assignedSubjects: ['sub_mth_10', 'sub_sci_10'],
    assignedClasses: [
      { classId: 'class_10', sectionId: 'sec_10_A', subjectId: 'sub_mth_10' },
      { classId: 'class_10', sectionId: 'sec_10_A', subjectId: 'sub_sci_10' }
    ],
    status: 'active',
    createdAt: now
  });

  await db.collection(COLLECTIONS.USERS).doc('user_teacher_1').set({
    email: 'ramesh.gupta@school.edu',
    name: 'Ramesh Gupta',
    role: 'teacher',
    teacherId: 'tch_001',
    isOwner: false,
    isActive: true,
    passwordHash: commonPasswordHash,
    portalAccess: ['teacher'],
    createdAt: now
  });

  // 8. Students
  console.log('Seeding Students...');
  const studentsRaw = [
    {
      id: 'std_001',
      enrollmentNumber: 'ENR-2025-001',
      rollNumber: '1',
      fullName: 'Aarav Verma',
      email: 'aarav.verma@student.internal',
      dob: '2009-05-14',
      gender: 'Male',
      guardianName: 'Vikram Verma',
      guardianPhone: '+91 98222 33344',
      address: 'B-42, Sector 62, Noida'
    },
    {
      id: 'std_002',
      enrollmentNumber: 'ENR-2025-002',
      rollNumber: '2',
      fullName: 'Diya Sen',
      email: 'diya.sen@student.internal',
      dob: '2009-08-22',
      gender: 'Female',
      guardianName: 'Subhash Sen',
      guardianPhone: '+91 98333 44455',
      address: 'Flat 304, Palm Greens, Greater Noida'
    },
    {
      id: 'std_003',
      enrollmentNumber: 'ENR-2025-003',
      rollNumber: '3',
      fullName: 'Rohan Mehra',
      email: 'rohan.mehra@student.internal',
      dob: '2009-02-10',
      gender: 'Male',
      guardianName: 'Rajesh Mehra',
      guardianPhone: '+91 98444 55566',
      address: 'H-12, Alpha 1, Greater Noida'
    },
    {
      id: 'std_004',
      enrollmentNumber: 'ENR-2025-004',
      rollNumber: '4',
      fullName: 'Sneha Patel',
      email: 'sneha.patel@student.internal',
      dob: '2009-11-05',
      gender: 'Female',
      guardianName: 'Manoj Patel',
      guardianPhone: '+91 98555 66677',
      address: 'A-89, Beta 2, Greater Noida'
    },
    {
      id: 'std_005',
      enrollmentNumber: 'ENR-2025-005',
      rollNumber: '5',
      fullName: 'Karan Kapoor',
      email: 'karan.kapoor@student.internal',
      dob: '2009-07-18',
      gender: 'Male',
      guardianName: 'Sunil Kapoor',
      guardianPhone: '+91 98666 77788',
      address: 'D-55, Gamma 1, Greater Noida'
    }
  ];

  for (const s of studentsRaw) {
    const sDocRef = db.collection(COLLECTIONS.STUDENTS).doc(s.id);
    await sDocRef.set({
      ...s,
      userId: `user_${s.id}`,
      currentClassId: 'class_10',
      currentSectionId: 'sec_10_A',
      currentSessionId: activeSessionId,
      status: 'active',
      history: [
        {
          sessionId: activeSessionId,
          classId: 'class_10',
          sectionId: 'sec_10_A',
          assignedAt: now,
          status: 'admitted'
        }
      ],
      createdAt: now
    });

    // Create user login record for student
    await db.collection(COLLECTIONS.USERS).doc(`user_${s.id}`).set({
      email: s.email,
      name: s.fullName,
      role: 'student',
      studentId: s.id,
      isOwner: false,
      isActive: true,
      passwordHash: commonPasswordHash,
      portalAccess: ['student'],
      createdAt: now
    });
  }

  // 9. Marks & Calculated Results
  console.log('Seeding Marks & Results in Various Workflow States...');

  // Sample student performance data:
  // Aarav: 92% (Top rank, Passed) -> Status: PUBLISHED
  // Diya: 88% (2nd rank, Passed) -> Status: PUBLISHED
  // Rohan: 74% (Passed) -> Status: VERIFIED
  // Sneha: 65% (Passed) -> Status: SUBMITTED
  // Karan: Failed in Math (31/100) -> Status: DRAFT / REJECTED

  const performanceProfiles = [
    { student: studentsRaw[0], math: { st1: 19, st2: 18, st3: 20, theory: 75, prac: 19 }, sci: { st1: 18, st2: 19, st3: 19, theory: 74, prac: 19 }, status: 'PUBLISHED' },
    { student: studentsRaw[1], math: { st1: 18, st2: 17, st3: 19, theory: 71, prac: 18 }, sci: { st1: 17, st2: 18, st3: 18, theory: 70, prac: 19 }, status: 'PUBLISHED' },
    { student: studentsRaw[2], math: { st1: 15, st2: 16, st3: 15, theory: 60, prac: 16 }, sci: { st1: 15, st2: 14, st3: 16, theory: 58, prac: 17 }, status: 'VERIFIED' },
    { student: studentsRaw[3], math: { st1: 14, st2: 13, st3: 15, theory: 52, prac: 15 }, sci: { st1: 13, st2: 14, st3: 14, theory: 50, prac: 15 }, status: 'SUBMITTED' },
    { student: studentsRaw[4], math: { st1: 8, st2: 7, st3: 9, theory: 18, prac: 6 }, sci: { st1: 12, st2: 11, st3: 12, theory: 45, prac: 14 }, status: 'REJECTED', reason: 'Marks discrepancy in Mathematics Practical assessment.' }
  ];

  const calculatedResults = [];

  for (const perf of performanceProfiles) {
    const s = perf.student;
    const subjectResults = [];

    for (const sub of subjectsList) {
      let markInfo = { st1: 16, st2: 16, st3: 17, finalTheory: 65, practical: 17, isAbsent: false };
      if (sub.id === 'sub_mth_10') {
        markInfo = { st1: perf.math.st1, st2: perf.math.st2, st3: perf.math.st3, finalTheory: perf.math.theory, practical: perf.math.prac, isAbsent: false };
      } else if (sub.id === 'sub_sci_10') {
        markInfo = { st1: perf.sci.st1, st2: perf.sci.st2, st3: perf.sci.st3, finalTheory: perf.sci.theory, practical: perf.sci.prac, isAbsent: false };
      }

      // Save marks records
      const recordKey = `${s.id}_${sub.id}_FINAL_${activeSessionId}`;
      await db.collection(COLLECTIONS.MARKS).doc(recordKey).set({
        studentId: s.id,
        enrollmentNumber: s.enrollmentNumber,
        rollNumber: s.rollNumber,
        classId: 'class_10',
        sectionId: 'sec_10_A',
        sessionId: activeSessionId,
        subjectId: sub.id,
        examType: 'FINAL',
        theoryMarks: markInfo.finalTheory,
        practicalMarks: markInfo.practical,
        isAbsent: false,
        enteredBy: 'tch_001',
        updatedAt: now
      });

      const subRes = calculateSubjectResult(markInfo, sub, { passingPercentage: 33 });
      subjectResults.push(subRes);
    }

    const resRecord = calculateStudentResult(
      { ...s, currentClassId: 'class_10', currentSectionId: 'sec_10_A', currentSessionId: activeSessionId },
      subjectResults,
      settingsData
    );

    calculatedResults.push({
      ...resRecord,
      targetStatus: perf.status,
      rejectionReason: perf.reason || null
    });
  }

  // Assign class ranks
  const rankedResults = assignClassRanks(calculatedResults);

  for (const r of rankedResults) {
    const { targetStatus, rejectionReason, ...dataToSave } = r;
    const resultDocId = `${r.studentId}_${activeSessionId}_class_10`;

    await db.collection(COLLECTIONS.RESULTS).doc(resultDocId).set({
      ...dataToSave,
      id: resultDocId,
      workflowStatus: targetStatus,
      rejectionReason: rejectionReason || null,
      submittedAt: ['SUBMITTED', 'VERIFIED', 'PUBLISHED', 'REJECTED'].includes(targetStatus) ? now : null,
      submittedByEmail: 'ramesh.gupta@school.edu',
      verifiedAt: ['VERIFIED', 'PUBLISHED'].includes(targetStatus) ? now : null,
      verifiedByEmail: config.ownerEmail,
      publishedAt: targetStatus === 'PUBLISHED' ? now : null,
      publishedByEmail: targetStatus === 'PUBLISHED' ? config.ownerEmail : null,
      updatedAt: now
    });
  }

  // 10. Sample Promotion Request
  console.log('Seeding Sample Promotion Request...');
  await db.collection(COLLECTIONS.PROMOTION_REQUESTS).doc('promo_req_001').set({
    teacherId: 'tch_001',
    teacherName: 'Ramesh Gupta',
    teacherEmail: 'ramesh.gupta@school.edu',
    currentSessionId: activeSessionId,
    targetSessionId: 'session_2026_2027',
    currentClassId: 'class_9',
    currentSectionId: null,
    targetClassId: 'class_10',
    targetSectionId: 'sec_10_A',
    studentIds: ['std_001', 'std_002'],
    reason: 'Students have successfully cleared Class 9 examinations with distinction.',
    status: 'PENDING',
    createdAt: now
  });

  console.log('--- DATABASE SEEDING COMPLETED SUCCESSFULLY ---');
  console.log(`Primary Owner account ready: ${config.ownerEmail} (Password: password123)`);
  console.log(`Teacher account ready: ramesh.gupta@school.edu (Password: password123)`);
  console.log(`Student accounts ready: aarav.verma@student.internal, diya.sen@student.internal (Password: password123)`);
}

if (require.main === module) {
  runSeed().then(() => process.exit(0)).catch(err => {
    console.error('Seed error:', err);
    process.exit(1);
  });
}

module.exports = runSeed;
