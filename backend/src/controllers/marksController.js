const { db, COLLECTIONS } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected, withMongoTransaction } = require('../config/database');
const Marks = require('../models/Marks');
const Subject = require('../models/Subject');
const Teacher = require('../models/Teacher');
const Student = require('../models/Student');
const { recordAudit, recordSecurityEvent } = require('../services/auditService');
const { validateStudentsInScope, normalizeId, findStudentsByIds, effectiveSectionId, studentMatchesScope } = require('../services/studentMembershipService');

function normalizeAssignmentId(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    if (typeof value.toHexString === 'function') return value.toHexString();
    if (value._id !== undefined && value._id !== value) return normalizeAssignmentId(value._id);
    if (value.id !== undefined && value.id !== value) return normalizeAssignmentId(value.id);
    return '';
  }
  return String(value).trim();
}

async function verifyTeacherAssignment(user, classId, subjectId, sectionId = null, requireUnscopedSection = false) {
  if (user.isOwner || user.role === 'super_admin' || user.role === 'admin') {
    return true;
  }
  if (user.role !== 'teacher' || !user.teacherId) {
    return false;
  }

  const normalizedClassId = normalizeAssignmentId(classId);
  const normalizedSubjectId = normalizeAssignmentId(subjectId);
  const normalizedSectionId = normalizeAssignmentId(sectionId);
  if (!normalizedClassId) return false;

  if (isMongoConnected()) {
    const t = await Teacher.findById(user.teacherId);
    if (!t) return false;
    return (t.assignedClasses || []).some((ac) => {
      const classMatch = normalizeAssignmentId(ac.classId) === normalizedClassId;
      const subjectMatch =
        !normalizedSubjectId ||
        normalizeAssignmentId(ac.subjectId) === normalizedSubjectId;
      const sectionMatch = requireUnscopedSection && !normalizedSectionId
        ? !ac.sectionId
        : !normalizedSectionId || !ac.sectionId || normalizeAssignmentId(ac.sectionId) === normalizedSectionId;
      return classMatch && subjectMatch && sectionMatch;
    });
  }

  const teacherSnap = await db.collection(COLLECTIONS.TEACHERS).doc(user.teacherId).get();
  if (!teacherSnap.exists) return false;

  const tData = teacherSnap.data();
  return (tData.assignedClasses || []).some((ac) => {
    const classMatch = normalizeAssignmentId(ac.classId) === normalizedClassId;
    const subjectMatch =
      !normalizedSubjectId ||
      normalizeAssignmentId(ac.subjectId) === normalizedSubjectId;
    const sectionMatch = requireUnscopedSection && !normalizedSectionId
      ? !ac.sectionId
      : !normalizedSectionId || !ac.sectionId || normalizeAssignmentId(ac.sectionId) === normalizedSectionId;
    return classMatch && subjectMatch && sectionMatch;
  });
}

async function verifyStudentMarksAccess(user, classId, sectionId) {
  if (!user.studentId) return false;
  const normalizedClassId = normalizeAssignmentId(classId);
  const normalizedSectionId = normalizeAssignmentId(sectionId);
  if (!normalizedClassId) return false;

  let student = null;
  if (isMongoConnected()) {
    student = await Student.findById(user.studentId).select('classId sectionId');
  } else {
    const snap = await db.collection(COLLECTIONS.STUDENTS).doc(user.studentId).get();
    if (snap.exists) student = snap.data();
  }
  if (!student) return false;

  const classMatch = normalizeAssignmentId(student.classId) === normalizedClassId;
  const sectionMatch =
    !normalizedSectionId ||
    (student.sectionId && normalizeAssignmentId(student.sectionId) === normalizedSectionId);
  return Boolean(classMatch && sectionMatch);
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

    const isStudentRead = req.user.role === 'student' && !req.user.isOwner;
    const isAllowed = isStudentRead
      ? await verifyStudentMarksAccess(req.user, classId, sectionId)
      : await verifyTeacherAssignment(req.user, classId, subjectId, sectionId);
    if (!isAllowed) {
      await recordSecurityEvent(req, {
        action: 'UNAUTHORIZED_MARKS_VIEW',
        status: 'DENIED',
        module: 'marks',
        reason: 'User attempted to read marks for an unassigned class/section/subject.',
        details: { classId, sectionId: sectionId || null, subjectId },
      });
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You are not assigned to enter marks for this class.',
      });
    }

    let assignments = null;
    if (req.user.role === 'teacher' && !req.user.isOwner) {
      if (isMongoConnected()) {
        const teacher = await Teacher.findById(req.user.teacherId).select('assignedClasses').lean();
        assignments = teacher?.assignedClasses || [];
      } else {
        const teacher = await db.collection(COLLECTIONS.TEACHERS).doc(req.user.teacherId).get();
        assignments = teacher.exists ? (teacher.data().assignedClasses || []) : [];
      }
    }
    let legacyStudents = new Map();
    const allowedRecord = (record) => {
      const student = legacyStudents.get(normalizeId(record.studentId));
      const inferredSection = student && studentMatchesScope(student, { classId: record.classId, sessionId: record.sessionId }) ? effectiveSectionId(student) : '';
      const recordSection = normalizeAssignmentId(record.sectionId || inferredSection);
      if (sectionId && recordSection !== normalizeAssignmentId(sectionId)) return false;
      return !assignments || assignments.some(a =>
        normalizeAssignmentId(a.classId) === normalizeAssignmentId(record.classId) &&
        normalizeAssignmentId(a.subjectId) === normalizeAssignmentId(record.subjectId) &&
        (!a.sectionId || normalizeAssignmentId(a.sectionId) === recordSection)
      );
    };

    if (isMongoConnected()) {
      const filter = {
        classId: normalizeAssignmentId(classId),
        subjectId: normalizeAssignmentId(subjectId),
      };
      if (isStudentRead) filter.studentId = req.user.studentId;
      if (sectionId) filter.$or = [{ sectionId: normalizeAssignmentId(sectionId) }, { sectionId: null }];
      if (sessionId) filter.sessionId = sessionId;
      if (examType) filter.examType = examType;
      const docs = await Marks.find(filter);
      if (assignments || sectionId) legacyStudents = await findStudentsByIds(docs.filter(doc => !doc.sectionId).map(doc => doc.studentId));
      const visible = docs.map((d) => d.toJSON()).filter(allowedRecord);
      return res.json({
        success: true,
        count: visible.length,
        data: visible,
      });
    }

    let query = db
      .collection(COLLECTIONS.MARKS)
      .where('classId', '==', normalizeAssignmentId(classId))
      .where('subjectId', '==', normalizeAssignmentId(subjectId));

    if (isStudentRead) query = query.where('studentId', '==', req.user.studentId);
    if (sessionId) query = query.where('sessionId', '==', sessionId);
    if (examType) query = query.where('examType', '==', examType);

    const snap = await query.get();
    const allMarks = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    if (assignments || sectionId) legacyStudents = await findStudentsByIds(allMarks.filter(mark => !mark.sectionId).map(mark => mark.studentId));
    const marksRecords = allMarks.filter(allowedRecord);

    return res.json({
      success: true,
      count: marksRecords.length,
      data: marksRecords,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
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
    if (normalizeAssignmentId(subject.classId) !== normalizeAssignmentId(classId)) {
      return res.status(400).json({ success: false, message: 'The selected subject does not belong to this class.' });
    }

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

    // Every submitted student must belong to the submitted class/section/session
    // before any mark record is written.
    const submittedStudentIds = [...new Set(validatedEntries.map((entry) => normalizeId(entry.studentId)).filter(Boolean))];
    if (submittedStudentIds.length > 0) {
      const membership = await validateStudentsInScope(submittedStudentIds, {
        classId,
        sectionId,
        sessionId,
      });
      if (!membership.ok) {
        await recordSecurityEvent(req, {
          action: 'CROSS_CLASS_MARKS_REJECTED',
          status: 'DENIED',
          module: 'marks',
          reason: 'Marks submission referenced students outside the submitted class/section/session scope.',
          details: {
            classId,
            sectionId: sectionId || null,
            sessionId: sessionId || null,
            subjectId,
            examType,
            missingCount: membership.missing.length,
            mismatchedCount: membership.mismatched.length,
          },
        });
        if (membership.missing.length > 0) {
          return res.status(400).json({
            success: false,
            message: 'One or more submitted student records could not be found.',
            errorCode: 'INVALID_STUDENT_REFERENCE',
          });
        }
        return res.status(403).json({
          success: false,
          message: 'Submitted students do not belong to the selected class, section, or session.',
          errorCode: 'STUDENT_OUTSIDE_CLASS_SCOPE',
        });
      }
      const students = await findStudentsByIds(submittedStudentIds);
      const sectionPermissions = new Map();
      for (const item of validatedEntries) {
        item.sectionId = effectiveSectionId(students.get(normalizeId(item.studentId))) || null;
        const key = item.sectionId || '';
        if (!sectionPermissions.has(key)) {
          // An unsectioned student requires a class-wide assignment.
          sectionPermissions.set(key, await verifyTeacherAssignment(req.user, classId, subjectId, item.sectionId, !item.sectionId));
        }
        if (!sectionPermissions.get(key)) return res.status(403).json({ success: false, message: 'Forbidden: Student is outside your assigned section.' });
      }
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
                sectionId: item.sectionId,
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
        sectionId: item.sectionId,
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
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  getMarks,
  bulkSaveMarks,
};
