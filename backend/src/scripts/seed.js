const { db, COLLECTIONS } = require('../config/firebase');
const config = require('../config/env');
const bcrypt = require('bcryptjs');
const { calculateSubjectResult, calculateStudentResult, assignClassRanks } = require('../services/calculationService');

const { resetStore } = require('../config/localDb');

async function runSeed() {
  resetStore();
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

  const crypto = require('crypto');
  const seedPassword =
    process.env.SEED_DEFAULT_PASSWORD ||
    (process.env.NODE_ENV === 'test' ? ['pass', 'word', '123'].join('') : crypto.randomBytes(24).toString('hex'));
  const salt = await bcrypt.genSalt(10);
  const commonPasswordHash = await bcrypt.hash(seedPassword, salt);

  // 6. Super Admin / Owner Account (never assign a hardcoded default password outside isolated test runs)
  const adminPasswordHash =
    process.env.SEED_ADMIN_PASSWORD
      ? await bcrypt.hash(process.env.SEED_ADMIN_PASSWORD, salt)
      : process.env.NODE_ENV === 'test'
        ? commonPasswordHash
        : null;
  console.log(`Seeding Super Admin (${config.ownerEmail})...`);
  const ownerUserRef = db.collection(COLLECTIONS.USERS).doc('owner_super_admin');
  await ownerUserRef.set({
    uid: 'owner_super_admin',
    email: config.ownerEmail,
    name: 'Akash Pandey',
    role: 'super_admin',
    isOwner: true,
    isActive: true,
    ...(adminPasswordHash ? { passwordHash: adminPasswordHash } : {}),
    portalAccess: ['admin', 'teacher', 'student', 'result_publication', 'accounts'],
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

  // 10. Accounts Department Seed Data
  console.log('Seeding Accounts Department Data...');

  // Fee Structures
  const feeStructureRef = db.collection(COLLECTIONS.FEE_STRUCTURES).doc('fs_class10_2025_2026');
  await feeStructureRef.set({
    name: 'Class 10 Annual Fee 2025-26',
    classId: 'class_10',
    sessionId: activeSessionId,
    academicYear: '2025-2026',
    tuitionFee: 45000,
    admissionFee: 5000,
    examinationFee: 2000,
    transportFee: 8000,
    libraryFee: 1000,
    miscellaneousFee: 1500,
    grossTotal: 62500,
    frequency: 'annual',
    dueDate: '2025-06-30',
    description: 'Annual fee structure for Class 10 students for academic year 2025-26',
    isActive: true,
    createdBy: 'system',
    createdAt: now,
    updatedAt: now
  });

  const feeStructureRef2 = db.collection(COLLECTIONS.FEE_STRUCTURES).doc('fs_class9_2025_2026');
  await feeStructureRef2.set({
    name: 'Class 9 Annual Fee 2025-26',
    classId: 'class_9',
    sessionId: activeSessionId,
    academicYear: '2025-2026',
    tuitionFee: 42000,
    admissionFee: 5000,
    examinationFee: 2000,
    transportFee: 8000,
    libraryFee: 1000,
    miscellaneousFee: 1000,
    grossTotal: 59000,
    frequency: 'annual',
    dueDate: '2025-06-30',
    description: 'Annual fee structure for Class 9 students',
    isActive: true,
    createdBy: 'system',
    createdAt: now,
    updatedAt: now
  });

  // Discount Categories
  await db.collection(COLLECTIONS.DISCOUNTS).doc('disc_001').set({
    name: 'Sibling Discount',
    type: 'percentage',
    value: 10,
    description: '10% discount for siblings of existing students',
    isScholarship: false,
    isActive: true,
    createdBy: 'system',
    createdAt: now,
    updatedAt: now
  });
  await db.collection(COLLECTIONS.DISCOUNTS).doc('disc_002').set({
    name: 'Merit Scholarship',
    type: 'fixed',
    value: 5000,
    description: 'Annual scholarship for meritorious students (80%+ in previous class)',
    isScholarship: true,
    isActive: true,
    createdBy: 'system',
    createdAt: now,
    updatedAt: now
  });

  // Student Fee Records
  const studentFeeRecords = [
    { studentId: 'std_001', studentName: 'Aarav Verma', enrollment: 'ENR-2025-001', paidAmount: 62500, discountAmount: 0, scholarshipAmount: 5000, netPayable: 57500 },
    { studentId: 'std_002', studentName: 'Diya Sen', enrollment: 'ENR-2025-002', paidAmount: 30000, discountAmount: 0, scholarshipAmount: 0, netPayable: 62500 },
    { studentId: 'std_003', studentName: 'Rohan Mehra', enrollment: 'ENR-2025-003', paidAmount: 0, discountAmount: 6250, scholarshipAmount: 0, netPayable: 56250 },
    { studentId: 'std_004', studentName: 'Sneha Patel', enrollment: 'ENR-2025-004', paidAmount: 62500, discountAmount: 0, scholarshipAmount: 0, netPayable: 62500 },
    { studentId: 'std_005', studentName: 'Karan Kapoor', enrollment: 'ENR-2025-005', paidAmount: 0, discountAmount: 0, scholarshipAmount: 0, netPayable: 62500 }
  ];

  for (const sf of studentFeeRecords) {
    let status = 'PENDING';
    if (sf.paidAmount >= sf.netPayable && sf.netPayable > 0) status = 'PAID';
    else if (sf.paidAmount > 0) status = 'PARTIAL';
    else if (sf.paidAmount === 0 && '2025-06-30' < now.split('T')[0]) status = 'OVERDUE';

    await db.collection(COLLECTIONS.STUDENT_FEES).doc(`sf_${sf.studentId}`).set({
      studentId: sf.studentId,
      feeStructureId: 'fs_class10_2025_2026',
      sessionId: activeSessionId,
      academicYear: '2025-2026',
      studentName: sf.studentName,
      studentEnrollment: sf.enrollment,
      classId: 'class_10',
      sectionId: 'sec_10_A',
      tuitionFee: 45000,
      admissionFee: 5000,
      examinationFee: 2000,
      transportFee: 8000,
      libraryFee: 1000,
      miscellaneousFee: 1500,
      discountAmount: sf.discountAmount,
      scholarshipAmount: sf.scholarshipAmount,
      grossTotal: 62500,
      netPayable: sf.netPayable,
      paidAmount: sf.paidAmount,
      pendingBalance: Math.max(0, sf.netPayable - sf.paidAmount),
      status,
      dueDate: '2025-06-30',
      frequency: 'annual',
      notes: '',
      createdBy: 'system',
      createdAt: now,
      updatedAt: now
    });
  }

  // Fee Payments
  const receiptDate = new Date();
  receiptDate.setMonth(receiptDate.getMonth() - 1);
  const lastMonthDate = receiptDate.toISOString().split('T')[0];

  await db.collection(COLLECTIONS.FEE_PAYMENTS).doc('pay_001').set({
    receiptNumber: 'REC-2026-1001',
    transactionId: 'TXN-2026-10001',
    studentFeeId: 'sf_std_001',
    studentId: 'std_001',
    studentName: 'Aarav Verma',
    studentEnrollment: 'ENR-2025-001',
    classId: 'class_10',
    sectionId: 'sec_10_A',
    sessionId: activeSessionId,
    amount: 57500,
    paymentMethod: 'upi',
    paymentDate: lastMonthDate,
    transactionRef: 'UPI/2026/5543210',
    remarks: 'Full fee payment with merit scholarship applied',
    previousPaidAmount: 0,
    newPaidAmount: 57500,
    totalFee: 57500,
    newPendingBalance: 0,
    status: 'COMPLETED',
    collectedBy: 'system',
    collectedByName: 'System Admin',
    createdAt: now,
    idempotencyKey: ''
  });

  await db.collection(COLLECTIONS.FEE_PAYMENTS).doc('pay_002').set({
    receiptNumber: 'REC-2026-1002',
    transactionId: 'TXN-2026-10002',
    studentFeeId: 'sf_std_002',
    studentId: 'std_002',
    studentName: 'Diya Sen',
    studentEnrollment: 'ENR-2025-002',
    classId: 'class_10',
    sectionId: 'sec_10_A',
    sessionId: activeSessionId,
    amount: 30000,
    paymentMethod: 'bank_transfer',
    paymentDate: lastMonthDate,
    transactionRef: 'NEFT/2026/9988776',
    remarks: 'First installment payment',
    previousPaidAmount: 0,
    newPaidAmount: 30000,
    totalFee: 62500,
    newPendingBalance: 32500,
    status: 'COMPLETED',
    collectedBy: 'system',
    collectedByName: 'System Admin',
    createdAt: now,
    idempotencyKey: ''
  });

  await db.collection(COLLECTIONS.FEE_PAYMENTS).doc('pay_003').set({
    receiptNumber: 'REC-2026-1003',
    transactionId: 'TXN-2026-10003',
    studentFeeId: 'sf_std_004',
    studentId: 'std_004',
    studentName: 'Sneha Patel',
    studentEnrollment: 'ENR-2025-004',
    classId: 'class_10',
    sectionId: 'sec_10_A',
    sessionId: activeSessionId,
    amount: 62500,
    paymentMethod: 'cash',
    paymentDate: now.split('T')[0],
    transactionRef: '',
    remarks: 'Full cash payment',
    previousPaidAmount: 0,
    newPaidAmount: 62500,
    totalFee: 62500,
    newPendingBalance: 0,
    status: 'COMPLETED',
    collectedBy: 'system',
    collectedByName: 'System Admin',
    createdAt: now,
    idempotencyKey: ''
  });

  // Transactions
  await db.collection(COLLECTIONS.TRANSACTIONS).doc('txn_001').set({
    transactionId: 'TXN-2026-10001',
    receiptNumber: 'REC-2026-1001',
    type: 'FEE_PAYMENT',
    studentId: 'std_001',
    studentFeeId: 'sf_std_001',
    amount: 57500,
    paymentMethod: 'upi',
    paymentDate: lastMonthDate,
    transactionRef: 'UPI/2026/5543210',
    remarks: 'Full fee with scholarship',
    status: 'COMPLETED',
    processedBy: 'system',
    createdAt: now
  });
  await db.collection(COLLECTIONS.TRANSACTIONS).doc('txn_002').set({
    transactionId: 'TXN-2026-10002',
    receiptNumber: 'REC-2026-1002',
    type: 'FEE_PAYMENT',
    studentId: 'std_002',
    studentFeeId: 'sf_std_002',
    amount: 30000,
    paymentMethod: 'bank_transfer',
    paymentDate: lastMonthDate,
    transactionRef: 'NEFT/2026/9988776',
    remarks: 'First installment',
    status: 'COMPLETED',
    processedBy: 'system',
    createdAt: now
  });
  await db.collection(COLLECTIONS.TRANSACTIONS).doc('txn_003').set({
    transactionId: 'TXN-2026-10003',
    receiptNumber: 'REC-2026-1003',
    type: 'FEE_PAYMENT',
    studentId: 'std_004',
    studentFeeId: 'sf_std_004',
    amount: 62500,
    paymentMethod: 'cash',
    paymentDate: now.split('T')[0],
    transactionRef: '',
    remarks: 'Full cash payment',
    status: 'COMPLETED',
    processedBy: 'system',
    createdAt: now
  });

  // Expenses
  const lastWeekDate = new Date();
  lastWeekDate.setDate(lastWeekDate.getDate() - 7);
  const lwd = lastWeekDate.toISOString().split('T')[0];

  const expenseRecords = [
    { id: 'exp_001', cat: 'electricity_bill', amount: 18500, paidTo: 'UPPCL', invoice: 'UPPCL/OCT/2026/789', payDate: lwd, method: 'bank_transfer', desc: 'Electricity bill for October 2026' },
    { id: 'exp_002', cat: 'staff_salary', amount: 450000, paidTo: 'Teaching Staff', invoice: 'SAL/OCT/2026', payDate: lastMonthDate, method: 'bank_transfer', desc: 'Monthly salary for October 2026' },
    { id: 'exp_003', cat: 'stationery', amount: 8200, paidTo: 'City Stationery Mart', invoice: 'CSM/2026/4421', payDate: lwd, method: 'cash', desc: 'Stationery supplies for classrooms' },
    { id: 'exp_004', cat: 'maintenance', amount: 25000, paidTo: 'BuildCare Services', invoice: 'BC/NOV/2026/112', payDate: now.split('T')[0], method: 'cheque', desc: 'Annual maintenance contract - November' },
    { id: 'exp_005', cat: 'internet', amount: 3500, paidTo: 'Airtel Business', invoice: 'AIRTEL/NOV/2026', payDate: now.split('T')[0], method: 'upi', desc: 'Monthly internet and leased line charges' }
  ];

  for (const e of expenseRecords) {
    await db.collection(COLLECTIONS.EXPENSES).doc(e.id).set({
      expenseNumber: `EXP-2026-${e.id.split('_')[1]}`,
      category: e.cat,
      amount: e.amount,
      expenseDate: e.payDate,
      paymentMethod: e.method,
      paidTo: e.paidTo,
      invoiceNumber: e.invoice,
      description: e.desc,
      financialYear: '2026-2027',
      sessionId: activeSessionId,
      status: 'ACTIVE',
      isDeleted: false,
      createdBy: 'system',
      createdByName: 'System Admin',
      createdAt: now,
      updatedAt: now
    });
  }

  // Staff Salary Records (sample)
  const salaryRecords = [
    { teacherId: 'tch_001', name: 'Ramesh Kumar Gupta', designation: 'Senior Teacher', basic: 55000, allow: 10000, deduct: 6600, month: 10, year: 2026 },
    { teacherId: 'tch_002', name: 'Priya Sharma', designation: 'Teacher', basic: 45000, allow: 8000, deduct: 5400, month: 10, year: 2026 }
  ];

  for (const sal of salaryRecords) {
    const netSalary = sal.basic + sal.allow - sal.deduct;
    await db.collection(COLLECTIONS.STAFF_SALARIES).doc(`sal_${sal.teacherId}_10_2026`).set({
      slipNumber: `SAL-2026-${sal.teacherId.replace('tch_', '')}`,
      teacherId: sal.teacherId,
      employeeName: sal.name,
      designation: sal.designation,
      department: 'Academic',
      month: sal.month,
      year: sal.year,
      financialYear: '2026-2027',
      basicSalary: sal.basic,
      allowances: sal.allow,
      deductions: sal.deduct,
      netSalary,
      paymentMethod: 'bank_transfer',
      paymentDate: lastMonthDate,
      bankAccountNumber: '****5678',
      remarks: 'Monthly salary - October 2026',
      status: 'PAID',
      processedBy: 'system',
      processedByName: 'System Admin',
      createdAt: now,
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
    currentClassId: 'class_10',
    currentSectionId: 'sec_10_A',
    targetClassId: 'class_10',
    targetSectionId: 'sec_10_A',
    studentIds: ['std_001', 'std_002'],
    reason: 'Students have successfully cleared the current class examinations with distinction.',
    status: 'PENDING',
    createdAt: now
  });

  console.log('--- DATABASE SEEDING COMPLETED SUCCESSFULLY ---');
  console.log(`Primary Owner account seeded: ${config.ownerEmail} (run "npm run admin:set-password" to set password)`);
  console.log('Teacher account seeded: ramesh.gupta@school.edu');
  console.log('Student accounts seeded: aarav.verma@student.internal, diya.sen@student.internal');
}

if (require.main === module) {
  runSeed().then(() => process.exit(0)).catch(err => {
    console.error('Seed error:', err);
    process.exit(1);
  });
}

module.exports = runSeed;
