const { db, COLLECTIONS } = require('../config/firebase');

async function getAllTransactions(req, res) {
  try {
    const { type, status, studentId, fromDate, toDate, search } = req.query;
    let q = db.collection(COLLECTIONS.TRANSACTIONS);
    if (type) q = q.where('type', '==', type);
    if (status) q = q.where('status', '==', status);
    if (studentId) q = q.where('studentId', '==', studentId);

    const snap = await q.get();
    let records = snap.docs.map(d => ({ id: d.id, ...d.data() }));

    if (fromDate) records = records.filter(r => (r.paymentDate || r.createdAt?.split('T')[0]) >= fromDate);
    if (toDate) records = records.filter(r => (r.paymentDate || r.createdAt?.split('T')[0]) <= toDate);
    if (search) {
      const s = search.toLowerCase();
      records = records.filter(r =>
        (r.transactionId && r.transactionId.toLowerCase().includes(s)) ||
        (r.receiptNumber && r.receiptNumber.toLowerCase().includes(s))
      );
    }

    records.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return res.json({ success: true, data: records });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getTransactionById(req, res) {
  try {
    const snap = await db.collection(COLLECTIONS.TRANSACTIONS).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Transaction not found.' });
    return res.json({ success: true, data: { id: snap.id, ...snap.data() } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getAllTransactions,
  getTransactionById
};
