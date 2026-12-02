const { db, COLLECTIONS } = require('../config/firebase');
const { isMongoConnected, withMongoTransaction } = require('../config/database');
const AcademicSession = require('../models/AcademicSession');
const { recordAudit } = require('../services/auditService');

async function getSessions(req, res) {
  try {
    if (isMongoConnected()) {
      const docs = await AcademicSession.find({}).sort({ name: -1 });
      const sessions = docs.map((d) => d.toJSON());
      return res.json({ success: true, count: sessions.length, data: sessions });
    }

    const snap = await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).get();
    const sessions = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    sessions.sort((a, b) => (b.name || '').localeCompare(a.name || ''));
    return res.json({ success: true, count: sessions.length, data: sessions });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function createSession(req, res) {
  try {
    const { name, startDate, endDate, isActive } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Academic session name is required (e.g. 2025-2026).' });
    }
    const cleanName = String(name).trim();

    if (isMongoConnected()) {
      const existing = await AcademicSession.findOne({ name: cleanName });
      if (existing) {
        return res.status(409).json({ success: false, message: 'Session name already exists.' });
      }

      const created = await withMongoTransaction(async (session) => {
        if (isActive) {
          await AcademicSession.updateMany({ isActive: true }, { $set: { isActive: false } }, session ? { session } : {});
        }
        const [doc] = await AcademicSession.create(
          [
            {
              name: cleanName,
              startDate: startDate || '',
              endDate: endDate || '',
              isActive: Boolean(isActive),
              isArchived: false,
            },
          ],
          session ? { session } : {}
        );

        await recordAudit(
          req,
          {
            action: 'CREATE_ACADEMIC_SESSION',
            module: 'academicSessions',
            entityType: 'academicSession',
            entityId: doc._id.toString(),
            recordReference: cleanName,
            newValues: doc.toJSON(),
          },
          { session }
        );

        return doc.toJSON();
      });

      return res.status(201).json({
        success: true,
        message: 'Academic session created successfully.',
        data: created,
      });
    }

    const existing = await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).where('name', '==', cleanName).get();
    if (!existing.empty) {
      return res.status(409).json({ success: false, message: 'Session name already exists.' });
    }

    if (isActive) {
      const allSessions = await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).get();
      for (const doc of allSessions.docs) {
        if (doc.data().isActive) {
          await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).doc(doc.id).update({ isActive: false });
        }
      }
    }

    const newSession = {
      name: cleanName,
      startDate: startDate || '',
      endDate: endDate || '',
      isActive: Boolean(isActive),
      isArchived: false,
      createdAt: new Date().toISOString(),
    };

    const docRef = await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).add(newSession);

    await recordAudit(req, {
      action: 'CREATE_ACADEMIC_SESSION',
      module: 'academicSessions',
      entityType: 'academicSession',
      entityId: docRef.id,
      recordReference: cleanName,
      newValues: { sessionId: docRef.id, name: cleanName },
    });

    return res.status(201).json({
      success: true,
      message: 'Academic session created successfully.',
      data: { id: docRef.id, ...newSession },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function updateSession(req, res) {
  try {
    const { id } = req.params;
    const { name, startDate, endDate, isActive, isArchived } = req.body;

    if (isMongoConnected()) {
      const existing = await AcademicSession.findById(id);
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Session not found.' });
      }
      const prev = existing.toJSON();
      await withMongoTransaction(async (session) => {
        if (isActive) {
          await AcademicSession.updateMany(
            { _id: { $ne: existing._id }, isActive: true },
            { $set: { isActive: false } },
            session ? { session } : {}
          );
        }
        if (name !== undefined) existing.name = String(name).trim();
        if (startDate !== undefined) existing.startDate = startDate;
        if (endDate !== undefined) existing.endDate = endDate;
        if (isActive !== undefined) existing.isActive = Boolean(isActive);
        if (isArchived !== undefined) existing.isArchived = Boolean(isArchived);
        await existing.save(session ? { session } : {});

        await recordAudit(
          req,
          {
            action: 'UPDATE_ACADEMIC_SESSION',
            module: 'academicSessions',
            entityType: 'academicSession',
            entityId: id,
            previousValues: prev,
            newValues: existing.toJSON(),
          },
          { session }
        );
      });

      return res.json({ success: true, message: 'Session updated successfully.', data: existing.toJSON() });
    }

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

    const prev = snap.data();
    const updates = {};
    if (name !== undefined) updates.name = String(name).trim();
    if (startDate !== undefined) updates.startDate = startDate;
    if (endDate !== undefined) updates.endDate = endDate;
    if (isActive !== undefined) updates.isActive = Boolean(isActive);
    if (isArchived !== undefined) updates.isArchived = Boolean(isArchived);

    await docRef.update(updates);

    await recordAudit(req, {
      action: 'UPDATE_ACADEMIC_SESSION',
      module: 'academicSessions',
      entityType: 'academicSession',
      entityId: id,
      previousValues: prev,
      newValues: updates,
    });

    return res.json({ success: true, message: 'Session updated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function setActiveSession(req, res) {
  try {
    const { id } = req.params;

    if (isMongoConnected()) {
      const target = await AcademicSession.findById(id);
      if (!target) {
        return res.status(404).json({ success: false, message: 'Session not found.' });
      }
      await withMongoTransaction(async (session) => {
        await AcademicSession.updateMany({}, { $set: { isActive: false } }, session ? { session } : {});
        target.isActive = true;
        await target.save(session ? { session } : {});

        await recordAudit(
          req,
          {
            action: 'SET_ACTIVE_ACADEMIC_SESSION',
            module: 'academicSessions',
            entityType: 'academicSession',
            entityId: id,
            recordReference: target.name,
            newValues: { activeSessionId: id, isActive: true },
          },
          { session }
        );
      });
      return res.json({ success: true, message: 'Active session set successfully.' });
    }

    const docRef = db.collection(COLLECTIONS.ACADEMIC_SESSIONS).doc(id);
    const snap = await docRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Session not found.' });
    }

    const allSessions = await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).get();
    for (const doc of allSessions.docs) {
      await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).doc(doc.id).update({
        isActive: doc.id === id,
      });
    }

    await recordAudit(req, {
      action: 'SET_ACTIVE_ACADEMIC_SESSION',
      module: 'academicSessions',
      entityType: 'academicSession',
      entityId: id,
      newValues: { activeSessionId: id },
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
  setActiveSession,
};
