const config = require('../config/env');
const { publicErrorMessage, isProductionRuntime } = require('../utils/errorResponse');
const { db, COLLECTIONS } = require('../config/firebase');
const { isMongoConnected, withMongoTransaction } = require('../config/database');
const StudentFee = require('../models/StudentFee');
const FeePayment = require('../models/FeePayment');
const FeeReceipt = require('../models/FeeReceipt');
const FinancialTransaction = require('../models/FinancialTransaction');
const {
  isRazorpayConfigured,
  createRazorpayOrder,
  verifyPaymentSignature,
  verifyWebhookSignature,
  refundRazorpayPayment,
  fetchRazorpayRefunds,
  fetchRazorpayPayment,
  fetchRazorpayOrder,
  fetchRazorpayOrderPayments,
} = require('../services/razorpayService');
const {
  generateReceiptNumberAsync,
  generateTransactionIdAsync,
} = require('../services/accountsCalculationService');
const { getNextReceiptNumber } = require('../models/ReceiptCounter');
const { recordAudit, recordSecurityEvent } = require('../services/auditService');
const { invalidateCache } = require('../middleware/responseCacheMiddleware');
const { rupeesToPaise, paiseToRupees, pendingBalancePaise, monetaryError } = require('../services/moneyService');

async function getRazorpayConfigStatus(req, res) {
  return res.json({
    success: true,
    data: {
      configured: isRazorpayConfigured(),
      keyId: isRazorpayConfigured() ? config.razorpay.keyId : null,
      mode: config.razorpay.keyId?.startsWith('rzp_live_') ? 'live' : 'test',
      developmentLiveGateway: !config.isProduction && config.razorpay.mode === 'live',
    },
  });
}

/**
 * Step 1: Backend creates Razorpay order strictly from MongoDB/DB StudentFee pending balance.
 * Never accepts arbitrary amounts or unauthorized student records from frontend.
 */
async function createOrder(req, res) {
  try {
    const user = req.user;
    const { studentFeeId, amount, confirmDevelopmentLivePayment } = req.body;
    if (!config.isProduction && config.razorpay.mode === 'live' && confirmDevelopmentLivePayment !== true) {
      return res.status(400).json({ success: false, message: 'Confirm that this development environment will charge real money and update its connected fee records.', errorCode: 'LIVE_DEVELOPMENT_CONFIRMATION_REQUIRED' });
    }
    if (!studentFeeId) {
      return res.status(400).json({ success: false, message: 'studentFeeId is required.' });
    }

    let sf = null;
    if (isMongoConnected()) {
      sf = await StudentFee.findById(studentFeeId);
    } else {
      const snap = await db.collection(COLLECTIONS.STUDENT_FEES).doc(studentFeeId).get();
      if (snap.exists) sf = { id: snap.id, ...snap.data() };
    }

    if (!sf) {
      return res.status(404).json({ success: false, message: 'Student fee record not found.' });
    }

    // Strict ownership verification for student role
    if (user.role === 'student' && !user.isOwner) {
      const sfStudentId = String(sf.studentId || sf.legacyStudentId || '');
      if (!user.studentId || sfStudentId !== String(user.studentId)) {
        await recordSecurityEvent(req, {
          action: 'UNAUTHORIZED_PAYMENT_ORDER',
          status: 'DENIED',
          module: 'razorpay',
          reason: 'Student attempted to create Razorpay order for another student fee record.',
          details: { studentFeeId },
        });
        return res.status(403).json({ success: false, message: 'Forbidden: You can only pay your own fees.' });
      }
    }

    let pendingBalancePaiseValue;
    let requestedPaise;
    try {
      pendingBalancePaiseValue = pendingBalancePaise(sf);
      if (pendingBalancePaiseValue <= 0) {
        return res.status(400).json({ success: false, message: 'Fee balance is already settled.' });
      }
      requestedPaise = amount !== undefined
        ? rupeesToPaise(amount, 'amount', { allowZero: false })
        : pendingBalancePaiseValue;
      if (requestedPaise <= 0 || requestedPaise > pendingBalancePaiseValue) {
        return res.status(400).json({
          success: false,
          message: `Amount must be > 0 and <= pending balance (${paiseToRupees(pendingBalancePaiseValue)}).`,
          errorCode: 'INVALID_MONETARY_VALUE',
        });
      }
    } catch (moneyErr) {
      return res.status(moneyErr.statusCode || 400).json({
        success: false,
        message: publicErrorMessage(moneyErr, 'Invalid monetary value.'),
        errorCode: moneyErr.errorCode || 'INVALID_MONETARY_VALUE',
      });
    }
    const requestedAmount = paiseToRupees(requestedPaise);
    const pendingBalance = paiseToRupees(pendingBalancePaiseValue);
    const platformFeePaise = Math.floor(requestedPaise / 50 + 0.5);
    const gatewayAmountPaise = requestedPaise + platformFeePaise;
    if (!Number.isSafeInteger(gatewayAmountPaise)) {
      return res.status(400).json({ success: false, message: 'Amount is too large.', errorCode: 'INVALID_MONETARY_VALUE' });
    }

    // Generate receipt number with proper error handling
    let receiptNumber;
    try {
      // Validate student fee document has required fields
      if (!sf.studentEnrollment && !sf.studentName) {
        throw new Error('Student fee record missing enrollment number and name');
      }

      // Pass the student fee document to generate receipt number with student-specific format
      receiptNumber = await generateReceiptNumberAsync(sf);
    } catch (receiptError) {
      console.error('[Razorpay] Failed to generate receipt number:', {
        message: receiptError.message,
        stack: receiptError.stack,
        studentFeeId: sf._id || sf.id,
        studentName: sf.studentName,
        studentEnrollment: sf.studentEnrollment,
        isMongoConnected: isMongoConnected()
      });
      return res.status(500).json({
        success: false,
        message: isProductionRuntime()
          ? 'Failed to generate receipt number.'
          : `Failed to generate receipt number: ${receiptError.message}`,
        errorCode: 'RECEIPT_GENERATION_FAILED',
        details: process.env.NODE_ENV === 'development' ? receiptError.message : undefined
      });
    }

    const transactionId = await generateTransactionIdAsync();

    // Create Razorpay order with error handling
    let order;
    try {
      order = await createRazorpayOrder({
        amountInRupees: paiseToRupees(gatewayAmountPaise),
        amountInPaise: gatewayAmountPaise,
        receipt: receiptNumber,
        notes: {
          studentFeeId: String(sf.id || sf._id),
          studentId: String(sf.studentId || sf.legacyStudentId || ''),
          initiatedBy: user.uid,
        },
      });
    } catch (razorpayError) {
      console.error('[Razorpay] Failed to create order:', razorpayError);
      return res.status(razorpayError.statusCode || 500).json({
        success: false,
        message: 'Failed to create Razorpay order. Please try again.',
        errorCode: razorpayError.errorCode || 'RAZORPAY_ORDER_CREATION_FAILED',
      });
    }
    if (
      !order ||
      !order.id ||
      !Number.isSafeInteger(order.amount) ||
      order.amount !== gatewayAmountPaise ||
      (order.currency && order.currency !== 'INR')
    ) {
      return res.status(502).json({
        success: false,
        message: 'Razorpay returned an order that does not match the requested amount or currency.',
        errorCode: 'RAZORPAY_ORDER_MISMATCH',
      });
    }

    const today = new Date().toISOString().split('T')[0];
    const intentPayload = {
      receiptNumber,
      transactionId,
      studentFeeId: sf._id || sf.id,
      studentId: sf.studentId || null,
      legacyStudentId: sf.legacyStudentId || null,
      studentName: sf.studentName || '',
      studentEnrollment: sf.studentEnrollment || '',
      classId: sf.classId || null,
      sectionId: sf.sectionId || null,
      sessionId: sf.sessionId || null,
      amount: requestedAmount,
      amountPaise: requestedPaise,
      platformFeePaise,
      gatewayAmountPaise,
      currency: 'INR',
      paymentMethod: 'razorpay',
      paymentDate: today,
      gatewayProvider: 'razorpay',
      razorpayOrderId: order.id,
      razorpaySignatureVerified: false,
      totalFee: sf.netPayable,
      previousPaidAmount: sf.paidAmount,
      newPaidAmount: sf.paidAmount,
      newPendingBalance: pendingBalance,
      status: 'CREATED',
      collectedBy: user._id || null,
      collectedByName: user.name || user.email,
    };

    try {
      if (isMongoConnected()) {
        await FeePayment.create(intentPayload);
      } else {
        await db.collection(COLLECTIONS.FEE_PAYMENTS).add({
          ...intentPayload,
          createdAt: new Date().toISOString(),
        });
      }
    } catch (dbError) {
      console.error('[Razorpay] Failed to save payment intent:', dbError);
      return res.status(500).json({
        success: false,
        message: 'Failed to save payment intent. Please try again.',
        errorCode: 'PAYMENT_INTENT_SAVE_FAILED',
      });
    }

    await recordAudit(req, {
      action: 'RAZORPAY_ORDER_CREATED',
      module: 'razorpay',
      entityType: 'feePayment',
      entityId: order.id,
      recordReference: receiptNumber,
      newValues: { razorpayOrderId: order.id, amount: requestedAmount, studentFeeId },
    });

    return res.status(201).json({
      success: true,
      message: 'Razorpay order created.',
      data: {
        orderId: order.id,
        amount: order.amount,
        amountInRupees: paiseToRupees(gatewayAmountPaise),
        schoolFeePaise: requestedPaise,
        platformFeePaise,
        currency: order.currency,
        keyId: config.razorpay.keyId,
        receiptNumber,
        studentName: sf.studentName,
        studentEnrollment: sf.studentEnrollment,
      },
    });
  } catch (error) {
    console.error('[Razorpay] Unexpected error in createOrder:', error);
    const status = error.statusCode || 500;
    return res.status(status).json({
      success: false,
      message: publicErrorMessage(error, 'Internal server error'),
      errorCode: error.errorCode || 'RAZORPAY_ORDER_ERROR',
    });
  }
}

function settlementError(message, errorCode = 'RAZORPAY_SETTLEMENT_REJECTED', statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.errorCode = errorCode;
  return err;
}

function expectedIntentPaise(intent) {
  const currency = intent.currency || 'INR';
  if (currency !== 'INR') {
    throw settlementError('Payment intent currency must be INR.', 'RAZORPAY_CURRENCY_MISMATCH');
  }
  const amountFromRupees = rupeesToPaise(intent.amount, 'amount', { allowZero: false });
  if (intent.amountPaise !== undefined && intent.amountPaise !== null) {
    if (!Number.isSafeInteger(intent.amountPaise) || intent.amountPaise !== amountFromRupees) {
      throw settlementError('Payment intent minor-unit amount is inconsistent.', 'RAZORPAY_AMOUNT_MISMATCH');
    }
    if (intent.gatewayAmountPaise != null || intent.platformFeePaise != null) {
      if (!Number.isSafeInteger(intent.platformFeePaise) || intent.platformFeePaise < 0 ||
          !Number.isSafeInteger(intent.gatewayAmountPaise) || intent.gatewayAmountPaise !== intent.amountPaise + intent.platformFeePaise) {
        throw settlementError('Payment intent fee is inconsistent.', 'RAZORPAY_AMOUNT_MISMATCH');
      }
      return intent.gatewayAmountPaise;
    }
    return intent.amountPaise;
  }
  return amountFromRupees;
}

async function findPaymentIntentByOrder(orderId) {
  if (isMongoConnected()) {
    return FeePayment.findOne({ razorpayOrderId: orderId });
  }
  const snap = await db.collection(COLLECTIONS.FEE_PAYMENTS).where('razorpayOrderId', '==', orderId).get();
  if (snap.empty) return null;
  return { id: snap.docs[0].id, ...snap.docs[0].data() };
}

async function findReceiptForIntent(intent) {
  if (!intent) return null;
  if (isMongoConnected()) {
    const receipt = await FeeReceipt.findOne({ paymentId: intent._id || intent.id });
    return receipt ? receipt.toJSON() : null;
  }
  const snap = await db
    .collection(COLLECTIONS.FEE_RECEIPTS)
    .where('paymentId', '==', intent.id || intent._id)
    .get();
  return snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() };
}

/**
 * Always fetch the authoritative payment and order from Razorpay before settling.
 * The webhook/verify payload is never trusted for status or amount.
 */
async function validateAuthoritativeSettlement({ orderId, paymentId, expectedPaise }) {
  let payment;
  try {
    payment = await fetchRazorpayPayment(paymentId);
  } catch (err) {
    const wrapped = settlementError(
      `Failed to fetch authoritative Razorpay payment: ${err.message}`,
      'RAZORPAY_PROVIDER_FETCH_FAILED',
      err.statusCode || 502
    );
    throw wrapped;
  }
  if (!payment) {
    throw settlementError(
      'Razorpay payment could not be fetched from the provider.',
      'RAZORPAY_PROVIDER_FETCH_FAILED',
      502
    );
  }
  if (payment.id !== paymentId) {
    throw settlementError('Razorpay payment ID does not match the requested payment.', 'RAZORPAY_PAYMENT_ID_MISMATCH');
  }
  if (payment.order_id !== orderId) {
    throw settlementError('Razorpay payment does not belong to the intended order.', 'RAZORPAY_ORDER_MISMATCH');
  }
  if (payment.status !== 'captured' || payment.captured !== true) {
    throw settlementError(
      `Razorpay payment is not captured (status: ${payment.status || 'unknown'}).`,
      'RAZORPAY_PAYMENT_NOT_CAPTURED'
    );
  }
  if (!Number.isSafeInteger(payment.amount) || payment.amount !== expectedPaise) {
    throw settlementError('Captured Razorpay payment amount does not match the payment intent.', 'RAZORPAY_AMOUNT_MISMATCH');
  }
  if (payment.currency !== 'INR') {
    throw settlementError('Captured Razorpay payment currency must be INR.', 'RAZORPAY_CURRENCY_MISMATCH');
  }

  let order;
  try {
    order = await fetchRazorpayOrder(orderId);
  } catch (err) {
    const wrapped = settlementError(
      `Failed to fetch authoritative Razorpay order: ${err.message}`,
      'RAZORPAY_PROVIDER_FETCH_FAILED',
      err.statusCode || 502
    );
    throw wrapped;
  }
  if (!order) {
    throw settlementError(
      'Razorpay order could not be fetched from the provider.',
      'RAZORPAY_PROVIDER_FETCH_FAILED',
      502
    );
  }
  if (order.id !== orderId) {
    throw settlementError('Razorpay order does not match the payment intent.', 'RAZORPAY_ORDER_MISMATCH');
  }
  if (!Number.isSafeInteger(order.amount) || order.amount !== expectedPaise) {
    throw settlementError('Razorpay order amount does not match the payment intent.', 'RAZORPAY_AMOUNT_MISMATCH');
  }
  if (order.currency !== 'INR') {
    throw settlementError('Razorpay order currency must be INR.', 'RAZORPAY_CURRENCY_MISMATCH');
  }
  return { payment, order };
}

/**
 * Idempotent settlement shared by /verify, /webhooks/razorpay, and /reconcile.
 * Settlement requires Razorpay-authoritative captured payment and matching order
 * for the exact intended paise amount and INR currency.
 */
async function settleRazorpayOrder({ orderId, paymentId, source, req = null }) {
  if (!orderId || !paymentId) {
    throw settlementError('orderId and paymentId are required for settlement.', 'INVALID_SETTLEMENT_PARAMS', 400);
  }

  const intent = await findPaymentIntentByOrder(orderId);
  if (!intent) {
    const err = new Error(`Payment intent not found for Razorpay order ${orderId}`);
    err.statusCode = 404;
    throw err;
  }
  if (intent.status === 'COMPLETED') {
    return {
      duplicate: true,
      payment: isMongoConnected() ? intent.toJSON() : intent,
      receipt: await findReceiptForIntent(intent),
    };
  }

  const expectedPaise = expectedIntentPaise(intent);
  await validateAuthoritativeSettlement({ orderId, paymentId, expectedPaise });
  const schoolFeePaise = rupeesToPaise(intent.amount, 'amount', { allowZero: false });
  const capturedAmountRupees = paiseToRupees(schoolFeePaise);
  const gatewayAmountRupees = paiseToRupees(expectedPaise);

  if (isMongoConnected()) {
    return withMongoTransaction(async (session) => {
      const opts = session ? { session } : {};
      const paymentDoc = await FeePayment.findOne({ razorpayOrderId: orderId }, null, opts);
      if (!paymentDoc) {
        const err = new Error(`Payment intent not found for Razorpay order ${orderId}`);
        err.statusCode = 404;
        throw err;
      }

      // Check for existing FinancialTransaction with same transactionId (duplicate prevention)
      const existingTxn = await FinancialTransaction.findOne({ transactionId: paymentDoc.transactionId }, null, opts);
      if (existingTxn) {
        console.log(`[settleRazorpayOrder] Duplicate transactionId detected: ${paymentDoc.transactionId}, returning existing`);
        const existingReceipt = await FeeReceipt.findOne({ paymentId: paymentDoc._id }, null, opts);
        return {
          duplicate: true,
          payment: paymentDoc.toJSON(),
          receipt: existingReceipt?.toJSON() || null,
          financialTransaction: existingTxn.toJSON()
        };
      }

      if (paymentDoc.status === 'COMPLETED') {
        const existingReceipt = await FeeReceipt.findOne({ paymentId: paymentDoc._id }, null, opts);
        return { duplicate: true, payment: paymentDoc.toJSON(), receipt: existingReceipt?.toJSON() || null };
      }

      if (expectedIntentPaise(paymentDoc) !== expectedPaise || rupeesToPaise(paymentDoc.amount, 'amount', { allowZero: false }) !== schoolFeePaise) {
        throw settlementError('Payment intent amount changed during settlement.', 'RAZORPAY_AMOUNT_MISMATCH', 409);
      }

      const sf = await StudentFee.findById(paymentDoc.studentFeeId, null, opts);
      if (!sf) {
        const err = new Error('Associated StudentFee record not found.');
        err.statusCode = 404;
        throw err;
      }

      const prevSnapshot = { paidAmount: sf.paidAmount, pendingBalance: sf.pendingBalance, status: sf.status };
      const sfPaidPaise = rupeesToPaise(sf.paidAmount || 0, 'paidAmount');
      const sfNetPaise = rupeesToPaise(sf.netPayable || 0, 'netPayable');
      const newPaidPaise = sfPaidPaise + schoolFeePaise;
      const newPendingPaise = Math.max(0, sfNetPaise - newPaidPaise);
      const newPaidAmount = paiseToRupees(newPaidPaise);
      const newPendingBalance = paiseToRupees(newPendingPaise);
      const newStatus = newPaidPaise >= sfNetPaise ? 'PAID' : 'PARTIAL';

      paymentDoc.razorpayPaymentId = paymentId;
      paymentDoc.razorpaySignatureVerified = true;
      paymentDoc.transactionRef = paymentId;
      paymentDoc.amount = capturedAmountRupees;
      paymentDoc.amountPaise = schoolFeePaise;
      paymentDoc.currency = 'INR';
      paymentDoc.previousPaidAmount = sf.paidAmount;
      paymentDoc.newPaidAmount = newPaidAmount;
      paymentDoc.newPendingBalance = newPendingBalance;
      paymentDoc.status = 'COMPLETED';
      paymentDoc.paymentTimestamp = new Date().toISOString();
      await paymentDoc.save(opts);

      sf.paidAmount = newPaidAmount;
      sf.pendingBalance = newPendingBalance;
      sf.status = newStatus;
      sf.lastPaymentDate = paymentDoc.paymentDate;
      sf.lastPaymentId = paymentDoc._id;
      await sf.save(opts);

      // Invalidate response cache for student fee endpoints
      invalidateCache('^/api/accounts/student-fees');

      const [receiptDoc] = await FeeReceipt.create(
        [
          {
            receiptNumber: paymentDoc.receiptNumber,
            paymentId: paymentDoc._id,
            studentFeeId: sf._id,
            studentId: sf.studentId || null,
            legacyStudentId: sf.legacyStudentId || null,
            studentSnapshot: {
              name: sf.studentName || '',
              enrollmentNumber: sf.studentEnrollment || '',
            },
            amount: capturedAmountRupees,
            paymentMethod: 'razorpay',
            paymentDate: paymentDoc.paymentDate,
            transactionId: paymentDoc.transactionId,
            razorpayPaymentId: paymentId,
            issuedBy: paymentDoc.collectedBy || null,
            status: 'ISSUED',
          },
        ],
        opts
      );

      await FinancialTransaction.create(
        [
          {
            transactionId: paymentDoc.transactionId,
            type: 'FEE_PAYMENT',
            direction: 'CREDIT',
            referenceModel: 'FeePayment',
            referenceId: paymentDoc._id,
            receiptNumber: paymentDoc.receiptNumber,
            studentId: sf.studentId || null,
            legacyStudentId: sf.legacyStudentId || null,
            studentFeeId: sf._id,
            amount: gatewayAmountRupees,
            paymentMethod: 'razorpay',
            paymentDate: paymentDoc.paymentDate,
            transactionRef: paymentId,
            gatewayOrderId: orderId,
            gatewayPaymentId: paymentId,
            status: 'COMPLETED',
            processedBy: paymentDoc.collectedBy || null,
          },
        ],
        opts
      );

      await recordAudit(
        req,
        {
          action: 'RAZORPAY_PAYMENT_VERIFIED',
          module: 'feePayments',
          entityType: 'feePayment',
          entityId: paymentDoc._id.toString(),
          recordReference: paymentDoc.receiptNumber,
          previousValues: prevSnapshot,
          newValues: { paidAmount: newPaidAmount, pendingBalance: newPendingBalance, status: newStatus, razorpayPaymentId: paymentId },
          details: { source, orderId, paymentId, amount: capturedAmountRupees, amountPaise: expectedPaise, currency: 'INR' },
        },
        { session, strict: true }
      );

      return { duplicate: false, payment: paymentDoc.toJSON(), receipt: receiptDoc.toJSON() };
    }, { requireTransaction: true });
  }

  // Local fallback transaction
  return db.runTransaction(async (tx) => {
    const pSnap = await db.collection(COLLECTIONS.FEE_PAYMENTS).where('razorpayOrderId', '==', orderId).get();
    if (pSnap.empty) {
      const err = new Error(`Payment intent not found for Razorpay order ${orderId}`);
      err.statusCode = 404;
      throw err;
    }
    const pDoc = pSnap.docs[0];
    const pData = pDoc.data();
    if (pData.status === 'COMPLETED') {
      return { duplicate: true, payment: { id: pDoc.id, ...pData }, receipt: null };
    }

    // Check for existing FinancialTransaction with same transactionId (duplicate prevention)
    const existingTxnSnap = await tx.get(db.collection(COLLECTIONS.FINANCIAL_TRANSACTIONS).where('transactionId', '==', pData.transactionId).limit(1));
    if (!existingTxnSnap.empty) {
      console.log(`[settleRazorpayOrder] Duplicate transactionId detected (localDb): ${pData.transactionId}, returning existing`);
      return {
        duplicate: true,
        payment: { id: pDoc.id, ...pData },
        receipt: null,
        financialTransaction: { id: existingTxnSnap.docs[0].id, ...existingTxnSnap.docs[0].data() }
      };
    }

    if (expectedIntentPaise(pData) !== expectedPaise || rupeesToPaise(pData.amount, 'amount', { allowZero: false }) !== schoolFeePaise) {
      throw settlementError('Payment intent amount changed during settlement.', 'RAZORPAY_AMOUNT_MISMATCH', 409);
    }

    const sfRef = db.collection(COLLECTIONS.STUDENT_FEES).doc(pData.studentFeeId);
    const sfSnap = await tx.get(sfRef);
    if (!sfSnap.exists) {
      const err = new Error('Associated StudentFee record not found.');
      err.statusCode = 404;
      throw err;
    }
    const sf = sfSnap.data();
    const sfPaidPaise = rupeesToPaise(sf.paidAmount || 0, 'paidAmount');
    const sfNetPaise = rupeesToPaise(sf.netPayable || 0, 'netPayable');
    const newPaidPaise = sfPaidPaise + schoolFeePaise;
    const newPendingPaise = Math.max(0, sfNetPaise - newPaidPaise);
    const newPaidAmount = paiseToRupees(newPaidPaise);
    const newPendingBalance = paiseToRupees(newPendingPaise);
    const newStatus = newPaidPaise >= sfNetPaise ? 'PAID' : 'PARTIAL';

    const updatedPayment = {
      ...pData,
      amount: capturedAmountRupees,
      amountPaise: schoolFeePaise,
      currency: 'INR',
      razorpayPaymentId: paymentId,
      razorpaySignatureVerified: true,
      transactionRef: paymentId,
      previousPaidAmount: sf.paidAmount,
      newPaidAmount,
      newPendingBalance,
      status: 'COMPLETED',
      updatedAt: new Date().toISOString(),
      paymentTimestamp: new Date().toISOString(),
    };
    await tx.set(db.collection(COLLECTIONS.FEE_PAYMENTS).doc(pDoc.id), updatedPayment);
    await tx.set(sfRef, {
      ...sf,
      paidAmount: newPaidAmount,
      pendingBalance: newPendingBalance,
      status: newStatus,
      lastPaymentDate: pData.paymentDate,
      lastPaymentId: pDoc.id,
      updatedAt: new Date().toISOString(),
    });
    // Invalidate response cache for student fee endpoints
    invalidateCache('^/api/accounts/student-fees');
    await tx.set(db.collection(COLLECTIONS.TRANSACTIONS).doc(), {
      transactionId: pData.transactionId,
      receiptNumber: pData.receiptNumber,
      type: 'FEE_PAYMENT',
      direction: 'CREDIT',
      studentId: pData.studentId,
      studentFeeId: pData.studentFeeId,
      amount: gatewayAmountRupees,
      paymentMethod: 'razorpay',
      paymentDate: pData.paymentDate,
      transactionRef: paymentId,
      gatewayOrderId: orderId,
      gatewayPaymentId: paymentId,
      status: 'COMPLETED',
      createdAt: new Date().toISOString(),
    });

    await recordAudit(req, {
      action: 'RAZORPAY_PAYMENT_VERIFIED',
      module: 'feePayments',
      entityType: 'feePayment',
      entityId: pDoc.id,
      recordReference: pData.receiptNumber,
      previousValues: { paidAmount: sf.paidAmount, pendingBalance: sf.pendingBalance, status: sf.status },
      newValues: { paidAmount: newPaidAmount, pendingBalance: newPendingBalance, status: newStatus, razorpayPaymentId: paymentId },
      details: { source, orderId, paymentId, amount: capturedAmountRupees, amountPaise: expectedPaise, currency: 'INR' },
    });

    const receiptObj = {
      receiptNumber: pData.receiptNumber,
      paymentId: pDoc.id,
      studentFeeId: pData.studentFeeId,
      studentId: pData.studentId,
      studentName: pData.studentName,
      studentEnrollment: pData.studentEnrollment,
      amount: capturedAmountRupees,
      paymentMethod: 'razorpay',
      paymentDate: pData.paymentDate,
      transactionId: pData.transactionId,
      razorpayPaymentId: paymentId,
      status: 'ISSUED',
    };

    return { duplicate: false, payment: { id: pDoc.id, ...updatedPayment }, receipt: receiptObj };
  });
}

/**
 * Step 2: Frontend callback verification after Razorpay Checkout
 */
async function verifyCheckoutPayment(req, res) {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: 'razorpay_order_id, razorpay_payment_id, and razorpay_signature are required.',
      });
    }

    const isValid = verifyPaymentSignature({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
    });

    if (!isValid) {
      await recordAudit(req, {
        action: 'RAZORPAY_SIGNATURE_FAILED',
        status: 'FAILURE',
        module: 'razorpay',
        entityType: 'feePayment',
        entityId: razorpay_order_id,
        reason: 'Invalid Razorpay payment signature.',
        details: { 
          razorpay_order_id, 
          razorpay_payment_id, 
          razorpay_signature,
          failureStage: 'signature_verification'
        },
      });
      return res.status(400).json({
        success: false,
        message: 'Invalid Razorpay payment signature. Payment not verified.',
        errorCode: 'RAZORPAY_INVALID_SIGNATURE',
      });
    }

    // A student may only verify checkout for their own fee order.
    if (req.user.role === 'student' && !req.user.isOwner) {
      let intent = null;
      if (isMongoConnected()) {
        intent = await FeePayment.findOne({ razorpayOrderId: razorpay_order_id });
      } else {
        const snap = await db
          .collection(COLLECTIONS.FEE_PAYMENTS)
          .where('razorpayOrderId', '==', razorpay_order_id)
          .get();
        if (!snap.empty) intent = { id: snap.docs[0].id, ...snap.docs[0].data() };
      }
      if (intent) {
        const ownerId = String(intent.studentId || intent.legacyStudentId || '');
        if (!req.user.studentId || ownerId !== String(req.user.studentId)) {
          await recordSecurityEvent(req, {
            action: 'UNAUTHORIZED_RAZORPAY_VERIFY',
            status: 'DENIED',
            module: 'razorpay',
            reason: 'Student attempted to verify another student Razorpay order.',
            details: { razorpay_order_id },
          });
          return res.status(403).json({
            success: false,
            message: 'Forbidden: You can only verify your own payments.',
            errorCode: 'FORBIDDEN_STUDENT_PAYMENT',
          });
        }
      }
    }

    const result = await settleRazorpayOrder({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      source: 'checkout_verify',
      req,
    });

    return res.json({
      success: true,
      message: result.duplicate ? 'Payment already verified.' : 'Payment verified and receipt generated.',
      data: result.payment,
      receipt: result.receipt,
      duplicate: result.duplicate,
    });
  } catch (error) {
    console.error('[Razorpay Verify] Error:', error.message, error.stack);
    const status = error.statusCode || 500;
    return res.status(status).json({ success: false, message: publicErrorMessage(error), errorCode: error.errorCode });
  }
}

/**
 * Step 3: Webhook endpoint (raw body HMAC signature check + replay protection)
 */
async function handleWebhook(req, res) {
  let eventId = null;
  try {
    const signature = req.headers['x-razorpay-signature'];
    const rawBody = req.rawBody || (Buffer.isBuffer(req.body) ? req.body : JSON.stringify(req.body));

    // Check if webhook secret is configured
    if (!config.razorpay.webhookSecret) {
      console.warn('[Webhook] RAZORPAY_WEBHOOK_SECRET not configured. Webhook verification cannot be performed.');
      await recordSecurityEvent(req, {
        action: 'RAZORPAY_WEBHOOK_SECRET_MISSING',
        status: 'WARNING',
        module: 'razorpay',
        reason: 'Webhook received but RAZORPAY_WEBHOOK_SECRET is not configured. Cannot verify signature.',
        details: { event: req.body?.event, eventId: req.body?.id },
      });
      // Return 503 to indicate webhook is not properly configured (not a signature mismatch)
      return res.status(503).json({
        success: false,
        message: 'Webhook verification not configured. Set RAZORPAY_WEBHOOK_SECRET to enable webhook processing.',
        errorCode: 'WEBHOOK_SECRET_MISSING',
      });
    }

    if (!verifyWebhookSignature(rawBody, signature)) {
      await recordSecurityEvent(req, {
        action: 'RAZORPAY_WEBHOOK_INVALID_SIGNATURE',
        status: 'DENIED',
        module: 'razorpay',
        reason: 'Webhook signature mismatch.',
      });
      return res.status(400).json({ success: false, message: 'Invalid webhook signature.' });
    }

    const event = Buffer.isBuffer(req.body) ? JSON.parse(req.body.toString('utf8')) : req.body;
    const eventName = event?.event;
    eventId = String(req.headers['x-razorpay-event-id'] || event?.id || '').trim().slice(0, 200) || null;
    const paymentEntity = event?.payload?.payment?.entity;

    // Replay protection: record the event and only skip retries after successful
    // processing. Events that failed processing remain retryable.
    if (eventId && isMongoConnected()) {
      const { WebhookEvent } = require('../models');
      try {
        await WebhookEvent.create({
          provider: 'razorpay',
          eventId,
          eventType: eventName,
          payload: event,
          processed: false,
        });
      } catch (err) {
        if (err.code === 11000) {
          const existingEvent = await WebhookEvent.findOne({ provider: 'razorpay', eventId });
          if (existingEvent?.processed) {
            console.log(`[Webhook] Duplicate event received: ${eventId}, skipping`);
            return res.json({ success: true, received: true, duplicate: true });
          }
          // Prior attempt failed before completing; allow retry processing.
        } else {
          throw err;
        }
      }
    }

    if (eventName === 'payment.captured' || eventName === 'order.paid') {
      const orderId = paymentEntity?.order_id;
      const paymentId = paymentEntity?.id;
      if (!orderId || !paymentId) {
        throw settlementError('Malformed Razorpay webhook payload: missing order or payment ID.', 'INVALID_WEBHOOK_PAYLOAD', 400);
      }
      // Never trust payload amounts/status; settleRazorpayOrder fetches
      // authoritative payment and order entities from Razorpay.
      await settleRazorpayOrder({
        orderId,
        paymentId,
        source: `webhook:${eventName}`,
        req,
      });
    } else if (eventName === 'payment.failed' && paymentEntity) {
      const orderId = paymentEntity.order_id;
      const paymentId = paymentEntity.id;
      const errCode = paymentEntity.error_code || 'UNKNOWN_ERROR';
      const errDesc = paymentEntity.error_description || 'Payment failed';
      const errSource = paymentEntity.error_source || 'unknown';
      const errStep = paymentEntity.error_step || 'unknown';
      const errReason = paymentEntity.error_reason || 'unknown';
      const amount = paymentEntity.amount ? paymentEntity.amount / 100 : 0;
      const currency = paymentEntity.currency || 'INR';
      const method = paymentEntity.method || 'unknown';
      
      let studentFeeId = null;
      let studentId = null;
      let studentName = '';
      let studentEnrollment = '';
      let className = '';
      let sectionName = '';

      if (orderId) {
        // Find the payment record to get student details
        let paymentDoc = null;
        if (isMongoConnected()) {
          paymentDoc = await FeePayment.findOne({ razorpayOrderId: orderId });
        } else {
          const snap = await db.collection(COLLECTIONS.FEE_PAYMENTS).where('razorpayOrderId', '==', orderId).get();
          if (!snap.empty) paymentDoc = { id: snap.docs[0].id, ...snap.docs[0].data() };
        }

        if (paymentDoc) {
          studentFeeId = paymentDoc.studentFeeId || paymentDoc.studentId;
          studentId = paymentDoc.studentId || paymentDoc.legacyStudentId;
          studentName = paymentDoc.studentName || '';
          studentEnrollment = paymentDoc.studentEnrollment || '';
          
          // A failed attempt does not mean the order failed if another attempt
          // is authorized or captured. Ask Razorpay before updating the intent.
          const attempts = (await fetchRazorpayOrderPayments(orderId)).filter(attempt => attempt.order_id === orderId);
          const allFailed = attempts.length > 0 && attempts.every(attempt => attempt.status === 'failed');
          if (allFailed && isMongoConnected()) {
            await FeePayment.updateOne(
              { razorpayOrderId: orderId, status: { $in: ['CREATED', 'PENDING', 'FAILED'] } },
              { $set: { status: 'FAILED', remarks: `${errCode}: ${errDesc}` } }
            );
          } else if (allFailed) {
            const snap = await db.collection(COLLECTIONS.FEE_PAYMENTS).where('razorpayOrderId', '==', orderId).get();
            for (const d of snap.docs) {
              if (['CREATED', 'PENDING', 'FAILED'].includes(d.data().status)) {
                await db.collection(COLLECTIONS.FEE_PAYMENTS).doc(d.id).update({
                  status: 'FAILED',
                  remarks: `${errCode}: ${errDesc}`,
                  updatedAt: new Date().toISOString(),
                });
              }
            }
          }

          // Get class/section names if student fee record exists
          if (studentFeeId && isMongoConnected()) {
            const sf = await StudentFee.findById(studentFeeId).populate('classId sectionId');
            if (sf) {
              className = sf.classId?.name || '';
              sectionName = sf.sectionId?.name || '';
            }
          }
        }
      }

      // Detailed audit log for payment failure
      await recordAudit(req, {
        action: 'RAZORPAY_PAYMENT_FAILED',
        status: 'FAILURE',
        module: 'razorpay',
        entityType: 'feePayment',
        entityId: orderId || '',
        recordReference: paymentId || '',
        reason: `${errCode}: ${errDesc}`,
        details: {
          orderId,
          paymentId,
          errorCode: errCode,
          errorDescription: errDesc,
          errorSource: errSource,
          errorStep: errStep,
          errorReason: errReason,
          amount,
          currency,
          method,
          studentFeeId,
          studentId,
          studentName,
          studentEnrollment,
          className,
          sectionName,
          failureStage: 'webhook_payment_failed',
        },
      });

    }

    // Mark webhook event as processed
    if (eventId && isMongoConnected()) {
      const { WebhookEvent } = require('../models');
      await WebhookEvent.updateOne(
        { provider: 'razorpay', eventId },
        { $set: { processed: true, processedAt: new Date(), processingError: null } }
      ).catch(() => {}); // Best effort
    }

    return res.json({ success: true, received: true });
  } catch (error) {
    // Keep failed events retryable; never mark them processed on error.
    if (eventId && isMongoConnected()) {
      const { WebhookEvent } = require('../models');
      await WebhookEvent.updateOne(
        { provider: 'razorpay', eventId },
        { $set: { processed: false, processingError: error.message } }
      ).catch(() => {});
    }
    console.error('[Razorpay Webhook Error]:', error.message);
    const status = error.statusCode && error.statusCode < 500 ? error.statusCode : 500;
    return res.status(status).json({ success: false, message: 'Webhook processing error.' });
  }
}

/**
 * Authorized Refund Endpoint (Super Admin / Accounts Admin only)
 */
async function processRefund(req, res) {
  try {
    const { paymentId } = req.params;
    const { reason } = req.body;
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ success: false, message: 'Refund reason is required.' });
    }

    if (!isMongoConnected()) {
      return res.status(503).json({ success: false, message: 'Refunds require connected MongoDB and Razorpay.' });
    }

    const paymentDoc = await FeePayment.findById(paymentId);
    if (!paymentDoc) return res.status(404).json({ success: false, message: 'Payment not found.' });
    if (paymentDoc.status === 'REFUNDED') {
      return res.json({ success: true, message: 'Refund already recorded.', data: { id: paymentDoc.refundId }, duplicate: true });
    }
    if (paymentDoc.status !== 'COMPLETED' || !paymentDoc.razorpayPaymentId) {
      return res.status(400).json({ success: false, message: 'Only completed Razorpay payments can be refunded here.' });
    }

    // Do not send money if the database cannot atomically record the result.
    await withMongoTransaction(async (session) => {
      const fee = await StudentFee.findById(paymentDoc.studentFeeId).session(session);
      const receiptDoc = await FeeReceipt.findOne({ paymentId: paymentDoc._id }).session(session);
      if (!fee || !receiptDoc) throw settlementError('Payment fee or receipt is missing. Refund requires manual review.', 'REFUND_RECORD_MISSING', 409);
    }, { requireTransaction: true });

    const receipt = `fee_${paymentDoc._id}`;
    const claim = await FeePayment.findOneAndUpdate(
      { _id: paymentDoc._id, status: 'COMPLETED', 'refundOperation.receipt': { $exists: false } },
      { $set: { refundOperation: { receipt, reason: String(reason).trim().slice(0, 512), requestedBy: String(req.user.uid || ''), requestedAt: new Date() } } },
      { new: true }
    );
    let refund;
    if (claim) {
      try {
        refund = await refundRazorpayPayment({
          paymentId: paymentDoc.razorpayPaymentId,
          amountInRupees: paymentDoc.gatewayAmountPaise != null ? paiseToRupees(paymentDoc.gatewayAmountPaise) : paymentDoc.amount,
          receipt,
          notes: { reason: claim.refundOperation.reason, refundedBy: claim.refundOperation.requestedBy },
        });
      } catch (_) {
        // A timeout can occur after Razorpay accepted the request. Never send a
        // second refund automatically; a later request checks the provider.
        return res.status(202).json({ success: false, message: 'Refund status is uncertain. Check the same request again or contact an administrator; do not create another refund.', errorCode: 'REFUND_PENDING_RECONCILIATION' });
      }
    } else {
      const latest = await FeePayment.findById(paymentId);
      if (latest?.status === 'REFUNDED') return res.json({ success: true, message: 'Refund already recorded.', data: { id: latest.refundId }, duplicate: true });
      if (!latest?.refundOperation?.receipt) return res.status(409).json({ success: false, message: 'Payment changed. Refresh and check its status.' });
      try {
        const refunds = await fetchRazorpayRefunds(paymentDoc.razorpayPaymentId);
        refund = refunds.find(item => item.receipt === latest.refundOperation.receipt);
      } catch (_) {
        return res.status(503).json({ success: false, message: 'Could not check the existing refund. Do not initiate another refund.', errorCode: 'REFUND_PENDING_RECONCILIATION' });
      }
      if (!refund) return res.status(202).json({ success: false, message: 'Refund is awaiting provider confirmation. Do not initiate another refund; contact an administrator.', errorCode: 'REFUND_PENDING_RECONCILIATION' });
    }

    const expectedRefundPaise = paymentDoc.gatewayAmountPaise != null ? paymentDoc.gatewayAmountPaise : rupeesToPaise(paymentDoc.amount, 'refundAmount', { allowZero: false });
    if (!refund?.id || refund.payment_id !== paymentDoc.razorpayPaymentId || refund.receipt !== receipt || refund.amount !== expectedRefundPaise || refund.currency !== 'INR') {
      return res.status(409).json({ success: false, message: 'Refund details require manual review. Do not initiate another refund.', errorCode: 'REFUND_DETAILS_MISMATCH' });
    }
    if (refund.status !== 'processed') {
      return res.status(202).json({ success: false, message: 'Refund has not been processed yet. Check again or contact an administrator.', errorCode: 'REFUND_PENDING_RECONCILIATION' });
    }

    const duplicate = await withMongoTransaction(async (session) => {
      const opts = { session };
      const current = await FeePayment.findById(paymentDoc._id, null, opts);
      if (current?.status === 'REFUNDED') return true;
      if (!current || current.status !== 'COMPLETED' || current.refundOperation?.receipt !== receipt) throw settlementError('Refund state changed. Manual review required.', 'REFUND_STATE_MISMATCH', 409);
      const sf = await StudentFee.findById(current.studentFeeId, null, opts);
      if (!sf) throw settlementError('Student fee not found. Refund requires manual review.', 'REFUND_FEE_MISSING', 409);
      const prev = { status: current.status, paidAmount: sf.paidAmount };
      current.status = 'REFUNDED';
      current.refundId = refund.id;
      current.refundedAmount = paiseToRupees(expectedRefundPaise);
      current.cancellationReason = current.refundOperation.reason;
      await current.save(opts);

      if (sf) {
        sf.paidAmount = Math.max(0, sf.paidAmount - current.amount);
        sf.pendingBalance = Math.max(0, sf.netPayable - sf.paidAmount);
        sf.status = sf.paidAmount > 0 ? 'PARTIAL' : 'PENDING';
        await sf.save(opts);
      }

      const receiptUpdate = await FeeReceipt.updateOne({ paymentId: paymentDoc._id }, { $set: { status: 'REFUNDED' } }, opts);
      if (receiptUpdate.matchedCount !== 1) throw settlementError('Receipt not found. Refund requires manual review.', 'REFUND_RECEIPT_MISSING', 409);

      await FinancialTransaction.create(
        [
          {
            transactionId: await generateTransactionIdAsync(),
            type: 'REFUND',
            direction: 'DEBIT',
            referenceModel: 'FeePayment',
            referenceId: paymentDoc._id,
            receiptNumber: paymentDoc.receiptNumber,
            studentId: paymentDoc.studentId,
            studentFeeId: paymentDoc.studentFeeId,
            amount: current.refundedAmount,
            paymentMethod: 'razorpay',
            paymentDate: new Date().toISOString().split('T')[0],
            gatewayOrderId: paymentDoc.razorpayOrderId,
            gatewayPaymentId: refund.id,
            remarks: current.refundOperation.reason,
            status: 'REFUNDED',
            processedBy: req.user._id || null,
          },
        ],
        opts
      );

      await recordAudit(
        req,
        {
          action: 'PAYMENT_REFUNDED',
          module: 'feePayments',
          entityType: 'feePayment',
          entityId: paymentDoc._id.toString(),
          recordReference: paymentDoc.receiptNumber,
          previousValues: prev,
          newValues: { status: 'REFUNDED', refundId: refund.id },
          reason: current.refundOperation.reason,
        },
        { session, strict: true }
      );
      return false;
    }, { requireTransaction: true });

    return res.json({ success: true, message: duplicate ? 'Refund already recorded.' : 'Refund processed successfully.', data: refund, duplicate });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, message: publicErrorMessage(error) });
  }
}

/**
 * Payment Reconciliation Endpoint
 * Fetches authoritative payment status from Razorpay and reconciles local records.
 * Handles cases where browser closed before /verify, network errors, or user returns later.
 */
async function reconcilePayment(req, res) {
  try {
    const { orderId } = req.params;
    if (!orderId) {
      return res.status(400).json({ success: false, message: 'orderId is required.' });
    }

    // Find the payment intent in our database
    let paymentDoc = null;
    if (isMongoConnected()) {
      paymentDoc = await FeePayment.findOne({ razorpayOrderId: orderId });
    } else {
      const snap = await db
        .collection(COLLECTIONS.FEE_PAYMENTS)
        .where('razorpayOrderId', '==', orderId)
        .get();
      if (!snap.empty) paymentDoc = { id: snap.docs[0].id, ...snap.docs[0].data() };
    }

    if (!paymentDoc) {
      return res.status(404).json({ success: false, message: 'Payment intent not found for this order.' });
    }

    // Ownership check for student role
    if (req.user.role === 'student' && !req.user.isOwner) {
      const ownerId = String(paymentDoc.studentId || paymentDoc.legacyStudentId || '');
      if (!req.user.studentId || ownerId !== String(req.user.studentId)) {
        await recordSecurityEvent(req, {
          action: 'UNAUTHORIZED_RECONCILE_ATTEMPT',
          status: 'DENIED',
          module: 'razorpay',
          reason: 'Student attempted to reconcile another student\'s payment.',
          details: { razorpayOrderId: orderId },
        });
        return res.status(403).json({
          success: false,
          message: 'Forbidden: You can only reconcile your own payments.',
          errorCode: 'FORBIDDEN_STUDENT_PAYMENT'
        });
      }
    }

    // If already completed, return existing record (idempotent)
    if (paymentDoc.status === 'COMPLETED') {
      let existingReceipt = null;
      if (isMongoConnected()) {
        existingReceipt = await FeeReceipt.findOne({ paymentId: paymentDoc._id });
      } else {
        const snap = await db
          .collection(COLLECTIONS.FEE_RECEIPTS)
          .where('paymentId', '==', paymentDoc._id || paymentDoc.id)
          .get();
        if (!snap.empty) existingReceipt = { id: snap.docs[0].id, ...snap.docs[0].data() };
      }
      return res.json({
        success: true,
        message: 'Payment already reconciled.',
        data: paymentDoc,
        receipt: existingReceipt?.toJSON?.() || existingReceipt || null,
        duplicate: true,
      });
    }

    // If no razorpayPaymentId yet, we need to fetch from Razorpay using the order
    let paymentId = paymentDoc.razorpayPaymentId;
    let paymentEntity = null;

    if (!paymentId) {
      // The order entity does not include payments; use the order-payments API.
      try {
        const payments = await fetchRazorpayOrderPayments(orderId);
        const candidate = payments.find(p => p.order_id === orderId && p.status === 'captured') ||
          payments.find(p => p.order_id === orderId && p.status === 'authorized') ||
          payments.find(p => p.order_id === orderId && ['created', 'pending'].includes(p.status)) ||
          payments.find(p => p.order_id === orderId && p.status === 'failed');
        if (candidate) paymentId = candidate.id;
      } catch (err) {
        const providerStatus = Number(err.statusCode || err.status || err.response?.status);
        console.warn('[Reconcile] Could not fetch order payments from Razorpay. Provider status:', Number.isInteger(providerStatus) && providerStatus > 0 ? providerStatus : 'unavailable');
        if (providerStatus === 429) {
          return res.status(503).json({ success: false, message: 'Razorpay is temporarily rate limiting requests. Wait a few minutes before checking again; do not pay again.', errorCode: 'RAZORPAY_RATE_LIMITED' });
        }
        if (providerStatus === 401 || providerStatus === 403) {
          return res.status(503).json({ success: false, message: 'Razorpay could not authenticate this request. Ask the administrator to check the configured API keys and mode.', errorCode: 'RAZORPAY_AUTH_UNAVAILABLE' });
        }
        if (providerStatus === 400 || providerStatus === 404) {
          return res.status(503).json({ success: false, message: 'Razorpay could not retrieve this order. Ask the administrator to check the order ID and the matching Razorpay account and mode; do not pay again.', errorCode: 'RAZORPAY_ORDER_UNAVAILABLE' });
        }
        return res.status(503).json({ success: false, message: 'Payment status could not be checked with Razorpay. Wait and try again; do not pay again.', errorCode: 'RECONCILE_RAZORPAY_UNAVAILABLE' });
      }
    }

    // If we have a paymentId, fetch the authoritative payment status
    if (paymentId) {
      try {
        paymentEntity = await fetchRazorpayPayment(paymentId);
      } catch (err) {
        const providerStatus = Number(err.statusCode || err.status || err.response?.status);
        console.warn('[Reconcile] Could not fetch payment from Razorpay. Provider status:', Number.isInteger(providerStatus) && providerStatus > 0 ? providerStatus : 'unavailable');
        return res.status(503).json({ success: false, message: 'Payment details could not be checked with Razorpay. Wait and try again; do not pay again.', errorCode: 'RECONCILE_RAZORPAY_UNAVAILABLE' });
      }
    }

    // If still no payment entity, check if order is paid (order.paid webhook equivalent)
    if (!paymentEntity) {
      try {
        const orderEntity = await fetchRazorpayOrder(orderId);
        if (orderEntity && orderEntity.status === 'paid') {
          // Order is paid but we don't have payment details - this shouldn't happen normally
          // but we can attempt to find payments for this order
          return res.json({
            success: false,
            message: 'Order shows as paid but payment details not available. Please contact support.',
            errorCode: 'RECONCILE_PAYMENT_NOT_FOUND',
            data: { orderId, orderStatus: orderEntity.status },
          });
        }
        if (orderEntity && orderEntity.status === 'created') {
          return res.json({
            success: false,
            message: 'Payment not yet completed. Order status: created.',
            errorCode: 'RECONCILE_PAYMENT_PENDING',
            data: { orderId, orderStatus: orderEntity.status },
          });
        }
        if (orderEntity && orderEntity.status === 'attempted') {
          return res.json({
            success: false,
            message: 'Payment was attempted but not completed. Order status: attempted.',
            errorCode: 'RECONCILE_PAYMENT_ATTEMPTED',
            data: { orderId, orderStatus: orderEntity.status },
          });
        }
      } catch (err) {
        const providerStatus = Number(err.statusCode || err.status || err.response?.status);
        console.warn('[Reconcile] Could not fetch order status from Razorpay. Provider status:', Number.isInteger(providerStatus) && providerStatus > 0 ? providerStatus : 'unavailable');
        if (providerStatus === 400 || providerStatus === 404) {
          return res.status(503).json({ success: false, message: 'Razorpay could not find this order with the configured account and mode. Ask the administrator to verify the order in the matching Razorpay dashboard; do not pay again.', errorCode: 'RAZORPAY_ORDER_UNAVAILABLE' });
        }
        return res.status(503).json({ success: false, message: 'Razorpay order status is temporarily unavailable. Wait and try again; do not pay again.', errorCode: 'RECONCILE_RAZORPAY_UNAVAILABLE' });
      }
    }

    // If we got a payment entity, check its status and reconcile
    if (paymentEntity) {
      const razorpayStatus = paymentEntity.status; // captured, authorized, failed, pending, refunded
      const razorpayPaymentId = paymentEntity.id;

      // Only reconcile if payment is captured (successful)
      if (razorpayStatus === 'captured') {
        // Verify the payment belongs to this order
        if (paymentEntity.order_id !== orderId) {
          return res.status(400).json({ success: false, message: 'Payment does not match order.' });
        }

        // Use existing settlement logic (idempotent)
        const result = await settleRazorpayOrder({
          orderId,
          paymentId: razorpayPaymentId,
          source: 'reconcile',
          req,
        });

        return res.json({
          success: true,
          message: result.duplicate ? 'Payment already reconciled.' : 'Payment reconciled and receipt generated.',
          data: result.payment,
          receipt: result.receipt,
          duplicate: result.duplicate,
        });
      }

      // Handle failed payment
      if (razorpayStatus === 'failed') {
        // Update local record to FAILED if not already completed
        if (isMongoConnected()) {
          await FeePayment.updateOne(
            { razorpayOrderId: orderId, status: { $in: ['CREATED', 'PENDING', 'FAILED'] } },
            { $set: { status: 'FAILED', remarks: `Payment failed: ${paymentEntity.error_description || 'Unknown error'}` } }
          );
        } else {
          const snap = await db.collection(COLLECTIONS.FEE_PAYMENTS).where('razorpayOrderId', '==', orderId).get();
          for (const d of snap.docs) {
            if (['CREATED', 'PENDING', 'FAILED'].includes(d.data().status)) {
              await db.collection(COLLECTIONS.FEE_PAYMENTS).doc(d.id).update({
                status: 'FAILED',
                remarks: `Payment failed: ${paymentEntity.error_description || 'Unknown error'}`,
                updatedAt: new Date().toISOString(),
              });
            }
          }
        }

        return res.json({
          success: false,
          message: 'Payment failed at gateway.',
          errorCode: 'RECONCILE_PAYMENT_FAILED',
          data: { orderId, paymentId: razorpayPaymentId, error: paymentEntity.error_description },
        });
      }

      // Handle authorized but not captured (should auto-capture within 5 days typically)
      if (razorpayStatus === 'authorized') {
        return res.json({
          success: false,
          message: 'Payment authorized but not yet captured. Will auto-capture or can be manually captured.',
          errorCode: 'RECONCILE_PAYMENT_AUTHORIZED',
          data: { orderId, paymentId: razorpayPaymentId, status: 'authorized' },
        });
      }

      // Other statuses (pending, refunded, etc.)
      return res.json({
        success: false,
        message: `Payment status: ${razorpayStatus}. No reconciliation action taken.`,
        errorCode: 'RECONCILE_PAYMENT_STATUS_OTHER',
        data: { orderId, paymentId: razorpayPaymentId, status: razorpayStatus },
      });
    }

    // If we couldn't determine status from Razorpay
    return res.status(503).json({
      success: false,
      message: 'Could not determine payment status from Razorpay. Please try again later or contact support.',
      errorCode: 'RECONCILE_RAZORPAY_UNAVAILABLE',
      data: { orderId },
    });
  } catch (error) {
    console.error('[Reconcile Payment Error]:', error);
    if (error.errorCode === 'PAYMENT_TRANSACTION_UNAVAILABLE') {
      return res.status(503).json({ success: false, message: 'Payment confirmation needs a MongoDB replica set. Contact the administrator; do not pay again.', errorCode: error.errorCode });
    }
    return res.status(error.statusCode || 500).json({ success: false, message: publicErrorMessage(error), errorCode: error.errorCode });
  }
}

module.exports = {
  getRazorpayConfigStatus,
  createOrder,
  verifyCheckoutPayment,
  handleWebhook,
  processRefund,
  settleRazorpayOrder,
  reconcilePayment,
};
