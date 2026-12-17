const mongoose = require('mongoose');
const { isMongoConnected } = require('../config/database');
const { db, COLLECTIONS } = require('../config/firebase');

/**
 * Expense Counter Model
 * Provides atomic, persistent expense number generation using MongoDB's findOneAndUpdate with $inc
 * Falls back to localDb (Firestore emulation) when MongoDB is not connected
 */

const expenseCounterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true }, // e.g., 'EXP-2026'
    year: { type: Number, required: true },
    sequence: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

expenseCounterSchema.index({ _id: 1 }, { unique: true });

const ExpenseCounter = mongoose.model('ExpenseCounter', expenseCounterSchema);

/**
 * LocalDb fallback for atomic counter increment
 */
async function getNextExpenseNumberLocalDb(year = null) {
  const targetYear = year || new Date().getFullYear();
  const counterId = `EXP-${targetYear}`;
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
async function initializeExpenseCounterFromExistingLocalDb() {
  const currentYear = new Date().getFullYear();
  const counterId = `EXP-${currentYear}`;
  const counterRef = db.collection(COLLECTIONS.COUNTERS || 'counters').doc(counterId);

  // Get max expense number from existing Expense records
  const expensesRef = db.collection(COLLECTIONS.EXPENSES);
  const snap = await expensesRef
    .where('expenseNumber', '>=', `EXP-${currentYear}-`)
    .where('expenseNumber', '<', `EXP-${currentYear}-~`)
    .orderBy('expenseNumber', 'desc')
    .limit(1)
    .get();

  let maxSequence = 0;
  if (!snap.empty) {
    const expenseNumber = snap.docs[0].data().expenseNumber;
    const match = expenseNumber.match(/^EXP-\d{4}-(\d{6})$/);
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
 * Atomically generate the next expense number for a given year
 * @param {number} year - The year for the expense (default: current year)
 * @returns {Promise<string>} - Formatted expense number (e.g., EXP-2026-000001)
 */
async function getNextExpenseNumber(year = null) {
  if (isMongoConnected()) {
    const targetYear = year || new Date().getFullYear();
    const counterId = `EXP-${targetYear}`;

    const counter = await ExpenseCounter.findOneAndUpdate(
      { _id: counterId },
      { $inc: { sequence: 1 }, $setOnInsert: { year: targetYear } },
      { new: true, upsert: true, setDefaultsOnInsert: true, returnDocument: 'after' }
    );

    if (counter.sequence === 1) {
      await initializeExpenseCounterFromExisting();
      const updatedCounter = await ExpenseCounter.findById(counterId);
      return `${counterId}-${String(updatedCounter.sequence).padStart(6, '0')}`;
    }

    return `${counterId}-${String(counter.sequence).padStart(6, '0')}`;
  } else {
    return getNextExpenseNumberLocalDb(year);
  }
}

/**
 * Initialize the counter from existing expenses in the database
 * Only updates if the found max sequence is higher than current counter
 * @returns {Promise<number>} - The initialized sequence value
 */
async function initializeExpenseCounterFromExisting() {
  if (isMongoConnected()) {
    const Expense = require('./Expense');
    const currentYear = new Date().getFullYear();
    const counterId = `EXP-${currentYear}`;

    const maxExpense = await Expense.findOne(
      { expenseNumber: { $regex: `^EXP-${currentYear}-` } },
      { expenseNumber: 1 },
      { sort: { expenseNumber: -1 } }
    );

    let maxSequence = 0;
    if (maxExpense && maxExpense.expenseNumber) {
      const match = maxExpense.expenseNumber.match(/^EXP-\d{4}-(\d{6})$/);
      if (match) {
        maxSequence = parseInt(match[1], 10);
      }
    }

    const currentCounter = await ExpenseCounter.findById(counterId);
    const currentSequence = currentCounter ? currentCounter.sequence : 0;

    if (maxSequence > currentSequence) {
      await ExpenseCounter.findOneAndUpdate(
        { _id: counterId },
        { $set: { sequence: maxSequence, year: currentYear } },
        { upsert: true, new: true }
      );
    }

    return maxSequence;
  } else {
    return initializeExpenseCounterFromExistingLocalDb();
  }
}

/**
 * Get current sequence value without incrementing
 * @param {number} year - The year to check
 * @returns {Promise<number>} - Current sequence value
 */
async function getCurrentExpenseSequence(year = null) {
  if (isMongoConnected()) {
    const targetYear = year || new Date().getFullYear();
    const counterId = `EXP-${targetYear}`;
    const counter = await ExpenseCounter.findById(counterId);
    return counter ? counter.sequence : 0;
  } else {
    const targetYear = year || new Date().getFullYear();
    const counterId = `EXP-${targetYear}`;
    const counterRef = db.collection(COLLECTIONS.COUNTERS || 'counters').doc(counterId);
    const snap = await counterRef.get();
    return snap.exists ? (snap.data().sequence || 0) : 0;
  }
}

/**
 * Reset counter (for testing only)
 * @param {number} year - The year to reset
 */
async function resetExpenseCounter(year = null) {
  if (isMongoConnected()) {
    const targetYear = year || new Date().getFullYear();
    const counterId = `EXP-${targetYear}`;
    await ExpenseCounter.findByIdAndDelete(counterId);
  } else {
    const targetYear = year || new Date().getFullYear();
    const counterId = `EXP-${targetYear}`;
    await db.collection(COLLECTIONS.COUNTERS || 'counters').doc(counterId).delete();
  }
}

module.exports = {
  ExpenseCounter,
  getNextExpenseNumber,
  initializeExpenseCounterFromExisting,
  getCurrentExpenseSequence,
  resetExpenseCounter,
};