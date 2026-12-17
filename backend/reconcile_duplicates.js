/**
 * FeePayment Duplicate TransactionId Reconciliation Script
 *
 * This script identifies and resolves duplicate transactionId values in FeePayment collection.
 * It follows the reconciliation strategy:
 * 1. For each duplicate transactionId group:
 *    - If any has status 'COMPLETED' → Keep that one, mark others CANCELLED
 *    - Else if multiple 'CREATED' → Keep earliest (by createdAt), mark others CANCELLED
 *    - Else → Keep earliest, mark others CANCELLED
 * 2. Update FeeReceipt to point to the kept FeePayment
 * 3. Preserve FinancialTransaction records (already unique)
 *
 * Usage: node reconcile_duplicates.js [--dry-run]
 */

const mongoose = require('mongoose');
const config = require('./src/config/env');
const FeePayment = require('./src/models/FeePayment');
const FeeReceipt = require('./src/models/FeeReceipt');
const FinancialTransaction = require('./src/models/FinancialTransaction');

const DRY_RUN = process.argv.includes('--dry-run');

async function reconcile() {
  try {
    if (!config.mongodb.uri) {
      console.log('No MongoDB URI configured. Exiting.');
      return;
    }

    await mongoose.connect(config.mongodb.uri, { dbName: config.mongodb.dbName });
    console.log('Connected to MongoDB');
    console.log(DRY_RUN ? 'DRY RUN MODE - No changes will be made' : 'LIVE MODE - Changes will be persisted');

    // Step 1: Find all duplicate transactionIds
    const duplicates = await FeePayment.aggregate([
      { $group: { _id: '$transactionId', count: { $sum: 1 }, docs: { $push: '$$ROOT' } } },
      { $match: { count: { $gt: 1 } } }
    ]);

    console.log(`\nFound ${duplicates.length} duplicate transactionId groups`);

    let totalResolved = 0;
    let totalCancelled = 0;

    for (const group of duplicates) {
      const transactionId = group._id;
      const docs = group.docs;

      console.log(`\n--- Processing transactionId: ${transactionId} (${group.count} duplicates) ---`);

      // Sort by: COMPLETED first, then by createdAt ascending
      docs.sort((a, b) => {
        // Priority 1: COMPLETED status first
        if (a.status === 'COMPLETED' && b.status !== 'COMPLETED') return -1;
        if (b.status === 'COMPLETED' && a.status !== 'COMPLETED') return 1;
        // Priority 2: Earliest createdAt
        return new Date(a.createdAt) - new Date(b.createdAt);
      });

      const toKeep = docs[0];
      const toCancel = docs.slice(1);

      console.log(`  Keeping: ${toKeep._id} (status: ${toKeep.status}, createdAt: ${toKeep.createdAt})`);
      toCancel.forEach(doc => {
        console.log(`  Cancelling: ${doc._id} (status: ${doc.status}, createdAt: ${doc.createdAt})`);
      });

      if (!DRY_RUN) {
        // Update FeeReceipt to point to the kept FeePayment
        const receiptUpdateResult = await FeeReceipt.updateMany(
          { paymentId: { $in: toCancel.map(d => d._id) } },
          { $set: { paymentId: toKeep._id } }
        );
        console.log(`  Updated ${receiptUpdateResult.modifiedCount} FeeReceipt references`);

        // Cancel the duplicate FeePayment records
        const cancelResult = await FeePayment.updateMany(
          { _id: { $in: toCancel.map(d => d._id) } },
          {
            $set: {
              status: 'CANCELLED',
              cancellationReason: `Duplicate transactionId resolved - kept ${toKeep._id}`,
              cancelledAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            }
          }
        );
        console.log(`  Cancelled ${cancelResult.modifiedCount} duplicate FeePayment records`);

        // FinancialTransaction is immutable (append-only ledger), so we don't update them
        // They should already be unique. Just log if any reference the cancelled payments.
        const ftRefs = await FinancialTransaction.find({ referenceId: { $in: toCancel.map(d => d._id) } });
        if (ftRefs.length > 0) {
          console.log(`  Found ${ftRefs.length} FinancialTransaction records referencing cancelled payments (left unchanged - immutable ledger)`);
        }

        totalCancelled += toCancel.length;
      }

      totalResolved++;
    }

    // Step 2: Fix null razorpayPaymentId and razorpayOrderId in completed payments
    console.log('\n--- Fixing null Razorpay IDs in completed payments ---');

    const nullRazorpayPayments = await FeePayment.find({
      $or: [
        { razorpayPaymentId: null, status: 'COMPLETED' },
        { razorpayOrderId: null, status: 'COMPLETED' }
      ]
    });

    console.log(`Found ${nullRazorpayPayments.length} completed payments with null Razorpay IDs`);

    for (const payment of nullRazorpayPayments) {
      console.log(`  Payment ${payment._id}: razorpayOrderId=${payment.razorpayOrderId}, razorpayPaymentId=${payment.razorpayPaymentId}`);

      // Try to find the correct IDs from FinancialTransaction
      const ft = await FinancialTransaction.findOne({
        referenceId: payment._id,
        gatewayPaymentId: { $ne: null, $ne: '' }
      });

      if (ft && ft.gatewayPaymentId && ft.gatewayOrderId) {
        console.log(`    Found FinancialTransaction with gatewayPaymentId=${ft.gatewayPaymentId}, gatewayOrderId=${ft.gatewayOrderId}`);
        if (!DRY_RUN) {
          await FeePayment.findByIdAndUpdate(payment._id, {
            $set: {
              razorpayPaymentId: ft.gatewayPaymentId,
              razorpayOrderId: ft.gatewayOrderId,
              updatedAt: new Date().toISOString()
            }
          });
          console.log(`    Updated payment ${payment._id} with Razorpay IDs`);
        }
      } else {
        console.log(`    No valid FinancialTransaction found - skipping update to avoid index conflicts`);
        // Don't update at all - leave as-is to avoid sparse unique index conflicts
      }
    }

    // Step 3: Verify no duplicates remain
    console.log('\n--- Post-reconciliation verification ---');

    const remainingDuplicates = await FeePayment.aggregate([
      { $group: { _id: '$transactionId', count: { $sum: 1 }, ids: { $push: '$_id' } } },
      { $match: { count: { $gt: 1 } } }
    ]);

    console.log(`Remaining duplicate transactionId groups: ${remainingDuplicates.length}`);

    if (remainingDuplicates.length > 0) {
      console.log('WARNING: Duplicates still exist!');
      console.log(JSON.stringify(remainingDuplicates, null, 2));
    } else {
      console.log('SUCCESS: All duplicates resolved!');
    }

    // Final counts
    const finalCounts = {
      FeePayment: await FeePayment.countDocuments(),
      FeeReceipt: await FeeReceipt.countDocuments(),
      FinancialTransaction: await FinancialTransaction.countDocuments()
    };
    console.log('\nFinal document counts:', finalCounts);

    console.log(`\nSummary:`);
    console.log(`  Duplicate groups resolved: ${totalResolved}`);
    console.log(`  Records cancelled: ${totalCancelled}`);
    console.log(`  Mode: ${DRY_RUN ? 'DRY RUN' : 'LIVE'}`);

  } catch (err) {
    console.error('Error during reconciliation:', err);
  } finally {
    if (config.mongodb.uri) {
      await mongoose.disconnect();
    }
  }
}

reconcile();