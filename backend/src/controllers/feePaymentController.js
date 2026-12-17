const { db, COLLECTIONS } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected, withMongoTransaction } = require('../config/database');
const StudentFee = require('../models/StudentFee');
const FeePayment = require('../models/FeePayment');
const FeeReceipt = require('../models/FeeReceipt');
const FinancialTransaction = require('../models/FinancialTransaction');
const Class = require('../models/Class');
const Section = require('../models/Section');
const {
  generateReceiptNumberAsync,
  generateTransactionIdAsync,
  applyPayment,
  reversePayment
} = require('../services/accountsCalculationService');
const { recordAudit, recordSecurityEvent } = require('../services/auditService');
const { rupeesToPaise, paiseToRupees, pendingBalancePaise } = require('../services/moneyService');

const VALID_PAYMENT_METHODS = ['cash', 'upi', 'bank_transfer', 'cheque', 'other'];

function isGatewayPayment(payment) {
  return Boolean(
    payment &&
      (payment.gatewayProvider === 'razorpay' ||
        payment.paymentMethod === 'razorpay' ||
        payment.razorpayPaymentId ||
        payment.razorpayOrderId)
  );
}

function rejectManualGatewayCancellation() {
  const err = new Error(
    'Gateway payments cannot be cancelled manually. Use the verified Razorpay refund flow.'
  );
  err.statusCode = 400;
  err.errorCode = 'GATEWAY_PAYMENT_REQUIRES_REFUND';
  return err;
}

async function processFeePayment(req, res) {
  try {
    const user = req.user;
    const {
      studentFeeId,
      studentId,
      amount,
      paymentMethod,
      paymentDate,
      transactionRef = '',
      remarks = '',
      idempotencyKey = '',
    } = req.body;

    if (!studentFeeId || !studentId || !amount || !paymentMethod || !paymentDate) {
      return res.status(400).json({
        success: false,
        message: 'studentFeeId, studentId, amount, paymentMethod, and paymentDate are required.',
      });
    }

    if (paymentMethod === 'razorpay') {
      await recordSecurityEvent(req, {
        action: 'MANUAL_RAZORPAY_PAYMENT_REJECTED',
        status: 'DENIED',
        module: 'feePayments',
        reason: 'Manual fee payment endpoint cannot record a Razorpay gateway payment.',
        details: { studentFeeId, attemptedAmount: amount },
      });
      return res.status(400).json({
        success: false,
        message: 'Razorpay payments must be settled through the verified Razorpay flow, not manual entry.',
        errorCode: 'MANUAL_RAZORPAY_NOT_ALLOWED',
      });
    }

    if (!VALID_PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({
        success: false,
        message: `paymentMethod must be one of: ${VALID_PAYMENT_METHODS.join(', ')}`,
      });
    }

    const amountPaise = rupeesToPaise(amount, 'amount', { allowZero: false });
    const paymentAmount = paiseToRupees(amountPaise, 'amount');

    if (isMongoConnected()) {
      if (idempotencyKey) {
        const dup = await FeePayment.findOne({ idempotencyKey });
        if (dup) {
          return res.json({ success: true, message: 'Payment already processed.', data: dup.toJSON(), duplicate: true });
        }
      }

      const outcome = await withMongoTransaction(async (session) => {
        const opts = session ? { session } : {};
        const sf = await StudentFee.findById(studentFeeId, null, opts);
        if (!sf) {
          const err = new Error('Student fee record not found.');
          err.statusCode = 404;
          throw err;
        }
        const sfStudentRef = String(sf.studentId || sf.legacyStudentId || '');
        if (sfStudentRef !== String(studentId)) {
          const err = new Error('studentId does not match fee record.');
          err.statusCode = 400;
          throw err;
        }

        const pendingPaise = pendingBalancePaise(sf);
        if (amountPaise > pendingPaise) {
          const err = new Error(`Payment amount (${paymentAmount}) exceeds pending balance (${paiseToRupees(pendingPaise)}).`);
          err.statusCode = 400;
          throw err;
        }

        const receiptNumber = await generateReceiptNumberAsync(sf);
        const transactionId = await generateTransactionIdAsync();
        const { newPaidAmount, newPendingBalance, newStatus } = applyPayment({
          netPayable: sf.netPayable,
          paidAmount: sf.paidAmount,
          paymentAmount
        });
        const prevSnapshot = { paidAmount: sf.paidAmount, pendingBalance: sf.pendingBalance, status: sf.status };

        const [paymentDoc] = await FeePayment.create(
          [
            {
              receiptNumber,
              transactionId,
              studentFeeId: sf._id,
              studentId: sf.studentId || null,
              legacyStudentId: sf.legacyStudentId || null,
              studentName: sf.studentName || '',
              studentEnrollment: sf.studentEnrollment || '',
              classId: sf.classId || null,
              legacyClassId: sf.legacyClassId || null,
              sectionId: sf.sectionId || null,
              sessionId: sf.sessionId || null,
              amount: paymentAmount,
              amountPaise,
              currency: 'INR',
              paymentMethod,
              paymentDate,
              transactionRef,
              remarks,
              idempotencyKey: idempotencyKey || undefined,
              gatewayProvider: 'manual',
              previousPaidAmount: sf.paidAmount,
              newPaidAmount,
              totalFee: sf.netPayable,
              newPendingBalance,
              status: 'COMPLETED',
              collectedBy: user._id || null,
              collectedByName: user.name || user.email,
            },
          ],
          opts
        );

        await FeeReceipt.create(
          [
            {
              receiptNumber,
              paymentId: paymentDoc._id,
              studentFeeId: sf._id,
              studentId: sf.studentId || null,
              legacyStudentId: sf.legacyStudentId || null,
              studentSnapshot: {
                name: sf.studentName || '',
                enrollmentNumber: sf.studentEnrollment || '',
              },
              amount: paymentAmount,
              paymentMethod,
              paymentDate,
              transactionId,
              issuedBy: user._id || null,
              status: 'ISSUED',
            },
          ],
          opts
        );

        await FinancialTransaction.create(
          [
            {
              transactionId,
              type: 'FEE_PAYMENT',
              direction: 'CREDIT',
              referenceModel: 'FeePayment',
              referenceId: paymentDoc._id,
              receiptNumber,
              studentId: sf.studentId || null,
              legacyStudentId: sf.legacyStudentId || null,
              studentFeeId: sf._id,
              amount: paymentAmount,
              paymentMethod,
              paymentDate,
              transactionRef,
              remarks,
              status: 'COMPLETED',
              processedBy: user._id || null,
            },
          ],
          opts
        );

        sf.paidAmount = newPaidAmount;
        sf.pendingBalance = newPendingBalance;
        sf.status = newStatus;
        sf.lastPaymentDate = paymentDate;
        sf.lastPaymentId = paymentDoc._id;
        await sf.save(opts);

        await recordAudit(
          req,
          {
            action: 'FEE_PAYMENT_PROCESSED',
            module: 'feePayments',
            entityType: 'feePayment',
            entityId: paymentDoc._id.toString(),
            recordReference: receiptNumber,
            previousValues: prevSnapshot,
            newValues: { paidAmount: newPaidAmount, pendingBalance: newPendingBalance, status: newStatus, amount: paymentAmount },
            details: { receiptNumber, transactionId, studentId, amount: paymentAmount, paymentMethod },
          },
          { session, strict: true }
        );

        return paymentDoc.toJSON();
      });

      return res.status(201).json({
        success: true,
        message: 'Payment processed successfully.',
        data: { paymentId: outcome.id, ...outcome },
      });
    }

    // Legacy local transaction mode (prevents concurrent race conditions)
    if (idempotencyKey) {
      const dupSnap = await db.collection(COLLECTIONS.FEE_PAYMENTS).where('idempotencyKey', '==', idempotencyKey).get();
      if (!dupSnap.empty) {
        return res.json({ success: true, message: 'Payment already processed.', data: { id: dupSnap.docs[0].id, ...dupSnap.docs[0].data() }, duplicate: true });
      }
    }

    const result = await db.runTransaction(async (tx) => {
      const sfRef = db.collection(COLLECTIONS.STUDENT_FEES).doc(studentFeeId);
      const sfSnap = await tx.get(sfRef);
      if (!sfSnap.exists) {
        const err = new Error('Student fee record not found.');
        err.statusCode = 404;
        throw err;
      }

      const sf = sfSnap.data();
      if (sf.studentId !== studentId) {
        const err = new Error('studentId does not match fee record.');
        err.statusCode = 400;
        throw err;
      }

      const pendingPaise = pendingBalancePaise(sf);
      if (amountPaise > pendingPaise) {
        const err = new Error(`Payment amount (${paymentAmount}) exceeds pending balance (${paiseToRupees(pendingPaise)}).`);
        err.statusCode = 400;
        throw err;
      }

      const receiptNumber = await generateReceiptNumberAsync(sf);
      const transactionId = await generateTransactionIdAsync();
      const { newPaidAmount, newPendingBalance, newStatus } = applyPayment({
        netPayable: sf.netPayable,
        paidAmount: sf.paidAmount,
        paymentAmount,
      });

      const paymentRef = db.collection(COLLECTIONS.FEE_PAYMENTS).doc();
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
        amountPaise,
        currency: 'INR',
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
        createdAt: new Date().toISOString(),
        paymentTimestamp: new Date().toISOString(),
      };

      const transactionRecord = {
        transactionId,
        receiptNumber,
        type: 'FEE_PAYMENT',
        direction: 'CREDIT',
        studentId,
        studentFeeId,
        amount: paymentAmount,
        paymentMethod,
        paymentDate,
        transactionRef,
        remarks,
        status: 'COMPLETED',
        processedBy: user.uid,
        createdAt: new Date().toISOString(),
      };

      await tx.set(paymentRef, paymentRecord);
      await tx.set(db.collection(COLLECTIONS.TRANSACTIONS).doc(), transactionRecord);
      await tx.set(sfRef, {
        ...sf,
        paidAmount: newPaidAmount,
        pendingBalance: newPendingBalance,
        status: newStatus,
        lastPaymentDate: paymentDate,
        lastPaymentId: paymentRef.id,
        updatedAt: new Date().toISOString(),
      });

      await recordAudit(req, {
        action: 'FEE_PAYMENT_PROCESSED',
        module: 'feePayments',
        entityType: 'feePayment',
        entityId: paymentRef.id,
        recordReference: receiptNumber,
        previousValues: { paidAmount: sf.paidAmount, pendingBalance: sf.pendingBalance, status: sf.status },
        newValues: { paidAmount: newPaidAmount, pendingBalance: newPendingBalance, status: newStatus, amount: paymentAmount },
        details: { receiptNumber, transactionId, studentId, amount: paymentAmount },
      });

      return { paymentId: paymentRef.id, id: paymentRef.id, ...paymentRecord };
    });

    return res.status(201).json({
      success: true,
      message: 'Payment processed successfully.',
      data: result,
    });
  } catch (error) {
    console.error('[FeePayment] Process error:', error);
    const body = { success: false, message: publicErrorMessage(error) };
    if (error.errorCode) body.errorCode = error.errorCode;
    return res.status(error.statusCode || 500).json(body);
  }
}

async function getAllFeePayments(req, res) {
  try {
    const { studentId, sessionId, status, fromDate, toDate, search, classId, sectionId, paymentMethod, page = 1, limit = 50 } = req.query;
    const isStudent = req.user.role === 'student' && !req.user.isOwner;

    if (isStudent && !req.user.studentId) {
      return res.status(403).json({ success: false, message: 'Student profile not linked.' });
    }

    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 50));
    const skip = (pageNum - 1) * limitNum;

    if (isMongoConnected()) {
      const filter = {};
      if (isStudent) {
        filter.$or = [{ studentId: req.user.studentId }, { legacyStudentId: req.user.studentId }];
      } else if (studentId) {
        filter.$or = [{ studentId }, { legacyStudentId: studentId }];
      }
      if (sessionId) filter.sessionId = sessionId;
      if (status) filter.status = status;
      if (classId) filter.classId = classId;
      if (sectionId) filter.sectionId = sectionId;
      if (paymentMethod) filter.paymentMethod = paymentMethod;
      if (fromDate || toDate) {
        filter.paymentDate = {};
        if (fromDate) filter.paymentDate.$gte = fromDate;
        if (toDate) filter.paymentDate.$lte = toDate;
      }
      
      const totalDocs = await FeePayment.countDocuments(filter);
      let docs = await FeePayment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limitNum);
      let records = docs.map((d) => d.toJSON());

      // Populate class and section names
      const classIds = [...new Set(records.map(r => r.classId).filter(Boolean))];
      const sectionIds = [...new Set(records.map(r => r.sectionId).filter(Boolean))];
      const [classes, sections] = await Promise.all([
        Class.find({ _id: { $in: classIds } }).select('name'),
        Section.find({ _id: { $in: sectionIds } }).select('name classId')
      ]);
      const classMap = new Map(classes.map(c => [String(c._id), c.name]));
      const sectionMap = new Map(sections.map(s => [String(s._id), s.name]));

      records = records.map(r => ({
        ...r,
        className: r.classId ? classMap.get(String(r.classId)) : '',
        sectionName: r.sectionId ? sectionMap.get(String(r.sectionId)) : ''
      }));

      if (search) {
        const s = search.toLowerCase();
        records = records.filter(
          (r) =>
            (r.receiptNumber && r.receiptNumber.toLowerCase().includes(s)) ||
            (r.studentName && r.studentName.toLowerCase().includes(s)) ||
            (r.studentEnrollment && r.studentEnrollment.toLowerCase().includes(s))
        );
      }
      return res.json({ 
        success: true, 
        data: records,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total: totalDocs,
          totalPages: Math.ceil(totalDocs / limitNum)
        }
      });
    }

    let q = db.collection(COLLECTIONS.FEE_PAYMENTS);
    if (isStudent) q = q.where('studentId', '==', req.user.studentId);
    else if (studentId) q = q.where('studentId', '==', studentId);
    if (sessionId) q = q.where('sessionId', '==', sessionId);
    if (status) q = q.where('status', '==', status);
    if (classId) q = q.where('classId', '==', classId);
    if (sectionId) q = q.where('sectionId', '==', sectionId);
    if (paymentMethod) q = q.where('paymentMethod', '==', paymentMethod);
    if (fromDate) q = q.where('paymentDate', '>=', fromDate);
    if (toDate) q = q.where('paymentDate', '<=', toDate);

    // Get total count
    const totalSnap = await q.get();
    const totalDocs = totalSnap.size;

    // For local Firestore emulation, offset() is not supported - fetch all and paginate in memory
    const allSnap = await q.orderBy('createdAt', 'desc').get();
    let records = allSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    records = records.slice(skip, skip + limitNum);

    // Populate class and section names for local mode (Firestore)
    if (records.length > 0) {
      const classIds = [...new Set(records.map(r => r.classId).filter(Boolean))];
      const sectionIds = [...new Set(records.map(r => r.sectionId).filter(Boolean))];

      if (classIds.length > 0 || sectionIds.length > 0) {
        try {
          const [classesSnap, sectionsSnap] = await Promise.all([
            classIds.length > 0 ? db.collection(COLLECTIONS.CLASSES).where('__name__', 'in', classIds).get() : Promise.resolve({ docs: [] }),
            sectionIds.length > 0 ? db.collection(COLLECTIONS.SECTIONS).where('__name__', 'in', sectionIds).get() : Promise.resolve({ docs: [] })
          ]);
          const classMap = new Map(classesSnap.docs.map(d => [d.id, d.data().name]));
          const sectionMap = new Map(sectionsSnap.docs.map(d => [d.id, d.data().name]));

          records = records.map(r => ({
            ...r,
            className: r.classId ? classMap.get(r.classId) : '',
            sectionName: r.sectionId ? sectionMap.get(r.sectionId) : ''
          }));
        } catch (err) {
          console.warn('[FeePayment] Failed to populate class/section names in local mode:', err.message);
        }
      }

      if (search) {
        const searchLower = search.toLowerCase();
        records = records.filter(
          (r) =>
            (r.receiptNumber && r.receiptNumber.toLowerCase().includes(searchLower)) ||
            (r.studentName && r.studentName.toLowerCase().includes(searchLower)) ||
            (r.studentEnrollment && r.studentEnrollment.toLowerCase().includes(searchLower))
        );
      }
    }

    records.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return res.json({ 
      success: true, 
      data: records,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total: totalDocs,
        totalPages: Math.ceil(totalDocs / limitNum)
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getFeePaymentById(req, res) {
  try {
    let record = null;
    if (isMongoConnected()) {
      const doc = await FeePayment.findById(req.params.id);
      if (doc) record = doc.toJSON();
    } else {
      const snap = await db.collection(COLLECTIONS.FEE_PAYMENTS).doc(req.params.id).get();
      if (snap.exists) record = { id: snap.id, ...snap.data() };
    }
    if (!record) return res.status(404).json({ success: false, message: 'Payment record not found.' });

    // Populate class and section names (only when MongoDB is connected)
    if (isMongoConnected() && (record.classId || record.sectionId)) {
      const classIds = record.classId ? [String(record.classId)] : [];
      const sectionIds = record.sectionId ? [String(record.sectionId)] : [];
      const [classes, sections] = await Promise.all([
        classIds.length > 0 ? Class.find({ _id: { $in: classIds } }).select('name') : Promise.resolve([]),
        sectionIds.length > 0
          ? Section.find({ _id: { $in: sectionIds } }).select('name classId').catch(() => [])
          : Promise.resolve([])
      ]);
      const classMap = new Map(classes.map(c => [String(c._id), c.name]));
      const sectionMap = new Map(sections.map(s => [String(s._id), s.name]));
      record.className = record.classId ? classMap.get(String(record.classId)) : '';
      record.sectionName = record.sectionId ? sectionMap.get(String(record.sectionId)) : '';
    }

    if (req.user.role === 'student' && !req.user.isOwner) {
      const ownerId = String(record.studentId || record.legacyStudentId || '');
      if (!req.user.studentId || ownerId !== String(req.user.studentId)) {
        await recordSecurityEvent(req, {
          action: 'UNAUTHORIZED_RECEIPT_ACCESS',
          status: 'DENIED',
          module: 'feePayments',
          reason: 'Student attempted to view another student payment.',
        });
        return res.status(403).json({ success: false, message: 'Forbidden: Cannot access another student receipt.' });
      }
    }

    return res.json({ success: true, data: record });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getReceiptByNumber(req, res) {
  try {
    let record = null;
    if (isMongoConnected()) {
      const doc = await FeePayment.findOne({ receiptNumber: req.params.receiptNumber });
      if (doc) record = doc.toJSON();
    } else {
      const snap = await db.collection(COLLECTIONS.FEE_PAYMENTS).where('receiptNumber', '==', req.params.receiptNumber).get();
      if (!snap.empty) record = { id: snap.docs[0].id, ...snap.docs[0].data() };
    }
    if (!record) return res.status(404).json({ success: false, message: 'Receipt not found.' });

    // Populate class and section names (only when MongoDB is connected)
    if (isMongoConnected() && (record.classId || record.sectionId)) {
      const classIds = record.classId ? [String(record.classId)] : [];
      const sectionIds = record.sectionId ? [String(record.sectionId)] : [];
      const [classes, sections] = await Promise.all([
        classIds.length > 0 ? Class.find({ _id: { $in: classIds } }).select('name') : Promise.resolve([]),
        sectionIds.length > 0
          ? Section.find({ _id: { $in: sectionIds } }).select('name classId').catch(() => [])
          : Promise.resolve([])
      ]);
      const classMap = new Map(classes.map(c => [String(c._id), c.name]));
      const sectionMap = new Map(sections.map(s => [String(s._id), s.name]));
      record.className = record.classId ? classMap.get(String(record.classId)) : '';
      record.sectionName = record.sectionId ? sectionMap.get(String(record.sectionId)) : '';
    }

    if (req.user.role === 'student' && !req.user.isOwner) {
      const ownerId = String(record.studentId || record.legacyStudentId || '');
      if (!req.user.studentId || ownerId !== String(req.user.studentId)) {
        return res.status(403).json({ success: false, message: 'Forbidden: Cannot access another student receipt.' });
      }
    }

    return res.json({ success: true, data: record });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function cancelPayment(req, res) {
  try {
    const user = req.user;
    const { reason = '' } = req.body;
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ success: false, message: 'Cancellation reason is required.' });
    }

    if (isMongoConnected()) {
      await withMongoTransaction(async (session) => {
        const opts = session ? { session } : {};
        const payment = await FeePayment.findById(req.params.id, null, opts);
        if (!payment) {
          const err = new Error('Payment record not found.');
          err.statusCode = 404;
          throw err;
        }
        if (payment.status === 'CANCELLED') {
          const err = new Error('Payment is already cancelled.');
          err.statusCode = 409;
          throw err;
        }
        if (isGatewayPayment(payment)) {
          throw rejectManualGatewayCancellation();
        }

        const sf = await StudentFee.findById(payment.studentFeeId, null, opts);
        if (!sf) {
          const err = new Error('Student fee record not found for reversal.');
          err.statusCode = 404;
          throw err;
        }

        const prevSnapshot = {
          paymentStatus: payment.status,
          paidAmount: sf.paidAmount,
          pendingBalance: sf.pendingBalance,
          feeStatus: sf.status,
        };

        const { newPaidAmount: reversedPaid, newPendingBalance: reversedPending, newStatus } = reversePayment({
          netPayable: sf.netPayable,
          paidAmount: sf.paidAmount,
          paymentAmount: payment.amount
        });
        const now = new Date().toISOString();

        payment.status = 'CANCELLED';
        payment.cancellationReason = reason;
        payment.cancelledBy = user._id || null;
        payment.cancelledAt = now;
        await payment.save(opts);

        sf.paidAmount = reversedPaid;
        sf.pendingBalance = reversedPending;
        sf.status = newStatus;
        await sf.save(opts);

        await FeeReceipt.updateOne({ paymentId: payment._id }, { $set: { status: 'CANCELLED' } }, opts);

        await FinancialTransaction.create(
          [
            {
              transactionId: await generateTransactionIdAsync(),
              type: 'FEE_REVERSAL',
              direction: 'DEBIT',
              referenceModel: 'FeePayment',
              referenceId: payment._id,
              receiptNumber: payment.receiptNumber,
              studentId: sf.studentId || null,
              legacyStudentId: sf.legacyStudentId || null,
              studentFeeId: sf._id,
              amount: payment.amount,
              paymentMethod: payment.paymentMethod,
              paymentDate: now.split('T')[0],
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
            action: 'FEE_PAYMENT_CANCELLED',
            module: 'feePayments',
            entityType: 'feePayment',
            entityId: payment._id.toString(),
            recordReference: payment.receiptNumber,
            previousValues: prevSnapshot,
            newValues: { paymentStatus: 'CANCELLED', paidAmount: reversedPaid, pendingBalance: reversedPending, feeStatus: newStatus },
            reason,
          },
          { session, strict: true }
        );
      });

      return res.json({ success: true, message: 'Payment cancelled and fee balance reversed.' });
    }

    // Legacy local transaction mode
    await db.runTransaction(async (tx) => {
      const pRef = db.collection(COLLECTIONS.FEE_PAYMENTS).doc(req.params.id);
      const snap = await tx.get(pRef);
      if (!snap.exists) {
        const err = new Error('Payment record not found.');
        err.statusCode = 404;
        throw err;
      }
      const payment = snap.data();
      if (payment.status === 'CANCELLED') {
        const err = new Error('Payment is already cancelled.');
        err.statusCode = 409;
        throw err;
      }
      if (isGatewayPayment(payment)) {
        throw rejectManualGatewayCancellation();
      }

      const sfRef = db.collection(COLLECTIONS.STUDENT_FEES).doc(payment.studentFeeId);
      const sfSnap = await tx.get(sfRef);
      if (!sfSnap.exists) {
        const err = new Error('Student fee record not found for reversal.');
        err.statusCode = 404;
        throw err;
      }

      const sf = sfSnap.data();
      const { newPaidAmount: reversedPaid, newPendingBalance: reversedPending, newStatus } = reversePayment({
        netPayable: sf.netPayable,
        paidAmount: sf.paidAmount,
        paymentAmount: payment.amount
      });
      const now = new Date().toISOString();

      await tx.set(pRef, {
        ...payment,
        status: 'CANCELLED',
        cancellationReason: reason,
        cancelledBy: user.uid,
        cancelledAt: now,
      });

      await tx.set(sfRef, {
        ...sf,
        paidAmount: reversedPaid,
        pendingBalance: reversedPending,
        status: newStatus,
        updatedAt: now,
      });

      await tx.set(db.collection(COLLECTIONS.TRANSACTIONS).doc(), {
        transactionId: await generateTransactionIdAsync(),
        receiptNumber: payment.receiptNumber,
        type: 'FEE_REVERSAL',
        direction: 'DEBIT',
        studentId: payment.studentId,
        studentFeeId: payment.studentFeeId,
        amount: payment.amount,
        paymentMethod: payment.paymentMethod,
        paymentDate: now.split('T')[0],
        remarks: reason,
        status: 'REVERSED',
        processedBy: user.uid,
        createdAt: now,
      });

      await recordAudit(req, {
        action: 'FEE_PAYMENT_CANCELLED',
        module: 'feePayments',
        entityType: 'feePayment',
        entityId: req.params.id,
        recordReference: payment.receiptNumber,
        previousValues: { status: payment.status, paidAmount: sf.paidAmount, pendingBalance: sf.pendingBalance },
        newValues: { status: 'CANCELLED', paidAmount: reversedPaid, pendingBalance: reversedPending },
        reason,
      });
    });

    return res.json({ success: true, message: 'Payment cancelled and fee balance reversed.' });
  } catch (error) {
    if (error.errorCode === 'GATEWAY_PAYMENT_REQUIRES_REFUND') {
      await recordSecurityEvent(req, {
        action: 'MANUAL_GATEWAY_CANCEL_REJECTED',
        status: 'DENIED',
        module: 'feePayments',
        reason: 'Manual cancellation of a gateway payment was rejected; refund flow required.',
        details: { paymentId: req.params.id },
      });
    }
    return res.status(error.statusCode || 500).json({
      success: false,
      message: publicErrorMessage(error),
      ...(error.errorCode ? { errorCode: error.errorCode } : {}),
    });
  }
}

module.exports = {
  processFeePayment,
  getAllFeePayments,
  getFeePaymentById,
  getReceiptByNumber,
  cancelPayment,
};
