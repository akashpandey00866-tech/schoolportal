const { db, COLLECTIONS } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected } = require('../config/database');
const Examination = require('../models/Examination');
const { recordAudit } = require('../services/auditService');

async function getExaminations(req, res) {
  try {
    const { sessionId } = req.query;

    if (isMongoConnected()) {
      const filter = {};
      if (sessionId) filter.sessionId = sessionId;
      const docs = await Examination.find(filter).sort({ createdAt: 1 });
      const exams = docs.map((d) => d.toJSON());
      return res.json({ success: true, count: exams.length, data: exams });
    }

    let query = db.collection(COLLECTIONS.EXAMINATIONS);
    if (sessionId) query = query.where('sessionId', '==', sessionId);
    const snap = await query.get();
    const exams = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

    return res.json({ success: true, count: exams.length, data: exams });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function createExamination(req, res) {
  try {
    const { code, title, weightage, sessionId, startDate, endDate } = req.body;
    if (!code || !title) {
      return res.status(400).json({ success: false, message: 'Exam Code and Title are required.' });
    }

    const cleanCode = String(code).trim().toUpperCase();
    const cleanTitle = String(title).trim();

    if (isMongoConnected()) {
      const existing = await Examination.findOne({ sessionId: sessionId || null, code: cleanCode });
      if (existing) {
        return res.status(409).json({ success: false, message: 'Examination code already exists for this session.' });
      }
      const created = await Examination.create({
        code: cleanCode,
        title: cleanTitle,
        weightage: Number(weightage || 0),
        sessionId: sessionId || null,
        startDate: startDate || '',
        endDate: endDate || '',
        isActive: true,
      });

      await recordAudit(req, {
        action: 'CREATE_EXAMINATION',
        module: 'examinations',
        entityType: 'examination',
        entityId: created._id.toString(),
        recordReference: cleanCode,
        newValues: created.toJSON(),
      });

      return res.status(201).json({
        success: true,
        message: 'Examination created successfully.',
        data: created.toJSON(),
      });
    }

    const examData = {
      code: cleanCode,
      title: cleanTitle,
      weightage: Number(weightage || 0),
      sessionId: sessionId || null,
      startDate: startDate || '',
      endDate: endDate || '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    const docRef = await db.collection(COLLECTIONS.EXAMINATIONS).add(examData);

    await recordAudit(req, {
      action: 'CREATE_EXAMINATION',
      module: 'examinations',
      entityType: 'examination',
      entityId: docRef.id,
      recordReference: cleanCode,
      newValues: { examId: docRef.id, code: cleanCode, title: cleanTitle },
    });

    return res.status(201).json({
      success: true,
      message: 'Examination created successfully.',
      data: { id: docRef.id, ...examData },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  getExaminations,
  createExamination,
};
