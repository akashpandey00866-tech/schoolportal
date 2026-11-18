const { db, COLLECTIONS } = require('../config/firebase');

async function generateReport(req, res) {
  try {
    const { type, fromDate, toDate, sessionId, classId, financialYear, category } = req.query;

    if (!type) {
      return res.status(400).json({ success: false, message: 'Report type is required.' });
    }

    let reportData = {};

    switch (type) {
      case 'fee_collection_summary': {
        let q = db.collection(COLLECTIONS.FEE_PAYMENTS).where('status', '==', 'COMPLETED');
        const snap = await q.get();
        let payments = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        if (fromDate) payments = payments.filter(p => p.paymentDate >= fromDate);
        if (toDate) payments = payments.filter(p => p.paymentDate <= toDate);
        if (sessionId) payments = payments.filter(p => p.sessionId === sessionId);

        const totalAmount = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
        const byMethod = {};
        for (const p of payments) {
          byMethod[p.paymentMethod] = (byMethod[p.paymentMethod] || 0) + Number(p.amount || 0);
        }
        reportData = { title: 'Fee Collection Summary', payments, totalAmount, byMethod, count: payments.length };
        break;
      }

      case 'outstanding_fees': {
        let q = db.collection(COLLECTIONS.STUDENT_FEES);
        if (sessionId) q = q.where('sessionId', '==', sessionId);
        if (classId) q = q.where('classId', '==', classId);
        const snap = await q.get();
        const fees = snap.docs
          .map(d => ({ id: d.id, ...d.data() }))
          .filter(f => f.status !== 'PAID');
        const totalOutstanding = fees.reduce((s, f) => s + Number(f.pendingBalance || 0), 0);
        reportData = { title: 'Outstanding Fee Report', fees, totalOutstanding, count: fees.length };
        break;
      }

      case 'expense_summary': {
        let q = db.collection(COLLECTIONS.EXPENSES).where('isDeleted', '==', false);
        if (category) q = q.where('category', '==', category);
        if (financialYear) q = q.where('financialYear', '==', financialYear);
        const snap = await q.get();
        let expenses = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        if (fromDate) expenses = expenses.filter(e => e.expenseDate >= fromDate);
        if (toDate) expenses = expenses.filter(e => e.expenseDate <= toDate);

        const totalAmount = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
        const byCategory = {};
        for (const e of expenses) {
          byCategory[e.category] = (byCategory[e.category] || 0) + Number(e.amount || 0);
        }
        reportData = { title: 'Expense Summary Report', expenses, totalAmount, byCategory, count: expenses.length };
        break;
      }

      case 'salary_summary': {
        let q = db.collection(COLLECTIONS.STAFF_SALARIES);
        if (financialYear) q = q.where('financialYear', '==', financialYear);
        const snap = await q.get();
        let salaries = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        if (fromDate) salaries = salaries.filter(s => s.paymentDate >= fromDate);
        if (toDate) salaries = salaries.filter(s => s.paymentDate <= toDate);

        const totalBasic = salaries.reduce((s, r) => s + Number(r.basicSalary || 0), 0);
        const totalAllowances = salaries.reduce((s, r) => s + Number(r.allowances || 0), 0);
        const totalDeductions = salaries.reduce((s, r) => s + Number(r.deductions || 0), 0);
        const totalNet = salaries.reduce((s, r) => s + Number(r.netSalary || 0), 0);
        reportData = { title: 'Salary Summary Report', salaries, totalBasic, totalAllowances, totalDeductions, totalNet, count: salaries.length };
        break;
      }

      case 'income_vs_expense': {
        const [feeSnap, expSnap] = await Promise.all([
          db.collection(COLLECTIONS.FEE_PAYMENTS).get(),
          db.collection(COLLECTIONS.EXPENSES).where('isDeleted', '==', false).get()
        ]);

        let fees = feeSnap.docs.map(d => d.data()).filter(p => p.status !== 'CANCELLED');
        let expenses = expSnap.docs.map(d => d.data());

        if (fromDate) { fees = fees.filter(p => p.paymentDate >= fromDate); expenses = expenses.filter(e => e.expenseDate >= fromDate); }
        if (toDate) { fees = fees.filter(p => p.paymentDate <= toDate); expenses = expenses.filter(e => e.expenseDate <= toDate); }

        const totalIncome = fees.reduce((s, p) => s + Number(p.amount || 0), 0);
        const totalExpense = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
        reportData = { title: 'Income vs Expense Report', totalIncome, totalExpense, netBalance: totalIncome - totalExpense };
        break;
      }

      case 'student_fee_status': {
        let q = db.collection(COLLECTIONS.STUDENT_FEES);
        if (sessionId) q = q.where('sessionId', '==', sessionId);
        if (classId) q = q.where('classId', '==', classId);
        const snap = await q.get();
        const all = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        const paid = all.filter(f => f.status === 'PAID');
        const partial = all.filter(f => f.status === 'PARTIAL');
        const pending = all.filter(f => f.status === 'PENDING');
        const overdue = all.filter(f => f.status === 'OVERDUE');
        reportData = { title: 'Student Fee Status Report', all, paid, partial, pending, overdue, total: all.length };
        break;
      }

      case 'daily_collection': {
        if (!fromDate) return res.status(400).json({ success: false, message: 'fromDate is required for daily_collection report.' });
        const date = toDate || fromDate;
        const snap = await db.collection(COLLECTIONS.FEE_PAYMENTS).get();
        const payments = snap.docs
          .map(d => ({ id: d.id, ...d.data() }))
          .filter(p => p.paymentDate >= fromDate && p.paymentDate <= date && p.status !== 'CANCELLED');
        const total = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
        reportData = { title: 'Daily Collection Report', payments, total, count: payments.length, fromDate, toDate: date };
        break;
      }

      case 'discount_scholarship': {
        const snap = await db.collection(COLLECTIONS.STUDENT_FEES).get();
        let fees = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        if (sessionId) fees = fees.filter(f => f.sessionId === sessionId);
        const withDiscount = fees.filter(f => f.discountAmount > 0 || f.scholarshipAmount > 0);
        const totalDiscount = withDiscount.reduce((s, f) => s + Number(f.discountAmount || 0) + Number(f.scholarshipAmount || 0), 0);
        reportData = { title: 'Discount & Scholarship Report', records: withDiscount, totalDiscount, count: withDiscount.length };
        break;
      }

      default:
        return res.status(400).json({ success: false, message: `Unknown report type: ${type}` });
    }

    return res.json({ success: true, reportType: type, generatedAt: new Date().toISOString(), data: reportData });
  } catch (error) {
    console.error('[AccountsReport] Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = { generateReport };
