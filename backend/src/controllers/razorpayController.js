const config = require('../config/env');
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
} = require('../services/razorpayService');
const {
  generateReceiptNumber,
  generateTransactionId,
} = require('../services/accountsCalculationService');
const { recordAudit, recordSecurityEvent } = require('../services/auditService');

async function getRazorpayConfigStatus(req, res) {
  return res.json({
    success: true,
    data: {
      configured: isRazorpayConfigured(),
      keyId: isRazorpayConfigured() ? config.razorpay.keyId : null,
      mode: config.razorpay.keyId?.startsWith('rzp_live_') ? 'live' : 'test',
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
    const { studentFeeId, amount } = req.body;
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

    const pendingBalance = Math.max(0, Number(sf.netPayable || 0) - Number(sf.paidAmount || 0));
    if (pendingBalance <= 0) {
      return res.status(400).json({ success: false, message: 'Fee balance is already settled.' });
    }

    const requestedAmount = amount !== undefined ? Number(amount) : pendingBalance;
    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0 || requestedAmount > pendingBalance) {
      return res.status(400).json({
        success: false,
        message: `Amount must be > 0 and <= pending balance (${pendingBalance}).`,
      });
    }

    const receiptNumber = generateReceiptNumber();
    const transactionId = generateTransactionId();
    const order = await createRazorpayOrder({
      amountInRupees: requestedAmount,
      receipt: receiptNumber,
      notes: {
        studentFeeId: String(sf.id || sf._id),
        studentId: String(sf.studentId || sf.legacyStudentId || ''),
        initiatedBy: user.uid,
      },
    });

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

    if (isMongoConnected()) {
      await FeePayment.create(intentPayload);
    } else {
      await db.collection(COLLECTIONS.FEE_PAYMENTS).add({
        ...intentPayload,
        createdAt: new Date().toISOString(),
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
        amountInRupees: requestedAmount,
        currency: order.currency,
        keyId: config.razorpay.keyId,
        receiptNumber,
        studentName: sf.studentName,
        studentEnrollment: sf.studentEnrollment,
      },
    });
  } catch (error) {
    const status = error.statusCode || 500;
    return res.status(status).json({
      success: false,
      message: error.message,
      errorCode: error.errorCode || 'RAZORPAY_ORDER_ERROR',
    });
  }
}

/**
 * Idempotent settlement shared by /verify and /webhooks/razorpay
 */
async function settleRazorpayOrder({ orderId, paymentId, source, req = null }) {
  if (isMongoConnected()) {
    return withMongoTransaction(async (session) => {
      const opts = session ? { session } : {};
      const paymentDoc = await FeePayment.findOne({ razorpayOrderId: orderId }, null, opts);
      if (!paymentDoc) {
        const err = new Error(`Payment intent not found for Razorpay order ${orderId}`);
        err.statusCode = 404;
        throw err;
      }

      if (paymentDoc.status === 'COMPLETED') {
        const existingReceipt = await FeeReceipt.findOne({ paymentId: paymentDoc._id }, null, opts);
        return { duplicate: true, payment: paymentDoc.toJSON(), receipt: existingReceipt?.toJSON() || null };
      }

      const sf = await StudentFee.findById(paymentDoc.studentFeeId, null, opts);
      if (!sf) {
        const err = new Error('Associated StudentFee record not found.');
        err.statusCode = 404;
        throw err;
      }

      const prevSnapshot = { paidAmount: sf.paidAmount, pendingBalance: sf.pendingBalance, status: sf.status };
      const newPaidAmount = Number(sf.paidAmount || 0) + Number(paymentDoc.amount);
      const newPendingBalance = Math.max(0, Number(sf.netPayable || 0) - newPaidAmount);
      const newStatus = newPaidAmount >= sf.netPayable ? 'PAID' : 'PARTIAL';

      paymentDoc.razorpayPaymentId = paymentId;
      paymentDoc.razorpaySignatureVerified = true;
      paymentDoc.transactionRef = paymentId;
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
            amount: paymentDoc.amount,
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
            amount: paymentDoc.amount,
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
          details: { source, orderId, paymentId, amount: paymentDoc.amount },
        },
        { session, strict: true }
      );

      return { duplicate: false, payment: paymentDoc.toJSON(), receipt: receiptDoc.toJSON() };
    });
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

    const sfRef = db.collection(COLLECTIONS.STUDENT_FEES).doc(pData.studentFeeId);
    const sfSnap = await tx.get(sfRef);
    if (!sfSnap.exists) {
      const err = new Error('Associated StudentFee record not found.');
      err.statusCode = 404;
      throw err;
    }
    const sf = sfSnap.data();
    const newPaidAmount = Number(sf.paidAmount || 0) + Number(pData.amount);
    const newPendingBalance = Math.max(0, Number(sf.netPayable || 0) - newPaidAmount);
    const newStatus = newPaidAmount >= sf.netPayable ? 'PAID' : 'PARTIAL';

    const updatedPayment = {
      ...pData,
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
    await tx.set(db.collection(COLLECTIONS.TRANSACTIONS).doc(), {
      transactionId: pData.transactionId,
      receiptNumber: pData.receiptNumber,
      type: 'FEE_PAYMENT',
      direction: 'CREDIT',
      studentId: pData.studentId,
      studentFeeId: pData.studentFeeId,
      amount: pData.amount,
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
      details: { source, orderId, paymentId },
    });

    const receiptObj = {
      receiptNumber: pData.receiptNumber,
      paymentId: pDoc.id,
      studentFeeId: pData.studentFeeId,
      studentId: pData.studentId,
      studentName: pData.studentName,
      studentEnrollment: pData.studentEnrollment,
      amount: pData.amount,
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
    const status = error.statusCode || 500;
    return res.status(status).json({ success: false, message: error.message });
  }
}

/**
 * Step 3: Webhook endpoint (raw body HMAC signature check + replay protection)
 */
async function handleWebhook(req, res) {
  try {
    const signature = req.headers['x-razorpay-signature'];
    const rawBody = req.rawBody || (Buffer.isBuffer(req.body) ? req.body : JSON.stringify(req.body));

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
    const eventId = event?.id; // Razorpay event ID for idempotency
    const paymentEntity = event?.payload?.payment?.entity;

    // Replay protection: check if we've already processed this event
    if (eventId && isMongoConnected()) {
      const { WebhookEvent } = require('../models');
      try {
        // Try to create a record - will fail if duplicate (unique index)
        await WebhookEvent.create({
          provider: 'razorpay',
          eventId,
          eventType: eventName,
          payload: event,
          processed: false,
        });
      } catch (err) {
        if (err.code === 11000) {
          // Duplicate event - already processed
          console.log(`[Webhook] Duplicate event received: ${eventId}, skipping`);
          return res.json({ success: true, received: true, duplicate: true });
        }
        throw err;
      }
    }

    if ((eventName === 'payment.captured' || eventName === 'order.paid') && paymentEntity) {
      const orderId = paymentEntity.order_id;
      const paymentId = paymentEntity.id;
      if (orderId && paymentId) {
        await settleRazorpayOrder({ orderId, paymentId, source: `webhook:${eventName}`, req });
      }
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
          
          // Update payment status
          if (isMongoConnected()) {
            await FeePayment.updateOne(
              { razorpayOrderId: orderId, status: { $ne: 'COMPLETED' } },
              { $set: { status: 'FAILED', remarks: `${errCode}: ${errDesc}` } }
            );
          } else {
            const snap = await db.collection(COLLECTIONS.FEE_PAYMENTS).where('razorpayOrderId', '==', orderId).get();
            for (const d of snap.docs) {
              if (d.data().status !== 'COMPLETED') {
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
        { $set: { processed: true, processedAt: new Date() } }
      ).catch(() => {}); // Best effort
    }

    return res.json({ success: true, received: true });
  } catch (error) {
    // Mark webhook event as failed
    if (eventId && isMongoConnected()) {
      const { WebhookEvent } = require('../models');
      await WebhookEvent.updateOne(
        { provider: 'razorpay', eventId },
        { $set: { processed: true, processedAt: new Date(), processingError: error.message } }
      ).catch(() => {});
    }
    console.error('[Razorpay Webhook Error]:', error);
    return res.status(500).json({ success: false, message: 'Webhook processing error.' });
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
    if (paymentDoc.status !== 'COMPLETED' || !paymentDoc.razorpayPaymentId) {
      return res.status(400).json({ success: false, message: 'Only completed Razorpay payments can be refunded here.' });
    }

    const refund = await refundRazorpayPayment({
      paymentId: paymentDoc.razorpayPaymentId,
      amountInRupees: paymentDoc.amount,
      notes: { reason, refundedBy: req.user.uid },
    });

    await withMongoTransaction(async (session) => {
      const opts = session ? { session } : {};
      const sf = await StudentFee.findById(paymentDoc.studentFeeId, null, opts);
      const prev = { status: paymentDoc.status, paidAmount: sf?.paidAmount };
      paymentDoc.status = 'REFUNDED';
      paymentDoc.refundId = refund.id;
      paymentDoc.refundedAmount = paymentDoc.amount;
      paymentDoc.cancellationReason = reason;
      await paymentDoc.save(opts);

      if (sf) {
        sf.paidAmount = Math.max(0, sf.paidAmount - paymentDoc.amount);
        sf.pendingBalance = Math.max(0, sf.netPayable - sf.paidAmount);
        sf.status = sf.paidAmount > 0 ? 'PARTIAL' : 'PENDING';
        await sf.save(opts);
      }

      await FeeReceipt.updateOne({ paymentId: paymentDoc._id }, { $set: { status: 'REFUNDED' } }, opts);

      await FinancialTransaction.create(
        [
          {
            transactionId: generateTransactionId(),
            type: 'REFUND',
            direction: 'DEBIT',
            referenceModel: 'FeePayment',
            referenceId: paymentDoc._id,
            receiptNumber: paymentDoc.receiptNumber,
            studentId: paymentDoc.studentId,
            studentFeeId: paymentDoc.studentFeeId,
            amount: paymentDoc.amount,
            paymentMethod: 'razorpay',
            paymentDate: new Date().toISOString().split('T')[0],
            gatewayOrderId: paymentDoc.razorpayOrderId,
            gatewayPaymentId: refund.id,
            remarks: reason,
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
          reason,
        },
        { session, strict: true }
      );
    });

    return res.json({ success: true, message: 'Refund processed successfully.', data: refund });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getRazorpayConfigStatus,
  createOrder,
  verifyCheckoutPayment,
  handleWebhook,
  processRefund,
  settleRazorpayOrder,
};
