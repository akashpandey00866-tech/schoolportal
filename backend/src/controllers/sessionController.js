const { db, COLLECTIONS } = require('../config/firebase');
const { logAudit } = require('../services/auditService');

async function getSessions(req, res) {
  try {
    const snap = await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).get();
    const sessions = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    // Sort descending by name
    sessions.sort((a, b) => (b.name || '').localeCompare(a.name || ''));
    return res.json({ success: true, count: sessions.length, data: sessions });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function createSession(req, res) {
  try {
    const { name, startDate, endDate, isActive } = req.body;
    if (!name) {
      return res.status(400).json({ success: false, message: 'Academic session name is required (e.g. 2025-2026).' });
    }

    // Check duplicate
    const existing = await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).where('name', '==', name.trim()).get();
    if (!existing.empty) {
      return res.status(400).json({ success: false, message: 'Session name already exists.' });
    }

    // If marked active, deactivate others
    if (isActive) {
      const allSessions = await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).get();
      for (const doc of allSessions.docs) {
        if (doc.data().isActive) {
          await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).doc(doc.id).update({ isActive: false });
        }
      }
    }

    const newSession = {
      name: name.trim(),
      startDate: startDate || '',
      endDate: endDate || '',
      isActive: Boolean(isActive),
      isArchived: false,
      createdAt: new Date().toISOString()
    };

    const docRef = await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).add(newSession);

    await logAudit(req, {
      action: 'CREATE_ACADEMIC_SESSION',
      resource: 'academicSessions',
      details: { sessionId: docRef.id, name }
    });

    return res.status(201).json({
      success: true,
      message: 'Academic session created successfully.',
      data: { id: docRef.id, ...newSession }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function updateSession(req, res) {
  try {
    const { id } = req.params;
    const { name, startDate, endDate, isActive, isArchived } = req.body;

    const docRef = db.collection(COLLECTIONS.ACADEMIC_SESSIONS).doc(id);
    const snap = await docRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Session not found.' });
    }

    if (isActive) {
      const allSessions = await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).get();
      for (const doc of allSessions.docs) {
        if (doc.id !== id && doc.data().isActive) {
          await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).doc(doc.id).update({ isActive: false });
        }
      }
    }

    const updates = {};
    if (name !== undefined) updates.name = name.trim();
    if (startDate !== undefined) updates.startDate = startDate;
    if (endDate !== undefined) updates.endDate = endDate;
    if (isActive !== undefined) updates.isActive = Boolean(isActive);
    if (isArchived !== undefined) updates.isArchived = Boolean(isArchived);

    await docRef.update(updates);

    await logAudit(req, {
      action: 'UPDATE_ACADEMIC_SESSION',
      resource: 'academicSessions',
      details: { sessionId: id, updates }
    });

    return res.json({ success: true, message: 'Session updated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function setActiveSession(req, res) {
  try {
    const { id } = req.params;
    const docRef = db.collection(COLLECTIONS.ACADEMIC_SESSIONS).doc(id);
    const snap = await docRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Session not found.' });
    }

    const allSessions = await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).get();
    for (const doc of allSessions.docs) {
      await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).doc(doc.id).update({
        isActive: doc.id === id
      });
    }

    await logAudit(req, {
      action: 'SET_ACTIVE_ACADEMIC_SESSION',
      resource: 'academicSessions',
      details: { activeSessionId: id }
    });

    return res.json({ success: true, message: 'Active session set successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getSessions,
  createSession,
  updateSession,
  setActiveSession
};
