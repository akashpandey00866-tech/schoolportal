const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SOURCE_FILE = path.resolve(__dirname, '../../../data/firestore_local.json');
const REPORT_OUT = path.resolve(__dirname, '../../../backups/migration_precheck_report.json');

function runPrecheck() {
  if (!fs.existsSync(SOURCE_FILE)) {
    throw new Error(`Legacy source file not found: ${SOURCE_FILE}`);
  }

  const raw = fs.readFileSync(SOURCE_FILE, 'utf-8');
  const sha256 = crypto.createHash('sha256').update(raw).digest('hex');
  const data = JSON.parse(raw);

  const collectionCounts = {};
  for (const [col, records] of Object.entries(data)) {
    collectionCounts[col] = records && typeof records === 'object' ? Object.keys(records).length : 0;
  }

  const getMap = (name) => data[name] || {};
  const users = getMap('users');
  const students = getMap('students');
  const teachers = getMap('teachers');
  const classes = getMap('classes');
  const sessions = getMap('academicSessions');
  const feeStructures = getMap('feeStructures');
  const studentFees = getMap('studentFees');
  const feePayments = getMap('feePayments');
  const expenses = getMap('expenses');
  const staffSalaries = getMap('staffSalaries');
  const transactions = getMap('transactions');
  const marks = getMap('marks');
  const results = getMap('results');
  const promotionRequests = getMap('promotionRequests');

  const orphans = {
    studentFeesMissingStudent: [],
    studentFeesMissingClass: [],
    feePaymentsMissingStudent: [],
    feePaymentsMissingStudentFee: [],
    resultsMissingStudent: [],
    marksMissingStudent: [],
    staffSalariesMissingTeacher: [],
    promotionsMissingTeacher: [],
  };

  for (const [id, f] of Object.entries(studentFees)) {
    if (f.studentId && !students[f.studentId]) orphans.studentFeesMissingStudent.push({ id, studentId: f.studentId, studentName: f.studentName });
    if (f.classId && !classes[f.classId]) orphans.studentFeesMissingClass.push({ id, classId: f.classId });
  }
  for (const [id, p] of Object.entries(feePayments)) {
    if (p.studentId && !students[p.studentId]) orphans.feePaymentsMissingStudent.push({ id, studentId: p.studentId, studentName: p.studentName });
    if (p.studentFeeId && !studentFees[p.studentFeeId]) orphans.feePaymentsMissingStudentFee.push({ id, studentFeeId: p.studentFeeId });
  }
  for (const [id, r] of Object.entries(results)) {
    if (r.studentId && !students[r.studentId]) orphans.resultsMissingStudent.push({ id, studentId: r.studentId, studentName: r.studentName });
  }
  for (const [id, m] of Object.entries(marks)) {
    if (m.studentId && !students[m.studentId]) orphans.marksMissingStudent.push({ id, studentId: m.studentId });
  }
  for (const [id, s] of Object.entries(staffSalaries)) {
    if (s.teacherId && !teachers[s.teacherId]) orphans.staffSalariesMissingTeacher.push({ id, teacherId: s.teacherId, employeeName: s.employeeName });
  }
  for (const [id, pr] of Object.entries(promotionRequests)) {
    if (pr.teacherId && !teachers[pr.teacherId]) orphans.promotionsMissingTeacher.push({ id, teacherId: pr.teacherId });
  }

  // Duplicate detection
  const emailCounts = {};
  for (const [id, u] of Object.entries(users)) {
    const em = (u.email || '').toLowerCase();
    if (em) emailCounts[em] = (emailCounts[em] || []).concat(id);
  }
  const duplicateEmails = Object.entries(emailCounts).filter(([, ids]) => ids.length > 1);

  // Financial checksum totals
  const financialTotals = {
    studentFeesNetPayable: Object.values(studentFees).reduce((s, f) => s + Number(f.netPayable || 0), 0),
    studentFeesPaidAmount: Object.values(studentFees).reduce((s, f) => s + Number(f.paidAmount || 0), 0),
    studentFeesPendingBalance: Object.values(studentFees).reduce((s, f) => s + Number(f.pendingBalance || 0), 0),
    feePaymentsCompletedSum: Object.values(feePayments)
      .filter((p) => p.status === 'COMPLETED')
      .reduce((s, p) => s + Number(p.amount || 0), 0),
    expensesActiveSum: Object.values(expenses)
      .filter((e) => !e.isDeleted)
      .reduce((s, e) => s + Number(e.amount || 0), 0),
    salariesNetSum: Object.values(staffSalaries).reduce((s, sl) => s + Number(sl.netSalary || 0), 0),
    transactionsCreditSum: Object.values(transactions)
      .filter((t) => t.type === 'CREDIT')
      .reduce((s, t) => s + Number(t.amount || 0), 0),
    transactionsDebitSum: Object.values(transactions)
      .filter((t) => t.type === 'DEBIT')
      .reduce((s, t) => s + Number(t.amount || 0), 0),
  };

  const report = {
    generatedAt: new Date().toISOString(),
    sourceFile: SOURCE_FILE,
    sourceSha256: sha256,
    collectionCounts,
    duplicateEmails,
    orphans,
    financialTotals,
    sessionsCount: Object.keys(sessions).length,
    feeStructuresCount: Object.keys(feeStructures).length,
  };

  fs.mkdirSync(path.dirname(REPORT_OUT), { recursive: true });
  fs.writeFileSync(REPORT_OUT, JSON.stringify(report, null, 2), 'utf-8');

  console.log('=== MIGRATION PRECHECK COMPLETE (READ-ONLY) ===');
  console.log('Source SHA-256:', sha256);
  console.log('Collection counts:', JSON.stringify(collectionCounts));
  console.log('Financial totals:', JSON.stringify(financialTotals));
  console.log('Report written to:', REPORT_OUT);
  return report;
}

if (require.main === module) {
  runPrecheck();
}

module.exports = { runPrecheck };
