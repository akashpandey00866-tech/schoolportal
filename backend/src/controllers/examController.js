const { db, COLLECTIONS } = require('../config/firebase');
const { logAudit } = require('../services/auditService');

async function getExaminations(req, res) {
  try {
    const snap = await db.collection(COLLECTIONS.EXAMINATIONS).get();
    let exams = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    if (exams.length === 0) {
      // Default examinations if none created yet
      exams = [
        { id: 'exam_st1', code: 'ST1', title: 'Periodic Test 1 (ST1)', weightage: 20, isActive: true },
        { id: 'exam_st2', code: 'ST2', title: 'Periodic Test 2 (ST2 / Mid-Term)', weightage: 20, isActive: true },
        { id: 'exam_st3', code: 'ST3', title: 'Periodic Test 3 (ST3 / Pre-Board)', weightage: 20, isActive: true },
        { id: 'exam_final', code: 'FINAL', title: 'Annual Final Examination', weightage: 60, isActive: true }
      ];
    }

    return res.json({ success: true, count: exams.length, data: exams });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function createExamination(req, res) {
  try {
    const { code, title, weightage, sessionId, startDate, endDate } = req.body;
    if (!code || !title) {
      return res.status(400).json({ success: false, message: 'Exam Code and Title are required.' });
    }

    const examData = {
      code: code.trim().toUpperCase(),
      title: title.trim(),
      weightage: Number(weightage || 0),
      sessionId: sessionId || null,
      startDate: startDate || '',
      endDate: endDate || '',
      isActive: true,
      createdAt: new Date().toISOString()
    };

    const docRef = await db.collection(COLLECTIONS.EXAMINATIONS).add(examData);

    await logAudit(req, {
      action: 'CREATE_EXAMINATION',
      resource: 'examinations',
      details: { examId: docRef.id, code, title }
    });

    return res.status(201).json({
      success: true,
      message: 'Examination created successfully.',
      data: { id: docRef.id, ...examData }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getExaminations,
  createExamination
};
