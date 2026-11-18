const { db, COLLECTIONS, FieldValue } = require('../config/firebase');
const { auditLog } = require('../services/auditService');

const VALID_FREQUENCIES = ['monthly', 'quarterly', 'half-yearly', 'annual', 'one-time'];

async function createFeeStructure(req, res) {
  try {
    const user = req.user;
    const {
      name, classId, sessionId, academicYear,
      tuitionFee = 0, admissionFee = 0, examinationFee = 0,
      transportFee = 0, libraryFee = 0, miscellaneousFee = 0,
      frequency = 'annual', dueDate = '', description = ''
    } = req.body;

    if (!name || !classId || !sessionId || !academicYear) {
      return res.status(400).json({ success: false, message: 'name, classId, sessionId, and academicYear are required.' });
    }
    if (!VALID_FREQUENCIES.includes(frequency)) {
      return res.status(400).json({ success: false, message: `frequency must be one of: ${VALID_FREQUENCIES.join(', ')}` });
    }

    const grossTotal = [tuitionFee, admissionFee, examinationFee, transportFee, libraryFee, miscellaneousFee]
      .reduce((s, v) => s + Number(v || 0), 0);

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
      dueDate,
      description,
      isActive: true,
      createdBy: user.uid,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const docRef = await db.collection(COLLECTIONS.FEE_STRUCTURES).add(data);
    await auditLog({ action: 'FEE_STRUCTURE_CREATED', userId: user.uid, details: { id: docRef.id, name, classId } });

    return res.status(201).json({ success: true, message: 'Fee structure created.', data: { id: docRef.id, ...data } });
  } catch (error) {
    console.error('[FeeStructure] Create error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getAllFeeStructures(req, res) {
  try {
    const { classId, sessionId, isActive } = req.query;
    let query = db.collection(COLLECTIONS.FEE_STRUCTURES);
    if (classId) query = query.where('classId', '==', classId);
    if (sessionId) query = query.where('sessionId', '==', sessionId);
    if (isActive !== undefined) query = query.where('isActive', '==', isActive === 'true');

    const snap = await query.get();
    const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getFeeStructureById(req, res) {
  try {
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
    const snap = await db.collection(COLLECTIONS.FEE_STRUCTURES).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Fee structure not found.' });

    const {
      name, classId, sessionId, academicYear,
      tuitionFee, admissionFee, examinationFee,
      transportFee, libraryFee, miscellaneousFee,
      frequency, dueDate, description, isActive
    } = req.body;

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
      updatedBy: user.uid
    };
    updated.grossTotal = [
      updated.tuitionFee, updated.admissionFee, updated.examinationFee,
      updated.transportFee, updated.libraryFee, updated.miscellaneousFee
    ].reduce((s, v) => s + Number(v || 0), 0);

    await db.collection(COLLECTIONS.FEE_STRUCTURES).doc(req.params.id).set(updated);
    await auditLog({ action: 'FEE_STRUCTURE_UPDATED', userId: user.uid, details: { id: req.params.id } });

    return res.json({ success: true, message: 'Fee structure updated.', data: { id: req.params.id, ...updated } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function deleteFeeStructure(req, res) {
  try {
    const user = req.user;
    const snap = await db.collection(COLLECTIONS.FEE_STRUCTURES).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Fee structure not found.' });

    // Check if any student fees reference this structure
    const sfSnap = await db.collection(COLLECTIONS.STUDENT_FEES).where('feeStructureId', '==', req.params.id).get();
    if (!sfSnap.empty) {
      return res.status(409).json({
        success: false,
        message: `Cannot delete: ${sfSnap.size} student fee record(s) use this structure.`
      });
    }

    await db.collection(COLLECTIONS.FEE_STRUCTURES).doc(req.params.id).set({
      ...snap.data(),
      isActive: false,
      isDeleted: true,
      deletedAt: new Date().toISOString(),
      deletedBy: user.uid
    });

    await auditLog({ action: 'FEE_STRUCTURE_DELETED', userId: user.uid, details: { id: req.params.id } });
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
  deleteFeeStructure
};
