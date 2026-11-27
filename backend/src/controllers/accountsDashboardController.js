const { db, COLLECTIONS } = require('../config/firebase');
const { isMongoConnected } = require('../config/database');
const StudentFee = require('../models/StudentFee');
const FeePayment = require('../models/FeePayment');
const Expense = require('../models/Expense');
const StaffSalary = require('../models/StaffSalary');
const FinancialTransaction = require('../models/FinancialTransaction');

async function getAccountsDashboardStats(req, res) {
  try {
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

    if (isMongoConnected()) {
      const [sfDocs, fpDocs, expDocs, salDocs, txnDocs] = await Promise.all([
        StudentFee.find({}),
        FeePayment.find({}),
        Expense.find({ isDeleted: false }),
        StaffSalary.find({ status: { $ne: 'CANCELLED' } }),
        FinancialTransaction.find({}).sort({ createdAt: -1 }).limit(20),
      ]);
      studentFees = sfDocs.map((d) => d.toJSON());
      feePayments = fpDocs.map((d) => d.toJSON());
      expenses = expDocs.map((d) => d.toJSON());
      salaries = salDocs.map((d) => d.toJSON());
      transactions = txnDocs.map((d) => d.toJSON());
    } else {
      const [sfSnap, fpSnap, expSnap, salSnap, txnSnap] = await Promise.all([
        db.collection(COLLECTIONS.STUDENT_FEES).get(),
        db.collection(COLLECTIONS.FEE_PAYMENTS).get(),
        db.collection(COLLECTIONS.EXPENSES).get(),
        db.collection(COLLECTIONS.STAFF_SALARIES).get(),
        db.collection(COLLECTIONS.TRANSACTIONS).get(),
      ]);
      studentFees = sfSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      feePayments = fpSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      expenses = expSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((e) => !e.isDeleted);
      salaries = salSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((s) => s.status !== 'CANCELLED');
      transactions = txnSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    }

    let totalNetPayable = 0;
    let totalPaidAmount = 0;
    let totalPendingStudents = 0;

    for (const sf of studentFees) {
      const netPayable = Number(sf.netPayable || 0);
      const paidAmount = Number(sf.paidAmount || 0);
      totalNetPayable += netPayable;
      totalPaidAmount += paidAmount;
      if (paidAmount < netPayable) totalPendingStudents++;
    }

    const totalPendingFees = Math.max(0, totalNetPayable - totalPaidAmount);
    const activePayments = feePayments.filter((p) => p.status === 'COMPLETED');

    const todayCollection = activePayments
      .filter((p) => p.paymentDate === today)
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const monthlyCollection = activePayments
      .filter((p) => p.paymentDate >= monthStart && p.paymentDate <= monthEnd)
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const fyCollection = activePayments
      .filter((p) => p.paymentDate >= fyStart && p.paymentDate <= fyEnd)
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const activeExpenses = expenses.filter((e) => e.status !== 'CANCELLED');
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

    const monthlyChart = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(currentYear, currentMonth - i, 1);
      const mStart = new Date(d.getFullYear(), d.getMonth(), 1).toISOString().split('T')[0];
      const mEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().split('T')[0];
      const label = d.toLocaleString('default', { month: 'short', year: '2-digit' });

      const mIncome = activePayments
        .filter((p) => p.paymentDate >= mStart && p.paymentDate <= mEnd)
        .reduce((sum, p) => sum + Number(p.amount || 0), 0);

      const mExpense = activeExpenses
        .filter((e) => e.expenseDate >= mStart && e.expenseDate <= mEnd)
        .reduce((sum, e) => sum + Number(e.amount || 0), 0);

      monthlyChart.push({ month: label, income: mIncome, expense: mExpense });
    }

    const recentPayments = [...feePayments]
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(0, 10);

    const recentTransactions = [...transactions]
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(0, 10);

    return res.json({
      success: true,
      data: {
        totalFeeCollection: totalPaidAmount,
        totalPendingFees,
        totalOutstanding: totalNetPayable,
        totalExpenses,
        totalSalariesPaid,
        monthlySalariesPaid,
        todayCollection,
        monthlyCollection,
        monthlyExpenses,
        financialYearCollection: fyCollection,
        netBalance: fyCollection - totalExpenses - (totalSalariesPaid || 0),
        totalStudentsWithPendingFees: totalPendingStudents,
        recentPayments,
        recentTransactions,
        monthlyChart,
        financialYear: `${fyStart.slice(0, 4)}-${fyEnd.slice(0, 4)}`,
      },
    });
  } catch (error) {
    console.error('[AccountsDashboard] Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = { getAccountsDashboardStats };
