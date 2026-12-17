const { isMongoConnected, withMongoTransaction } = require('../config/database');
const { publicErrorMessage } = require('../utils/errorResponse');
const AcademicSession = require('../models/AcademicSession');
const { recordAudit } = require('../services/auditService');

async function getSessions(req, res) {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    const docs = await AcademicSession.find({}).sort({ name: -1 });
    const sessions = docs.map((d) => d.toJSON());
    return res.json({ success: true, count: sessions.length, data: sessions });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function createSession(req, res) {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    const { name, startDate, endDate, isActive } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Academic session name is required (e.g. 2025-2026).' });
    }
    const cleanName = String(name).trim();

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
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function updateSession(req, res) {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    const { id } = req.params;
    const { name, startDate, endDate, isActive, isArchived } = req.body;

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
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function setActiveSession(req, res) {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    const { id } = req.params;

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
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  getSessions,
  createSession,
  updateSession,
  setActiveSession,
};