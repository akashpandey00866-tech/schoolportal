const { isMongoConnected } = require('../config/database');
const { publicErrorMessage } = require('../utils/errorResponse');
const { db, COLLECTIONS, isUsingLiveFirebase } = require('../config/firebase');
const { User } = require('../models/User');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const AcademicSession = require('../models/AcademicSession');
const Result = require('../models/Result');
const PromotionRequest = require('../models/PromotionRequest');
const AuditLog = require('../models/AuditLog');
const StudentFee = require('../models/StudentFee');
const FeePayment = require('../models/FeePayment');
const Expense = require('../models/Expense');
const StaffSalary = require('../models/StaffSalary');
const Attendance = require('../models/Attendance');
const Notification = require('../models/Notification');

function computeAnalytics({
  students,
  teachers,
  classes,
  sections,
  sessions,
  results,
  promotions,
  activeUsersCount,
  studentFees,
  payments,
  expenses,
  salaries,
  auditLogs,
  filters,
  includeFinancialAndAudit,
}) {
  const { sessionId, classId, sectionId, fromDate, toDate } = filters || {};

  const activeSession = sessions.find((s) => s.isActive) || null;
  const classNameMap = new Map(classes.map((c) => [String(c.id), c.name]));

  // Filter students
  let filteredStudents = students;
  if (classId) filteredStudents = filteredStudents.filter((s) => String(s.classId || s.currentClassId) === String(classId));
  if (sectionId) filteredStudents = filteredStudents.filter((s) => String(s.sectionId || s.currentSectionId) === String(sectionId));
  if (sessionId) filteredStudents = filteredStudents.filter((s) => !s.sessionId && !s.currentSessionId ? true : String(s.sessionId || s.currentSessionId) === String(sessionId));

  const activeStudentsCount = filteredStudents.filter((s) => s.status !== 'inactive').length;

  // Filter results
  let filteredResults = results;
  if (sessionId) filteredResults = filteredResults.filter((r) => String(r.sessionId || '') === String(sessionId));
  if (classId) filteredResults = filteredResults.filter((r) => String(r.classId || '') === String(classId));
  if (sectionId) filteredResults = filteredResults.filter((r) => String(r.sectionId || '') === String(sectionId));

  const draftResults = filteredResults.filter((r) => r.workflowStatus === 'DRAFT').length;
  const resultsPendingVerification = filteredResults.filter((r) => r.workflowStatus === 'SUBMITTED').length;
  const verifiedResults = filteredResults.filter((r) => r.workflowStatus === 'VERIFIED').length;
  const publishedResults = filteredResults.filter((r) => r.workflowStatus === 'PUBLISHED').length;
  const rejectedResults = filteredResults.filter((r) => r.workflowStatus === 'REJECTED').length;

  const evaluatedResults = filteredResults.filter((r) => r.overallStatus === 'PASS' || r.overallStatus === 'FAIL');
  const passedCount = evaluatedResults.filter((r) => r.overallStatus === 'PASS').length;
  const failedCount = evaluatedResults.filter((r) => r.overallStatus === 'FAIL').length;
  const passPercentage = evaluatedResults.length > 0 ? Number(((passedCount / evaluatedResults.length) * 100).toFixed(1)) : 0;
  const failPercentage = evaluatedResults.length > 0 ? Number(((failedCount / evaluatedResults.length) * 100).toFixed(1)) : 0;

  // Class-wise performance
  const classPerfMap = new Map();
  for (const r of evaluatedResults) {
    const cid = String(r.classId || r.legacyClassId || 'unassigned');
    if (!classPerfMap.has(cid)) {
      classPerfMap.set(cid, { classId: cid, className: classNameMap.get(cid) || cid, studentsCount: 0, totalPct: 0, passed: 0 });
    }
    const entry = classPerfMap.get(cid);
    entry.studentsCount += 1;
    entry.totalPct += Number(r.percentage || 0);
    if (r.overallStatus === 'PASS') entry.passed += 1;
  }
  const classWisePerformance = Array.from(classPerfMap.values()).map((c) => ({
    classId: c.classId,
    className: c.className,
    studentsCount: c.studentsCount,
    avgPercentage: c.studentsCount > 0 ? Number((c.totalPct / c.studentsCount).toFixed(1)) : 0,
    passRate: c.studentsCount > 0 ? Number(((c.passed / c.studentsCount) * 100).toFixed(1)) : 0,
  }));

  // Subject-wise performance
  const subPerfMap = new Map();
  for (const r of filteredResults) {
    for (const sub of r.subjectResults || []) {
      const key = sub.subjectCode || sub.subjectName || 'SUB';
      if (!subPerfMap.has(key)) {
        subPerfMap.set(key, { subjectCode: sub.subjectCode || key, subjectName: sub.subjectName || key, attempts: 0, passed: 0, totalPct: 0 });
      }
      const sEntry = subPerfMap.get(key);
      const maxT = Number(sub.maxTotal || 100);
      const pct = maxT > 0 ? (Number(sub.obtainedTotal || 0) / maxT) * 100 : 0;
      sEntry.attempts += 1;
      sEntry.totalPct += pct;
      if (sub.status === 'PASS') sEntry.passed += 1;
    }
  }
  const subjectWisePerformance = Array.from(subPerfMap.values()).map((s) => ({
    subjectCode: s.subjectCode,
    subjectName: s.subjectName,
    attempts: s.attempts,
    avgPercentage: s.attempts > 0 ? Number((s.totalPct / s.attempts).toFixed(1)) : 0,
    passRate: s.attempts > 0 ? Number(((s.passed / s.attempts) * 100).toFixed(1)) : 0,
  }));

  // Top performing students & students needing attention
  const sortedByScore = [...evaluatedResults].sort((a, b) => Number(b.percentage || 0) - Number(a.percentage || 0));
  const topPerformingStudents = sortedByScore.slice(0, 5).map((r) => ({
    id: r.id,
    studentId: r.studentId,
    studentName: r.studentName,
    enrollmentNumber: r.enrollmentNumber,
    className: classNameMap.get(String(r.classId)) || r.classId,
    percentage: Number(r.percentage || 0),
    grade: r.grade || '—',
    overallStatus: r.overallStatus,
  }));

  const studentsRequiringAttention = sortedByScore
    .filter((r) => r.overallStatus === 'FAIL' || Number(r.percentage || 0) < 45)
    .reverse()
    .slice(0, 5)
    .map((r) => ({
      id: r.id,
      studentId: r.studentId,
      studentName: r.studentName,
      enrollmentNumber: r.enrollmentNumber,
      percentage: Number(r.percentage || 0),
      failedSubjectCount: r.failedSubjectCount || 0,
      overallStatus: r.overallStatus,
    }));

  // Class distribution
  const classCountMap = new Map();
  for (const s of filteredStudents.filter((st) => st.status !== 'inactive')) {
    const cid = String(s.classId || s.currentClassId || '');
    classCountMap.set(cid, (classCountMap.get(cid) || 0) + 1);
  }
  const classDistribution = classes.map((c) => ({
    classId: String(c.id),
    name: c.name,
    students: classCountMap.get(String(c.id)) || 0,
  }));

  // Recent admissions
  const recentAdmissions = [...filteredStudents]
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    .slice(0, 5)
    .map((s) => ({
      id: s.id,
      fullName: s.fullName,
      enrollmentNumber: s.enrollmentNumber,
      className: classNameMap.get(String(s.classId || s.currentClassId)) || s.classId || s.currentClassId || '—',
      status: s.status,
      createdAt: s.createdAt,
    }));

  const out = {
    totalStudents: filteredStudents.length,
    activeStudents: activeStudentsCount,
    totalTeachers: teachers.filter((t) => t.status !== 'inactive').length,
    totalClasses: classes.length,
    totalSections: sections.length,
    totalActiveUsers: activeUsersCount,
    activeAcademicSession: activeSession ? activeSession.name : 'None Set',
    activeSessionDetails: activeSession,
    draftResults,
    resultsPendingVerification,
    verifiedResults,
    publishedResults,
    rejectedResults,
    pendingPromotionRequests: promotions.filter((p) => p.status === 'PENDING').length,
    academicAnalytics: {
      evaluatedCount: evaluatedResults.length,
      passedCount,
      failedCount,
      passPercentage,
      failPercentage,
      classWisePerformance,
      subjectWisePerformance,
      topPerformingStudents,
      studentsRequiringAttention,
    },
    classDistribution,
    recentAdmissions,
    filterOptions: {
      sessions: sessions.map((s) => ({ id: s.id, name: s.name, isActive: s.isActive })),
      classes: classes.map((c) => ({ id: c.id, name: c.name })),
      sections: sections.map((s) => ({ id: s.id, name: s.name, classId: s.classId })),
    },
  };

  if (includeFinancialAndAudit) {
    let fFees = studentFees;
    if (sessionId) fFees = fFees.filter((f) => String(f.sessionId || '') === String(sessionId));
    if (classId) fFees = fFees.filter((f) => String(f.classId || f.legacyClassId || '') === String(classId));

    let fPayments = payments.filter((p) => p.status === 'COMPLETED');
    if (fromDate) fPayments = fPayments.filter((p) => (p.paymentDate || '') >= fromDate);
    if (toDate) fPayments = fPayments.filter((p) => (p.paymentDate || '') <= toDate);

    let fExpenses = expenses.filter((e) => !e.isDeleted);
    if (fromDate) fExpenses = fExpenses.filter((e) => (e.expenseDate || '') >= fromDate);
    if (toDate) fExpenses = fExpenses.filter((e) => (e.expenseDate || '') <= toDate);

    const fSalaries = salaries.filter((s) => s.status !== 'CANCELLED');

    const totalFeeDemand = fFees.reduce((s, f) => s + Number(f.netPayable || 0), 0);
    const totalFeeCollected = fPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
    const outstandingFees = fFees.reduce((s, f) => s + Number(f.pendingBalance || 0), 0);
    const overdueFees = fFees.filter((f) => f.status === 'OVERDUE').reduce((s, f) => s + Number(f.pendingBalance || 0), 0);
    const collectionPercentage = totalFeeDemand > 0 ? Number(((totalFeeCollected / totalFeeDemand) * 100).toFixed(1)) : 0;
    const totalExpenses = fExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const totalSalaries = fSalaries.reduce((s, sl) => s + Number(sl.netSalary || 0), 0);

    // 6-month trend
    const monthBuckets = new Map();
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = d.toISOString().slice(0, 7);
      monthBuckets.set(ym, { month: ym, collected: 0, expenses: 0 });
    }
    for (const p of fPayments) {
      const ym = (p.paymentDate || '').slice(0, 7);
      if (monthBuckets.has(ym)) monthBuckets.get(ym).collected += Number(p.amount || 0);
    }
    for (const e of fExpenses) {
      const ym = (e.expenseDate || '').slice(0, 7);
      if (monthBuckets.has(ym)) monthBuckets.get(ym).expenses += Number(e.amount || 0);
    }

    out.financialSummary = {
      totalFeeDemand,
      totalFeeCollection: totalFeeCollected,
      totalFeeCollected,
      totalPendingFees: outstandingFees,
      outstandingFees,
      overdueFees,
      collectionPercentage,
      totalExpenses,
      totalSalariesPaid: totalSalaries,
      monthlyFeeTrend: Array.from(monthBuckets.values()),
      recentPayments: [...fPayments]
        .sort((a, b) => new Date(b.paymentDate || b.createdAt || 0) - new Date(a.paymentDate || a.createdAt || 0))
        .slice(0, 5),
      recentExpenses: [...fExpenses]
        .sort((a, b) => new Date(b.expenseDate || b.createdAt || 0) - new Date(a.expenseDate || a.createdAt || 0))
        .slice(0, 5),
    };

    out.recentAuditActivity = [...auditLogs]
      .sort((a, b) => new Date(b.timestamp || b.createdAt || 0) - new Date(a.timestamp || a.createdAt || 0))
      .slice(0, 8);
  }

  return out;
}

// Helper to load all documents from a collection (works with both MongoDB and Firestore)
async function loadAll(collectionName) {
  if (isMongoConnected()) {
    throw new Error('MongoDB path not implemented in this helper');
  }
  const snap = await db.collection(collectionName).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Helper function to load teacher assigned classes from Firestore/localDb
async function getTeacherAssignedClassesFromFirestore(user) {
  const { db, COLLECTIONS } = require('../config/firebase');
  if (!user.teacherId) return [];

  const teacherSnap = await db.collection(COLLECTIONS.TEACHERS).doc(user.teacherId).get();
  if (!teacherSnap.exists) return [];
  const teacherData = teacherSnap.data();
  return teacherData.assignedClasses || [];
}

// Helper to get student attendance from Firestore/localDb
async function getStudentAttendanceFromFirestore(user) {
  const { db, COLLECTIONS } = require('../config/firebase');
  if (!user.studentId) return { totalDays: 0, presentDays: 0, percentage: 0 };

  const attSnap = await db.collection(COLLECTIONS.ATTENDANCE)
    .where('records.studentId', '==', user.studentId)
    .get();

  let totalDays = 0;
  let presentDays = 0;

  for (const doc of attSnap.docs) {
    const att = doc.data();
    totalDays++;
    const rec = (att.records || []).find(r => String(r.studentId) === String(user.studentId));
    if (rec && (rec.status === 'PRESENT' || rec.status === 'LATE')) presentDays++;
  }

  return {
    totalDays,
    presentDays,
    percentage: totalDays > 0 ? Number(((presentDays / totalDays) * 100).toFixed(1)) : 0
  };
}

async function getDashboardStats(req, res) {
  try {
    const user = req.user;
    const filters = {
      sessionId: req.query.sessionId || '',
      classId: req.query.classId || '',
      sectionId: req.query.sectionId || '',
      fromDate: req.query.fromDate || '',
      toDate: req.query.toDate || '',
    };

    // 1. Admin / Super Admin metrics
    if (user.isOwner || user.role === 'super_admin' || user.role === 'admin') {
      const includeFinancialAndAudit = true;

      let students = [];
      let teachers = [];
      let classes = [];
      let sections = [];
      let sessions = [];
      let results = [];
      let promotions = [];
      let activeUsersCount = 0;
      let studentFees = [];
      let payments = [];
      let expenses = [];
      let salaries = [];
      let auditLogs = [];

      if (isMongoConnected()) {
        const [
          studentDocs,
          teacherDocs,
          classDocs,
          sectionDocs,
          sessionDocs,
          resultDocs,
          promoDocs,
          activeUsersCountVal,
          feeDocs,
          paymentDocs,
          expenseDocs,
          salaryDocs,
          auditDocs,
        ] = await Promise.all([
          Student.find({}),
          Teacher.find({}),
          ClassModel.find({ isActive: true }).sort({ gradeLevel: 1 }),
          Section.find({ isActive: true }),
          AcademicSession.find({}).sort({ name: -1 }),
          Result.find({}),
          PromotionRequest.find({ status: 'PENDING' }),
          User.countDocuments({ isActive: true }),
          StudentFee.find({}),
          FeePayment.find({ status: 'COMPLETED' }),
          Expense.find({ isDeleted: { $ne: true } }),
          StaffSalary.find({}),
          AuditLog.find({}).sort({ createdAt: -1 }).limit(15),
        ]);

        students = studentDocs.map((d) => d.toJSON());
        teachers = teacherDocs.map((d) => d.toJSON());
        classes = classDocs.map((d) => d.toJSON());
        sections = sectionDocs.map((d) => d.toJSON());
        sessions = sessionDocs.map((d) => d.toJSON());
        results = resultDocs.map((d) => d.toJSON());
        promotions = promoDocs.map((d) => d.toJSON());
        activeUsersCount = activeUsersCountVal;
        studentFees = feeDocs.map((d) => d.toJSON());
        payments = paymentDocs.map((d) => d.toJSON());
        expenses = expenseDocs.map((d) => d.toJSON());
        salaries = salaryDocs.map((d) => d.toJSON());
        auditLogs = auditDocs.map((d) => d.toJSON());
      } else {
        // Firestore / localDb fallback
        const { db, COLLECTIONS } = require('../config/firebase');
        const [
          studentsSnap,
          teachersSnap,
          classesSnap,
          sectionsSnap,
          sessionsSnap,
          resultsSnap,
          promotionsSnap,
          usersSnap,
          studentFeesSnap,
          paymentsSnap,
          expensesSnap,
          salariesSnap,
          auditLogsSnap,
        ] = await Promise.all([
          db.collection(COLLECTIONS.STUDENTS).get(),
          db.collection(COLLECTIONS.TEACHERS).get(),
          db.collection(COLLECTIONS.CLASSES).where('isActive', '==', true).get(),
          db.collection(COLLECTIONS.SECTIONS).where('isActive', '==', true).get(),
          db.collection(COLLECTIONS.ACADEMIC_SESSIONS).get(),
          db.collection(COLLECTIONS.RESULTS).get(),
          db.collection(COLLECTIONS.PROMOTION_REQUESTS).where('status', '==', 'PENDING').get(),
          db.collection(COLLECTIONS.USERS).where('isActive', '==', true).get(),
          db.collection(COLLECTIONS.STUDENT_FEES).get(),
          db.collection(COLLECTIONS.FEE_PAYMENTS).where('status', '==', 'COMPLETED').get(),
          db.collection(COLLECTIONS.EXPENSES).where('isDeleted', '==', false).get(),
          db.collection(COLLECTIONS.STAFF_SALARIES).get(),
          db.collection(COLLECTIONS.AUDIT_LOGS).orderBy('createdAt', 'desc').limit(15).get(),
        ]);

        students = studentsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        teachers = teachersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        classes = classesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        sections = sectionsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        sessions = sessionsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        results = resultsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        promotions = promotionsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        activeUsersCount = usersSnap.size;
        studentFees = studentFeesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        payments = paymentsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        expenses = expensesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        salaries = salariesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        auditLogs = auditLogsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      }

      const data = computeAnalytics({
        students,
        teachers,
        classes,
        sections,
        sessions,
        results,
        promotions,
        activeUsersCount,
        studentFees,
        payments,
        expenses,
        salaries,
        auditLogs,
        filters,
        includeFinancialAndAudit: true,
      });

      return res.json({ success: true, role: user.role, data });
    }

    // 2. Teacher metrics
    if (user.role === 'teacher') {
      let tClasses = [];
      let assignedSubjectsCount = 0;

      if (isMongoConnected()) {
        if (user.teacherId) {
          const t = await Teacher.findById(user.teacherId);
          if (t) {
            tClasses = t.assignedClasses || [];
            assignedSubjectsCount = (t.assignedSubjects || []).length;
          }
        } else {
          // Firestore/localDb fallback
          const { db, COLLECTIONS } = require('../config/firebase');
          if (user.teacherId) {
            const teacherSnap = await db.collection(COLLECTIONS.TEACHERS).doc(user.teacherId).get();
            if (teacherSnap.exists) {
              const teacherData = teacherSnap.data();
              tClasses = teacherData.assignedClasses || [];
            }
          }
        }

      const classIds = [...new Set(tClasses.map((c) => c.classId).filter(Boolean))];
      const sectionIds = [...new Set(tClasses.map((c) => c.sectionId).filter(Boolean))];

      let assignedStudentsCount = 0;
      let teacherResults = [];

      if (isMongoConnected()) {
        const [assignedStudentsCountVal, teacherResultsVal] = await Promise.all([
          classIds.length > 0 ? Student.countDocuments({ classId: { $in: classIds }, status: 'active' }) : 0,
          classIds.length > 0 ? Result.find({ classId: { $in: classIds } }).select('workflowStatus') : [],
        ]);
        assignedStudentsCount = assignedStudentsCountVal;
        teacherResults = teacherResultsVal;
      } else {
        // Firestore/localDb fallback
        if (classIds.length > 0) {
          const studentsSnap = await db.collection(COLLECTIONS.STUDENTS)
            .where('classId', 'in', classIds)
            .where('status', '==', 'active')
            .get();
          assignedStudentsCount = studentsSnap.size;

          const resultsSnap = await db.collection(COLLECTIONS.RESULTS)
            .where('classId', 'in', classIds)
            .get();
          teacherResults = resultsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        }
      }

      return res.json({
        success: true,
        role: 'teacher',
        data: {
          assignedClassesCount: classIds.length,
          assignedSectionsCount: sectionIds.length,
          assignedSubjectsCount,
          assignedStudentsCount,
          pendingMarksEntry: teacherResults.filter((r) => r.workflowStatus === 'DRAFT').length,
          draftResults: teacherResults.filter((r) => r.workflowStatus === 'DRAFT').length,
          submittedResults: teacherResults.filter((r) => r.workflowStatus === 'SUBMITTED').length,
          verifiedResults: teacherResults.filter((r) => r.workflowStatus === 'VERIFIED').length,
          publishedResults: teacherResults.filter((r) => r.workflowStatus === 'PUBLISHED').length,
          rejectedResults: teacherResults.filter((r) => r.workflowStatus === 'REJECTED').length,
        },
      });
    }

    // 3. Student metrics
    if (user.role === 'student') {
      let publishedResultsCount = 0;
      let studentProfile = null;
      const feeSummary = { totalPayable: 0, totalPaid: 0, pendingBalance: 0 };
      let attendanceSummary = { totalDays: 0, presentDays: 0, percentage: 0 };
      let unreadNotificationsCount = 0;

      if (isMongoConnected()) {
        if (user.studentId) {
          const [sDoc, pubCount, fees, attDocs, unreadCount] = await Promise.all([
            Student.findById(user.studentId).populate('classId sectionId sessionId'),
            Result.countDocuments({ studentId: user.studentId, workflowStatus: 'PUBLISHED' }),
            StudentFee.find({ studentId: user.studentId }),
            Attendance.find({ 'records.studentId': user.studentId }),
            user._id ? Notification.countDocuments({ recipientUserId: user._id, isRead: false }) : 0,
          ]);

          if (sDoc) studentProfile = sDoc.toJSON();
          publishedResultsCount = pubCount;
          unreadNotificationsCount = unreadCount;

          for (const f of fees) {
            feeSummary.totalPayable += Number(f.netPayable || 0);
            feeSummary.totalPaid += Number(f.paidAmount || 0);
            feeSummary.pendingBalance += Number(f.pendingBalance || 0);
          }

          let presentDays = 0;
          for (const att of attDocs) {
            const rec = (att.records || []).find((r) => String(r.studentId) === String(user.studentId));
            if (rec && (rec.status === 'PRESENT' || rec.status === 'LATE')) presentDays++;
          }
          attendanceSummary = {
            totalDays: attDocs.length,
            presentDays,
            percentage: attDocs.length > 0 ? Number(((presentDays / attDocs.length) * 100).toFixed(1)) : 0,
          };
        } else {
          // Firestore/localDb fallback
          if (user.studentId) {
            const studentSnap = await db.collection(COLLECTIONS.STUDENTS).doc(user.studentId).get();
            if (studentSnap.exists) {
              studentProfile = { id: studentSnap.id, ...studentSnap.data() };

              // Populate class/section/session names
              if (studentProfile.classId) {
                const classSnap = await db.collection(COLLECTIONS.CLASSES).doc(studentProfile.classId).get();
                if (classSnap.exists) studentProfile.classIdObj = { id: classSnap.id, ...classSnap.data() };
              }
              if (studentProfile.sectionId) {
                const sectionSnap = await db.collection(COLLECTIONS.SECTIONS).doc(studentProfile.sectionId).get();
                if (sectionSnap.exists) studentProfile.sectionIdObj = { id: sectionSnap.id, ...sectionSnap.data() };
              }
              if (studentProfile.sessionId) {
                const sessionSnap = await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).doc(studentProfile.sessionId).get();
                if (sessionSnap.exists) studentProfile.sessionIdObj = { id: sessionSnap.id, ...sessionSnap.data() };
              }
            }

            // Published results count
            const pubSnap = await db.collection(COLLECTIONS.RESULTS)
              .where('studentId', '==', user.studentId)
              .where('workflowStatus', '==', 'PUBLISHED')
              .get();
            publishedResultsCount = pubSnap.size;

            // Fee summary
            const feesSnap = await db.collection(COLLECTIONS.STUDENT_FEES)
              .where('studentId', '==', user.studentId)
              .get();
            for (const doc of feesSnap.docs) {
              const f = doc.data();
              feeSummary.totalPayable += Number(f.netPayable || 0);
              feeSummary.totalPaid += Number(f.paidAmount || 0);
              feeSummary.pendingBalance += Number(f.pendingBalance || 0);
            }

            // Attendance summary
            const { db: dbInstance, COLLECTIONS } = require('../config/firebase');
            const attSnap = await db.collection(COLLECTIONS.ATTENDANCE)
              .where('records.studentId', '==', user.studentId)
              .get();

            let totalDays = 0;
            let presentDays = 0;

            for (const doc of attSnap.docs) {
              const att = doc.data();
              totalDays++;
              const rec = (att.records || []).find(r => String(r.studentId) === String(user.studentId));
              if (rec && (rec.status === 'PRESENT' || rec.status === 'LATE')) presentDays++;
            }

            attendanceSummary = {
              totalDays,
              presentDays,
              percentage: totalDays > 0 ? Number(((presentDays / totalDays) * 100).toFixed(1)) : 0
            };
          }
        }
      }

      return res.json({
        success: true,
        role: 'student',
        data: {
          studentProfile,
          publishedResultsCount,
          feeSummary,
          attendanceSummary,
          unreadNotificationsCount,
        },
      });
    }

    return res.json({ success: true, role: user.role, data: {} });
  } // end try
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  getDashboardStats,
};