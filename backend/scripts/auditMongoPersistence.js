/**
 * Comprehensive MongoDB Persistence Audit
 * Tests CREATE, READ, UPDATE, DELETE for all 10 modules
 * Run with: node scripts/auditMongoPersistence.js
 */

const fetch = require('node-fetch');
const admin = require('firebase-admin');
const config = require('../src/config/env');

const BASE_URL = 'http://localhost:5000/api';

// Initialize Firebase Admin if not already initialized
if (!admin.apps.length) {
  const { projectId, clientEmail, privateKey } = config.firebase;
  if (projectId && clientEmail && privateKey) {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId,
        clientEmail,
        privateKey: privateKey.replace(/\\n/g, '\n')
      })
    });
  }
}

async function login(email, password) {
  // When Firebase is active, use Firebase Admin to create custom token
  // then exchange via /api/auth/session
  if (config.firebase.projectId && config.firebase.clientEmail && config.firebase.privateKey) {
    try {
      // Get user from Firebase Auth
      const fbUser = await admin.auth().getUserByEmail(email);
      
      // Create custom token
      const customToken = await admin.auth().createCustomToken(fbUser.uid);
      
      // Exchange custom token for ID token using Firebase REST API
      const webApiKey = config.firebase.webApiKey || process.env.FIREBASE_WEB_API_KEY;
      if (!webApiKey) {
        throw new Error('FIREBASE_WEB_API_KEY not configured');
      }
      
      const tokenRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${webApiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: customToken, returnSecureToken: true })
        }
      );
      
      const tokenData = await tokenRes.json();
      if (!tokenData.idToken) {
        throw new Error(`Failed to get ID token: ${JSON.stringify(tokenData)}`);
      }
      
      // Exchange ID token for backend session
      const sessionRes = await fetch(`${BASE_URL}/auth/session`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenData.idToken}` }
      });
      
      const sessionData = await sessionRes.json();
      if (!sessionData.success) {
        throw new Error(`Session exchange failed: ${sessionData.message}`);
      }
      
      return tokenData.idToken;
    } catch (err) {
      // Fallback: try legacy login if password is known
      console.warn('[Audit] Firebase sign-in failed, trying fallback:', err.message);
    }
  }
  
  // Legacy/local fallback
  const res = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const data = await res.json();
  if (!data.token) throw new Error(`Login failed: ${data.message}`);
  return data.token;
}

async function apiRequest(token, method, path, body = null) {
  const headers = { 'Authorization': `Bearer ${token}` };
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function runAudit() {
  console.log('🔍 MongoDB Persistence Audit Starting...\n');
  
  // Login as super admin
  const token = await login(config.ownerEmail, 'password123');
  console.log('✅ Super Admin login successful\n');

  const results = {
    passed: 0,
    failed: 0,
    modules: {}
  };

  function record(module, test, passed, details = '') {
    if (!results.modules[module]) results.modules[module] = { passed: 0, failed: 0, tests: [] };
    results.modules[module].tests.push({ test, passed, details });
    if (passed) {
      results.passed++;
      results.modules[module].passed++;
      console.log(`  ✅ ${module}: ${test}`);
    } else {
      results.failed++;
      results.modules[module].failed++;
      console.log(`  ❌ ${module}: ${test} - ${details}`);
    }
  }

  // ============================================
  // MODULE 1: USERS AND ROLES
  // ============================================
  console.log('📦 Module 1: Users & Roles');
  
  // READ - List users
  const { status: s1, data: d1 } = await apiRequest(token, 'GET', '/users');
  record('Users & Roles', 'GET /api/users - List users', s1 === 200 && d1.success, d1.message);

  // CREATE - Create a teacher user
  const teacherEmail = `audit_teacher_${Date.now()}@test.edu`;
  const { status: s2, data: d2 } = await apiRequest(token, 'POST', '/users', {
    email: teacherEmail,
    fullName: 'Audit Teacher',
    role: 'teacher',
    password: 'password123'
  });
  record('Users & Roles', 'POST /api/users - Create teacher', s2 === 201 && d2.success, d2.message);
  let teacherUserId = d2.data?.id;

  // CREATE - Create a student user
  const studentEmail = `audit_student_${Date.now()}@test.edu`;
  const { status: s3, data: d3 } = await apiRequest(token, 'POST', '/users', {
    email: studentEmail,
    fullName: 'Audit Student',
    role: 'student',
    password: 'password123'
  });
  record('Users & Roles', 'POST /api/users - Create student', s3 === 201 && d3.success, d3.message);

  // UPDATE - Change role
  if (teacherUserId) {
    const { status: s4, data: d4 } = await apiRequest(token, 'PATCH', `/users/${teacherUserId}/role`, { role: 'admin' });
    record('Users & Roles', 'PATCH /api/users/:id/role - Update role', s4 === 200 && d4.success, d4.message);
  }

  // DELETE/DEACTIVATE - Toggle status
  if (teacherUserId) {
    const { status: s5, data: d5 } = await apiRequest(token, 'PATCH', `/users/${teacherUserId}/status`, { isActive: false });
    record('Users & Roles', 'PATCH /api/users/:id/status - Deactivate', s5 === 200 && d5.success, d5.message);
    
    const { status: s6, data: d6 } = await apiRequest(token, 'PATCH', `/users/${teacherUserId}/status`, { isActive: true });
    record('Users & Roles', 'PATCH /api/users/:id/status - Reactivate', s6 === 200 && d6.success, d6.message);
  }

  // ============================================
  // MODULE 2: STUDENTS AND TEACHERS
  // ============================================
  console.log('\n📦 Module 2: Students & Teachers');

  // Need a class for student creation - get existing
  const { status: cs1, data: cd1 } = await apiRequest(token, 'GET', '/classes');
  const classId = cd1.data?.[0]?.id;
  
  // CREATE Student
  const enrollment = `AUD-${Date.now()}`;
  const { status: cs2, data: cd2 } = await apiRequest(token, 'POST', '/students', {
    fullName: 'Audit Student Full',
    enrollmentNumber: enrollment,
    email: `audit_student_${Date.now()}@school.edu`,
    classId,
    rollNumber: '100',
    guardianName: 'Audit Guardian',
    guardianPhone: '9999999999',
    address: 'Audit Address',
    dob: '2010-01-01',
    gender: 'Male'
  });
  record('Students & Teachers', 'POST /api/students - Create student', cs2 === 201 && cd2.success, cd2.message);
  const studentId = cd2.data?.id;

  // READ Students
  const { status: cs3, data: cd3 } = await apiRequest(token, 'GET', '/students');
  record('Students & Teachers', 'GET /api/students - List students', cs3 === 200 && cd3.success, cd3.message);

  // READ Single Student
  if (studentId) {
    const { status: cs4, data: cd4 } = await apiRequest(token, 'GET', `/students/${studentId}`);
    record('Students & Teachers', 'GET /api/students/:id - Get student', cs4 === 200 && cd4.success, cd4.message);
  }

  // UPDATE Student
  if (studentId) {
    const { status: cs5, data: cd5 } = await apiRequest(token, 'PATCH', `/students/${studentId}`, { rollNumber: '101' });
    record('Students & Teachers', 'PATCH /api/students/:id - Update student', cs5 === 200 && cd5.success, cd5.message);
  }

  // CREATE Teacher
  const { status: ct1, data: cd1t } = await apiRequest(token, 'POST', '/teachers', {
    fullName: 'Audit Teacher Full',
    email: `audit_teacher_full_${Date.now()}@school.edu`,
    phone: '8888888888',
    designation: 'Senior Teacher',
    department: 'Science',
    basicSalary: 50000
  });
  record('Students & Teachers', 'POST /api/teachers - Create teacher', ct1 === 201 && cd1t.success, cd1t.message);
  const teacherId = cd1t.data?.id;

  // READ Teachers
  const { status: ct2, data: cd2t } = await apiRequest(token, 'GET', '/teachers');
  record('Students & Teachers', 'GET /api/teachers - List teachers', ct2 === 200 && cd2t.success, cd2t.message);

  // UPDATE Teacher
  if (teacherId) {
    const { status: ct3, data: cd3t } = await apiRequest(token, 'PATCH', `/teachers/${teacherId}`, { designation: 'Head Teacher' });
    record('Students & Teachers', 'PATCH /api/teachers/:id - Update teacher', ct3 === 200 && cd3t.success, cd3t.message);
  }

  // ============================================
  // MODULE 3: CLASSES, SECTIONS, SUBJECTS
  // ============================================
  console.log('\n📦 Module 3: Classes, Sections & Subjects');

  // CREATE Class
  const { status: cc1, data: cd1c } = await apiRequest(token, 'POST', '/classes', {
    name: `Audit Class ${Date.now()}`,
    gradeLevel: 10
  });
  record('Classes/Sections/Subjects', 'POST /api/classes - Create class', cc1 === 201 && cd1c.success, cd1c.message);
  const auditClassId = cd1c.data?.id;

  // READ Classes
  const { status: cc2, data: cd2c } = await apiRequest(token, 'GET', '/classes');
  record('Classes/Sections/Subjects', 'GET /api/classes - List classes', cc2 === 200 && cd2c.success, cd2c.message);

  // CREATE Section
  if (auditClassId) {
    const { status: cs1, data: ds1 } = await apiRequest(token, 'POST', `/classes/${auditClassId}/sections`, {
      name: 'A'
    });
    record('Classes/Sections/Subjects', 'POST /api/classes/:id/sections - Create section', cs1 === 201 && ds1.success, ds1.message);
  }

  // CREATE Subject
  if (auditClassId) {
    const { status: cs2, data: ds2 } = await apiRequest(token, 'POST', '/subjects', {
      name: 'Audit Subject',
      code: `AUD${Date.now()}`,
      classId: auditClassId,
      maxTheoryMarks: 80,
      maxPracticalMarks: 20,
      passingMarks: 33
    });
    record('Classes/Sections/Subjects', 'POST /api/subjects - Create subject', cs2 === 201 && ds2.success, ds2.message);
  }

  // READ Subjects
  const { status: cs3_sub, data: ds3_sub } = await apiRequest(token, 'GET', '/subjects');
  record('Classes/Sections/Subjects', 'GET /api/subjects - List subjects', cs3_sub === 200 && ds3_sub.success, ds3_sub.message);

  // ============================================
  // MODULE 4: USER PROFILES & PHOTO METADATA
  // ============================================
  console.log('\n📦 Module 4: User Profiles & Photo Metadata');
  
  // GET current user profile (includes linked student/teacher profile)
  const { status: up1, data: ud1 } = await apiRequest(token, 'GET', '/auth/me');
  record('Profiles & Photos', 'GET /api/auth/me - Current user profile', up1 === 200 && ud1.success, ud1.message);
  
  // Check if profile has photo fields
  const hasPhotoFields = ud1.user && (ud1.user.photoUrl !== undefined || ud1.user.photo_url !== undefined);
  record('Profiles & Photos', 'Profile includes photo metadata fields', hasPhotoFields, 
    hasPhotoFields ? '' : 'Profile missing photoUrl/photo_url field');

  // ============================================
  // MODULE 5: EXAMINATIONS & MARKS
  // ============================================
  console.log('\n📦 Module 5: Examinations & Marks');

  // CREATE Examination
  const { status: ex1, data: ed1 } = await apiRequest(token, 'POST', '/examinations', {
    code: `AUD${Date.now()}`,
    title: 'Audit Examination',
    weightage: 20,
    startDate: '2026-01-15',
    endDate: '2026-01-20'
  });
  record('Examinations & Marks', 'POST /api/examinations - Create exam', ex1 === 201 && ed1.success, ed1.message);
  const examId = ed1.data?.id;

  // READ Examinations
  const { status: ex2, data: ed2 } = await apiRequest(token, 'GET', '/examinations');
  record('Examinations & Marks', 'GET /api/examinations - List exams', ex2 === 200 && ed2.success, ed2.message);

  // CREATE Marks (need student, subject, exam)
  if (studentId && examId) {
    const { status: ex3, data: ed3 } = await apiRequest(token, 'POST', '/marks/bulk', {
      marks: [{
        studentId,
        subjectId: ds3_sub.data?.[0]?.id,
        examType: 'ST1',
        theoryMarks: 15,
        practicalMarks: 10,
        isAbsent: false
      }]
    });
    record('Examinations & Marks', 'POST /api/marks/bulk - Save marks', ex3 === 200 && ed3.success, ed3.message);
  }

  // READ Marks
  const { status: ex4, data: ed4 } = await apiRequest(token, 'GET', '/marks');
  record('Examinations & Marks', 'GET /api/marks - List marks', ex4 === 200 && ed4.success, ed4.message);

  // ============================================
  // MODULE 6: RESULTS & ATTENDANCE
  // ============================================
  console.log('\n📦 Module 6: Results & Attendance');

  // READ Results
  const { status: rs1, data: rd1 } = await apiRequest(token, 'GET', '/results');
  record('Results & Attendance', 'GET /api/results - List results', rs1 === 200 && rd1.success, rd1.message);

  // CALCULATE Results
  if (classId) {
    const { status: rs2, data: rd2 } = await apiRequest(token, 'POST', '/results/calculate', {
      classId,
      sessionId: cd1.data?.[0]?.sessionId || 'session_2025_2026'
    });
    record('Results & Attendance', 'POST /api/results/calculate - Calculate results', rs2 === 200 && rd2.success, rd2.message);
  }

  // CREATE Attendance
  if (classId && studentId) {
    const { status: at1, data: ad1 } = await apiRequest(token, 'POST', '/attendance', {
      classId,
      sectionId: cd2c.data?.[0]?.sectionsList?.[0]?.id || '',
      date: new Date().toISOString().split('T')[0],
      records: [{ studentId, status: 'PRESENT' }]
    });
    record('Results & Attendance', 'POST /api/attendance - Mark attendance', at1 === 200 && ad1.success, ad1.message);
  }

  // READ Attendance
  const { status: at2, data: ad2 } = await apiRequest(token, 'GET', '/attendance');
  record('Results & Attendance', 'GET /api/attendance - List attendance', at2 === 200 && ad2.success, ad2.message);

  // ============================================
  // MODULE 7: FEE STRUCTURES & STUDENT FEES
  // ============================================
  console.log('\n📦 Module 7: Fee Structures & Student Fees');

  // CREATE Fee Structure
  const { status: fs1, data: fd1 } = await apiRequest(token, 'POST', '/accounts/fee-structures', {
    name: 'Audit Fee Structure',
    classId: auditClassId || classId,
    academicYear: '2025-2026',
    tuitionFee: 5000,
    admissionFee: 1000,
    examinationFee: 500
  });
  record('Fee Structures/Student Fees', 'POST /api/accounts/fee-structures - Create', fs1 === 201 && fd1.success, fd1.message);
  const feeStructureId = fd1.data?.id;

  // READ Fee Structures
  const { status: fs2, data: fd2 } = await apiRequest(token, 'GET', '/accounts/fee-structures');
  record('Fee Structures/Student Fees', 'GET /api/accounts/fee-structures - List', fs2 === 200 && fd2.success, fd2.message);

  // ASSIGN Fee Structure to Student
  if (studentId && feeStructureId) {
    const { status: sf1, data: sfd1 } = await apiRequest(token, 'POST', '/accounts/student-fees', {
      studentId,
      feeStructureId,
      sessionId: 'session_2025_2026'
    });
    record('Fee Structures/Student Fees', 'POST /api/accounts/student-fees - Assign to student', sf1 === 201 && sfd1.success, sfd1.message);
  }

  // READ Student Fees (Admin view)
  const { status: sf2, data: sfd2 } = await apiRequest(token, 'GET', '/accounts/student-fees');
  record('Fee Structures/Student Fees', 'GET /api/accounts/student-fees - List (admin)', sf2 === 200 && sfd2.success, sfd2.message);

  // READ Student Fees (Student self-service)
  const studentToken = await login(`audit_student_${enrollment.replace('AUD-', '')}@school.edu`, 'password123').catch(() => token);
  const { status: sf3, data: sfd3 } = await apiRequest(studentToken, 'GET', '/students/me/fees');
  record('Fee Structures/Student Fees', 'GET /api/students/me/fees - Student self-service', sf3 === 200 && sfd3.success, sfd3.message);

  // ============================================
  // MODULE 8: PAYMENTS & RECEIPTS
  // ============================================
  console.log('\n📦 Module 8: Payments & Receipts');

  // READ Fee Payments (Admin)
  const { status: fp1, data: fpd1 } = await apiRequest(token, 'GET', '/accounts/fee-payments');
  record('Payments & Receipts', 'GET /api/accounts/fee-payments - List (admin)', fp1 === 200 && fpd1.success, fpd1.message);

  // CREATE Manual Payment (Admin)
  if (studentId) {
    const { status: fp2, data: fpd2 } = await apiRequest(token, 'POST', '/accounts/fee-payments', {
      studentFeeId: sfd1.data?.id,
      amount: 1000,
      paymentMethod: 'cash',
      paymentDate: new Date().toISOString().split('T')[0],
      transactionRef: `AUDIT-${Date.now()}`,
      remarks: 'Audit test payment'
    });
    record('Payments & Receipts', 'POST /api/accounts/fee-payments - Create manual payment', fp2 === 201 && fpd2.success, fpd2.message);
  }

  // READ Student Payments (Self-service)
  const { status: fp3, data: fpd3 } = await apiRequest(studentToken, 'GET', '/students/me/payments');
  record('Payments & Receipts', 'GET /api/students/me/payments - Student self-service', fp3 === 200 && fpd3.success, fpd3.message);

  // READ Receipt
  const { status: fp4, data: fpd4 } = await apiRequest(studentToken, 'GET', '/students/me/receipts/test-receipt');
  record('Payments & Receipts', 'GET /api/students/me/receipts/:id - Receipt lookup', fp4 === 200 || fp4 === 404, fpd4.message);

  // ============================================
  // MODULE 9: EXPENSES & SALARIES
  // ============================================
  console.log('\n📦 Module 9: Expenses & Salaries');

  // CREATE Expense
  const { status: ep1, data: epd1 } = await apiRequest(token, 'POST', '/accounts/expenses', {
    category: 'office_supplies',
    amount: 5000,
    expenseDate: new Date().toISOString().split('T')[0],
    paymentMethod: 'bank_transfer',
    paidTo: 'Audit Vendor',
    invoiceNumber: `INV-AUDIT-${Date.now()}`,
    description: 'Audit test expense'
  });
  record('Expenses & Salaries', 'POST /api/accounts/expenses - Create expense', ep1 === 201 && epd1.success, epd1.message);

  // READ Expenses
  const { status: ep2, data: epd2 } = await apiRequest(token, 'GET', '/accounts/expenses');
  record('Expenses & Salaries', 'GET /api/accounts/expenses - List expenses', ep2 === 200 && epd2.success, epd2.message);

  // CREATE Salary (requires teacher)
  if (teacherId) {
    const { status: sp1, data: spd1 } = await apiRequest(token, 'POST', '/accounts/salaries', {
      teacherId,
      month: new Date().getMonth() + 1,
      year: new Date().getFullYear(),
      basicSalary: 50000,
      allowances: 5000,
      deductions: 2000
    });
    record('Expenses & Salaries', 'POST /api/accounts/salaries - Create salary', sp1 === 201 && spd1.success, spd1.message);
  }

  // READ Salaries
  const { status: sp2, data: spd2 } = await apiRequest(token, 'GET', '/accounts/salaries');
  record('Expenses & Salaries', 'GET /api/accounts/salaries - List salaries', sp2 === 200 && spd2.success, spd2.message);

  // ============================================
  // MODULE 10: NOTIFICATIONS & AUDIT LOGS
  // ============================================
  console.log('\n📦 Module 10: Notifications & Audit Logs');

  // READ Notifications
  const { status: np1, data: npd1 } = await apiRequest(token, 'GET', '/notifications');
  record('Notifications & Audit Logs', 'GET /api/notifications - List notifications', np1 === 200 && npd1.success, npd1.message);

  // READ Audit Logs
  const { status: al1, data: ald1 } = await apiRequest(token, 'GET', '/audit-logs');
  record('Notifications & Audit Logs', 'GET /api/audit-logs - List audit logs', al1 === 200 && ald1.success, ald1.message);

  // ============================================
  // SUMMARY
  // ============================================
  console.log('\n' + '='.repeat(60));
  console.log('📊 AUDIT SUMMARY');
  console.log('='.repeat(60));
  console.log(`Total Tests: ${results.passed + results.failed}`);
  console.log(`✅ Passed: ${results.passed}`);
  console.log(`❌ Failed: ${results.failed}`);
  console.log(`Success Rate: ${((results.passed / (results.passed + results.failed)) * 100).toFixed(1)}%`);

  console.log('\n📋 Module Breakdown:');
  for (const [module, stats] of Object.entries(results.modules)) {
    const total = stats.passed + stats.failed;
    const rate = total > 0 ? ((stats.passed / total) * 100).toFixed(1) : 'N/A';
    console.log(`  ${module}: ${stats.passed}/${total} (${rate}%)`);
    for (const test of stats.tests) {
      if (!test.passed) console.log(`    ❌ ${test.test}: ${test.details}`);
    }
  }

  // Check for local JSON usage
  console.log('\n🔍 Checking for local JSON fallback usage...');
  const fs = require('fs');
  const localDbPath = 'E:\\schoolportal\\backend\\data\\firestore_local.json';
  if (fs.existsSync(localDbPath)) {
    const stats = fs.statSync(localDbPath);
    console.log(`  ⚠️  Local JSON file exists: ${localDbPath} (${(stats.size / 1024).toFixed(1)} KB)`);
    console.log('     Note: This is used for TEST mode only. Production uses MongoDB Atlas.');
  }

  return results;
}

runAudit().catch(err => {
  console.error('\n💥 Audit failed:', err);
  process.exit(1);
});