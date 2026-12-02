const { db, COLLECTIONS } = require('../config/firebase');
const { isMongoConnected, withMongoTransaction } = require('../config/database');
const Marks = require('../models/Marks');
const Subject = require('../models/Subject');
const Teacher = require('../models/Teacher');
const { recordAudit, recordSecurityEvent } = require('../services/auditService');

async function verifyTeacherAssignment(user, classId, subjectId) {
  if (user.isOwner || user.role === 'super_admin' || user.role === 'admin') {
    return true;
  }
  if (user.role !== 'teacher' || !user.teacherId) {
    return false;
  }

  if (isMongoConnected()) {
    const t = await Teacher.findById(user.teacherId);
    if (!t) return false;
    return (t.assignedClasses || []).some(
      (ac) =>
        String(ac.classId) === String(classId) &&
        (!subjectId || !ac.subjectId || String(ac.subjectId) === String(subjectId))
    );
  }

  const teacherSnap = await db.collection(COLLECTIONS.TEACHERS).doc(user.teacherId).get();
  if (!teacherSnap.exists) return false;

  const tData = teacherSnap.data();
  return (tData.assignedClasses || []).some(
    (ac) => ac.classId === classId && (!subjectId || !ac.subjectId || ac.subjectId === subjectId)
  );
}

async function getMarks(req, res) {
  try {
    const { classId, sectionId, sessionId, subjectId, examType } = req.query;

    if (!classId || !subjectId) {
      return res.status(400).json({
        success: false,
        message: 'classId and subjectId are required query parameters.',
      });
    }

    const isAllowed = await verifyTeacherAssignment(req.user, classId, subjectId);
    if (!isAllowed) {
      await recordSecurityEvent(req, {
        action: 'UNAUTHORIZED_MARKS_VIEW',
        status: 'DENIED',
        module: 'marks',
        reason: 'Teacher attempted to read marks for an unassigned class/subject.',
        details: { classId, subjectId },
      });
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You are not assigned to enter marks for this class.',
      });
    }

    if (isMongoConnected()) {
      const filter = { classId, subjectId };
      if (sectionId) filter.sectionId = sectionId;
      if (sessionId) filter.sessionId = sessionId;
      if (examType) filter.examType = examType;
      const docs = await Marks.find(filter);
      return res.json({
        success: true,
        count: docs.length,
        data: docs.map((d) => d.toJSON()),
      });
    }

    let query = db
      .collection(COLLECTIONS.MARKS)
      .where('classId', '==', classId)
      .where('subjectId', '==', subjectId);

    if (sectionId) query = query.where('sectionId', '==', sectionId);
    if (sessionId) query = query.where('sessionId', '==', sessionId);
    if (examType) query = query.where('examType', '==', examType);

    const snap = await query.get();
    const marksRecords = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

    return res.json({
      success: true,
      count: marksRecords.length,
      data: marksRecords,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function bulkSaveMarks(req, res) {
  try {
    const { classId, sectionId, sessionId, subjectId, examType, entries } = req.body;

    if (!classId || !subjectId || !examType || !Array.isArray(entries)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request: classId, subjectId, examType, and entries array are required.',
      });
    }

    const isAllowed = await verifyTeacherAssignment(req.user, classId, subjectId);
    if (!isAllowed) {
      await recordSecurityEvent(req, {
        action: 'UNAUTHORIZED_MARKS_ENTRY',
        status: 'DENIED',
        module: 'marks',
        reason: 'Teacher attempted to save marks for an unassigned class/subject.',
        details: { classId, subjectId, examType },
      });
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You are not authorized to save marks for this class.',
      });
    }

    let subject = null;
    if (isMongoConnected()) {
      subject = await Subject.findById(subjectId);
      if (!subject) {
        return res.status(404).json({ success: false, message: 'Subject not found.' });
      }
    } else {
      const subSnap = await db.collection(COLLECTIONS.SUBJECTS).doc(subjectId).get();
      if (!subSnap.exists) {
        return res.status(404).json({ success: false, message: 'Subject not found.' });
      }
      subject = subSnap.data();
    }

    const maxTheory = Number(subject.maxTheoryMarks ?? 80);
    const maxPractical = Number(subject.maxPracticalMarks ?? 20);

    // Pre-validate all entries before writing
    const validatedEntries = [];
    for (const entry of entries) {
      const studentId = entry.studentId;
      if (!studentId) continue;

      const isAbsent = Boolean(entry.isAbsent);
      const theory = isAbsent ? 0 : Number(entry.theoryMarks || 0);
      const practical = isAbsent ? 0 : Number(entry.practicalMarks || 0);

      if (!isAbsent) {
        if (Number.isNaN(theory) || theory < 0 || theory > maxTheory) {
          return res.status(400).json({
            success: false,
            message: `Theory marks for student (${entry.enrollmentNumber || studentId}) must be between 0 and ${maxTheory}. Received: ${theory}`,
          });
        }
        if (Number.isNaN(practical) || practical < 0 || practical > maxPractical) {
          return res.status(400).json({
            success: false,
            message: `Practical marks for student (${entry.enrollmentNumber || studentId}) must be between 0 and ${maxPractical}. Received: ${practical}`,
          });
        }
      }
      validatedEntries.push({
        studentId,
        enrollmentNumber: entry.enrollmentNumber || '',
        rollNumber: entry.rollNumber || '',
        theory,
        practical,
        isAbsent,
      });
    }

    if (isMongoConnected()) {
      const savedEntries = await withMongoTransaction(async (session) => {
        const out = [];
        for (const item of validatedEntries) {
          const doc = await Marks.findOneAndUpdate(
            {
              studentId: item.studentId,
              subjectId,
              examType,
              sessionId: sessionId || null,
            },
            {
              $set: {
                studentId: item.studentId,
                enrollmentNumber: item.enrollmentNumber,
                rollNumber: item.rollNumber,
                classId,
                sectionId: sectionId || null,
                sessionId: sessionId || null,
                subjectId,
                examType,
                theoryMarks: item.theory,
                practicalMarks: item.practical,
                isAbsent: item.isAbsent,
                enteredBy: req.user._id || null,
                enteredByEmail: req.user.email,
              },
            },
            { upsert: true, new: true, ...(session ? { session } : {}) }
          );
          out.push(doc.toJSON());
        }

        await recordAudit(
          req,
          {
            action: 'BULK_SAVE_MARKS',
            module: 'marks',
            entityType: 'marks',
            recordReference: `${examType}:${subject.code || subjectId}`,
            newValues: {
              classId,
              sectionId: sectionId || null,
              subjectId,
              examType,
              entryCount: out.length,
            },
          },
          { session }
        );

        return out;
      });

      return res.status(200).json({
        success: true,
        message: `Successfully saved marks for ${savedEntries.length} student(s).`,
        count: savedEntries.length,
        data: savedEntries,
      });
    }

    const batch = db.batch();
    const savedEntries = [];

    for (const item of validatedEntries) {
      const recordKey = `${item.studentId}_${subjectId}_${examType}_${sessionId || 'default'}`;
      const docRef = db.collection(COLLECTIONS.MARKS).doc(recordKey);

      const recordData = {
        studentId: item.studentId,
        enrollmentNumber: item.enrollmentNumber,
        rollNumber: item.rollNumber,
        classId,
        sectionId: sectionId || null,
        sessionId: sessionId || null,
        subjectId,
        examType,
        theoryMarks: item.theory,
        practicalMarks: item.practical,
        isAbsent: item.isAbsent,
        enteredBy: req.user.uid,
        enteredByEmail: req.user.email,
        updatedAt: new Date().toISOString(),
      };

      batch.set(docRef, recordData, { merge: true });
      savedEntries.push({ id: recordKey, ...recordData });
    }

    await batch.commit();

    await recordAudit(req, {
      action: 'BULK_SAVE_MARKS',
      module: 'marks',
      entityType: 'marks',
      newValues: {
        classId,
        sectionId: sectionId || null,
        subjectId,
        examType,
        entryCount: savedEntries.length,
      },
    });

    return res.status(200).json({
      success: true,
      message: `Successfully saved marks for ${savedEntries.length} student(s).`,
      count: savedEntries.length,
      data: savedEntries,
    });
  } catch (error) {
    console.error('[Bulk Save Marks Error]:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getMarks,
  bulkSaveMarks,
};
