const mongoose = require('mongoose');
const { isMongoConnected } = require('../config/database');
const { db, COLLECTIONS } = require('../config/firebase');

/**
 * Transaction Counter Model
 * Provides atomic, persistent transaction ID generation using MongoDB's findOneAndUpdate with $inc
 * Falls back to localDb (Firestore emulation) when MongoDB is not connected
 *
 * Format: TXN-YYYY-NNNNNN
 * Example: TXN-2026-000001
 */

const transactionCounterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true }, // e.g., 'TXN-2026'
    year: { type: Number, required: true },
    sequence: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

const TransactionCounter = mongoose.model('TransactionCounter', transactionCounterSchema);

/**
 * LocalDb fallback for atomic counter increment
 */
async function getNextTransactionIdLocalDb(year = null) {
  const targetYear = year || new Date().getFullYear();
  const counterId = `TXN-${targetYear}`;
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
async function initializeTransactionCounterFromExistingLocalDb() {
  const currentYear = new Date().getFullYear();
  const counterId = `TXN-${currentYear}`;
  const counterRef = db.collection(COLLECTIONS.COUNTERS || 'counters').doc(counterId);

  // Get max transaction ID from existing FinancialTransaction records
  const transactionsRef = db.collection(COLLECTIONS.FINANCIAL_TRANSACTIONS);
  const snap = await transactionsRef
    .where('transactionId', '>=', `TXN-${currentYear}-`)
    .where('transactionId', '<', `TXN-${currentYear}-~`)
    .orderBy('transactionId', 'desc')
    .limit(1)
    .get();

  let maxSequence = 0;
  if (!snap.empty) {
    const transactionId = snap.docs[0].data().transactionId;
    const match = transactionId.match(/^TXN-\d{4}-(\d{6})$/);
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
 * Atomically generate the next transaction ID for a given year
 * Uses MongoDB's findOneAndUpdate with $inc for atomic increment
 * Falls back to localDb transaction when MongoDB is not connected
 * Ensures counter is initialized from existing data on first use
 * @param {number} year - The year for the transaction (default: current year)
 * @returns {Promise<string>} - Formatted transaction ID (e.g., TXN-2026-000001)
 */
async function getNextTransactionId(year = null) {
  if (isMongoConnected()) {
    const targetYear = year || new Date().getFullYear();
    const counterId = `TXN-${targetYear}`;

    const counter = await TransactionCounter.findOneAndUpdate(
      { _id: counterId },
      { $inc: { sequence: 1 }, $setOnInsert: { year: targetYear } },
      { new: true, upsert: true, setDefaultsOnInsert: true, returnDocument: 'after' }
    );

    // If this is a fresh counter (sequence === 1 and not initialized from existing), initialize from existing data
    if (counter.sequence === 1) {
      await initializeTransactionCounterFromExisting();
      const updatedCounter = await TransactionCounter.findById(counterId);
      return `${counterId}-${String(updatedCounter.sequence).padStart(6, '0')}`;
    }

    return `${counterId}-${String(counter.sequence).padStart(6, '0')}`;
  } else {
    // localDb fallback
    return getNextTransactionIdLocalDb(year);
  }
}

/**
 * Initialize the counter from existing transactions in the database
 * Only updates if the found max sequence is higher than current counter
 * @returns {Promise<number>} - The initialized sequence value
 */
async function initializeTransactionCounterFromExisting() {
  if (isMongoConnected()) {
    const FinancialTransaction = require('./FinancialTransaction');
    const currentYear = new Date().getFullYear();
    const counterId = `TXN-${currentYear}`;

    const maxTransaction = await FinancialTransaction.findOne(
      { transactionId: { $regex: `^TXN-${currentYear}-` } },
      { transactionId: 1 },
      { sort: { transactionId: -1 } }
    );

    let maxSequence = 0;
    if (maxTransaction && maxTransaction.transactionId) {
      const match = maxTransaction.transactionId.match(/^TXN-\d{4}-(\d{6})$/);
      if (match) {
        maxSequence = parseInt(match[1], 10);
      }
    }

    const currentCounter = await TransactionCounter.findById(counterId);
    const currentSequence = currentCounter ? currentCounter.sequence : 0;

    // Only update if maxSequence from existing data is higher than current counter
    if (maxSequence > currentSequence) {
      await TransactionCounter.findOneAndUpdate(
        { _id: counterId },
        { $set: { sequence: maxSequence, year: currentYear } },
        { upsert: true, new: true }
      );
    }

    return maxSequence;
  } else {
    // localDb fallback
    return initializeTransactionCounterFromExistingLocalDb();
  }
}

/**
 * Get current sequence value without incrementing (for debugging/monitoring)
 * @param {number} year - The year to check
 * @returns {Promise<number>} - Current sequence value
 */
async function getCurrentTransactionSequence(year = null) {
  if (isMongoConnected()) {
    const targetYear = year || new Date().getFullYear();
    const counterId = `TXN-${targetYear}`;
    const counter = await TransactionCounter.findById(counterId);
    return counter ? counter.sequence : 0;
  } else {
    // localDb fallback
    const targetYear = year || new Date().getFullYear();
    const counterId = `TXN-${targetYear}`;
    const counterRef = db.collection(COLLECTIONS.COUNTERS || 'counters').doc(counterId);
    const snap = await counterRef.get();
    return snap.exists ? (snap.data().sequence || 0) : 0;
  }
}

/**
 * Reset counter (for testing only - never use in production)
 * @param {number} year - The year to reset
 */
async function resetTransactionCounter(year = null) {
  if (isMongoConnected()) {
    const targetYear = year || new Date().getFullYear();
    const counterId = `TXN-${targetYear}`;
    await TransactionCounter.findByIdAndDelete(counterId);
  } else {
    // localDb fallback
    const targetYear = year || new Date().getFullYear();
    const counterId = `TXN-${targetYear}`;
    await db.collection(COLLECTIONS.COUNTERS || 'counters').doc(counterId).delete();
  }
}

module.exports = {
  TransactionCounter,
  getNextTransactionId,
  initializeTransactionCounterFromExisting,
  getCurrentTransactionSequence,
  resetTransactionCounter,
};