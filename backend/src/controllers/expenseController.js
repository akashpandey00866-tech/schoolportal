const { db, COLLECTIONS } = require('../config/firebase');
const { generateExpenseNumber } = require('../services/accountsCalculationService');
const { auditLog } = require('../services/auditService');

const EXPENSE_CATEGORIES = [
  'staff_salary', 'electricity_bill', 'water_bill', 'maintenance',
  'stationery', 'transportation', 'internet', 'examination_expenses',
  'events_and_functions', 'infrastructure', 'miscellaneous'
];

const VALID_PAYMENT_METHODS = ['cash', 'upi', 'bank_transfer', 'cheque', 'other'];

async function createExpense(req, res) {
  try {
    const user = req.user;
    const {
      category, amount, expenseDate, paymentMethod,
      paidTo, invoiceNumber = '', description = '',
      financialYear, sessionId = ''
    } = req.body;

    if (!category || !amount || !expenseDate || !paymentMethod || !paidTo || !financialYear) {
      return res.status(400).json({
        success: false,
        message: 'category, amount, expenseDate, paymentMethod, paidTo, and financialYear are required.'
      });
    }
    if (!EXPENSE_CATEGORIES.includes(category)) {
      return res.status(400).json({ success: false, message: `Invalid category. Valid: ${EXPENSE_CATEGORIES.join(', ')}` });
    }
    if (!VALID_PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({ success: false, message: `Invalid paymentMethod.` });
    }
    const expAmount = Number(amount);
    if (isNaN(expAmount) || expAmount <= 0) {
      return res.status(400).json({ success: false, message: 'amount must be a positive number.' });
    }

    const expenseNumber = generateExpenseNumber();
    const data = {
      expenseNumber,
      category,
      amount: expAmount,
      expenseDate,
      paymentMethod,
      paidTo,
      invoiceNumber,
      description,
      financialYear,
      sessionId,
      status: 'ACTIVE',
      isDeleted: false,
      createdBy: user.uid,
      createdByName: user.name || user.email,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const docRef = await db.collection(COLLECTIONS.EXPENSES).add(data);
    await auditLog({ action: 'EXPENSE_CREATED', userId: user.uid, details: { expenseNumber, category, amount: expAmount } });

    return res.status(201).json({ success: true, message: 'Expense recorded.', data: { id: docRef.id, ...data } });
  } catch (error) {
    console.error('[Expense] Create error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getAllExpenses(req, res) {
  try {
    const { category, financialYear, fromDate, toDate, paymentMethod, search } = req.query;
    let q = db.collection(COLLECTIONS.EXPENSES).where('isDeleted', '==', false);
    if (category) q = q.where('category', '==', category);
    if (financialYear) q = q.where('financialYear', '==', financialYear);
    if (paymentMethod) q = q.where('paymentMethod', '==', paymentMethod);

    const snap = await q.get();
    let records = snap.docs.map(d => ({ id: d.id, ...d.data() }));

    if (fromDate) records = records.filter(r => r.expenseDate >= fromDate);
    if (toDate) records = records.filter(r => r.expenseDate <= toDate);
    if (search) {
      const s = search.toLowerCase();
      records = records.filter(r =>
        (r.expenseNumber && r.expenseNumber.toLowerCase().includes(s)) ||
        (r.paidTo && r.paidTo.toLowerCase().includes(s)) ||
        (r.description && r.description.toLowerCase().includes(s)) ||
        (r.invoiceNumber && r.invoiceNumber.toLowerCase().includes(s))
      );
    }

    records.sort((a, b) => new Date(b.expenseDate || 0) - new Date(a.expenseDate || 0));
    return res.json({ success: true, data: records });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getExpenseById(req, res) {
  try {
    const snap = await db.collection(COLLECTIONS.EXPENSES).doc(req.params.id).get();
    if (!snap.exists || snap.data().isDeleted) {
      return res.status(404).json({ success: false, message: 'Expense record not found.' });
    }
    return res.json({ success: true, data: { id: snap.id, ...snap.data() } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function updateExpense(req, res) {
  try {
    const user = req.user;
    const snap = await db.collection(COLLECTIONS.EXPENSES).doc(req.params.id).get();
    if (!snap.exists || snap.data().isDeleted) {
      return res.status(404).json({ success: false, message: 'Expense not found.' });
    }

    const existing = snap.data();
    const {
      category, amount, expenseDate, paymentMethod,
      paidTo, invoiceNumber, description, financialYear
    } = req.body;

    const updAmount = amount !== undefined ? Number(amount) : existing.amount;
    if (amount !== undefined && (isNaN(updAmount) || updAmount <= 0)) {
      return res.status(400).json({ success: false, message: 'amount must be a positive number.' });
    }

    const updated = {
      ...existing,
      category: category ?? existing.category,
      amount: updAmount,
      expenseDate: expenseDate ?? existing.expenseDate,
      paymentMethod: paymentMethod ?? existing.paymentMethod,
      paidTo: paidTo ?? existing.paidTo,
      invoiceNumber: invoiceNumber ?? existing.invoiceNumber,
      description: description ?? existing.description,
      financialYear: financialYear ?? existing.financialYear,
      updatedAt: new Date().toISOString(),
      updatedBy: user.uid
    };

    await db.collection(COLLECTIONS.EXPENSES).doc(req.params.id).set(updated);
    await auditLog({ action: 'EXPENSE_UPDATED', userId: user.uid, details: { id: req.params.id } });

    return res.json({ success: true, message: 'Expense updated.', data: { id: req.params.id, ...updated } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function deleteExpense(req, res) {
  try {
    const user = req.user;
    const snap = await db.collection(COLLECTIONS.EXPENSES).doc(req.params.id).get();
    if (!snap.exists || snap.data().isDeleted) {
      return res.status(404).json({ success: false, message: 'Expense not found.' });
    }

    const { reason = '' } = req.body;
    if (!reason) return res.status(400).json({ success: false, message: 'Deletion reason is required.' });

    await db.collection(COLLECTIONS.EXPENSES).doc(req.params.id).set({
      ...snap.data(),
      isDeleted: true,
      status: 'DELETED',
      deletionReason: reason,
      deletedBy: user.uid,
      deletedAt: new Date().toISOString()
    });

    await auditLog({
      action: 'EXPENSE_DELETED',
      userId: user.uid,
      details: { id: req.params.id, reason }
    });

    return res.json({ success: true, message: 'Expense deleted.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  createExpense,
  getAllExpenses,
  getExpenseById,
  updateExpense,
  deleteExpense,
  EXPENSE_CATEGORIES
};
