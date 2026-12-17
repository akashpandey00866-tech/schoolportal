const { db, COLLECTIONS } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected } = require('../config/database');
const Subject = require('../models/Subject');
const { recordAudit } = require('../services/auditService');

async function getSubjects(req, res) {
  try {
    const { classId, sessionId } = req.query;

    if (isMongoConnected()) {
      const filter = {};
      if (classId) filter.classId = classId;
      if (sessionId) filter.sessionId = sessionId;
      const docs = await Subject.find(filter).sort({ name: 1 });
      const subjects = docs.map((d) => d.toJSON());
      return res.json({ success: true, count: subjects.length, data: subjects });
    }

    let query = db.collection(COLLECTIONS.SUBJECTS);
    if (classId) query = query.where('classId', '==', classId);
    if (sessionId) query = query.where('sessionId', '==', sessionId);

    const snap = await query.get();
    const subjects = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    subjects.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

    return res.json({ success: true, count: subjects.length, data: subjects });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getSubjectById(req, res) {
  try {
    const { id } = req.params;

    if (isMongoConnected()) {
      const doc = await Subject.findById(id);
      if (!doc) {
        return res.status(404).json({ success: false, message: 'Subject not found.' });
      }
      return res.json({ success: true, data: doc.toJSON() });
    }

    const snap = await db.collection(COLLECTIONS.SUBJECTS).doc(id).get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Subject not found.' });
    }
    return res.json({ success: true, data: { id: snap.id, ...snap.data() } });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function createSubject(req, res) {
  try {
    const {
      name,
      code,
      classId,
      sessionId,
      maxTheoryMarks = 80,
      maxPracticalMarks = 20,
      passingMarks = 33,
      isCompulsory = true,
    } = req.body;

    if (!name || !code || !classId) {
      return res.status(400).json({
        success: false,
        message: 'Name, Subject Code, and Class are required fields.',
      });
    }

    const totalMaxMarks = Number(maxTheoryMarks || 0) + Number(maxPracticalMarks || 0);
    const cleanCode = String(code).trim().toUpperCase();
    const cleanName = String(name).trim();

    if (isMongoConnected()) {
      const existing = await Subject.findOne({ classId, code: cleanCode, sessionId: sessionId || null });
      if (existing) {
        return res.status(409).json({ success: false, message: 'Subject code already exists for this class.' });
      }

      const created = await Subject.create({
        name: cleanName,
        code: cleanCode,
        classId,
        sessionId: sessionId || null,
        maxTheoryMarks: Number(maxTheoryMarks),
        maxPracticalMarks: Number(maxPracticalMarks),
        totalMaxMarks,
        passingMarks: Number(passingMarks),
        isCompulsory: Boolean(isCompulsory),
        isActive: true,
      });

      await recordAudit(req, {
        action: 'CREATE_SUBJECT',
        module: 'subjects',
        entityType: 'subject',
        entityId: created._id.toString(),
        recordReference: cleanCode,
        newValues: created.toJSON(),
      });

      return res.status(201).json({
        success: true,
        message: 'Subject created successfully.',
        data: created.toJSON(),
      });
    }

    const subjectData = {
      name: cleanName,
      code: cleanCode,
      classId,
      sessionId: sessionId || null,
      maxTheoryMarks: Number(maxTheoryMarks),
      maxPracticalMarks: Number(maxPracticalMarks),
      totalMaxMarks,
      passingMarks: Number(passingMarks),
      isCompulsory: Boolean(isCompulsory),
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    const docRef = await db.collection(COLLECTIONS.SUBJECTS).add(subjectData);

    await recordAudit(req, {
      action: 'CREATE_SUBJECT',
      module: 'subjects',
      entityType: 'subject',
      entityId: docRef.id,
      recordReference: cleanCode,
      newValues: { subjectId: docRef.id, code: cleanCode, name: cleanName, classId },
    });

    return res.status(201).json({
      success: true,
      message: 'Subject created successfully.',
      data: { id: docRef.id, ...subjectData },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function updateSubject(req, res) {
  try {
    const { id } = req.params;
    const {
      name,
      code,
      classId,
      sessionId,
      maxTheoryMarks,
      maxPracticalMarks,
      passingMarks,
      isCompulsory,
      isActive,
    } = req.body;

    if (isMongoConnected()) {
      const existing = await Subject.findById(id);
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Subject not found.' });
      }
      const prev = existing.toJSON();
      const newMaxTheory = maxTheoryMarks !== undefined ? Number(maxTheoryMarks) : existing.maxTheoryMarks;
      const newMaxPractical = maxPracticalMarks !== undefined ? Number(maxPracticalMarks) : existing.maxPracticalMarks;

      if (name !== undefined) existing.name = String(name).trim();
      if (code !== undefined) existing.code = String(code).trim().toUpperCase();
      if (classId !== undefined) existing.classId = classId;
      if (sessionId !== undefined) existing.sessionId = sessionId;
      existing.maxTheoryMarks = newMaxTheory;
      existing.maxPracticalMarks = newMaxPractical;
      existing.totalMaxMarks = (newMaxTheory || 0) + (newMaxPractical || 0);
      if (passingMarks !== undefined) existing.passingMarks = Number(passingMarks);
      if (isCompulsory !== undefined) existing.isCompulsory = Boolean(isCompulsory);
      if (isActive !== undefined) existing.isActive = Boolean(isActive);

      await existing.save();

      await recordAudit(req, {
        action: 'UPDATE_SUBJECT',
        module: 'subjects',
        entityType: 'subject',
        entityId: id,
        previousValues: prev,
        newValues: existing.toJSON(),
      });

      return res.json({ success: true, message: 'Subject updated successfully.', data: existing.toJSON() });
    }

    const docRef = db.collection(COLLECTIONS.SUBJECTS).doc(id);
    const snap = await docRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Subject not found.' });
    }

    const current = snap.data();
    const newMaxTheory = maxTheoryMarks !== undefined ? Number(maxTheoryMarks) : current.maxTheoryMarks;
    const newMaxPractical = maxPracticalMarks !== undefined ? Number(maxPracticalMarks) : current.maxPracticalMarks;
    const newTotalMax = (newMaxTheory || 0) + (newMaxPractical || 0);

    const updates = {};
    if (name !== undefined) updates.name = String(name).trim();
    if (code !== undefined) updates.code = String(code).trim().toUpperCase();
    if (classId !== undefined) updates.classId = classId;
    if (sessionId !== undefined) updates.sessionId = sessionId;
    if (maxTheoryMarks !== undefined) updates.maxTheoryMarks = newMaxTheory;
    if (maxPracticalMarks !== undefined) updates.maxPracticalMarks = newMaxPractical;
    updates.totalMaxMarks = newTotalMax;
    if (passingMarks !== undefined) updates.passingMarks = Number(passingMarks);
    if (isCompulsory !== undefined) updates.isCompulsory = Boolean(isCompulsory);
    if (isActive !== undefined) updates.isActive = Boolean(isActive);

    await docRef.update(updates);

    await recordAudit(req, {
      action: 'UPDATE_SUBJECT',
      module: 'subjects',
      entityType: 'subject',
      entityId: id,
      previousValues: current,
      newValues: updates,
    });

    return res.json({ success: true, message: 'Subject updated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function deleteSubject(req, res) {
  try {
    const { id } = req.params;

    if (isMongoConnected()) {
      const existing = await Subject.findById(id);
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Subject not found.' });
      }
      existing.isActive = false;
      await existing.save();

      await recordAudit(req, {
        action: 'DEACTIVATE_SUBJECT',
        module: 'subjects',
        entityType: 'subject',
        entityId: id,
        recordReference: existing.code,
      });

      return res.json({ success: true, message: 'Subject deactivated successfully.' });
    }

    const docRef = db.collection(COLLECTIONS.SUBJECTS).doc(id);
    const snap = await docRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Subject not found.' });
    }

    await docRef.update({ isActive: false });

    await recordAudit(req, {
      action: 'DEACTIVATE_SUBJECT',
      module: 'subjects',
      entityType: 'subject',
      entityId: id,
    });

    return res.json({ success: true, message: 'Subject deactivated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  getSubjects,
  getSubjectById,
  createSubject,
  updateSubject,
  deleteSubject,
};
