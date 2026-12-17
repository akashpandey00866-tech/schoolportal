const { db, COLLECTIONS } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected, withMongoTransaction } = require('../config/database');
const Expense = require('../models/Expense');
const FinancialTransaction = require('../models/FinancialTransaction');
const { generateExpenseNumberAsync, generateTransactionIdAsync } = require('../services/accountsCalculationService');
const { recordAudit } = require('../services/auditService');
const { rupeesToPaise, paiseToRupees, nonNegativeNumber } = require('../services/moneyService');

const EXPENSE_CATEGORIES = [
  'staff_salary',
  'electricity_bill',
  'water_bill',
  'maintenance',
  'stationery',
  'transportation',
  'internet',
  'examination_expenses',
  'events_and_functions',
  'infrastructure',
  'miscellaneous',
];

const VALID_PAYMENT_METHODS = ['cash', 'upi', 'bank_transfer', 'cheque', 'other'];

async function createExpense(req, res) {
  try {
    const user = req.user;
    const {
      category,
      amount,
      expenseDate,
      paymentMethod,
      paidTo,
      invoiceNumber = '',
      attachmentUrl = '',
      description = '',
      financialYear,
      sessionId = null,
    } = req.body;

    if (!category || amount === undefined || amount === null || amount === '' || !expenseDate || !paymentMethod || !paidTo || !financialYear) {
      return res.status(400).json({
        success: false,
        message: 'category, amount, expenseDate, paymentMethod, paidTo, and financialYear are required.',
      });
    }
    if (!EXPENSE_CATEGORIES.includes(category)) {
      return res.status(400).json({ success: false, message: `Invalid category. Valid: ${EXPENSE_CATEGORIES.join(', ')}` });
    }
    if (!VALID_PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({ success: false, message: 'Invalid paymentMethod.' });
    }
    const amountPaise = rupeesToPaise(amount, 'amount', { allowZero: false });
    const expAmount = paiseToRupees(amountPaise, 'amount');

    const expenseNumber = await generateExpenseNumberAsync();
    const transactionId = await generateTransactionIdAsync();

    if (isMongoConnected()) {
      const created = await withMongoTransaction(async (session) => {
        const opts = session ? { session } : {};
        const [expDoc] = await Expense.create(
          [
            {
              expenseNumber,
              category,
              amount: expAmount,
              expenseDate,
              paymentMethod,
              paidTo,
              invoiceNumber,
              attachmentUrl,
              description,
              financialYear,
              sessionId: sessionId || null,
              transactionId,
              status: 'ACTIVE',
              isDeleted: false,
              createdBy: user._id || null,
              createdByName: user.name || user.email,
            },
          ],
          opts
        );

        await FinancialTransaction.create(
          [
            {
              transactionId,
              type: 'EXPENSE',
              direction: 'DEBIT',
              referenceModel: 'Expense',
              referenceId: expDoc._id,
              receiptNumber: expenseNumber,
              amount: expAmount,
              paymentMethod,
              paymentDate: expenseDate,
              financialYear,
              remarks: description || paidTo,
              status: 'COMPLETED',
              processedBy: user._id || null,
            },
          ],
          opts
        );

        await recordAudit(
          req,
          {
            action: 'EXPENSE_CREATED',
            module: 'expenses',
            entityType: 'expense',
            entityId: expDoc._id.toString(),
            recordReference: expenseNumber,
            newValues: expDoc.toJSON(),
          },
          { session, strict: true }
        );

        return expDoc.toJSON();
      });

      return res.status(201).json({ success: true, message: 'Expense recorded.', data: created });
    }

    const created = await db.runTransaction(async (tx) => {
      const expRef = db.collection(COLLECTIONS.EXPENSES).doc();
      const data = {
        expenseNumber,
        category,
        amount: expAmount,
        expenseDate,
        paymentMethod,
        paidTo,
        invoiceNumber,
        attachmentUrl,
        description,
        financialYear,
        sessionId: sessionId || '',
        transactionId,
        status: 'ACTIVE',
        isDeleted: false,
        createdBy: user.uid,
        createdByName: user.name || user.email,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await tx.set(expRef, data);
      await tx.set(db.collection(COLLECTIONS.TRANSACTIONS).doc(), {
        transactionId,
        receiptNumber: expenseNumber,
        type: 'EXPENSE',
        direction: 'DEBIT',
        amount: expAmount,
        paymentMethod,
        paymentDate: expenseDate,
        financialYear,
        remarks: description || paidTo,
        status: 'COMPLETED',
        processedBy: user.uid,
        createdAt: new Date().toISOString(),
      });
      await recordAudit(req, {
        action: 'EXPENSE_CREATED',
        module: 'expenses',
        entityType: 'expense',
        entityId: expRef.id,
        recordReference: expenseNumber,
        newValues: data,
      });
      return { id: expRef.id, ...data };
    });

    return res.status(201).json({ success: true, message: 'Expense recorded.', data: created });
  } catch (error) {
    if (error.errorCode) console.error('[Expense] Create rejected:', error.errorCode, error.message);
    else console.error('[Expense] Create error:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: publicErrorMessage(error),
      ...(error.errorCode ? { errorCode: error.errorCode } : {}),
    });
  }
}

async function getAllExpenses(req, res) {
  try {
    const { category, financialYear, fromDate, toDate, paymentMethod, search } = req.query;
    if (isMongoConnected()) {
      const filter = { isDeleted: false };
      if (category) filter.category = category;
      if (financialYear) filter.financialYear = financialYear;
      if (paymentMethod) filter.paymentMethod = paymentMethod;
      if (fromDate || toDate) {
        filter.expenseDate = {};
        if (fromDate) filter.expenseDate.$gte = fromDate;
        if (toDate) filter.expenseDate.$lte = toDate;
      }
      const docs = await Expense.find(filter).sort({ expenseDate: -1 });
      let records = docs.map((d) => d.toJSON());
      if (search) {
        const s = search.toLowerCase();
        records = records.filter(
          (r) =>
            (r.expenseNumber && r.expenseNumber.toLowerCase().includes(s)) ||
            (r.paidTo && r.paidTo.toLowerCase().includes(s)) ||
            (r.description && r.description.toLowerCase().includes(s)) ||
            (r.invoiceNumber && r.invoiceNumber.toLowerCase().includes(s))
        );
      }
      return res.json({ success: true, data: records });
    }

    let q = db.collection(COLLECTIONS.EXPENSES).where('isDeleted', '==', false);
    if (category) q = q.where('category', '==', category);
    if (financialYear) q = q.where('financialYear', '==', financialYear);
    if (paymentMethod) q = q.where('paymentMethod', '==', paymentMethod);

    const snap = await q.get();
    let records = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

    if (fromDate) records = records.filter((r) => r.expenseDate >= fromDate);
    if (toDate) records = records.filter((r) => r.expenseDate <= toDate);
    if (search) {
      const s = search.toLowerCase();
      records = records.filter(
        (r) =>
          (r.expenseNumber && r.expenseNumber.toLowerCase().includes(s)) ||
          (r.paidTo && r.paidTo.toLowerCase().includes(s)) ||
          (r.description && r.description.toLowerCase().includes(s)) ||
          (r.invoiceNumber && r.invoiceNumber.toLowerCase().includes(s))
      );
    }

    records.sort((a, b) => new Date(b.expenseDate || 0) - new Date(a.expenseDate || 0));
    return res.json({ success: true, data: records });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getExpenseById(req, res) {
  try {
    if (isMongoConnected()) {
      const doc = await Expense.findById(req.params.id);
      if (!doc || doc.isDeleted) return res.status(404).json({ success: false, message: 'Expense record not found.' });
      return res.json({ success: true, data: doc.toJSON() });
    }
    const snap = await db.collection(COLLECTIONS.EXPENSES).doc(req.params.id).get();
    if (!snap.exists || snap.data().isDeleted) {
      return res.status(404).json({ success: false, message: 'Expense record not found.' });
    }
    return res.json({ success: true, data: { id: snap.id, ...snap.data() } });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function updateExpense(req, res) {
  try {
    const user = req.user;
    const { category, amount, expenseDate, paymentMethod, paidTo, invoiceNumber, description, financialYear } = req.body;
    if (category !== undefined && !EXPENSE_CATEGORIES.includes(category)) {
      return res.status(400).json({ success: false, message: `Invalid category. Valid: ${EXPENSE_CATEGORIES.join(', ')}` });
    }
    if (paymentMethod !== undefined && !VALID_PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({ success: false, message: 'Invalid paymentMethod.' });
    }
    let normalizedAmount;
    if (amount !== undefined) {
      const amountPaise = rupeesToPaise(amount, 'amount', { allowZero: false });
      normalizedAmount = paiseToRupees(amountPaise, 'amount');
    }

    if (isMongoConnected()) {
      const doc = await Expense.findById(req.params.id);
      if (!doc || doc.isDeleted) return res.status(404).json({ success: false, message: 'Expense not found.' });
      const prev = doc.toJSON();

      if (category !== undefined) doc.category = category;
      if (normalizedAmount !== undefined) doc.amount = normalizedAmount;
      if (expenseDate !== undefined) doc.expenseDate = expenseDate;
      if (paymentMethod !== undefined) doc.paymentMethod = paymentMethod;
      if (paidTo !== undefined) doc.paidTo = paidTo;
      if (invoiceNumber !== undefined) doc.invoiceNumber = invoiceNumber;
      if (description !== undefined) doc.description = description;
      if (financialYear !== undefined) doc.financialYear = financialYear;
      doc.updatedBy = user._id || null;
      await doc.save();

      await recordAudit(req, {
        action: 'EXPENSE_UPDATED',
        module: 'expenses',
        entityType: 'expense',
        entityId: doc._id.toString(),
        recordReference: doc.expenseNumber,
        previousValues: prev,
        newValues: doc.toJSON(),
      });

      return res.json({ success: true, message: 'Expense updated.', data: doc.toJSON() });
    }

    const snap = await db.collection(COLLECTIONS.EXPENSES).doc(req.params.id).get();
    if (!snap.exists || snap.data().isDeleted) {
      return res.status(404).json({ success: false, message: 'Expense not found.' });
    }

    const existing = snap.data();
    const updated = {
      ...existing,
      category: category ?? existing.category,
      amount: normalizedAmount ?? nonNegativeNumber(existing.amount, 'amount'),
      expenseDate: expenseDate ?? existing.expenseDate,
      paymentMethod: paymentMethod ?? existing.paymentMethod,
      paidTo: paidTo ?? existing.paidTo,
      invoiceNumber: invoiceNumber ?? existing.invoiceNumber,
      description: description ?? existing.description,
      financialYear: financialYear ?? existing.financialYear,
      updatedAt: new Date().toISOString(),
      updatedBy: user.uid,
    };

    await db.collection(COLLECTIONS.EXPENSES).doc(req.params.id).set(updated);
    await recordAudit(req, {
      action: 'EXPENSE_UPDATED',
      module: 'expenses',
      entityType: 'expense',
      entityId: req.params.id,
      recordReference: existing.expenseNumber,
      previousValues: existing,
      newValues: updated,
    });

    return res.json({ success: true, message: 'Expense updated.', data: { id: req.params.id, ...updated } });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: publicErrorMessage(error),
      ...(error.errorCode ? { errorCode: error.errorCode } : {}),
    });
  }
}

async function deleteExpense(req, res) {
  try {
    const user = req.user;
    const { reason = '' } = req.body;
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ success: false, message: 'Deletion reason is required.' });
    }

    if (isMongoConnected()) {
      await withMongoTransaction(async (session) => {
        const opts = session ? { session } : {};
        const doc = await Expense.findById(req.params.id, null, opts);
        if (!doc || doc.isDeleted) {
          const err = new Error('Expense not found.');
          err.statusCode = 404;
          throw err;
        }
        const prev = doc.toJSON();
        doc.isDeleted = true;
        doc.status = 'DELETED';
        doc.deletionReason = reason;
        doc.deletedBy = user._id || null;
        doc.deletedAt = new Date().toISOString();
        await doc.save(opts);

        await FinancialTransaction.create(
          [
            {
              transactionId: await generateTransactionIdAsync(),
              type: 'EXPENSE_REVERSAL',
              direction: 'CREDIT',
              referenceModel: 'Expense',
              referenceId: doc._id,
              receiptNumber: doc.expenseNumber,
              amount: doc.amount,
              paymentMethod: doc.paymentMethod,
              paymentDate: new Date().toISOString().split('T')[0],
              financialYear: doc.financialYear,
              remarks: reason,
              status: 'REVERSED',
              processedBy: user._id || null,
            },
          ],
          opts
        );

        await recordAudit(
          req,
          {
            action: 'EXPENSE_DELETED',
            module: 'expenses',
            entityType: 'expense',
            entityId: doc._id.toString(),
            recordReference: doc.expenseNumber,
            previousValues: prev,
            newValues: doc.toJSON(),
            reason,
          },
          { session, strict: true }
        );
      });

      return res.json({ success: true, message: 'Expense deleted.' });
    }

    const snap = await db.collection(COLLECTIONS.EXPENSES).doc(req.params.id).get();
    if (!snap.exists || snap.data().isDeleted) {
      return res.status(404).json({ success: false, message: 'Expense not found.' });
    }
    const existing = snap.data();
    const now = new Date().toISOString();

    await db.collection(COLLECTIONS.EXPENSES).doc(req.params.id).set({
      ...existing,
      isDeleted: true,
      status: 'DELETED',
      deletionReason: reason,
      deletedBy: user.uid,
      deletedAt: now,
    });
    await db.collection(COLLECTIONS.TRANSACTIONS).add({
      transactionId: await generateTransactionIdAsync(),
      receiptNumber: existing.expenseNumber,
      type: 'EXPENSE_REVERSAL',
      direction: 'CREDIT',
      amount: existing.amount,
      paymentMethod: existing.paymentMethod,
      paymentDate: now.split('T')[0],
      financialYear: existing.financialYear,
      remarks: reason,
      status: 'REVERSED',
      processedBy: user.uid,
      createdAt: now,
    });

    await recordAudit(req, {
      action: 'EXPENSE_DELETED',
      module: 'expenses',
      entityType: 'expense',
      entityId: req.params.id,
      recordReference: existing.expenseNumber,
      previousValues: { isDeleted: false, status: existing.status },
      newValues: { isDeleted: true, status: 'DELETED' },
      reason,
    });

    return res.json({ success: true, message: 'Expense deleted.' });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: publicErrorMessage(error),
      ...(error.errorCode ? { errorCode: error.errorCode } : {}),
    });
  }
}

module.exports = {
  createExpense,
  getAllExpenses,
  getExpenseById,
  updateExpense,
  deleteExpense,
  EXPENSE_CATEGORIES,
};
