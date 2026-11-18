const { db, COLLECTIONS } = require('../config/firebase');
const { auditLog } = require('../services/auditService');

const DISCOUNT_TYPES = ['percentage', 'fixed'];

async function createDiscount(req, res) {
  try {
    const user = req.user;
    const { name, type, value, description = '', isScholarship = false } = req.body;

    if (!name || !type || value === undefined) {
      return res.status(400).json({ success: false, message: 'name, type, and value are required.' });
    }
    if (!DISCOUNT_TYPES.includes(type)) {
      return res.status(400).json({ success: false, message: `type must be one of: ${DISCOUNT_TYPES.join(', ')}` });
    }
    const numValue = Number(value);
    if (isNaN(numValue) || numValue < 0) {
      return res.status(400).json({ success: false, message: 'value must be a non-negative number.' });
    }
    if (type === 'percentage' && numValue > 100) {
      return res.status(400).json({ success: false, message: 'Percentage value cannot exceed 100.' });
    }

    const data = {
      name,
      type,
      value: numValue,
      description,
      isScholarship: Boolean(isScholarship),
      isActive: true,
      createdBy: user.uid,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const docRef = await db.collection(COLLECTIONS.DISCOUNTS).add(data);
    await auditLog({ action: 'DISCOUNT_CREATED', userId: user.uid, details: { name, type, value: numValue } });

    return res.status(201).json({ success: true, message: 'Discount created.', data: { id: docRef.id, ...data } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getAllDiscounts(req, res) {
  try {
    const { isScholarship, isActive } = req.query;
    let q = db.collection(COLLECTIONS.DISCOUNTS);
    if (isScholarship !== undefined) q = q.where('isScholarship', '==', isScholarship === 'true');
    if (isActive !== undefined) q = q.where('isActive', '==', isActive === 'true');

    const snap = await q.get();
    const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getDiscountById(req, res) {
  try {
    const snap = await db.collection(COLLECTIONS.DISCOUNTS).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Discount not found.' });
    return res.json({ success: true, data: { id: snap.id, ...snap.data() } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function updateDiscount(req, res) {
  try {
    const user = req.user;
    const snap = await db.collection(COLLECTIONS.DISCOUNTS).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Discount not found.' });

    const existing = snap.data();
    const { name, type, value, description, isScholarship, isActive } = req.body;

    const updValue = value !== undefined ? Number(value) : existing.value;
    const updated = {
      ...existing,
      name: name ?? existing.name,
      type: type ?? existing.type,
      value: updValue,
      description: description ?? existing.description,
      isScholarship: isScholarship !== undefined ? Boolean(isScholarship) : existing.isScholarship,
      isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
      updatedAt: new Date().toISOString(),
      updatedBy: user.uid
    };

    await db.collection(COLLECTIONS.DISCOUNTS).doc(req.params.id).set(updated);
    await auditLog({ action: 'DISCOUNT_UPDATED', userId: user.uid, details: { id: req.params.id } });

    return res.json({ success: true, message: 'Discount updated.', data: { id: req.params.id, ...updated } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function deleteDiscount(req, res) {
  try {
    const user = req.user;
    const snap = await db.collection(COLLECTIONS.DISCOUNTS).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Discount not found.' });

    await db.collection(COLLECTIONS.DISCOUNTS).doc(req.params.id).set({
      ...snap.data(),
      isActive: false,
      deletedBy: user.uid,
      deletedAt: new Date().toISOString()
    });

    await auditLog({ action: 'DISCOUNT_DELETED', userId: user.uid, details: { id: req.params.id } });
    return res.json({ success: true, message: 'Discount deactivated.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  createDiscount,
  getAllDiscounts,
  getDiscountById,
  updateDiscount,
  deleteDiscount
};
