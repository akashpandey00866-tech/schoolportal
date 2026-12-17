const { db, COLLECTIONS } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected } = require('../config/database');
const Discount = require('../models/Discount');
const { recordAudit } = require('../services/auditService');
const { nonNegativeNumber } = require('../services/moneyService');

const DISCOUNT_TYPES = ['percentage', 'fixed'];

function discountError(message, errorCode = 'INVALID_DISCOUNT') {
  const err = new Error(message);
  err.statusCode = 400;
  err.errorCode = errorCode;
  return err;
}

function parseBoolean(value, fieldName) {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw discountError(`${fieldName} must be a boolean.`);
}

function normalizeDateField(value, fieldName) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
    throw discountError(`${fieldName} must be a valid date.`, 'INVALID_DISCOUNT_DATE');
  }
  return value.trim();
}

function validateDateRange(validFrom, validTo) {
  const from = normalizeDateField(validFrom, 'validFrom');
  const to = normalizeDateField(validTo, 'validTo');
  if (from && to && Date.parse(from) > Date.parse(to)) {
    throw discountError('validFrom cannot be after validTo.', 'INVALID_DISCOUNT_DATE_RANGE');
  }
  return { validFrom: from, validTo: to };
}

function validateDiscountType(type) {
  if (!DISCOUNT_TYPES.includes(type)) {
    throw discountError(`type must be one of: ${DISCOUNT_TYPES.join(', ')}`, 'INVALID_DISCOUNT_TYPE');
  }
  return type;
}

function validateDiscountValue(type, value) {
  const numValue = nonNegativeNumber(value, 'value');
  if (type === 'percentage' && numValue > 100) {
    throw discountError('Percentage value cannot exceed 100.', 'DISCOUNT_PERCENTAGE_RANGE');
  }
  return numValue;
}

function normalizeDiscountInput(body) {
  const type = body.type || (body.amount !== undefined ? 'fixed' : undefined);
  const value = body.value !== undefined ? body.value : body.amount;
  return { ...body, type, value };
}

async function discountNameExists(name, excludeId = null) {
  if (isMongoConnected()) {
    const filter = { name };
    if (excludeId) filter._id = { $ne: excludeId };
    return Boolean(await Discount.findOne(filter));
  }
  const snap = await db.collection(COLLECTIONS.DISCOUNTS).where('name', '==', name).get();
  return snap.docs.some((d) => !excludeId || String(d.id) !== String(excludeId));
}

function requireDiscountName(name) {
  if (typeof name !== 'string' || !name.trim()) {
    throw discountError('name is required and must be a non-empty string.', 'INVALID_DISCOUNT_NAME');
  }
  return name.trim();
}

function optionalString(value, fieldName) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    throw discountError(`${fieldName} must be a string.`, 'INVALID_DISCOUNT_FIELD');
  }
  return value;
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

    if (!name || typeof name !== 'string' || !name.trim() || !type || value === undefined) {
      return res.status(400).json({ success: false, message: 'name, type, and value (or amount) are required.' });
    }
    validateDiscountType(type);
    const numValue = validateDiscountValue(type, value);
    const cleanName = requireDiscountName(name);
    const cleanDescription = optionalString(description, 'description');
    const cleanEligibility = optionalString(eligibilityCriteria, 'eligibilityCriteria');
    const isScholarshipBool = isScholarship === undefined ? false : parseBoolean(isScholarship, 'isScholarship');
    const requiresApprovalBool = requiresApproval === undefined ? false : parseBoolean(requiresApproval, 'requiresApproval');
    const dates = validateDateRange(validFrom, validTo);

    if (isMongoConnected()) {
      if (await discountNameExists(cleanName)) {
        return res.status(409).json({ success: false, message: 'A discount with this name already exists.' });
      }
      const doc = await Discount.create({
        name: cleanName,
        type,
        value: numValue,
        description: cleanDescription,
        isScholarship: isScholarshipBool,
        eligibilityCriteria: cleanEligibility,
        validFrom: dates.validFrom,
        validTo: dates.validTo,
        requiresApproval: requiresApprovalBool,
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

    if (await discountNameExists(cleanName)) {
      return res.status(409).json({ success: false, message: 'A discount with this name already exists.' });
    }

    const data = {
      name: cleanName,
      type,
      value: numValue,
      description: cleanDescription,
      isScholarship: isScholarshipBool,
      eligibilityCriteria: cleanEligibility,
      validFrom: dates.validFrom,
      validTo: dates.validTo,
      requiresApproval: requiresApprovalBool,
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
    return res.status(error.statusCode || 500).json({
      success: false,
      message: publicErrorMessage(error),
      ...(error.errorCode ? { errorCode: error.errorCode } : {}),
    });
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
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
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
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function updateDiscount(req, res) {
  try {
    const user = req.user;
    const body = req.body || {};
    const suppliedValue = body.value !== undefined ? body.value : body.amount;

    let existing;
    let mongoDoc = null;
    if (isMongoConnected()) {
      mongoDoc = await Discount.findById(req.params.id);
      if (!mongoDoc) return res.status(404).json({ success: false, message: 'Discount not found.' });
      existing = mongoDoc.toJSON();
    } else {
      const snap = await db.collection(COLLECTIONS.DISCOUNTS).doc(req.params.id).get();
      if (!snap.exists) return res.status(404).json({ success: false, message: 'Discount not found.' });
      existing = snap.data();
    }

    const existingType = existing.type;
    if (!DISCOUNT_TYPES.includes(existingType) && body.type === undefined) {
      throw discountError(`Existing discount type must be one of: ${DISCOUNT_TYPES.join(', ')}`, 'INVALID_DISCOUNT_TYPE');
    }
    const nextName = body.name !== undefined ? requireDiscountName(body.name) : requireDiscountName(existing.name);
    const nextType = body.type !== undefined ? validateDiscountType(body.type) : validateDiscountType(existingType);
    const existingValue = existing.value !== undefined ? existing.value : existing.amount;
    const nextValue = suppliedValue !== undefined
      ? validateDiscountValue(nextType, suppliedValue)
      : validateDiscountValue(nextType, existingValue);
    const nextDescription = body.description !== undefined
      ? optionalString(body.description, 'description')
      : String(existing.description || '');
    const nextEligibility = body.eligibilityCriteria !== undefined
      ? optionalString(body.eligibilityCriteria, 'eligibilityCriteria')
      : String(existing.eligibilityCriteria || '');
    const nextIsScholarship = body.isScholarship !== undefined
      ? parseBoolean(body.isScholarship, 'isScholarship')
      : Boolean(existing.isScholarship);
    const nextIsActive = body.isActive !== undefined
      ? parseBoolean(body.isActive, 'isActive')
      : existing.isActive !== false;
    const nextRequiresApproval = body.requiresApproval !== undefined
      ? parseBoolean(body.requiresApproval, 'requiresApproval')
      : Boolean(existing.requiresApproval);
    const dates = validateDateRange(
      body.validFrom !== undefined ? body.validFrom : existing.validFrom,
      body.validTo !== undefined ? body.validTo : existing.validTo
    );

    if (await discountNameExists(nextName, req.params.id)) {
      return res.status(409).json({ success: false, message: 'A discount with this name already exists.' });
    }

    if (isMongoConnected()) {
      const prev = existing;
      mongoDoc.name = nextName;
      mongoDoc.type = nextType;
      mongoDoc.value = nextValue;
      mongoDoc.description = nextDescription;
      mongoDoc.isScholarship = nextIsScholarship;
      mongoDoc.isActive = nextIsActive;
      mongoDoc.eligibilityCriteria = nextEligibility;
      mongoDoc.validFrom = dates.validFrom;
      mongoDoc.validTo = dates.validTo;
      mongoDoc.requiresApproval = nextRequiresApproval;
      mongoDoc.updatedBy = user._id || null;
      await mongoDoc.save();

      await recordAudit(req, {
        action: 'DISCOUNT_UPDATED',
        module: 'discounts',
        entityType: 'discount',
        entityId: mongoDoc._id.toString(),
        recordReference: mongoDoc.name,
        previousValues: prev,
        newValues: mongoDoc.toJSON(),
      });

      return res.json({ success: true, message: 'Discount updated.', data: mongoDoc.toJSON() });
    }

    const updated = {
      ...existing,
      name: nextName,
      type: nextType,
      value: nextValue,
      description: nextDescription,
      isScholarship: nextIsScholarship,
      isActive: nextIsActive,
      eligibilityCriteria: nextEligibility,
      validFrom: dates.validFrom,
      validTo: dates.validTo,
      requiresApproval: nextRequiresApproval,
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
    return res.status(error.statusCode || 500).json({
      success: false,
      message: publicErrorMessage(error),
      ...(error.errorCode ? { errorCode: error.errorCode } : {}),
    });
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
    return res.status(error.statusCode || 500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  createDiscount,
  getAllDiscounts,
  getDiscountById,
  updateDiscount,
  deleteDiscount,
};
