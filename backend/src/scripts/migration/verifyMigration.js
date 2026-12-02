const fs = require('fs');
const path = require('path');
const config = require('../../config/env');
const { connectMongoDB, disconnectMongoDB } = require('../../config/database');
const models = require('../../models');

const SOURCE_FILE = path.resolve(__dirname, '../../../data/firestore_local.json');

async function verifyMigration() {
  if (!config.mongodb.uri) {
    console.error('[VerifyMigration] BLOCKED: MONGODB_URI is not configured in backend/.env.');
    process.exitCode = 1;
    return null;
  }

  const ok = await connectMongoDB();
  if (!ok) {
    console.error('[VerifyMigration] Failed to connect to MongoDB Atlas.');
    process.exitCode = 1;
    return null;
  }

  const legacy = JSON.parse(fs.readFileSync(SOURCE_FILE, 'utf-8'));

  const comparisons = [
    ['users', models.User],
    ['academicSessions', models.AcademicSession],
    ['feeStructures', models.FeeStructure],
    ['discounts', models.Discount],
    ['studentFees', models.StudentFee],
    ['feePayments', models.FeePayment],
    ['expenses', models.Expense],
    ['staffSalaries', models.StaffSalary],
    ['transactions', models.FinancialTransaction],
    ['marks', models.Marks],
    ['results', models.Result],
    ['promotionRequests', models.PromotionRequest],
  ];

  const report = { counts: {}, financialParity: {} };
  for (const [col, Model] of comparisons) {
    const srcCount = Object.keys(legacy[col] || {}).length;
    const mongoCount = await Model.countDocuments({});
    report.counts[col] = { source: srcCount, mongo: mongoCount, ok: mongoCount >= srcCount };
  }

  const legacyPaidSum = Object.values(legacy.feePayments || {})
    .filter((p) => p.status === 'COMPLETED')
    .reduce((s, p) => s + Number(p.amount || 0), 0);
  const mongoPayments = await models.FeePayment.find({ status: 'COMPLETED' }).select('amount');
  const mongoPaidSum = mongoPayments.reduce((s, p) => s + Number(p.amount || 0), 0);

  report.financialParity.feePaymentsCompletedSum = {
    source: legacyPaidSum,
    mongo: mongoPaidSum,
    matched: mongoPaidSum >= legacyPaidSum,
  };

  console.log('=== MIGRATION VERIFICATION REPORT ===');
  console.log(JSON.stringify(report, null, 2));

  await disconnectMongoDB();
  return report;
}

if (require.main === module) {
  verifyMigration();
}

module.exports = { verifyMigration };
