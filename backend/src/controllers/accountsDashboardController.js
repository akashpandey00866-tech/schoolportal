const { db, COLLECTIONS } = require('../config/firebase');

async function getAccountsDashboardStats(req, res) {
  try {
    const today = new Date().toISOString().split('T')[0];
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth(); // 0-indexed

    // Financial year: April to March
    const fyStart = currentMonth >= 3
      ? `${currentYear}-04-01`
      : `${currentYear - 1}-04-01`;
    const fyEnd = currentMonth >= 3
      ? `${currentYear + 1}-03-31`
      : `${currentYear}-03-31`;

    // Monthly boundaries
    const monthStart = new Date(currentYear, currentMonth, 1).toISOString().split('T')[0];
    const monthEnd = new Date(currentYear, currentMonth + 1, 0).toISOString().split('T')[0];

    const [
      studentFeesSnap,
      feePaymentsSnap,
      expensesSnap,
      transactionsSnap
    ] = await Promise.all([
      db.collection(COLLECTIONS.STUDENT_FEES).get(),
      db.collection(COLLECTIONS.FEE_PAYMENTS).get(),
      db.collection(COLLECTIONS.EXPENSES).get(),
      db.collection(COLLECTIONS.TRANSACTIONS).get()
    ]);

    const studentFees = studentFeesSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const feePayments = feePaymentsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const expenses = expensesSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(e => !e.isDeleted);
    const transactions = transactionsSnap.docs.map(d => ({ id: d.id, ...d.data() }));

    // Fee totals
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

    // Today's collection
    const todayPayments = feePayments.filter(p => p.paymentDate === today && p.status !== 'CANCELLED');
    const todayCollection = todayPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

    // Monthly collection
    const monthlyPayments = feePayments.filter(p =>
      p.paymentDate >= monthStart && p.paymentDate <= monthEnd && p.status !== 'CANCELLED'
    );
    const monthlyCollection = monthlyPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

    // Financial Year collection
    const fyPayments = feePayments.filter(p =>
      p.paymentDate >= fyStart && p.paymentDate <= fyEnd && p.status !== 'CANCELLED'
    );
    const fyCollection = fyPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

    // Total expenses
    const activeExpenses = expenses.filter(e => e.status !== 'CANCELLED');
    const totalExpenses = activeExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);

    // Monthly expenses
    const monthlyExpenses = activeExpenses
      .filter(e => e.expenseDate >= monthStart && e.expenseDate <= monthEnd)
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

    // Monthly income vs expense chart data (last 6 months)
    const monthlyChart = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(currentYear, currentMonth - i, 1);
      const mStart = new Date(d.getFullYear(), d.getMonth(), 1).toISOString().split('T')[0];
      const mEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().split('T')[0];
      const label = d.toLocaleString('default', { month: 'short', year: '2-digit' });

      const mIncome = feePayments
        .filter(p => p.paymentDate >= mStart && p.paymentDate <= mEnd && p.status !== 'CANCELLED')
        .reduce((sum, p) => sum + Number(p.amount || 0), 0);

      const mExpense = activeExpenses
        .filter(e => e.expenseDate >= mStart && e.expenseDate <= mEnd)
        .reduce((sum, e) => sum + Number(e.amount || 0), 0);

      monthlyChart.push({ month: label, income: mIncome, expense: mExpense });
    }

    // Recent payments (last 10)
    const recentPayments = [...feePayments]
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(0, 10);

    // Recent transactions (last 10)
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
        todayCollection,
        monthlyCollection,
        monthlyExpenses,
        financialYearCollection: fyCollection,
        totalStudentsWithPendingFees: totalPendingStudents,
        recentPayments,
        recentTransactions,
        monthlyChart,
        financialYear: `${fyStart.slice(0, 4)}-${fyEnd.slice(0, 4)}`
      }
    });
  } catch (error) {
    console.error('[AccountsDashboard] Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = { getAccountsDashboardStats };
