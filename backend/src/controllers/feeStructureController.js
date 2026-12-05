const { db, COLLECTIONS } = require('../config/firebase');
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

    if (isMongoConnected()) {
      const doc = await FeeStructure.create({
        name: name.trim(),
        classId,
        sessionId,
        academicYear,
        tuitionFee: Number(tuitionFee),
        admissionFee: Number(admissionFee),
        examinationFee: Number(examinationFee),
        transportFee: Number(transportFee),
        libraryFee: Number(libraryFee),
        miscellaneousFee: Number(miscellaneousFee),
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
      tuitionFee: Number(tuitionFee),
      admissionFee: Number(admissionFee),
      examinationFee: Number(examinationFee),
      transportFee: Number(transportFee),
      libraryFee: Number(libraryFee),
      miscellaneousFee: Number(miscellaneousFee),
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
    console.error('[FeeStructure] Create error:', error);
    return res.status(500).json({ success: false, message: error.message });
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
    return res.status(500).json({ success: false, message: error.message });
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
    return res.status(500).json({ success: false, message: error.message });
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

    if (isMongoConnected()) {
      const doc = await FeeStructure.findById(req.params.id);
      if (!doc) return res.status(404).json({ success: false, message: 'Fee structure not found.' });
      const prev = doc.toJSON();

      if (name !== undefined) doc.name = name;
      if (classId !== undefined) doc.classId = classId;
      if (sessionId !== undefined) doc.sessionId = sessionId;
      if (academicYear !== undefined) doc.academicYear = academicYear;
      if (tuitionFee !== undefined) doc.tuitionFee = Number(tuitionFee);
      if (admissionFee !== undefined) doc.admissionFee = Number(admissionFee);
      if (examinationFee !== undefined) doc.examinationFee = Number(examinationFee);
      if (transportFee !== undefined) doc.transportFee = Number(transportFee);
      if (libraryFee !== undefined) doc.libraryFee = Number(libraryFee);
      if (miscellaneousFee !== undefined) doc.miscellaneousFee = Number(miscellaneousFee);
      if (frequency !== undefined) doc.frequency = frequency;
      if (dueDate !== undefined) doc.dueDate = dueDate;
      if (description !== undefined) doc.description = description;
      if (isActive !== undefined) doc.isActive = Boolean(isActive);
      const breakdown = calculateFeeBreakdown({
        tuitionFee: doc.tuitionFee,
        admissionFee: doc.admissionFee,
        examinationFee: doc.examinationFee,
        transportFee: doc.transportFee,
        libraryFee: doc.libraryFee,
        miscellaneousFee: doc.miscellaneousFee
      });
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
    const updated = {
      ...existing,
      name: name ?? existing.name,
      classId: classId ?? existing.classId,
      sessionId: sessionId ?? existing.sessionId,
      academicYear: academicYear ?? existing.academicYear,
      tuitionFee: Number(tuitionFee ?? existing.tuitionFee),
      admissionFee: Number(admissionFee ?? existing.admissionFee),
      examinationFee: Number(examinationFee ?? existing.examinationFee),
      transportFee: Number(transportFee ?? existing.transportFee),
      libraryFee: Number(libraryFee ?? existing.libraryFee),
      miscellaneousFee: Number(miscellaneousFee ?? existing.miscellaneousFee),
      frequency: frequency ?? existing.frequency,
      dueDate: dueDate ?? existing.dueDate,
      description: description ?? existing.description,
      isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
      updatedAt: new Date().toISOString(),
      updatedBy: user.uid,
    };
    const breakdown = calculateFeeBreakdown({
      tuitionFee: updated.tuitionFee,
      admissionFee: updated.admissionFee,
      examinationFee: updated.examinationFee,
      transportFee: updated.transportFee,
      libraryFee: updated.libraryFee,
      miscellaneousFee: updated.miscellaneousFee
    });
    updated.grossTotal = breakdown.grossTotal;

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
    return res.status(500).json({ success: false, message: error.message });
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
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  createFeeStructure,
  getAllFeeStructures,
  getFeeStructureById,
  updateFeeStructure,
  deleteFeeStructure,
};
