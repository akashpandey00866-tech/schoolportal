const mongoose = require('mongoose');
const { isMongoConnected } = require('../config/database');
const { db, COLLECTIONS } = require('../config/firebase');

/**
 * Receipt Counter Model
 * Provides atomic, persistent receipt number generation using MongoDB's findOneAndUpdate with $inc
 * Persists across application restarts and handles concurrent requests safely
 * Falls back to localDb (Firestore emulation) when MongoDB is not connected
 *
 * New Format: ENROLLMENT-NAME-FINANCIAL_YEAR-SEQUENCE
 * Example: ENR2025001-AKASH-2026-27-001
 */

const receiptCounterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true }, // e.g., 'ENR2025001-AKASH-2026-27'
    enrollmentNumber: { type: String, required: true },
    studentName: { type: String, required: true },
    financialYear: { type: String, required: true }, // e.g., '2026-27'
    sequence: { type: Number, default: 0 },
    initialized: { type: Boolean, default: false },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

const ReceiptCounter = mongoose.model('ReceiptCounter', receiptCounterSchema);

/**
 * Sanitize student name for receipt number
 * Removes special characters, limits length, converts to uppercase
 */
function sanitizeNameForReceipt(name) {
  if (!name) return 'STUDENT';
  return String(name)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 20) || 'STUDENT';
}

/**
 * Sanitize enrollment number for receipt number
 */
function sanitizeEnrollmentForReceipt(enrollment) {
  if (!enrollment) return 'ENR000000';
  return String(enrollment)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 15) || 'ENR000000';
}

/**
 * Generate financial year string (e.g., "2026-27")
 */
function getFinancialYear(date = new Date()) {
  const year = date.getFullYear();
  const month = date.getMonth() + 1; // 1-12
  // Financial year starts in April (month 4)
  if (month >= 4) {
    return `${year}-${String(year + 1).slice(-2)}`;
  } else {
    return `${year - 1}-${String(year).slice(-2)}`;
  }
}

/**
 * Build the counter ID from student data
 */
function buildCounterId(enrollmentNumber, studentName, financialYear) {
  const sanitizedEnrollment = sanitizeEnrollmentForReceipt(enrollmentNumber);
  const sanitizedName = sanitizeNameForReceipt(studentName);
  return `${sanitizedEnrollment}-${sanitizedName}-${financialYear}`;
}

/**
 * LocalDb fallback for atomic counter increment
 * Uses Firestore transaction for atomicity in localDb mode
 */
async function getNextReceiptNumberLocalDb(studentFeeDoc) {
  const enrollmentNumber = studentFeeDoc.studentEnrollment || 'ENR000000';
  const studentName = studentFeeDoc.studentName || 'STUDENT';
  const financialYear = getFinancialYear();
  const counterId = buildCounterId(enrollmentNumber, studentName, financialYear);

  const counterRef = db.collection(COLLECTIONS.COUNTERS || 'counters').doc(counterId);

  // Use transaction for atomicity
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(counterRef);
    let sequence = 0;
    if (snap.exists) {
      sequence = snap.data().sequence || 0;
    }
    sequence += 1;
    await tx.set(counterRef, {
      _id: counterId,
      enrollmentNumber: sanitizeEnrollmentForReceipt(enrollmentNumber),
      studentName: sanitizeNameForReceipt(studentName),
      financialYear,
      sequence,
      initialized: true,
      updatedAt: new Date().toISOString(),
    }, { merge: true });
    return `${counterId}-${String(sequence).padStart(3, '0')}`;
  });
}

/**
 * LocalDb fallback for initializing counter from existing data
 */
async function initializeReceiptCounterFromExistingLocalDb(studentFeeDoc) {
  const enrollmentNumber = studentFeeDoc.studentEnrollment || 'ENR000000';
  const studentName = studentFeeDoc.studentName || 'STUDENT';
  const financialYear = getFinancialYear();
  const counterId = buildCounterId(enrollmentNumber, studentName, financialYear);
  const counterRef = db.collection(COLLECTIONS.COUNTERS || 'counters').doc(counterId);

  // Get max receipt number from existing FeePayment records for this student/year
  const paymentsRef = db.collection(COLLECTIONS.FEE_PAYMENTS);
  const prefix = `${counterId}-`;
  const snap = await paymentsRef
    .where('receiptNumber', '>=', prefix)
    .where('receiptNumber', '<', prefix + '~')
    .orderBy('receiptNumber', 'desc')
    .limit(1)
    .get();

  let maxSequence = 0;
  if (!snap.empty) {
    const receiptNumber = snap.docs[0].data().receiptNumber;
    const match = receiptNumber.match(new RegExp(`^${counterId.replace(/[-]/g, '\\-')}-(\\d{3,})$`));
    if (match) {
      maxSequence = parseInt(match[1], 10);
    }
  }

  // Get current counter
  const counterSnap = await counterRef.get();
  const currentSequence = counterSnap.exists ? (counterSnap.data().sequence || 0) : 0;

  // Only update if maxSequence from existing data is higher
  if (maxSequence > currentSequence) {
    await counterRef.set({
      _id: counterId,
      enrollmentNumber: sanitizeEnrollmentForReceipt(enrollmentNumber),
      studentName: sanitizeNameForReceipt(studentName),
      financialYear,
      sequence: maxSequence,
      initialized: true,
      updatedAt: new Date().toISOString(),
    }, { merge: true });
  }

  return maxSequence;
}

/**
 * Atomically generate the next receipt number for a student fee
 * Uses MongoDB's findOneAndUpdate with $inc for atomic increment
 * Falls back to localDb transaction when MongoDB is not connected
 * Ensures counter is initialized from existing data on first use
 * @param {Object} studentFeeDoc - StudentFee document with studentEnrollment and studentName
 * @returns {Promise<string>} - Formatted receipt number (e.g., ENR2025001-AKASH-2026-27-001)
 */
async function getNextReceiptNumber(studentFeeDoc) {
  if (!studentFeeDoc) {
    throw new Error('StudentFee document is required for receipt number generation');
  }

  const enrollmentNumber = studentFeeDoc.studentEnrollment || 'ENR000000';
  const studentName = studentFeeDoc.studentName || 'STUDENT';
  const financialYear = getFinancialYear();
  const counterId = buildCounterId(enrollmentNumber, studentName, financialYear);

  if (isMongoConnected()) {
    // Atomically increment and initialize in a single operation
    // Uses findOneAndUpdate with atomic operators
    const counter = await ReceiptCounter.findOneAndUpdate(
      { _id: counterId },
      {
        $inc: { sequence: 1 },
        $setOnInsert: {
          enrollmentNumber: sanitizeEnrollmentForReceipt(enrollmentNumber),
          studentName: sanitizeNameForReceipt(studentName),
          financialYear,
          initialized: false
        }
      },
      { new: true, upsert: true }
    );

    // If this is a fresh counter (not initialized), initialize from existing data
    if (!counter.initialized) {
      const updated = await initializeAndGetCounter(counterId, studentFeeDoc, financialYear);
      return `${counterId}-${String(updated.sequence).padStart(3, '0')}`;
    }

    // Format: ENROLLMENT-NAME-FINANCIAL_YEAR-NNN (3 digits minimum, zero-padded)
    return `${counterId}-${String(counter.sequence).padStart(3, '0')}`;
  } else {
    // localDb fallback
    return getNextReceiptNumberLocalDb(studentFeeDoc);
  }
}

/**
 * Atomically initialize counter from existing data and increment
 * Uses findOneAndUpdate with $max for atomic read-modify-write
 * @param {string} counterId - The counter document ID (e.g., 'ENR2025001-AKASH-2026-27')
 * @param {Object} studentFeeDoc - StudentFee document
 * @param {string} financialYear - Financial year string
 * @returns {Promise<Object>} - The updated counter document
 */
async function initializeAndGetCounter(counterId, studentFeeDoc, financialYear) {
  if (isMongoConnected()) {
    const FeePayment = require('./FeePayment');

    // Find max existing sequence for this counter
    const maxReceipt = await FeePayment.findOne(
      { receiptNumber: { $regex: `^${counterId.replace(/[-]/g, '\\-')}-` } },
      { receiptNumber: 1 },
      { sort: { receiptNumber: -1 } }
    );

    let maxSequence = 0;
    if (maxReceipt && maxReceipt.receiptNumber) {
      const match = maxReceipt.receiptNumber.match(new RegExp(`^${counterId.replace(/[-]/g, '\\-')}-(\\d{3,})$`));
      if (match) {
        maxSequence = parseInt(match[1], 10);
      }
    }

    // Atomically update counter: set sequence to max(maxSequence, currentSequence) + 1, mark initialized
    // Using aggregation pipeline for atomic read-modify-write; requires updatePipeline: true
    const counter = await ReceiptCounter.findOneAndUpdate(
      { _id: counterId },
      [
        {
          $set: {
            sequence: { $add: [{ $max: ['$sequence', maxSequence] }, 1] },
            initialized: true,
            enrollmentNumber: sanitizeEnrollmentForReceipt(studentFeeDoc.studentEnrollment),
            studentName: sanitizeNameForReceipt(studentFeeDoc.studentName),
            financialYear
          }
        }
      ],
      { new: true, upsert: true, returnDocument: 'after', updatePipeline: true }
    );

    return counter;
  } else {
    // localDb fallback - use transaction for atomicity
    return db.runTransaction(async (tx) => {
      const counterRef = db.collection(COLLECTIONS.COUNTERS || 'counters').doc(counterId);

      // Get max from existing payments
      const paymentsRef = db.collection(COLLECTIONS.FEE_PAYMENTS);
      const snap = await tx.get(
        paymentsRef
          .where('receiptNumber', '>=', `${counterId}-`)
          .where('receiptNumber', '<', `${counterId}-~`)
          .orderBy('receiptNumber', 'desc')
          .limit(1)
      );

      let maxSequence = 0;
      if (!snap.empty) {
        const receiptNumber = snap.docs[0].data().receiptNumber;
        const match = receiptNumber.match(new RegExp(`^${counterId.replace(/[-]/g, '\\-')}-(\\d{3,})$`));
        if (match) maxSequence = parseInt(match[1], 10);
      }

      // Get current counter
      const counterSnap = await tx.get(counterRef);
      const currentSequence = counterSnap.exists ? (counterSnap.data().sequence || 0) : 0;
      const newSequence = Math.max(currentSequence, maxSequence) + 1;

      // Update counter
      await tx.set(counterRef, {
        _id: counterId,
        enrollmentNumber: sanitizeEnrollmentForReceipt(studentFeeDoc.studentEnrollment),
        studentName: sanitizeNameForReceipt(studentFeeDoc.studentName),
        financialYear,
        sequence: newSequence,
        initialized: true,
        updatedAt: new Date().toISOString(),
      }, { merge: true });

      return { _id: counterId, sequence: newSequence, initialized: true, financialYear };
    });
  }
}

/**
 * Initialize the counter from existing receipts in the database
 * Should be run once during migration or application startup
 * Only updates if the found max sequence is higher than current counter
 * @param {Object} studentFeeDoc - StudentFee document
 * @returns {Promise<number>} - The initialized sequence value
 */
async function initializeReceiptCounterFromExisting(studentFeeDoc) {
  if (!studentFeeDoc) return 0;

  const enrollmentNumber = studentFeeDoc.studentEnrollment || 'ENR000000';
  const studentName = studentFeeDoc.studentName || 'STUDENT';
  const financialYear = getFinancialYear();
  const counterId = buildCounterId(enrollmentNumber, studentName, financialYear);

  if (isMongoConnected()) {
    const FeePayment = require('./FeePayment');

    // Find the maximum sequence number from existing receipts for this student/year
    const maxReceipt = await FeePayment.findOne(
      { receiptNumber: { $regex: `^${counterId.replace(/[-]/g, '\\-')}-` } },
      { receiptNumber: 1 },
      { sort: { receiptNumber: -1 } }
    );

    let maxSequence = 0;
    if (maxReceipt && maxReceipt.receiptNumber) {
      const match = maxReceipt.receiptNumber.match(new RegExp(`^${counterId.replace(/[-]/g, '\\-')}-(\\d{3,})$`));
      if (match) {
        maxSequence = parseInt(match[1], 10);
      }
    }

    // Get current counter value
    const currentCounter = await ReceiptCounter.findById(counterId);
    const currentSequence = currentCounter ? currentCounter.sequence : 0;

    // Only update if maxSequence from existing data is higher than current counter
    if (maxSequence > currentSequence) {
      await ReceiptCounter.findOneAndUpdate(
        { _id: counterId },
        {
          $set: {
            sequence: maxSequence,
            enrollmentNumber: sanitizeEnrollmentForReceipt(enrollmentNumber),
            studentName: sanitizeNameForReceipt(studentName),
            financialYear,
            initialized: true
          }
        },
        { upsert: true, new: true }
      );
    }

    return maxSequence;
  } else {
    // localDb fallback
    return initializeReceiptCounterFromExistingLocalDb(studentFeeDoc);
  }
}

/**
 * Get current sequence value without incrementing (for debugging/monitoring)
 * @param {Object} studentFeeDoc - StudentFee document
 * @returns {Promise<number>} - Current sequence value
 */
async function getCurrentSequence(studentFeeDoc) {
  if (!studentFeeDoc) return 0;

  const enrollmentNumber = studentFeeDoc.studentEnrollment || 'ENR000000';
  const studentName = studentFeeDoc.studentName || 'STUDENT';
  const financialYear = getFinancialYear();
  const counterId = buildCounterId(enrollmentNumber, studentName, financialYear);

  if (isMongoConnected()) {
    const counter = await ReceiptCounter.findById(counterId);
    return counter ? counter.sequence : 0;
  } else {
    // localDb fallback
    const counterRef = db.collection(COLLECTIONS.COUNTERS || 'counters').doc(counterId);
    const snap = await counterRef.get();
    return snap.exists ? (snap.data().sequence || 0) : 0;
  }
}

/**
 * Reset counter (for testing only - never use in production)
 * @param {Object} studentFeeDoc - StudentFee document
 */
async function resetReceiptCounter(studentFeeDoc) {
  if (!studentFeeDoc) return;

  const enrollmentNumber = studentFeeDoc.studentEnrollment || 'ENR000000';
  const studentName = studentFeeDoc.studentName || 'STUDENT';
  const financialYear = getFinancialYear();
  const counterId = buildCounterId(enrollmentNumber, studentName, financialYear);

  if (isMongoConnected()) {
    await ReceiptCounter.findByIdAndDelete(counterId);
  } else {
    // localDb fallback
    await db.collection(COLLECTIONS.COUNTERS || 'counters').doc(counterId).delete();
  }
}

/**
 * Validate receipt number format
 * @param {string} receiptNumber - Receipt number to validate
 * @returns {boolean} - True if valid format
 */
function validateReceiptNumber(receiptNumber) {
  if (!receiptNumber || typeof receiptNumber !== 'string') return false;
  // Format: ENROLLMENT-NAME-FINANCIAL_YEAR-SEQUENCE
  // ENROLLMENT: alphanumeric, max 15 chars
  // NAME: alphanumeric, max 20 chars
  // FINANCIAL_YEAR: YYYY-YY format
  // SEQUENCE: 3+ digits
  const pattern = /^[A-Z0-9]{1,15}-[A-Z0-9]{1,20}-\d{4}-\d{2}-\d{3,}$/;
  return pattern.test(receiptNumber);
}

module.exports = {
  ReceiptCounter,
  getNextReceiptNumber,
  initializeReceiptCounterFromExisting,
  getCurrentSequence,
  resetReceiptCounter,
  validateReceiptNumber,
  buildCounterId,
  sanitizeNameForReceipt,
  sanitizeEnrollmentForReceipt,
  getFinancialYear,
};