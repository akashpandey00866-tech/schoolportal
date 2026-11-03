const { db, COLLECTIONS } = require('../config/firebase');
const { logAudit } = require('../services/auditService');

/**
 * Check if current user is authorized to manage marks for this class & subject
 */
async function verifyTeacherAssignment(user, classId, subjectId) {
  if (user.isOwner || user.role === 'super_admin' || user.role === 'admin') {
    return true;
  }
  if (user.role !== 'teacher' || !user.teacherId) {
    return false;
  }

  const teacherSnap = await db.collection(COLLECTIONS.TEACHERS).doc(user.teacherId).get();
  if (!teacherSnap.exists) return false;

  const tData = teacherSnap.data();
  // Check if assigned to this class (and optionally subject)
  const isAssigned = (tData.assignedClasses || []).some(
    ac => ac.classId === classId && (!subjectId || !ac.subjectId || ac.subjectId === subjectId)
  );
  return isAssigned;
}

async function getMarks(req, res) {
  try {
    const { classId, sectionId, sessionId, subjectId, examType } = req.query;

    if (!classId || !subjectId) {
      return res.status(400).json({
        success: false,
        message: 'classId and subjectId are required query parameters.'
      });
    }

    // Verify permission
    const isAllowed = await verifyTeacherAssignment(req.user, classId, subjectId);
    if (!isAllowed) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You are not assigned to enter marks for this class.'
      });
    }

    let query = db.collection(COLLECTIONS.MARKS)
      .where('classId', '==', classId)
      .where('subjectId', '==', subjectId);

    if (sectionId) query = query.where('sectionId', '==', sectionId);
    if (sessionId) query = query.where('sessionId', '==', sessionId);
    if (examType) query = query.where('examType', '==', examType);

    const snap = await query.get();
    const marksRecords = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    return res.json({
      success: true,
      count: marksRecords.length,
      data: marksRecords
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function bulkSaveMarks(req, res) {
  try {
    const {
      classId,
      sectionId,
      sessionId,
      subjectId,
      examType,
      entries // Array of { studentId, enrollmentNumber, rollNumber, theoryMarks, practicalMarks, isAbsent }
    } = req.body;

    if (!classId || !subjectId || !examType || !Array.isArray(entries)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request: classId, subjectId, examType, and entries array are required.'
      });
    }

    // Verify teacher assignment
    const isAllowed = await verifyTeacherAssignment(req.user, classId, subjectId);
    if (!isAllowed) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You are not authorized to save marks for this class.'
      });
    }

    // Fetch subject to validate max marks
    const subSnap = await db.collection(COLLECTIONS.SUBJECTS).doc(subjectId).get();
    if (!subSnap.exists) {
      return res.status(404).json({ success: false, message: 'Subject not found.' });
    }
    const subject = subSnap.data();
    const maxTheory = Number(subject.maxTheoryMarks || 80);
    const maxPractical = Number(subject.maxPracticalMarks || 20);

    const batch = db.batch();
    const savedEntries = [];

    for (const entry of entries) {
      const studentId = entry.studentId;
      if (!studentId) continue;

      const isAbsent = Boolean(entry.isAbsent);
      const theory = isAbsent ? 0 : Number(entry.theoryMarks || 0);
      const practical = isAbsent ? 0 : Number(entry.practicalMarks || 0);

      // Validate bounds
      if (!isAbsent) {
        if (theory < 0 || theory > maxTheory) {
          return res.status(400).json({
            success: false,
            message: `Theory marks for student (${entry.enrollmentNumber || studentId}) must be between 0 and ${maxTheory}. Received: ${theory}`
          });
        }
        if (practical < 0 || practical > maxPractical) {
          return res.status(400).json({
            success: false,
            message: `Practical marks for student (${entry.enrollmentNumber || studentId}) must be between 0 and ${maxPractical}. Received: ${practical}`
          });
        }
      }

      // Unique composite key to prevent duplicates: studentId_subjectId_examType_sessionId
      const recordKey = `${studentId}_${subjectId}_${examType}_${sessionId || 'default'}`;
      const docRef = db.collection(COLLECTIONS.MARKS).doc(recordKey);

      const recordData = {
        studentId,
        enrollmentNumber: entry.enrollmentNumber || '',
        rollNumber: entry.rollNumber || '',
        classId,
        sectionId: sectionId || null,
        sessionId: sessionId || null,
        subjectId,
        examType,
        theoryMarks: theory,
        practicalMarks: practical,
        isAbsent,
        enteredBy: req.user.uid,
        enteredByEmail: req.user.email,
        updatedAt: new Date().toISOString()
      };

      batch.set(docRef, recordData, { merge: true });
      savedEntries.push({ id: recordKey, ...recordData });
    }

    await batch.commit();

    await logAudit(req, {
      action: 'BULK_SAVE_MARKS',
      resource: 'marks',
      details: {
        classId,
        sectionId,
        subjectId,
        examType,
        entryCount: savedEntries.length
      }
    });

    return res.status(200).json({
      success: true,
      message: `Successfully saved marks for ${savedEntries.length} student(s).`,
      count: savedEntries.length,
      data: savedEntries
    });
  } catch (error) {
    console.error('[Bulk Save Marks Error]:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getMarks,
  bulkSaveMarks
};
