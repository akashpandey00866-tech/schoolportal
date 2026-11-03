const { db, COLLECTIONS } = require('../config/firebase');
const { logAudit } = require('../services/auditService');

async function getSubjects(req, res) {
  try {
    const { classId, sessionId } = req.query;
    let query = db.collection(COLLECTIONS.SUBJECTS);

    if (classId) {
      query = query.where('classId', '==', classId);
    }
    if (sessionId) {
      query = query.where('sessionId', '==', sessionId);
    }

    const snap = await query.get();
    let subjects = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // Sort by name
    subjects.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

    return res.json({ success: true, count: subjects.length, data: subjects });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getSubjectById(req, res) {
  try {
    const { id } = req.params;
    const snap = await db.collection(COLLECTIONS.SUBJECTS).doc(id).get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Subject not found.' });
    }
    return res.json({ success: true, data: { id: snap.id, ...snap.data() } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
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
      isCompulsory = true
    } = req.body;

    if (!name || !code || !classId) {
      return res.status(400).json({
        success: false,
        message: 'Name, Subject Code, and Class are required fields.'
      });
    }

    const totalMaxMarks = Number(maxTheoryMarks || 0) + Number(maxPracticalMarks || 0);

    const subjectData = {
      name: name.trim(),
      code: code.trim().toUpperCase(),
      classId,
      sessionId: sessionId || null,
      maxTheoryMarks: Number(maxTheoryMarks),
      maxPracticalMarks: Number(maxPracticalMarks),
      totalMaxMarks,
      passingMarks: Number(passingMarks),
      isCompulsory: Boolean(isCompulsory),
      isActive: true,
      createdAt: new Date().toISOString()
    };

    const docRef = await db.collection(COLLECTIONS.SUBJECTS).add(subjectData);

    await logAudit(req, {
      action: 'CREATE_SUBJECT',
      resource: 'subjects',
      details: { subjectId: docRef.id, code, name, classId }
    });

    return res.status(201).json({
      success: true,
      message: 'Subject created successfully.',
      data: { id: docRef.id, ...subjectData }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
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
      isActive
    } = req.body;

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
    if (name !== undefined) updates.name = name.trim();
    if (code !== undefined) updates.code = code.trim().toUpperCase();
    if (classId !== undefined) updates.classId = classId;
    if (sessionId !== undefined) updates.sessionId = sessionId;
    if (maxTheoryMarks !== undefined) updates.maxTheoryMarks = newMaxTheory;
    if (maxPracticalMarks !== undefined) updates.maxPracticalMarks = newMaxPractical;
    updates.totalMaxMarks = newTotalMax;
    if (passingMarks !== undefined) updates.passingMarks = Number(passingMarks);
    if (isCompulsory !== undefined) updates.isCompulsory = Boolean(isCompulsory);
    if (isActive !== undefined) updates.isActive = Boolean(isActive);

    await docRef.update(updates);

    await logAudit(req, {
      action: 'UPDATE_SUBJECT',
      resource: 'subjects',
      details: { subjectId: id, updates }
    });

    return res.json({ success: true, message: 'Subject updated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function deleteSubject(req, res) {
  try {
    const { id } = req.params;
    const docRef = db.collection(COLLECTIONS.SUBJECTS).doc(id);
    const snap = await docRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Subject not found.' });
    }

    await docRef.update({ isActive: false });

    await logAudit(req, {
      action: 'DEACTIVATE_SUBJECT',
      resource: 'subjects',
      details: { subjectId: id }
    });

    return res.json({ success: true, message: 'Subject deactivated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getSubjects,
  getSubjectById,
  createSubject,
  updateSubject,
  deleteSubject
};
