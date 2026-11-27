const { db, COLLECTIONS } = require('../config/firebase');
const { isMongoConnected } = require('../config/database');
const Discount = require('../models/Discount');
const { recordAudit } = require('../services/auditService');

const DISCOUNT_TYPES = ['percentage', 'fixed'];

function normalizeDiscountInput(body) {
  const type = body.type || (body.amount !== undefined ? 'fixed' : undefined);
  const value = body.value !== undefined ? body.value : body.amount;
  return { ...body, type, value };
}

async function createDiscount(req, res) {
  try {
    const user = req.user;
    const norm = normalizeDiscountInput(req.body);
    const {
      name,
      type,
      value,
      description = '',
      isScholarship = false,
      eligibilityCriteria = '',
      validFrom = '',
      validTo = '',
      requiresApproval = false,
    } = norm;

    if (!name || !type || value === undefined) {
      return res.status(400).json({ success: false, message: 'name, type, and value (or amount) are required.' });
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

    if (isMongoConnected()) {
      const existing = await Discount.findOne({ name: name.trim() });
      if (existing) {
        return res.status(409).json({ success: false, message: 'A discount with this name already exists.' });
      }
      const doc = await Discount.create({
        name: name.trim(),
        type,
        value: numValue,
        description,
        isScholarship: Boolean(isScholarship),
        eligibilityCriteria,
        validFrom,
        validTo,
        requiresApproval: Boolean(requiresApproval),
        isActive: true,
        createdBy: user._id || null,
      });

      await recordAudit(req, {
        action: 'DISCOUNT_CREATED',
        module: 'discounts',
        entityType: 'discount',
        entityId: doc._id.toString(),
        recordReference: doc.name,
        newValues: doc.toJSON(),
      });

      return res.status(201).json({ success: true, message: 'Discount created.', data: doc.toJSON() });
    }

    const data = {
      name: name.trim(),
      type,
      value: numValue,
      description,
      isScholarship: Boolean(isScholarship),
      eligibilityCriteria,
      validFrom,
      validTo,
      requiresApproval: Boolean(requiresApproval),
      isActive: true,
      createdBy: user.uid,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const docRef = await db.collection(COLLECTIONS.DISCOUNTS).add(data);
    await recordAudit(req, {
      action: 'DISCOUNT_CREATED',
      module: 'discounts',
      entityType: 'discount',
      entityId: docRef.id,
      recordReference: data.name,
      newValues: data,
    });

    return res.status(201).json({ success: true, message: 'Discount created.', data: { id: docRef.id, ...data } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getAllDiscounts(req, res) {
  try {
    const { isScholarship, isActive } = req.query;
    if (isMongoConnected()) {
      const filter = {};
      if (isScholarship !== undefined) filter.isScholarship = isScholarship === 'true';
      if (isActive !== undefined) filter.isActive = isActive === 'true';
      const docs = await Discount.find(filter).sort({ createdAt: -1 });
      return res.json({ success: true, data: docs.map((d) => d.toJSON()) });
    }

    let q = db.collection(COLLECTIONS.DISCOUNTS);
    if (isScholarship !== undefined) q = q.where('isScholarship', '==', isScholarship === 'true');
    if (isActive !== undefined) q = q.where('isActive', '==', isActive === 'true');

    const snap = await q.get();
    const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getDiscountById(req, res) {
  try {
    if (isMongoConnected()) {
      const doc = await Discount.findById(req.params.id);
      if (!doc) return res.status(404).json({ success: false, message: 'Discount not found.' });
      return res.json({ success: true, data: doc.toJSON() });
    }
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
    const norm = normalizeDiscountInput(req.body);
    const { name, type, value, description, isScholarship, isActive, eligibilityCriteria, validFrom, validTo, requiresApproval } = norm;

    if (isMongoConnected()) {
      const doc = await Discount.findById(req.params.id);
      if (!doc) return res.status(404).json({ success: false, message: 'Discount not found.' });
      const prev = doc.toJSON();

      if (name !== undefined) doc.name = name.trim();
      if (type !== undefined) doc.type = type;
      if (value !== undefined) doc.value = Number(value);
      if (description !== undefined) doc.description = description;
      if (isScholarship !== undefined) doc.isScholarship = Boolean(isScholarship);
      if (isActive !== undefined) doc.isActive = Boolean(isActive);
      if (eligibilityCriteria !== undefined) doc.eligibilityCriteria = eligibilityCriteria;
      if (validFrom !== undefined) doc.validFrom = validFrom;
      if (validTo !== undefined) doc.validTo = validTo;
      if (requiresApproval !== undefined) doc.requiresApproval = Boolean(requiresApproval);
      doc.updatedBy = user._id || null;
      await doc.save();

      await recordAudit(req, {
        action: 'DISCOUNT_UPDATED',
        module: 'discounts',
        entityType: 'discount',
        entityId: doc._id.toString(),
        recordReference: doc.name,
        previousValues: prev,
        newValues: doc.toJSON(),
      });

      return res.json({ success: true, message: 'Discount updated.', data: doc.toJSON() });
    }

    const snap = await db.collection(COLLECTIONS.DISCOUNTS).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Discount not found.' });

    const existing = snap.data();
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
      updatedBy: user.uid,
    };

    await db.collection(COLLECTIONS.DISCOUNTS).doc(req.params.id).set(updated);
    await recordAudit(req, {
      action: 'DISCOUNT_UPDATED',
      module: 'discounts',
      entityType: 'discount',
      entityId: req.params.id,
      recordReference: updated.name,
      previousValues: existing,
      newValues: updated,
    });

    return res.json({ success: true, message: 'Discount updated.', data: { id: req.params.id, ...updated } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function deleteDiscount(req, res) {
  try {
    const user = req.user;
    if (isMongoConnected()) {
      const doc = await Discount.findById(req.params.id);
      if (!doc) return res.status(404).json({ success: false, message: 'Discount not found.' });
      const prev = doc.toJSON();
      doc.isActive = false;
      doc.deletedBy = user._id || null;
      doc.deletedAt = new Date().toISOString();
      await doc.save();

      await recordAudit(req, {
        action: 'DISCOUNT_DELETED',
        module: 'discounts',
        entityType: 'discount',
        entityId: doc._id.toString(),
        recordReference: doc.name,
        previousValues: prev,
        newValues: doc.toJSON(),
      });
      return res.json({ success: true, message: 'Discount deactivated.' });
    }

    const snap = await db.collection(COLLECTIONS.DISCOUNTS).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Discount not found.' });

    const existing = snap.data();
    await db.collection(COLLECTIONS.DISCOUNTS).doc(req.params.id).set({
      ...existing,
      isActive: false,
      deletedBy: user.uid,
      deletedAt: new Date().toISOString(),
    });

    await recordAudit(req, {
      action: 'DISCOUNT_DELETED',
      module: 'discounts',
      entityType: 'discount',
      entityId: req.params.id,
      recordReference: existing.name,
      previousValues: { isActive: existing.isActive },
      newValues: { isActive: false },
    });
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
  deleteDiscount,
};
