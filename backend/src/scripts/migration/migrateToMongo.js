const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../../config/env');
const { connectMongoDB, disconnectMongoDB } = require('../../config/database');
const models = require('../../models');

const SOURCE_FILE = path.resolve(__dirname, '../../../data/firestore_local.json');
const REPORT_OUT = path.resolve(__dirname, '../../../backups/migration_execution_report.json');

async function upsertByLegacyId(Model, legacyId, docPayload, stats, colName) {
  try {
    const existing = await Model.findOne({ legacyId });
    if (existing) {
      stats[colName].skipped += 1;
      return existing;
    }
    const created = await Model.create({ ...docPayload, legacyId });
    stats[colName].migrated += 1;
    return created;
  } catch (err) {
    stats[colName].failed += 1;
    stats.exceptions.push({ collection: colName, legacyId, error: err.message });
    return null;
  }
}

async function runMigration() {
  if (!config.mongodb.uri) {
    console.error('[Migration] BLOCKED: MONGODB_URI is not configured in backend/.env.');
    process.exitCode = 1;
    return null;
  }

  if (!fs.existsSync(SOURCE_FILE)) {
    throw new Error(`Legacy source file not found: ${SOURCE_FILE}`);
  }

  const raw = fs.readFileSync(SOURCE_FILE, 'utf-8');
  const sha256 = crypto.createHash('sha256').update(raw).digest('hex');
  const legacy = JSON.parse(raw);

  const ok = await connectMongoDB();
  if (!ok) {
    console.error('[Migration] Failed to connect to MongoDB Atlas.');
    process.exitCode = 1;
    return null;
  }

  const stats = {
    sourceSha256: sha256,
    startedAt: new Date().toISOString(),
    exceptions: [],
  };

  const initCol = (k) => {
    stats[k] = { source: Object.keys(legacy[k] || {}).length, migrated: 0, skipped: 0, failed: 0 };
  };
  [
    'schoolSettings', 'academicSessions', 'classes', 'sections', 'subjects',
    'users', 'teachers', 'students', 'feeStructures', 'discounts',
    'studentFees', 'feePayments', 'expenses', 'staffSalaries',
    'transactions', 'marks', 'results', 'promotionRequests', 'auditLogs',
  ].forEach(initCol);

  const idMaps = {
    academicSessions: new Map(),
    classes: new Map(),
    sections: new Map(),
    subjects: new Map(),
    users: new Map(),
    teachers: new Map(),
    students: new Map(),
    feeStructures: new Map(),
    studentFees: new Map(),
  };

  // 1. SchoolSettings
  for (const [lid, s] of Object.entries(legacy.schoolSettings || {})) {
    try {
      const existing = await models.SchoolSetting.findOne({ singletonKey: lid || 'default' });
      if (existing) {
        stats.schoolSettings.skipped += 1;
      } else {
        await models.SchoolSetting.create({ singletonKey: lid || 'default', ...s });
        stats.schoolSettings.migrated += 1;
      }
    } catch (err) {
      stats.schoolSettings.failed += 1;
      stats.exceptions.push({ collection: 'schoolSettings', legacyId: lid, error: err.message });
    }
  }

  // 2. AcademicSessions
  for (const [lid, ses] of Object.entries(legacy.academicSessions || {})) {
    const doc = await upsertByLegacyId(
      models.AcademicSession,
      lid,
      { name: ses.name, startDate: ses.startDate || '', endDate: ses.endDate || '', isActive: Boolean(ses.isActive), isArchived: Boolean(ses.isArchived) },
      stats,
      'academicSessions'
    );
    if (doc) idMaps.academicSessions.set(lid, doc._id);
  }

  // 3. Classes & Sections & Subjects
  for (const [lid, cls] of Object.entries(legacy.classes || {})) {
    const doc = await upsertByLegacyId(
      models.ClassModel,
      lid,
      { name: cls.name, gradeLevel: Number(cls.gradeLevel || 0), isActive: cls.isActive !== false },
      stats,
      'classes'
    );
    if (doc) idMaps.classes.set(lid, doc._id);
  }

  for (const [lid, sec] of Object.entries(legacy.sections || {})) {
    const classObjId = idMaps.classes.get(sec.classId);
    if (!classObjId) {
      stats.sections.failed += 1;
      stats.exceptions.push({ collection: 'sections', legacyId: lid, error: `Missing parent classId: ${sec.classId}` });
      continue;
    }
    const doc = await upsertByLegacyId(
      models.Section,
      lid,
      { classId: classObjId, name: sec.name, roomNumber: sec.roomNumber || '', isActive: sec.isActive !== false },
      stats,
      'sections'
    );
    if (doc) idMaps.sections.set(lid, doc._id);
  }

  for (const [lid, sub] of Object.entries(legacy.subjects || {})) {
    const classObjId = idMaps.classes.get(sub.classId);
    if (!classObjId) {
      stats.subjects.failed += 1;
      stats.exceptions.push({ collection: 'subjects', legacyId: lid, error: `Missing parent classId: ${sub.classId}` });
      continue;
    }
    const doc = await upsertByLegacyId(
      models.Subject,
      lid,
      {
        name: sub.name,
        code: sub.code,
        classId: classObjId,
        sessionId: idMaps.academicSessions.get(sub.sessionId) || null,
        maxTheoryMarks: sub.maxTheoryMarks ?? 80,
        maxPracticalMarks: sub.maxPracticalMarks ?? 20,
        totalMaxMarks: sub.totalMaxMarks ?? 100,
        passingMarks: sub.passingMarks ?? 33,
        isCompulsory: sub.isCompulsory !== false,
        isActive: sub.isActive !== false,
      },
      stats,
      'subjects'
    );
    if (doc) idMaps.subjects.set(lid, doc._id);
  }

  // 4. Users
  for (const [lid, u] of Object.entries(legacy.users || {})) {
    const cleanEmail = (u.email || '').toLowerCase().trim();
    const existingByEmail = await models.User.findOne({ email: cleanEmail });
    if (existingByEmail) {
      if (!existingByEmail.legacyId) {
        existingByEmail.legacyId = lid;
        await existingByEmail.save();
      }
      stats.users.skipped += 1;
      idMaps.users.set(lid, existingByEmail._id);
      continue;
    }
    const doc = await upsertByLegacyId(
      models.User,
      lid,
      {
        email: cleanEmail,
        fullName: u.fullName || u.name || 'User',
        role: u.role || 'student',
        isOwner: Boolean(u.isOwner || cleanEmail === config.ownerEmail),
        isActive: u.isActive !== false,
        portalAccess: u.portalAccess || [],
      },
      stats,
      'users'
    );
    if (doc) idMaps.users.set(lid, doc._id);
  }

  // 5. Teachers & Students
  for (const [lid, t] of Object.entries(legacy.teachers || {})) {
    const doc = await upsertByLegacyId(
      models.Teacher,
      lid,
      {
        userId: idMaps.users.get(t.userId) || undefined,
        employeeCode: t.employeeCode || t.employeeId || lid.toUpperCase(),
        fullName: t.fullName || t.name,
        email: (t.email || '').toLowerCase(),
        phone: t.phone || '',
        designation: t.designation || '',
        department: t.department || '',
        basicSalary: Number(t.basicSalary || 0),
        status: t.status || 'active',
      },
      stats,
      'teachers'
    );
    if (doc) idMaps.teachers.set(lid, doc._id);
  }

  for (const [lid, s] of Object.entries(legacy.students || {})) {
    const classObjId = idMaps.classes.get(s.currentClassId || s.classId);
    if (!classObjId) {
      stats.students.failed += 1;
      stats.exceptions.push({ collection: 'students', legacyId: lid, error: 'Missing classId' });
      continue;
    }
    const doc = await upsertByLegacyId(
      models.Student,
      lid,
      {
        userId: idMaps.users.get(s.userId) || undefined,
        enrollmentNumber: s.enrollmentNumber,
        rollNumber: s.rollNumber || '',
        fullName: s.fullName || s.name,
        email: (s.email || `${lid}@student.local`).toLowerCase(),
        dob: s.dob || '',
        gender: s.gender || 'Not Specified',
        guardianName: s.guardianName || '',
        guardianPhone: s.guardianPhone || '',
        address: s.address || '',
        classId: classObjId,
        sectionId: idMaps.sections.get(s.currentSectionId || s.sectionId) || null,
        sessionId: idMaps.academicSessions.get(s.currentSessionId || s.sessionId) || null,
        status: s.status || 'active',
      },
      stats,
      'students'
    );
    if (doc) idMaps.students.set(lid, doc._id);
  }

  // 6. FeeStructures & Discounts
  for (const [lid, fsRec] of Object.entries(legacy.feeStructures || {})) {
    const doc = await upsertByLegacyId(
      models.FeeStructure,
      lid,
      {
        name: fsRec.name,
        classId: idMaps.classes.get(fsRec.classId) || null,
        legacyClassId: fsRec.classId || null,
        sessionId: idMaps.academicSessions.get(fsRec.sessionId) || null,
        legacySessionId: fsRec.sessionId || null,
        academicYear: fsRec.academicYear || '',
        tuitionFee: Number(fsRec.tuitionFee || 0),
        admissionFee: Number(fsRec.admissionFee || 0),
        examinationFee: Number(fsRec.examinationFee || 0),
        transportFee: Number(fsRec.transportFee || 0),
        libraryFee: Number(fsRec.libraryFee || 0),
        miscellaneousFee: Number(fsRec.miscellaneousFee || 0),
        totalAmount: Number(fsRec.totalAmount || 0),
        frequency: fsRec.frequency || 'ANNUAL',
        dueDate: fsRec.dueDate || '',
        description: fsRec.description || '',
        isActive: fsRec.isActive !== false,
      },
      stats,
      'feeStructures'
    );
    if (doc) idMaps.feeStructures.set(lid, doc._id);
  }

  for (const [lid, d] of Object.entries(legacy.discounts || {})) {
    await upsertByLegacyId(
      models.Discount,
      lid,
      {
        name: d.name,
        type: d.type || 'fixed',
        value: Number(d.value ?? d.amount ?? 0),
        description: d.description || '',
        isScholarship: Boolean(d.isScholarship),
        eligibilityCriteria: d.eligibilityCriteria || '',
        validFrom: d.validFrom || '',
        validTo: d.validTo || '',
        isActive: d.isActive !== false,
      },
      stats,
      'discounts'
    );
  }

  // 7. StudentFees, FeePayments, Expenses, Salaries, Transactions (preserve orphan refs safely)
  for (const [lid, sf] of Object.entries(legacy.studentFees || {})) {
    const studentObjId = idMaps.students.get(sf.studentId) || null;
    const orphanStatus = studentObjId ? null : 'UNRESOLVED_LEGACY_STUDENT';
    if (orphanStatus) {
      stats.exceptions.push({ collection: 'studentFees', legacyId: lid, issue: orphanStatus, legacyStudentId: sf.studentId });
    }
    const doc = await upsertByLegacyId(
      models.StudentFee,
      lid,
      {
        studentId: studentObjId,
        legacyStudentId: sf.studentId || null,
        feeStructureId: idMaps.feeStructures.get(sf.feeStructureId) || null,
        legacyFeeStructureId: sf.feeStructureId || null,
        sessionId: idMaps.academicSessions.get(sf.sessionId) || null,
        legacySessionId: sf.sessionId || null,
        academicYear: sf.academicYear || '',
        studentName: sf.studentName || '',
        studentEnrollment: sf.studentEnrollment || '',
        classId: idMaps.classes.get(sf.classId) || null,
        legacyClassId: sf.classId || null,
        sectionId: idMaps.sections.get(sf.sectionId) || null,
        legacySectionId: sf.sectionId || null,
        tuitionFee: Number(sf.tuitionFee || 0),
        admissionFee: Number(sf.admissionFee || 0),
        examinationFee: Number(sf.examinationFee || 0),
        transportFee: Number(sf.transportFee || 0),
        libraryFee: Number(sf.libraryFee || 0),
        miscellaneousFee: Number(sf.miscellaneousFee || 0),
        discountAmount: Number(sf.discountAmount || 0),
        scholarshipAmount: Number(sf.scholarshipAmount || 0),
        grossTotal: Number(sf.grossTotal || 0),
        netPayable: Number(sf.netPayable || 0),
        paidAmount: Number(sf.paidAmount || 0),
        pendingBalance: Number(sf.pendingBalance || 0),
        status: sf.status || 'PENDING',
        dueDate: sf.dueDate || '',
        notes: sf.notes || '',
        orphanReconciliationStatus: orphanStatus,
      },
      stats,
      'studentFees'
    );
    if (doc) idMaps.studentFees.set(lid, doc._id);
  }

  for (const [lid, fp] of Object.entries(legacy.feePayments || {})) {
    const sfObjId = idMaps.studentFees.get(fp.studentFeeId) || null;
    const stuObjId = idMaps.students.get(fp.studentId) || null;
    const orphanStatus = !sfObjId || !stuObjId ? 'UNRESOLVED_LEGACY_PARENT' : null;
    await upsertByLegacyId(
      models.FeePayment,
      lid,
      {
        receiptNumber: fp.receiptNumber || `LEGACY-REC-${lid}`,
        transactionId: fp.transactionId || `LEGACY-TXN-${lid}`,
        studentFeeId: sfObjId,
        legacyStudentFeeId: fp.studentFeeId || null,
        studentId: stuObjId,
        legacyStudentId: fp.studentId || null,
        studentName: fp.studentName || '',
        studentEnrollment: fp.studentEnrollment || '',
        legacyClassId: fp.classId || null,
        legacySectionId: fp.sectionId || null,
        sessionId: idMaps.academicSessions.get(fp.sessionId) || null,
        amount: Number(fp.amount || 0),
        paymentMethod: fp.paymentMethod || 'cash',
        paymentDate: fp.paymentDate || '',
        transactionRef: fp.transactionRef || '',
        remarks: fp.remarks || '',
        status: fp.status || 'COMPLETED',
        collectedByName: fp.collectedByName || '',
        orphanReconciliationStatus: orphanStatus,
      },
      stats,
      'feePayments'
    );
  }

  for (const [lid, ex] of Object.entries(legacy.expenses || {})) {
    await upsertByLegacyId(
      models.Expense,
      lid,
      {
        expenseNumber: ex.expenseNumber || `LEGACY-EXP-${lid}`,
        title: ex.title || ex.description || 'Expense',
        category: ex.category || 'Other',
        amount: Number(ex.amount || 0),
        expenseDate: ex.expenseDate || '',
        paymentMethod: ex.paymentMethod || 'cash',
        vendorName: ex.vendorName || '',
        invoiceNumber: ex.invoiceNumber || '',
        financialYear: ex.financialYear || '',
        description: ex.description || '',
        isDeleted: Boolean(ex.isDeleted),
      },
      stats,
      'expenses'
    );
  }

  for (const [lid, sl] of Object.entries(legacy.staffSalaries || {})) {
    const tObjId = idMaps.teachers.get(sl.teacherId) || null;
    await upsertByLegacyId(
      models.StaffSalary,
      lid,
      {
        salarySlipNumber: sl.salarySlipNumber || `LEGACY-SAL-${lid}`,
        teacherId: tObjId,
        legacyTeacherId: sl.teacherId || null,
        employeeName: sl.employeeName || '',
        designation: sl.designation || '',
        department: sl.department || '',
        month: Number(sl.month || 1),
        year: Number(sl.year || 2025),
        financialYear: sl.financialYear || '',
        basicSalary: Number(sl.basicSalary || 0),
        allowances: Number(sl.allowances || 0),
        deductions: Number(sl.deductions || 0),
        netSalary: Number(sl.netSalary || 0),
        paymentMethod: sl.paymentMethod || 'bank_transfer',
        paymentDate: sl.paymentDate || '',
        status: sl.status || 'PAID',
        orphanReconciliationStatus: tObjId ? null : 'UNRESOLVED_LEGACY_TEACHER',
      },
      stats,
      'staffSalaries'
    );
  }

  for (const [lid, tx] of Object.entries(legacy.transactions || {})) {
    await upsertByLegacyId(
      models.FinancialTransaction,
      lid,
      {
        transactionId: tx.transactionId || `LEGACY-TXN-${lid}`,
        type: tx.type || 'CREDIT',
        category: tx.category || 'FEE_PAYMENT',
        amount: Number(tx.amount || 0),
        referenceId: tx.referenceId || lid,
        referenceNumber: tx.referenceNumber || '',
        description: tx.description || '',
        paymentMethod: tx.paymentMethod || '',
        date: tx.date || '',
        recordedByName: tx.recordedByName || '',
      },
      stats,
      'transactions'
    );
  }

  // 8. Marks, Results, PromotionRequests, AuditLogs
  for (const [lid, m] of Object.entries(legacy.marks || {})) {
    await upsertByLegacyId(
      models.Marks,
      lid,
      {
        studentId: idMaps.students.get(m.studentId) || null,
        legacyStudentId: m.studentId || null,
        enrollmentNumber: m.enrollmentNumber || '',
        rollNumber: m.rollNumber || '',
        classId: idMaps.classes.get(m.classId) || null,
        legacyClassId: m.classId || null,
        sectionId: idMaps.sections.get(m.sectionId) || null,
        legacySectionId: m.sectionId || null,
        sessionId: idMaps.academicSessions.get(m.sessionId) || null,
        legacySessionId: m.sessionId || null,
        subjectId: idMaps.subjects.get(m.subjectId) || null,
        legacySubjectId: m.subjectId || null,
        examType: m.examType || 'FINAL',
        theoryMarks: Number(m.theoryMarks || 0),
        practicalMarks: Number(m.practicalMarks || 0),
        isAbsent: Boolean(m.isAbsent),
        enteredByEmail: m.enteredByEmail || '',
      },
      stats,
      'marks'
    );
  }

  for (const [lid, r] of Object.entries(legacy.results || {})) {
    const stuObjId = idMaps.students.get(r.studentId) || null;
    await upsertByLegacyId(
      models.Result,
      lid,
      {
        studentId: stuObjId,
        legacyStudentId: r.studentId || null,
        enrollmentNumber: r.enrollmentNumber || '',
        studentName: r.studentName || '',
        rollNumber: r.rollNumber || '',
        classId: idMaps.classes.get(r.classId) || null,
        legacyClassId: r.classId || null,
        sectionId: idMaps.sections.get(r.sectionId) || null,
        legacySectionId: r.sectionId || null,
        sessionId: idMaps.academicSessions.get(r.sessionId) || null,
        legacySessionId: r.sessionId || null,
        subjectResults: r.subjectResults || [],
        grandTotalObtained: Number(r.grandTotalObtained || 0),
        grandTotalMax: Number(r.grandTotalMax || 0),
        percentage: Number(r.percentage || 0),
        grade: r.grade || '',
        overallStatus: r.overallStatus || 'PASS',
        failedSubjects: r.failedSubjects || [],
        failedSubjectCount: Number(r.failedSubjectCount || 0),
        rank: r.rank ?? null,
        workflowStatus: r.workflowStatus || 'DRAFT',
        rejectionReason: r.rejectionReason || null,
        submittedAt: r.submittedAt || null,
        submittedByEmail: r.submittedByEmail || null,
        verifiedAt: r.verifiedAt || null,
        verifiedByEmail: r.verifiedByEmail || null,
        publishedAt: r.publishedAt || null,
        publishedByEmail: r.publishedByEmail || null,
        orphanReconciliationStatus: stuObjId ? null : 'UNRESOLVED_LEGACY_STUDENT',
      },
      stats,
      'results'
    );
  }

  for (const [lid, pr] of Object.entries(legacy.promotionRequests || {})) {
    await upsertByLegacyId(
      models.PromotionRequest,
      lid,
      {
        teacherId: idMaps.teachers.get(pr.teacherId) || null,
        legacyTeacherId: pr.teacherId || null,
        teacherName: pr.teacherName || '',
        teacherEmail: pr.teacherEmail || '',
        legacyStudentIds: pr.studentIds || [],
        reason: pr.reason || 'Annual Academic Promotion',
        status: pr.status || 'PENDING',
      },
      stats,
      'promotionRequests'
    );
  }

  for (const [lid, a] of Object.entries(legacy.auditLogs || {})) {
    await upsertByLegacyId(
      models.AuditLog,
      lid,
      {
        auditId: a.auditId || lid,
        actorName: a.actorName || a.performedBy?.name || 'System',
        actorEmail: a.actorEmail || a.performedBy?.email || '',
        actorRole: a.actorRole || a.performedBy?.role || 'system',
        action: a.action || 'LEGACY_AUDIT',
        module: a.module || a.resource || 'system',
        entityType: a.entityType || a.resource || 'system',
        entityId: a.entityId || null,
        newValues: a.newValues || a.details || {},
        timestamp: a.timestamp || a.createdAt || new Date().toISOString(),
        status: a.status || 'SUCCESS',
      },
      stats,
      'auditLogs'
    );
  }

  // Record migration audit entry in MongoDB
  await models.AuditLog.create({
    auditId: `mig_${Date.now()}`,
    actorName: 'Migration Runner',
    actorEmail: config.ownerEmail,
    actorRole: 'system',
    action: 'MIGRATION_EXECUTED',
    module: 'migration',
    entityType: 'database',
    newValues: { sourceSha256: sha256, exceptionCount: stats.exceptions.length },
    status: 'SUCCESS',
  });

  stats.finishedAt = new Date().toISOString();
  fs.mkdirSync(path.dirname(REPORT_OUT), { recursive: true });
  fs.writeFileSync(REPORT_OUT, JSON.stringify(stats, null, 2), 'utf-8');
  console.log('[Migration] Execution complete. Report saved to:', REPORT_OUT);

  await disconnectMongoDB();
  return stats;
}

if (require.main === module) {
  runMigration();
}

module.exports = { runMigration };
