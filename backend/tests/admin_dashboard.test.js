process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = '';
process.env.LOCAL_DB_FILE = require('node:path').join(require('node:os').tmpdir(), `admin-dashboard-${process.pid}-${Date.now()}.json`);
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { computeAnalytics } = require('../src/controllers/dashboardController');
after(() => { const fs = require('node:fs'); if (fs.existsSync(process.env.LOCAL_DB_FILE)) fs.unlinkSync(process.env.LOCAL_DB_FILE); });

test('admin dashboard applies academic scope consistently and counts paid salaries only', () => {
  const data = computeAnalytics({
    students: [
      { id: 's1', classId: 'c1', sectionId: 'a', sessionId: 's1', status: 'active' },
      { id: 's2', classId: 'c1', sectionId: 'b', sessionId: 's1', status: 'active' },
      { id: 's3', classId: 'c1', sectionId: 'a', status: 'graduated' },
    ],
    teachers: [{ status: 'active' }, { status: 'inactive' }], classes: [], sections: [], sessions: [],
    results: [{ classId: 'c1', sectionId: 'a', sessionId: 's1', workflowStatus: 'SUBMITTED' }, { classId: 'c1', sectionId: 'b', sessionId: 's1', workflowStatus: 'REJECTED' }],
    promotions: [{ currentClassId: 'c1', currentSectionId: 'a', currentSessionId: 's1', status: 'PENDING' }, { currentClassId: 'c1', currentSectionId: 'b', currentSessionId: 's1', status: 'PENDING' }],
    activeUsersCount: 0,
    studentFees: [{ classId: 'c1', sectionId: 'a', sessionId: 's1', netPayable: 100, paidAmount: 40, pendingBalance: 60 }, { classId: 'c1', sectionId: 'b', sessionId: 's1', netPayable: 200, paidAmount: 200, pendingBalance: 0 }],
    payments: [{ classId: 'c1', sectionId: 'a', sessionId: 's1', status: 'COMPLETED', paymentDate: '2026-01-05', amount: 20 }, { classId: 'c1', sectionId: 'b', sessionId: 's1', status: 'COMPLETED', paymentDate: '2026-01-05', amount: 200 }],
    expenses: [{ expenseDate: '2026-01-05', amount: 15, isDeleted: false }],
    salaries: [{ status: 'PAID', paymentDate: '2026-01-05', netSalary: 30 }, { status: 'PENDING', paymentDate: '2026-01-05', netSalary: 900 }, { status: 'PAID', paymentDate: '2025-01-05', netSalary: 900 }],
    auditLogs: [], filters: { classId: 'c1', sectionId: 'a', sessionId: 's1', fromDate: '2026-01-01', toDate: '2026-01-31' }, includeFinancialAndAudit: true,
  });
  assert.equal(data.totalStudents, 1);
  assert.equal(data.activeStudents, 1);
  assert.equal(data.totalTeachers, 1);
  assert.equal(data.resultsPendingVerification, 1);
  assert.equal(data.rejectedResults, 0);
  assert.equal(data.pendingPromotionRequests, 1);
  assert.equal(data.financialSummary.totalFeeDemand, 100);
  assert.equal(data.financialSummary.totalFeeCollected, 20);
  assert.equal(data.financialSummary.collectionPercentage, 40);
  assert.equal(data.financialSummary.totalSalariesPaid, 30);
  assert.equal(data.financialSummary.totalExpenses, 15);
});
