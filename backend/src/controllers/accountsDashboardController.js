const { db, COLLECTIONS } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected } = require('../config/database');
const StudentFee = require('../models/StudentFee');
const FeePayment = require('../models/FeePayment');
const Expense = require('../models/Expense');
const StaffSalary = require('../models/StaffSalary');
const FinancialTransaction = require('../models/FinancialTransaction');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const AcademicSession = require('../models/AcademicSession');

async function getAccountsDashboardStats(req, res) {
  try {
    const {
      sessionId = '',
      classId = '',
      sectionId = '',
      fromDate = '',
      toDate = '',
      status = '',
      paymentMethod = '',
    } = req.query;

    const today = new Date().toISOString().split('T')[0];
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();

    const fyStart = currentMonth >= 3 ? `${currentYear}-04-01` : `${currentYear - 1}-04-01`;
    const fyEnd = currentMonth >= 3 ? `${currentYear + 1}-03-31` : `${currentYear}-03-31`;
    const monthStart = new Date(currentYear, currentMonth, 1).toISOString().split('T')[0];
    const monthEnd = new Date(currentYear, currentMonth + 1, 0).toISOString().split('T')[0];

    let studentFees = [];
    let feePayments = [];
    let expenses = [];
    let salaries = [];
    let transactions = [];
    let classes = [];
    let sections = [];
    let sessions = [];

    if (isMongoConnected()) {
      const [sfDocs, fpDocs, expDocs, salDocs, txnDocs, clsDocs, secDocs, sesDocs] = await Promise.all([
        StudentFee.find({}),
        FeePayment.find({}),
        Expense.find({ isDeleted: false }),
        StaffSalary.find({ status: { $ne: 'CANCELLED' } }),
        FinancialTransaction.find({}).sort({ createdAt: -1 }).limit(30),
        ClassModel.find({ isActive: true }).sort({ gradeLevel: 1 }),
        Section.find({ isActive: true }),
        AcademicSession.find({}).sort({ name: -1 }),
      ]);
      studentFees = sfDocs.map((d) => d.toJSON());
      feePayments = fpDocs.map((d) => d.toJSON());
      expenses = expDocs.map((d) => d.toJSON());
      salaries = salDocs.map((d) => d.toJSON());
      transactions = txnDocs.map((d) => d.toJSON());
      classes = clsDocs.map((d) => d.toJSON());
      sections = secDocs.map((d) => d.toJSON());
      sessions = sesDocs.map((d) => d.toJSON());
    } else {
      const [sfSnap, fpSnap, expSnap, salSnap, txnSnap, clsSnap, secSnap, sesSnap] = await Promise.all([
        db.collection(COLLECTIONS.STUDENT_FEES).get(),
        db.collection(COLLECTIONS.FEE_PAYMENTS).get(),
        db.collection(COLLECTIONS.EXPENSES).get(),
        db.collection(COLLECTIONS.STAFF_SALARIES).get(),
        db.collection(COLLECTIONS.TRANSACTIONS).get(),
        db.collection(COLLECTIONS.CLASSES).get(),
        db.collection(COLLECTIONS.SECTIONS).get(),
        db.collection(COLLECTIONS.ACADEMIC_SESSIONS).get(),
      ]);
      studentFees = sfSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      feePayments = fpSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      expenses = expSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((e) => !e.isDeleted);
      salaries = salSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((s) => s.status !== 'CANCELLED');
      transactions = txnSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      classes = clsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      sections = secSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      sessions = sesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    }

    const classNameMap = new Map(classes.map((c) => [String(c.id), c.name]));

    // Apply filters to studentFees
    let filteredFees = studentFees;
    if (sessionId) filteredFees = filteredFees.filter((f) => String(f.sessionId || f.legacySessionId || '') === String(sessionId));
    if (classId) filteredFees = filteredFees.filter((f) => String(f.classId || f.legacyClassId || '') === String(classId));
    if (sectionId) filteredFees = filteredFees.filter((f) => String(f.sectionId || f.legacySectionId || '') === String(sectionId));
    if (status) filteredFees = filteredFees.filter((f) => f.status === status);

    // Apply filters to payments
    let filteredPayments = feePayments.filter((p) => p.status === 'COMPLETED');
    if (sessionId) filteredPayments = filteredPayments.filter((p) => String(p.sessionId || '') === String(sessionId));
    if (classId) filteredPayments = filteredPayments.filter((p) => String(p.classId || p.legacyClassId || '') === String(classId));
    if (sectionId) filteredPayments = filteredPayments.filter((p) => String(p.sectionId || p.legacySectionId || '') === String(sectionId));
    if (paymentMethod) filteredPayments = filteredPayments.filter((p) => p.paymentMethod === paymentMethod);
    if (fromDate) filteredPayments = filteredPayments.filter((p) => (p.paymentDate || '') >= fromDate);
    if (toDate) filteredPayments = filteredPayments.filter((p) => (p.paymentDate || '') <= toDate);

    // Apply date filters to expenses
    let activeExpenses = expenses.filter((e) => e.status !== 'CANCELLED');
    if (fromDate) activeExpenses = activeExpenses.filter((e) => (e.expenseDate || '') >= fromDate);
    if (toDate) activeExpenses = activeExpenses.filter((e) => (e.expenseDate || '') <= toDate);

    // Fee Totals
    let totalFeeDemand = 0;
    let totalFeeCollectedFromFees = 0;
    let overdueFees = 0;
    let totalPendingStudents = 0;

    for (const sf of filteredFees) {
      const netPayable = Number(sf.netPayable || 0);
      const paidAmount = Number(sf.paidAmount || 0);
      const pending = Math.max(0, Number(sf.pendingBalance ?? netPayable - paidAmount));
      totalFeeDemand += netPayable;
      totalFeeCollectedFromFees += paidAmount;
      if (pending > 0) totalPendingStudents++;
      if (sf.status === 'OVERDUE') overdueFees += pending;
    }

    const totalPendingFees = Math.max(0, totalFeeDemand - totalFeeCollectedFromFees);
    const totalPaymentVolume = filteredPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const effectiveCollected = fromDate || toDate || paymentMethod ? totalPaymentVolume : totalFeeCollectedFromFees;

    const todayCollection = filteredPayments
      .filter((p) => p.paymentDate === today)
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const monthlyCollection = filteredPayments
      .filter((p) => p.paymentDate >= monthStart && p.paymentDate <= monthEnd)
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const fyCollection = filteredPayments
      .filter((p) => p.paymentDate >= fyStart && p.paymentDate <= fyEnd)
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const totalExpenses = activeExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const monthlyExpenses = activeExpenses
      .filter((e) => e.expenseDate >= monthStart && e.expenseDate <= monthEnd)
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

    const includeSalaryTotals = req.user.role !== 'accounts_staff';
    const totalSalariesPaid = includeSalaryTotals
      ? salaries.reduce((sum, s) => sum + Number(s.netSalary || 0), 0)
      : null;
    const monthlySalariesPaid = includeSalaryTotals
      ? salaries
          .filter((s) => s.paymentDate >= monthStart && s.paymentDate <= monthEnd)
          .reduce((sum, s) => sum + Number(s.netSalary || 0), 0)
      : null;

    const netFinancialPosition = effectiveCollected - totalExpenses - (totalSalariesPaid || 0);

    // 6-month chart
    const monthlyChart = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(currentYear, currentMonth - i, 1);
      const mStart = new Date(d.getFullYear(), d.getMonth(), 1).toISOString().split('T')[0];
      const mEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().split('T')[0];
      const label = d.toLocaleString('default', { month: 'short', year: '2-digit' });

      const mIncome = filteredPayments
        .filter((p) => p.paymentDate >= mStart && p.paymentDate <= mEnd)
        .reduce((sum, p) => sum + Number(p.amount || 0), 0);

      const mExpense = activeExpenses
        .filter((e) => e.expenseDate >= mStart && e.expenseDate <= mEnd)
        .reduce((sum, e) => sum + Number(e.amount || 0), 0);

      monthlyChart.push({ month: label, income: mIncome, expense: mExpense });
    }

    // Collection vs Outstanding chart data
    const collectionVsOutstanding = [
      { name: 'Collected', amount: effectiveCollected },
      { name: 'Pending', amount: Math.max(0, totalPendingFees - overdueFees) },
      { name: 'Overdue', amount: overdueFees },
    ];

    // Class-wise collection breakdown
    const classMap = new Map();
    for (const sf of filteredFees) {
      const cid = String(sf.classId || sf.legacyClassId || 'unassigned');
      if (!classMap.has(cid)) {
        classMap.set(cid, {
          classId: cid,
          className: classNameMap.get(cid) || cid,
          students: 0,
          demand: 0,
          collected: 0,
          pending: 0,
        });
      }
      const row = classMap.get(cid);
      row.students += 1;
      row.demand += Number(sf.netPayable || 0);
      row.collected += Number(sf.paidAmount || 0);
      row.pending += Number(sf.pendingBalance || 0);
    }
    const classWiseCollection = Array.from(classMap.values());

    // Payment method breakdown
    const methodMap = new Map();
    for (const p of filteredPayments) {
      const m = p.paymentMethod || 'other';
      if (!methodMap.has(m)) methodMap.set(m, { method: m, count: 0, amount: 0 });
      const row = methodMap.get(m);
      row.count += 1;
      row.amount += Number(p.amount || 0);
    }
    const paymentMethodBreakdown = Array.from(methodMap.values());

    // Expense category breakdown
    const catMap = new Map();
    for (const e of activeExpenses) {
      const cat = e.category || 'Other';
      if (!catMap.has(cat)) catMap.set(cat, { category: cat, count: 0, amount: 0 });
      const row = catMap.get(cat);
      row.count += 1;
      row.amount += Number(e.amount || 0);
    }
    const expenseCategoryBreakdown = Array.from(catMap.values());

    const recentPayments = [...filteredPayments]
      .sort((a, b) => new Date(b.createdAt || b.paymentDate || 0) - new Date(a.createdAt || a.paymentDate || 0))
      .slice(0, 8);

    const pendingDues = filteredFees
      .filter((f) => Number(f.pendingBalance || 0) > 0)
      .sort((a, b) => Number(b.pendingBalance || 0) - Number(a.pendingBalance || 0))
      .slice(0, 8);

    const recentExpenses = [...activeExpenses]
      .sort((a, b) => new Date(b.createdAt || b.expenseDate || 0) - new Date(a.createdAt || a.expenseDate || 0))
      .slice(0, 8);

    const recentTransactions = [...transactions]
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(0, 10);

    return res.json({
      success: true,
      data: {
        totalFeeDemand,
        totalFeeCollection: effectiveCollected,
        totalPendingFees,
        overdueFees,
        totalOutstanding: totalFeeDemand,
        totalExpenses,
        totalSalariesPaid,
        monthlySalariesPaid,
        todayCollection,
        monthlyCollection,
        monthlyExpenses,
        financialYearCollection: fyCollection,
        netBalance: fyCollection - totalExpenses - (totalSalariesPaid || 0),
        netFinancialPosition,
        totalStudentsWithPendingFees: totalPendingStudents,
        monthlyChart,
        collectionVsOutstanding,
        classWiseCollection,
        paymentMethodBreakdown,
        expenseCategoryBreakdown,
        recentPayments,
        pendingDues,
        recentExpenses,
        recentTransactions,
        filterOptions: {
          sessions: sessions.map((s) => ({ id: s.id, name: s.name, isActive: s.isActive })),
          classes: classes.map((c) => ({ id: c.id, name: c.name })),
          sections: sections.map((s) => ({ id: s.id, name: s.name, classId: s.classId })),
        },
        financialYear: `${fyStart.slice(0, 4)}-${fyEnd.slice(0, 4)}`,
      },
    });
  } catch (error) {
    console.error('[AccountsDashboard] Error:', error);
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = { getAccountsDashboardStats };
