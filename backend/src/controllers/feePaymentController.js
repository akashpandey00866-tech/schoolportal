const { db, COLLECTIONS } = require('../config/firebase');
const {
  generateReceiptNumber,
  generateTransactionId,
  calculateFeeBreakdown
} = require('../services/accountsCalculationService');
const { auditLog } = require('../services/auditService');

const VALID_PAYMENT_METHODS = ['cash', 'upi', 'bank_transfer', 'cheque', 'other'];

async function processFeePayment(req, res) {
  try {
    const user = req.user;
    const {
      studentFeeId, studentId, amount, paymentMethod,
      paymentDate, transactionRef = '', remarks = '',
      idempotencyKey = ''
    } = req.body;

    if (!studentFeeId || !studentId || !amount || !paymentMethod || !paymentDate) {
      return res.status(400).json({
        success: false,
        message: 'studentFeeId, studentId, amount, paymentMethod, and paymentDate are required.'
      });
    }

    if (!VALID_PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({
        success: false,
        message: `paymentMethod must be one of: ${VALID_PAYMENT_METHODS.join(', ')}`
      });
    }

    const paymentAmount = Number(amount);
    if (isNaN(paymentAmount) || paymentAmount <= 0) {
      return res.status(400).json({ success: false, message: 'amount must be a positive number.' });
    }

    // Idempotency check
    if (idempotencyKey) {
      const dupSnap = await db.collection(COLLECTIONS.FEE_PAYMENTS)
        .where('idempotencyKey', '==', idempotencyKey)
        .get();
      if (!dupSnap.empty) {
        const existing = { id: dupSnap.docs[0].id, ...dupSnap.docs[0].data() };
        return res.json({ success: true, message: 'Payment already processed.', data: existing, duplicate: true });
      }
    }

    // Get student fee record
    const sfSnap = await db.collection(COLLECTIONS.STUDENT_FEES).doc(studentFeeId).get();
    if (!sfSnap.exists) return res.status(404).json({ success: false, message: 'Student fee record not found.' });

    const sf = sfSnap.data();
    if (sf.studentId !== studentId) {
      return res.status(400).json({ success: false, message: 'studentId does not match fee record.' });
    }

    const pendingBalance = Math.max(0, sf.netPayable - sf.paidAmount);
    if (paymentAmount > pendingBalance) {
      return res.status(400).json({
        success: false,
        message: `Payment amount (${paymentAmount}) exceeds pending balance (${pendingBalance}).`
      });
    }

    const receiptNumber = generateReceiptNumber();
    const transactionId = generateTransactionId();
    const newPaidAmount = sf.paidAmount + paymentAmount;
    const newPendingBalance = Math.max(0, sf.netPayable - newPaidAmount);

    let newStatus = 'PENDING';
    if (newPaidAmount >= sf.netPayable) newStatus = 'PAID';
    else if (newPaidAmount > 0) newStatus = 'PARTIAL';

    const paymentRecord = {
      receiptNumber,
      transactionId,
      studentFeeId,
      studentId,
      studentName: sf.studentName || '',
      studentEnrollment: sf.studentEnrollment || '',
      classId: sf.classId || '',
      sectionId: sf.sectionId || '',
      sessionId: sf.sessionId || '',
      amount: paymentAmount,
      paymentMethod,
      paymentDate,
      transactionRef,
      remarks,
      idempotencyKey,
      previousPaidAmount: sf.paidAmount,
      newPaidAmount,
      totalFee: sf.netPayable,
      newPendingBalance,
      status: 'COMPLETED',
      collectedBy: user.uid,
      collectedByName: user.name || user.email,
      createdAt: new Date().toISOString()
    };

    // Transaction record for ledger
    const transactionRecord = {
      transactionId,
      receiptNumber,
      type: 'FEE_PAYMENT',
      studentId,
      studentFeeId,
      amount: paymentAmount,
      paymentMethod,
      paymentDate,
      transactionRef,
      remarks,
      status: 'COMPLETED',
      processedBy: user.uid,
      createdAt: new Date().toISOString()
    };

    // Atomic-style updates (batch)
    const batch = db.batch();

    const paymentRef = db.collection(COLLECTIONS.FEE_PAYMENTS).doc();
    batch.set(paymentRef, paymentRecord);

    const txnRef = db.collection(COLLECTIONS.TRANSACTIONS).doc();
    batch.set(txnRef, transactionRecord);

    const sfRef = db.collection(COLLECTIONS.STUDENT_FEES).doc(studentFeeId);
    batch.set(sfRef, {
      ...sf,
      paidAmount: newPaidAmount,
      pendingBalance: newPendingBalance,
      status: newStatus,
      lastPaymentDate: paymentDate,
      lastPaymentId: paymentRef.id,
      updatedAt: new Date().toISOString()
    });

    await batch.commit();

    await auditLog({
      action: 'FEE_PAYMENT_PROCESSED',
      userId: user.uid,
      details: { receiptNumber, transactionId, studentId, amount: paymentAmount }
    });

    return res.status(201).json({
      success: true,
      message: 'Payment processed successfully.',
      data: {
        paymentId: paymentRef.id,
        ...paymentRecord
      }
    });
  } catch (error) {
    console.error('[FeePayment] Process error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getAllFeePayments(req, res) {
  try {
    const { studentId, sessionId, status, fromDate, toDate, search } = req.query;
    let q = db.collection(COLLECTIONS.FEE_PAYMENTS);
    if (studentId) q = q.where('studentId', '==', studentId);
    if (sessionId) q = q.where('sessionId', '==', sessionId);
    if (status) q = q.where('status', '==', status);

    const snap = await q.get();
    let records = snap.docs.map(d => ({ id: d.id, ...d.data() }));

    if (fromDate) records = records.filter(r => r.paymentDate >= fromDate);
    if (toDate) records = records.filter(r => r.paymentDate <= toDate);
    if (search) {
      const s = search.toLowerCase();
      records = records.filter(r =>
        (r.receiptNumber && r.receiptNumber.toLowerCase().includes(s)) ||
        (r.studentName && r.studentName.toLowerCase().includes(s)) ||
        (r.studentEnrollment && r.studentEnrollment.toLowerCase().includes(s))
      );
    }

    records.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return res.json({ success: true, data: records });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getFeePaymentById(req, res) {
  try {
    const snap = await db.collection(COLLECTIONS.FEE_PAYMENTS).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Payment record not found.' });
    return res.json({ success: true, data: { id: snap.id, ...snap.data() } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getReceiptByNumber(req, res) {
  try {
    const snap = await db.collection(COLLECTIONS.FEE_PAYMENTS)
      .where('receiptNumber', '==', req.params.receiptNumber)
      .get();
    if (snap.empty) return res.status(404).json({ success: false, message: 'Receipt not found.' });
    return res.json({ success: true, data: { id: snap.docs[0].id, ...snap.docs[0].data() } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function cancelPayment(req, res) {
  try {
    const user = req.user;
    const snap = await db.collection(COLLECTIONS.FEE_PAYMENTS).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Payment record not found.' });

    const payment = snap.data();
    if (payment.status === 'CANCELLED') {
      return res.status(409).json({ success: false, message: 'Payment is already cancelled.' });
    }

    const { reason = '' } = req.body;
    if (!reason) return res.status(400).json({ success: false, message: 'Cancellation reason is required.' });

    // Reverse paid amount on student fee
    const sfSnap = await db.collection(COLLECTIONS.STUDENT_FEES).doc(payment.studentFeeId).get();
    if (!sfSnap.exists) return res.status(404).json({ success: false, message: 'Student fee record not found for reversal.' });

    const sf = sfSnap.data();
    const reversedPaid = Math.max(0, sf.paidAmount - payment.amount);
    const reversedPending = Math.max(0, sf.netPayable - reversedPaid);
    let newStatus = 'PENDING';
    if (reversedPaid >= sf.netPayable && sf.netPayable > 0) newStatus = 'PAID';
    else if (reversedPaid > 0) newStatus = 'PARTIAL';

    const now = new Date().toISOString();
    const batch = db.batch();

    batch.set(db.collection(COLLECTIONS.FEE_PAYMENTS).doc(req.params.id), {
      ...payment,
      status: 'CANCELLED',
      cancellationReason: reason,
      cancelledBy: user.uid,
      cancelledAt: now
    });

    batch.set(db.collection(COLLECTIONS.STUDENT_FEES).doc(payment.studentFeeId), {
      ...sf,
      paidAmount: reversedPaid,
      pendingBalance: reversedPending,
      status: newStatus,
      updatedAt: now
    });

    // Reversal transaction
    const revTxnRef = db.collection(COLLECTIONS.TRANSACTIONS).doc();
    batch.set(revTxnRef, {
      transactionId: generateTransactionId(),
      type: 'PAYMENT_CANCELLATION',
      referencePaymentId: req.params.id,
      referenceReceiptNumber: payment.receiptNumber,
      studentId: payment.studentId,
      amount: payment.amount,
      reason,
      processedBy: user.uid,
      status: 'COMPLETED',
      createdAt: now
    });

    await batch.commit();
    await auditLog({
      action: 'FEE_PAYMENT_CANCELLED',
      userId: user.uid,
      details: { paymentId: req.params.id, receiptNumber: payment.receiptNumber, reason }
    });

    return res.json({ success: true, message: 'Payment cancelled and reversed successfully.' });
  } catch (error) {
    console.error('[FeePayment] Cancel error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  processFeePayment,
  getAllFeePayments,
  getFeePaymentById,
  getReceiptByNumber,
  cancelPayment
};
