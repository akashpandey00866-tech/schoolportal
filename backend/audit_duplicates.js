const mongoose = require('mongoose');
const config = require('./src/config/env');
const FinancialTransaction = require('./src/models/FinancialTransaction');
const TransactionCounter = require('./src/models/TransactionCounter').TransactionCounter;
const FeePayment = require('./src/models/FeePayment');
const FeeReceipt = require('./src/models/FeeReceipt');

async function audit() {
  try {
    if (config.mongodb.uri) {
      await mongoose.connect(config.mongodb.uri, { dbName: config.mongodb.dbName });
      console.log('Connected to MongoDB');
    } else {
      console.log('No MongoDB URI configured, skipping MongoDB audit');
      return;
    }

    // Check FinancialTransaction duplicates
    const dupTxns = await FinancialTransaction.aggregate([
      { $group: { _id: '$transactionId', count: { $sum: 1 }, ids: { $push: '$_id' } } },
      { $match: { count: { $gt: 1 } } }
    ]);
    console.log('\nDuplicate transactionIds in FinancialTransaction:');
    console.log(JSON.stringify(dupTxns, null, 2));

    // Check FeePayment duplicates
    const dupReceipts = await FeePayment.aggregate([
      { $group: { _id: '$receiptNumber', count: { $sum: 1 }, ids: { $push: '$_id' } } },
      { $match: { count: { $gt: 1 } } }
    ]);
    console.log('\nDuplicate receiptNumbers in FeePayment:');
    console.log(JSON.stringify(dupReceipts, null, 2));

    // Check FeeReceipt duplicates
    const dupReceipts2 = await FeeReceipt.aggregate([
      { $group: { _id: '$receiptNumber', count: { $sum: 1 }, ids: { $push: '$_id' } } },
      { $match: { count: { $gt: 1 } } }
    ]);
    console.log('\nDuplicate receiptNumbers in FeeReceipt:');
    console.log(JSON.stringify(dupReceipts2, null, 2));

    // Check TransactionCounter
    const counters = await TransactionCounter.find({});
    console.log('\nTransactionCounter documents:');
    console.log(JSON.stringify(counters, null, 2));

    // Check FeePayment with same transactionId
    const dupTxnInPayments = await FeePayment.aggregate([
      { $group: { _id: '$transactionId', count: { $sum: 1 }, ids: { $push: '$_id' } } },
      { $match: { count: { $gt: 1 } } }
    ]);
    console.log('\nDuplicate transactionIds in FeePayment:');
    console.log(JSON.stringify(dupTxnInPayments, null, 2));

    // Check Razorpay duplicates
    const dupRazorpayOrder = await FeePayment.aggregate([
      { $match: { razorpayOrderId: { $ne: null, $ne: '' } } },
      { $group: { _id: '$razorpayOrderId', count: { $sum: 1 }, ids: { $push: '$_id' } } },
      { $match: { count: { $gt: 1 } } }
    ]);
    console.log('\nDuplicate razorpayOrderId in FeePayment:');
    console.log(JSON.stringify(dupRazorpayOrder, null, 2));

    const dupRazorpayPayment = await FeePayment.aggregate([
      { $match: { razorpayPaymentId: { $ne: null, $ne: '' } } },
      { $group: { _id: '$razorpayPaymentId', count: { $sum: 1 }, ids: { $push: '$_id' } } },
      { $match: { count: { $gt: 1 } } }
    ]);
    console.log('\nDuplicate razorpayPaymentId in FeePayment:');
    console.log(JSON.stringify(dupRazorpayPayment, null, 2));

    // Total counts
    const ftCount = await FinancialTransaction.countDocuments();
    const fpCount = await FeePayment.countDocuments();
    const frCount = await FeeReceipt.countDocuments();
    console.log('\nTotal counts:');
    console.log({ FinancialTransaction: ftCount, FeePayment: fpCount, FeeReceipt: frCount });

  } catch (err) {
    console.error('Error:', err);
  } finally {
    if (config.mongodb.uri) {
      await mongoose.disconnect();
    }
  }
}

audit();