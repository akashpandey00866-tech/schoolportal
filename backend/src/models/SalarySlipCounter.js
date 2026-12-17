const mongoose = require('mongoose');
const { isMongoConnected } = require('../config/database');
const { db, COLLECTIONS } = require('../config/firebase');

/**
 * Salary Slip Counter Model
 * Provides atomic, persistent salary slip number generation using MongoDB's findOneAndUpdate with $inc
 * Falls back to localDb (Firestore emulation) when MongoDB is not connected
 */

const salarySlipCounterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true }, // e.g., 'SAL-2026'
    year: { type: Number, required: true },
    sequence: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

salarySlipCounterSchema.index({ _id: 1 }, { unique: true });

const SalarySlipCounter = mongoose.model('SalarySlipCounter', salarySlipCounterSchema);

/**
 * LocalDb fallback for atomic counter increment
 */
async function getNextSalarySlipNumberLocalDb(year = null) {
  const targetYear = year || new Date().getFullYear();
  const counterId = `SAL-${targetYear}`;
  const counterRef = db.collection(COLLECTIONS.COUNTERS || 'counters').doc(counterId);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(counterRef);
    let sequence = 0;
    if (snap.exists) {
      sequence = snap.data().sequence || 0;
    }
    sequence += 1;
    await tx.set(counterRef, {
      _id: counterId,
      year: targetYear,
      sequence,
      updatedAt: new Date().toISOString(),
    }, { merge: true });
    return `${counterId}-${String(sequence).padStart(6, '0')}`;
  });
}

/**
 * LocalDb fallback for initializing counter from existing data
 */
async function initializeSalarySlipCounterFromExistingLocalDb() {
  const currentYear = new Date().getFullYear();
  const counterId = `SAL-${currentYear}`;
  const counterRef = db.collection(COLLECTIONS.COUNTERS || 'counters').doc(counterId);

  // Get max salary slip number from existing StaffSalary records
  const salariesRef = db.collection(COLLECTIONS.STAFF_SALARIES);
  const snap = await salariesRef
    .where('receiptNumber', '>=', `SAL-${currentYear}-`)
    .where('receiptNumber', '<', `SAL-${currentYear}-~`)
    .orderBy('receiptNumber', 'desc')
    .limit(1)
    .get();

  let maxSequence = 0;
  if (!snap.empty) {
    const receiptNumber = snap.docs[0].data().receiptNumber;
    const match = receiptNumber.match(/^SAL-\d{4}-(\d{6})$/);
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
      year: currentYear,
      sequence: maxSequence,
      updatedAt: new Date().toISOString(),
    }, { merge: true });
  }

  return maxSequence;
}

/**
 * Atomically generate the next salary slip number for a given year
 * @param {number} year - The year for the salary slip (default: current year)
 * @returns {Promise<string>} - Formatted salary slip number (e.g., SAL-2026-000001)
 */
async function getNextSalarySlipNumber(year = null) {
  if (isMongoConnected()) {
    const targetYear = year || new Date().getFullYear();
    const counterId = `SAL-${targetYear}`;

    const counter = await SalarySlipCounter.findOneAndUpdate(
      { _id: counterId },
      { $inc: { sequence: 1 }, $setOnInsert: { year: targetYear } },
      { new: true, upsert: true, setDefaultsOnInsert: true, returnDocument: 'after' }
    );

    if (counter.sequence === 1) {
      await initializeSalarySlipCounterFromExisting();
      const updatedCounter = await SalarySlipCounter.findById(counterId);
      return `${counterId}-${String(updatedCounter.sequence).padStart(6, '0')}`;
    }

    return `${counterId}-${String(counter.sequence).padStart(6, '0')}`;
  } else {
    return getNextSalarySlipNumberLocalDb(year);
  }
}

/**
 * Initialize the counter from existing salary slips in the database
 * Only updates if the found max sequence is higher than current counter
 * @returns {Promise<number>} - The initialized sequence value
 */
async function initializeSalarySlipCounterFromExisting() {
  if (isMongoConnected()) {
    const StaffSalary = require('./StaffSalary');
    const currentYear = new Date().getFullYear();
    const counterId = `SAL-${currentYear}`;

    const maxSalary = await StaffSalary.findOne(
      { receiptNumber: { $regex: `^SAL-${currentYear}-` } },
      { receiptNumber: 1 },
      { sort: { receiptNumber: -1 } }
    );

    let maxSequence = 0;
    if (maxSalary && maxSalary.receiptNumber) {
      const match = maxSalary.receiptNumber.match(/^SAL-\d{4}-(\d{6})$/);
      if (match) {
        maxSequence = parseInt(match[1], 10);
      }
    }

    const currentCounter = await SalarySlipCounter.findById(counterId);
    const currentSequence = currentCounter ? currentCounter.sequence : 0;

    if (maxSequence > currentSequence) {
      await SalarySlipCounter.findOneAndUpdate(
        { _id: counterId },
        { $set: { sequence: maxSequence, year: currentYear } },
        { upsert: true, new: true }
      );
    }

    return maxSequence;
  } else {
    return initializeSalarySlipCounterFromExistingLocalDb();
  }
}

/**
 * Get current sequence value without incrementing
 * @param {number} year - The year to check
 * @returns {Promise<number>} - Current sequence value
 */
async function getCurrentSalarySlipSequence(year = null) {
  if (isMongoConnected()) {
    const targetYear = year || new Date().getFullYear();
    const counterId = `SAL-${targetYear}`;
    const counter = await SalarySlipCounter.findById(counterId);
    return counter ? counter.sequence : 0;
  } else {
    const targetYear = year || new Date().getFullYear();
    const counterId = `SAL-${targetYear}`;
    const counterRef = db.collection(COLLECTIONS.COUNTERS || 'counters').doc(counterId);
    const snap = await counterRef.get();
    return snap.exists ? (snap.data().sequence || 0) : 0;
  }
}

/**
 * Reset counter (for testing only)
 * @param {number} year - The year to reset
 */
async function resetSalarySlipCounter(year = null) {
  if (isMongoConnected()) {
    const targetYear = year || new Date().getFullYear();
    const counterId = `SAL-${targetYear}`;
    await SalarySlipCounter.findByIdAndDelete(counterId);
  } else {
    const targetYear = year || new Date().getFullYear();
    const counterId = `SAL-${targetYear}`;
    await db.collection(COLLECTIONS.COUNTERS || 'counters').doc(counterId).delete();
  }
}

module.exports = {
  SalarySlipCounter,
  getNextSalarySlipNumber,
  initializeSalarySlipCounterFromExisting,
  getCurrentSalarySlipSequence,
  resetSalarySlipCounter,
};