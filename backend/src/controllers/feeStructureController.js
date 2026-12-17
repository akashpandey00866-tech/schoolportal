const { db, COLLECTIONS } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected } = require('../config/database');
const FeeStructure = require('../models/FeeStructure');
const StudentFee = require('../models/StudentFee');
const { recordAudit } = require('../services/auditService');
const { calculateFeeBreakdown } = require('../services/feeCalculationService');

const VALID_FREQUENCIES = ['monthly', 'quarterly', 'half-yearly', 'annual', 'one-time'];

async function createFeeStructure(req, res) {
  try {
    const user = req.user;
    const {
      name,
      classId,
      sessionId,
      academicYear,
      tuitionFee = 0,
      admissionFee = 0,
      examinationFee = 0,
      transportFee = 0,
      libraryFee = 0,
      miscellaneousFee = 0,
      frequency = 'annual',
      effectiveFrom = '',
      effectiveTo = '',
      dueDate = '',
      description = '',
    } = req.body;

    if (!name || !classId || !sessionId || !academicYear) {
      return res.status(400).json({ success: false, message: 'name, classId, sessionId, and academicYear are required.' });
    }
    if (!VALID_FREQUENCIES.includes(frequency)) {
      return res.status(400).json({ success: false, message: `frequency must be one of: ${VALID_FREQUENCIES.join(', ')}` });
    }

    const breakdown = calculateFeeBreakdown({
      tuitionFee, admissionFee, examinationFee, transportFee, libraryFee, miscellaneousFee
    });
    const grossTotal = breakdown.grossTotal;
    const normalizedFees = breakdown.components;

    if (isMongoConnected()) {
      const doc = await FeeStructure.create({
        name: name.trim(),
        classId,
        sessionId,
        academicYear,
        tuitionFee: normalizedFees.tuitionFee,
        admissionFee: normalizedFees.admissionFee,
        examinationFee: normalizedFees.examinationFee,
        transportFee: normalizedFees.transportFee,
        libraryFee: normalizedFees.libraryFee,
        miscellaneousFee: normalizedFees.miscellaneousFee,
        grossTotal,
        frequency,
        effectiveFrom,
        effectiveTo,
        dueDate,
        description,
        isActive: true,
        isDeleted: false,
        createdBy: user._id || null,
      });

      await recordAudit(req, {
        action: 'FEE_STRUCTURE_CREATED',
        module: 'feeStructures',
        entityType: 'feeStructure',
        entityId: doc._id.toString(),
        recordReference: doc.name,
        newValues: doc.toJSON(),
      });

      return res.status(201).json({ success: true, message: 'Fee structure created.', data: doc.toJSON() });
    }

    const data = {
      name,
      classId,
      sessionId,
      academicYear,
      tuitionFee: normalizedFees.tuitionFee,
      admissionFee: normalizedFees.admissionFee,
      examinationFee: normalizedFees.examinationFee,
      transportFee: normalizedFees.transportFee,
      libraryFee: normalizedFees.libraryFee,
      miscellaneousFee: normalizedFees.miscellaneousFee,
      grossTotal,
      frequency,
      effectiveFrom,
      effectiveTo,
      dueDate,
      description,
      isActive: true,
      createdBy: user.uid,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const docRef = await db.collection(COLLECTIONS.FEE_STRUCTURES).add(data);
    await recordAudit(req, {
      action: 'FEE_STRUCTURE_CREATED',
      module: 'feeStructures',
      entityType: 'feeStructure',
      entityId: docRef.id,
      recordReference: name,
      newValues: data,
    });

    return res.status(201).json({ success: true, message: 'Fee structure created.', data: { id: docRef.id, ...data } });
  } catch (error) {
    console.error('[FeeStructure] Create error:', error.message);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: publicErrorMessage(error),
      ...(error.errorCode ? { errorCode: error.errorCode } : {}),
    });
  }
}

async function getAllFeeStructures(req, res) {
  try {
    const { classId, sessionId, isActive } = req.query;
    if (isMongoConnected()) {
      const filter = { isDeleted: { $ne: true } };
      if (classId) filter.classId = classId;
      if (sessionId) filter.sessionId = sessionId;
      if (isActive !== undefined) filter.isActive = isActive === 'true';
      const docs = await FeeStructure.find(filter).sort({ createdAt: -1 });
      return res.json({ success: true, data: docs.map((d) => d.toJSON()) });
    }

    let query = db.collection(COLLECTIONS.FEE_STRUCTURES);
    if (classId) query = query.where('classId', '==', classId);
    if (sessionId) query = query.where('sessionId', '==', sessionId);
    if (isActive !== undefined) query = query.where('isActive', '==', isActive === 'true');

    const snap = await query.get();
    const data = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((d) => !d.isDeleted);
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getFeeStructureById(req, res) {
  try {
    if (isMongoConnected()) {
      const doc = await FeeStructure.findById(req.params.id);
      if (!doc || doc.isDeleted) return res.status(404).json({ success: false, message: 'Fee structure not found.' });
      return res.json({ success: true, data: doc.toJSON() });
    }
    const snap = await db.collection(COLLECTIONS.FEE_STRUCTURES).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Fee structure not found.' });
    return res.json({ success: true, data: { id: snap.id, ...snap.data() } });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function updateFeeStructure(req, res) {
  try {
    const user = req.user;
    const {
      name,
      classId,
      sessionId,
      academicYear,
      tuitionFee,
      admissionFee,
      examinationFee,
      transportFee,
      libraryFee,
      miscellaneousFee,
      frequency,
      dueDate,
      description,
      isActive,
    } = req.body;

    if (frequency !== undefined && !VALID_FREQUENCIES.includes(frequency)) {
      return res.status(400).json({ success: false, message: `frequency must be one of: ${VALID_FREQUENCIES.join(', ')}` });
    }

    if (isMongoConnected()) {
      const doc = await FeeStructure.findById(req.params.id);
      if (!doc) return res.status(404).json({ success: false, message: 'Fee structure not found.' });
      const prev = doc.toJSON();

      const breakdown = calculateFeeBreakdown({
        tuitionFee: tuitionFee !== undefined ? tuitionFee : doc.tuitionFee,
        admissionFee: admissionFee !== undefined ? admissionFee : doc.admissionFee,
        examinationFee: examinationFee !== undefined ? examinationFee : doc.examinationFee,
        transportFee: transportFee !== undefined ? transportFee : doc.transportFee,
        libraryFee: libraryFee !== undefined ? libraryFee : doc.libraryFee,
        miscellaneousFee: miscellaneousFee !== undefined ? miscellaneousFee : doc.miscellaneousFee,
      });

      if (name !== undefined) doc.name = name;
      if (classId !== undefined) doc.classId = classId;
      if (sessionId !== undefined) doc.sessionId = sessionId;
      if (academicYear !== undefined) doc.academicYear = academicYear;
      doc.tuitionFee = breakdown.components.tuitionFee;
      doc.admissionFee = breakdown.components.admissionFee;
      doc.examinationFee = breakdown.components.examinationFee;
      doc.transportFee = breakdown.components.transportFee;
      doc.libraryFee = breakdown.components.libraryFee;
      doc.miscellaneousFee = breakdown.components.miscellaneousFee;
      if (frequency !== undefined) doc.frequency = frequency;
      if (dueDate !== undefined) doc.dueDate = dueDate;
      if (description !== undefined) doc.description = description;
      if (isActive !== undefined) doc.isActive = Boolean(isActive);
      doc.grossTotal = breakdown.grossTotal;
      await doc.save();

      await recordAudit(req, {
        action: 'FEE_STRUCTURE_UPDATED',
        module: 'feeStructures',
        entityType: 'feeStructure',
        entityId: doc._id.toString(),
        recordReference: doc.name,
        previousValues: prev,
        newValues: doc.toJSON(),
      });

      return res.json({ success: true, message: 'Fee structure updated.', data: doc.toJSON() });
    }

    const snap = await db.collection(COLLECTIONS.FEE_STRUCTURES).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Fee structure not found.' });

    const existing = snap.data();
    const breakdown = calculateFeeBreakdown({
      tuitionFee: tuitionFee !== undefined ? tuitionFee : existing.tuitionFee,
      admissionFee: admissionFee !== undefined ? admissionFee : existing.admissionFee,
      examinationFee: examinationFee !== undefined ? examinationFee : existing.examinationFee,
      transportFee: transportFee !== undefined ? transportFee : existing.transportFee,
      libraryFee: libraryFee !== undefined ? libraryFee : existing.libraryFee,
      miscellaneousFee: miscellaneousFee !== undefined ? miscellaneousFee : existing.miscellaneousFee,
    });
    const updated = {
      ...existing,
      name: name ?? existing.name,
      classId: classId ?? existing.classId,
      sessionId: sessionId ?? existing.sessionId,
      academicYear: academicYear ?? existing.academicYear,
      tuitionFee: breakdown.components.tuitionFee,
      admissionFee: breakdown.components.admissionFee,
      examinationFee: breakdown.components.examinationFee,
      transportFee: breakdown.components.transportFee,
      libraryFee: breakdown.components.libraryFee,
      miscellaneousFee: breakdown.components.miscellaneousFee,
      grossTotal: breakdown.grossTotal,
      frequency: frequency ?? existing.frequency,
      dueDate: dueDate ?? existing.dueDate,
      description: description ?? existing.description,
      isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
      updatedAt: new Date().toISOString(),
      updatedBy: user.uid,
    };

    await db.collection(COLLECTIONS.FEE_STRUCTURES).doc(req.params.id).set(updated);
    await recordAudit(req, {
      action: 'FEE_STRUCTURE_UPDATED',
      module: 'feeStructures',
      entityType: 'feeStructure',
      entityId: req.params.id,
      recordReference: updated.name,
      previousValues: existing,
      newValues: updated,
    });

    return res.json({ success: true, message: 'Fee structure updated.', data: { id: req.params.id, ...updated } });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: publicErrorMessage(error),
      ...(error.errorCode ? { errorCode: error.errorCode } : {}),
    });
  }
}

async function deleteFeeStructure(req, res) {
  try {
    const user = req.user;
    if (isMongoConnected()) {
      const doc = await FeeStructure.findById(req.params.id);
      if (!doc) return res.status(404).json({ success: false, message: 'Fee structure not found.' });
      const refCount = await StudentFee.countDocuments({ feeStructureId: doc._id });
      if (refCount > 0) {
        return res.status(409).json({
          success: false,
          message: `Cannot delete: ${refCount} student fee record(s) use this structure.`,
        });
      }
      doc.isActive = false;
      doc.isDeleted = true;
      await doc.save();

      await recordAudit(req, {
        action: 'FEE_STRUCTURE_DELETED',
        module: 'feeStructures',
        entityType: 'feeStructure',
        entityId: doc._id.toString(),
        recordReference: doc.name,
      });
      return res.json({ success: true, message: 'Fee structure deactivated.' });
    }

    const snap = await db.collection(COLLECTIONS.FEE_STRUCTURES).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Fee structure not found.' });

    const sfSnap = await db.collection(COLLECTIONS.STUDENT_FEES).where('feeStructureId', '==', req.params.id).get();
    if (!sfSnap.empty) {
      return res.status(409).json({
        success: false,
        message: `Cannot delete: ${sfSnap.size} student fee record(s) use this structure.`,
      });
    }

    await db.collection(COLLECTIONS.FEE_STRUCTURES).doc(req.params.id).set({
      ...snap.data(),
      isActive: false,
      isDeleted: true,
      deletedAt: new Date().toISOString(),
      deletedBy: user.uid,
    });

    await recordAudit(req, {
      action: 'FEE_STRUCTURE_DELETED',
      module: 'feeStructures',
      entityType: 'feeStructure',
      entityId: req.params.id,
      recordReference: snap.data().name,
    });
    return res.json({ success: true, message: 'Fee structure deactivated.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  createFeeStructure,
  getAllFeeStructures,
  getFeeStructureById,
  updateFeeStructure,
  deleteFeeStructure,
};
