const { db, COLLECTIONS } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected } = require('../config/database');
const FinancialTransaction = require('../models/FinancialTransaction');

async function getAllTransactions(req, res) {
  try {
    const { type, status, studentId, fromDate, toDate, search } = req.query;

    if (isMongoConnected()) {
      const filter = {};
      if (type) filter.type = type;
      if (status) filter.status = status;
      if (studentId) filter.studentId = studentId;
      if (fromDate || toDate) {
        filter.paymentDate = {};
        if (fromDate) filter.paymentDate.$gte = fromDate;
        if (toDate) filter.paymentDate.$lte = toDate;
      }
      const docs = await FinancialTransaction.find(filter).sort({ createdAt: -1 });
      let records = docs.map((d) => d.toJSON());
      if (search) {
        const s = search.toLowerCase();
        records = records.filter(
          (r) =>
            (r.transactionId && r.transactionId.toLowerCase().includes(s)) ||
            (r.receiptNumber && r.receiptNumber.toLowerCase().includes(s))
        );
      }
      return res.json({ success: true, data: records });
    }

    let q = db.collection(COLLECTIONS.TRANSACTIONS);
    if (type) q = q.where('type', '==', type);
    if (status) q = q.where('status', '==', status);
    if (studentId) q = q.where('studentId', '==', studentId);

    const snap = await q.get();
    let records = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

    if (fromDate) records = records.filter((r) => (r.paymentDate || r.createdAt?.split('T')[0]) >= fromDate);
    if (toDate) records = records.filter((r) => (r.paymentDate || r.createdAt?.split('T')[0]) <= toDate);
    if (search) {
      const s = search.toLowerCase();
      records = records.filter(
        (r) =>
          (r.transactionId && r.transactionId.toLowerCase().includes(s)) ||
          (r.receiptNumber && r.receiptNumber.toLowerCase().includes(s))
      );
    }

    records.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return res.json({ success: true, data: records });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getTransactionById(req, res) {
  try {
    if (isMongoConnected()) {
      const doc = await FinancialTransaction.findById(req.params.id);
      if (!doc) return res.status(404).json({ success: false, message: 'Transaction not found.' });
      return res.json({ success: true, data: doc.toJSON() });
    }
    const snap = await db.collection(COLLECTIONS.TRANSACTIONS).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Transaction not found.' });
    return res.json({ success: true, data: { id: snap.id, ...snap.data() } });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  getAllTransactions,
  getTransactionById,
};
