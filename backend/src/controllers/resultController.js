const { db, COLLECTIONS } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected, withMongoTransaction } = require('../config/database');
const Result = require('../models/Result');
const ResultHistory = require('../models/ResultHistory');
const Student = require('../models/Student');
const Subject = require('../models/Subject');
const Marks = require('../models/Marks');
const Teacher = require('../models/Teacher');
const SchoolSetting = require('../models/SchoolSetting');
const Notification = require('../models/Notification');
const {
  calculateSubjectResult,
  calculateStudentResult,
  assignClassRanks,
} = require('../services/calculationService');
const { recordAudit, recordSecurityEvent } = require('../services/auditService');
const { findStudentsByIds, studentMatchesScope, effectiveSectionId, effectiveSessionId } = require('../services/studentMembershipService');
const { withAcademicNames } = require('../services/academicReferenceService');

async function getTeacherAssignments(user) {
  if (!user.teacherId) return [];
  if (isMongoConnected()) {
    const t = await Teacher.findById(user.teacherId);
    return (t?.assignedClasses || []).filter(assignment => assignment.subjectId);
  }
  const tSnap = await db.collection(COLLECTIONS.TEACHERS).doc(user.teacherId).get();
  if (!tSnap.exists) return [];
  return (tSnap.data().assignedClasses || []).filter(assignment => assignment.subjectId);
}
const scopeId = (v) => v == null ? '' : String(v._id || v.id || v);
const matchesAssignment = (assignments, classId, sectionId) => assignments.some((a) =>
  scopeId(a.classId) === scopeId(classId) && (!a.sectionId || scopeId(a.sectionId) === scopeId(sectionId))
);
const INTERNAL_CALCULATION = Symbol('internalResultCalculation');

function teacherResultView(result, assignments) {
  const relevant = assignments.filter(a => matchesAssignment([a], result.classId, result.sectionId));
  const allowed = new Set(relevant.map(a => scopeId(a.subjectId)).filter(Boolean));
  return {
    id: result.id || scopeId(result._id), studentId: result.studentId,
    studentName: result.studentName, enrollmentNumber: result.enrollmentNumber,
    rollNumber: result.rollNumber, classId: result.classId, sectionId: result.sectionId,
    sessionId: result.sessionId, workflowStatus: result.workflowStatus,
    submittedAt: result.submittedAt,
    subjectResults: (result.subjectResults || []).filter(subject => allowed.has(scopeId(subject.subjectId))),
    subjectRestricted: true,
  };
}

async function recordResultHistoryEntry(
  resultId,
  { previousStatus, newStatus, action, performedBy, reason = null },
  session = null
) {
  try {
    if (isMongoConnected()) {
      await ResultHistory.create(
        [
          {
            resultId,
            previousStatus,
            newStatus,
            action,
            performedBy: {
              userId: performedBy._id || null,
              email: performedBy.email || '',
              name: performedBy.fullName || performedBy.name || '',
              role: performedBy.role || '',
            },
            reason,
            timestamp: new Date().toISOString(),
          },
        ],
        session ? { session } : {}
      );
      return;
    }

    await db.collection(COLLECTIONS.RESULT_HISTORY).add({
      resultId,
      previousStatus,
      newStatus,
      action,
      performedBy: {
        uid: performedBy.uid,
        email: performedBy.email,
        name: performedBy.name,
        role: performedBy.role,
      },
      reason,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Failed to record result history:', err.message);
  }
}

async function getResults(req, res) {
  try {
    const { classId, sectionId, sessionId, workflowStatus, studentId } = req.query;

    if (
      !req.user.isOwner &&
      ['accounts_admin', 'accounts_staff'].includes(req.user.role)
    ) {
      await recordSecurityEvent(req, {
        action: 'UNAUTHORIZED_RESULT_VIEW',
        status: 'DENIED',
        module: 'results',
        reason: 'Accounts staff attempted to access academic results.',
      });
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Accounts staff cannot access academic results.',
      });
    }

    if (isMongoConnected()) {
      const filter = {};
      let teacherAssignments = null;
      if (req.user.role === 'student' && !req.user.isOwner) {
        if (!req.user.studentId) {
          return res.status(403).json({ success: false, message: 'Student profile not linked.' });
        }
        filter.studentId = req.user.studentId;
        filter.workflowStatus = 'PUBLISHED';
      } else if (req.user.role === 'teacher' && !req.user.isOwner) {
        teacherAssignments = await getTeacherAssignments(req.user);
        const allowedClasses = teacherAssignments.map((a) => scopeId(a.classId));
        if (classId && !allowedClasses.includes(String(classId))) {
          return res.status(403).json({ success: false, message: 'Forbidden: Not assigned to this class.' });
        }
        filter.classId = classId || { $in: allowedClasses };
        if (sectionId) filter.sectionId = sectionId;
        if (sessionId) filter.sessionId = sessionId;
        if (workflowStatus) filter.workflowStatus = workflowStatus;
        if (studentId) filter.studentId = studentId;
      } else {
        if (studentId) filter.studentId = studentId;
        if (classId) filter.classId = classId;
        if (sectionId) filter.sectionId = sectionId;
        if (sessionId) filter.sessionId = sessionId;
        if (workflowStatus) filter.workflowStatus = workflowStatus;
      }

      const docs = await Result.find(filter);
      const results = docs.map((d) => d.toJSON()).filter((r) => !teacherAssignments || matchesAssignment(teacherAssignments, r.classId, r.sectionId));
      results.sort((a, b) => {
        const rA = parseInt(a.rollNumber, 10);
        const rB = parseInt(b.rollNumber, 10);
        if (!isNaN(rA) && !isNaN(rB)) return rA - rB;
        return (a.studentName || '').localeCompare(b.studentName || '');
      });

      const scopedResults = teacherAssignments ? results.map(r => teacherResultView(r, teacherAssignments)) : results;
      const data = await withAcademicNames(scopedResults, { mongo: true });
      return res.json({ success: true, count: results.length, data });
    }

    let query = db.collection(COLLECTIONS.RESULTS);

    if (req.user.role === 'student' && !req.user.isOwner) {
      if (!req.user.studentId) {
        return res.status(403).json({ success: false, message: 'Student profile not linked.' });
      }
      query = query.where('studentId', '==', req.user.studentId).where('workflowStatus', '==', 'PUBLISHED');
    } else {
      if (studentId) query = query.where('studentId', '==', studentId);
      if (classId) query = query.where('classId', '==', classId);
      if (sectionId) query = query.where('sectionId', '==', sectionId);
      if (sessionId) query = query.where('sessionId', '==', sessionId);
      if (workflowStatus) query = query.where('workflowStatus', '==', workflowStatus);
    }

    const snap = await query.get();
    let results = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

    let teacherAssignments = null;
    if (req.user.role === 'teacher' && !req.user.isOwner) {
      const assignments = await getTeacherAssignments(req.user);
      teacherAssignments = assignments;
      results = results.filter((r) => matchesAssignment(assignments, r.classId, r.sectionId));
    }

    results.sort((a, b) => {
      const rA = parseInt(a.rollNumber, 10);
      const rB = parseInt(b.rollNumber, 10);
      if (!isNaN(rA) && !isNaN(rB)) return rA - rB;
      return (a.studentName || '').localeCompare(b.studentName || '');
    });

    const scopedResults = teacherAssignments ? results.map(r => teacherResultView(r, teacherAssignments)) : results;
    const data = await withAcademicNames(scopedResults, { mongo: false });
    return res.json({ success: true, count: results.length, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getResultById(req, res) {
  try {
    const { id } = req.params;
    let result = null;

    if (isMongoConnected()) {
      const doc = await Result.findById(id);
      if (!doc) return res.status(404).json({ success: false, message: 'Result record not found.' });
      result = doc.toJSON();
    } else {
      const snap = await db.collection(COLLECTIONS.RESULTS).doc(id).get();
      if (!snap.exists) {
        return res.status(404).json({ success: false, message: 'Result record not found.' });
      }
      result = { id: snap.id, ...snap.data() };
    }

    if (req.user.role === 'student' && !req.user.isOwner) {
      if (!req.user.studentId || !result.studentId || String(result.studentId) !== String(req.user.studentId)) {
        await recordSecurityEvent(req, {
          action: 'UNAUTHORIZED_RESULT_VIEW',
          status: 'DENIED',
          module: 'results',
          entityId: id,
          reason: 'Student attempted to view another student result.',
        });
        return res.status(403).json({ success: false, message: 'Unauthorized: Cannot view another student’s result.' });
      }
      if (result.workflowStatus !== 'PUBLISHED') {
        return res.status(403).json({ success: false, message: 'Result is not yet published.' });
      }
    }

    if (req.user.role === 'teacher' && !req.user.isOwner) {
      const assignments = await getTeacherAssignments(req.user);
      if (!matchesAssignment(assignments, result.classId, result.sectionId)) {
        return res.status(403).json({ success: false, message: 'Forbidden: Result belongs to an unassigned class.' });
      }
      result = teacherResultView(result, assignments);
    }

    const [withNames] = await withAcademicNames([result], { mongo: isMongoConnected() });
    return res.json({ success: true, data: withNames });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function calculateResults(req, res) {
  try {
    const { classId, sectionId, sessionId } = req.body;

    if (!classId || !sessionId) {
      return res.status(400).json({
        success: false,
        message: 'classId and sessionId are required.',
      });
    }

    let assignments = null;
    if (req.user.role === 'teacher' && !req.user.isOwner) {
      assignments = await getTeacherAssignments(req.user);
      if (!assignments.some((a) => scopeId(a.classId) === scopeId(classId)) || (sectionId && !matchesAssignment(assignments, classId, sectionId))) {
        return res.status(403).json({ success: false, message: 'Forbidden: Not assigned to this class.' });
      }
    }

    let students = [];
    let subjects = [];
    let allMarks = [];
    let schoolSettings = { passingPercentage: 33 };

    if (isMongoConnected()) {
      const stuFilter = { classId, sessionId, status: { $ne: 'inactive' } };
      if (sectionId) stuFilter.sectionId = sectionId;
      const mFilter = { classId, sessionId };
      if (sectionId) mFilter.$or = [{ sectionId }, { sectionId: null }];

      const [stuDocs, subDocs, marksDocs, settingsDoc] = await Promise.all([
        Student.find(stuFilter),
        Subject.find({ classId, isActive: { $ne: false } }),
        Marks.find(mFilter),
        SchoolSetting.findOne({ singletonKey: 'default' }),
      ]);

      students = stuDocs.map((d) => d.toJSON());
      subjects = subDocs.map((d) => d.toJSON());
      allMarks = marksDocs.map((d) => d.toJSON());
      if (settingsDoc) schoolSettings = settingsDoc.toJSON();
    } else {
      let sQuery = db.collection(COLLECTIONS.STUDENTS).where('currentClassId', '==', classId);
      if (sectionId) sQuery = sQuery.where('currentSectionId', '==', sectionId);
      const studentSnap = await sQuery.get();
      students = studentSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      students = students.filter((student) => effectiveSessionId(student) === String(sessionId) && student.status !== 'inactive');

      const subSnap = await db.collection(COLLECTIONS.SUBJECTS).where('classId', '==', classId).get();
      subjects = subSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

      let mQuery = db
        .collection(COLLECTIONS.MARKS)
        .where('classId', '==', classId)
        .where('sessionId', '==', sessionId);
      const marksSnap = await mQuery.get();
      allMarks = marksSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

      const settingsSnap = await db.collection(COLLECTIONS.SCHOOL_SETTINGS).doc('default').get();
      if (settingsSnap.exists) schoolSettings = settingsSnap.data();
    }

    if (assignments) {
      students = students.filter((s) => matchesAssignment(assignments, classId, s.sectionId || s.currentSectionId));
    }
    const studentSections = new Map(students.map(student => [scopeId(student.id), effectiveSectionId(student)]));
    allMarks = allMarks.filter((m) => {
      const studentId = scopeId(m.studentId);
      if (!studentSections.has(studentId)) return false;
      const markSection = scopeId(m.sectionId) || studentSections.get(studentId);
      if (sectionId && markSection !== scopeId(sectionId)) return false;
      return !assignments || matchesAssignment(assignments, classId, markSection);
    });
    if (students.length === 0) {
      return res.status(404).json({ success: false, message: 'No students found in the specified class/section.' });
    }

    const marksLookup = new Map();
    for (const m of allMarks) {
      const key = `${String(m.studentId)}_${String(m.subjectId)}`;
      if (!marksLookup.has(key)) {
        marksLookup.set(key, { st1: 0, st2: 0, st3: 0, finalTheory: 0, practical: 0, isAbsent: false });
      }
      const item = marksLookup.get(key);
      // A missed periodic test must not mark the final subject exam absent.
      if (m.examType === 'FINAL' && m.isAbsent) item.isAbsent = true;

      if (m.examType === 'ST1') item.st1 = m.theoryMarks;
      else if (m.examType === 'ST2') item.st2 = m.theoryMarks;
      else if (m.examType === 'ST3') item.st3 = m.theoryMarks;
      else if (m.examType === 'FINAL') {
        item.finalTheory = m.theoryMarks;
        item.practical = m.practicalMarks || item.practical;
      } else if (m.examType === 'PRACTICAL') {
        item.practical = m.practicalMarks;
      }
    }

    const calculatedStudentResults = [];
    for (const student of students) {
      const subjectResults = [];
      for (const sub of subjects) {
        const markEntry = marksLookup.get(`${String(student.id)}_${String(sub.id)}`) || {
          st1: 0,
          st2: 0,
          st3: 0,
          finalTheory: 0,
          practical: 0,
          isAbsent: false,
        };

        const subRes = calculateSubjectResult(markEntry, sub, {
          passingPercentage: schoolSettings.passingPercentage,
          stMethod: 'BEST_OF_3',
        });
        subjectResults.push(subRes);
      }

      const fullResult = calculateStudentResult(student, subjectResults, schoolSettings);
      fullResult.sessionId = sessionId;
      fullResult.classId = classId;
      if (sectionId) fullResult.sectionId = sectionId;
      calculatedStudentResults.push(fullResult);
    }

    const finalRankedResults = assignClassRanks(calculatedStudentResults);

    return res.json({
      success: true,
      message: 'Results calculated successfully.',
      count: finalRankedResults.length,
      data: assignments && !req[INTERNAL_CALCULATION] ? finalRankedResults.map(r => teacherResultView(r, assignments)) : finalRankedResults,
    });
  } catch (error) {
    console.error('[Calculate Results Error]:', error);
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function saveDraftResults(req, res) {
  try {
    if (req.user.role === 'teacher' && !req.user.isOwner && !req[INTERNAL_CALCULATION]) {
      return res.status(403).json({ success: false, message: 'Teacher results must be calculated and saved by the server.' });
    }
    const { results } = req.body;
    if (!Array.isArray(results) || results.length === 0) {
      return res.status(400).json({ success: false, message: 'Invalid or empty results array.' });
    }

    if (req.user.role === 'teacher' && !req.user.isOwner) {
      const assignments = await getTeacherAssignments(req.user);
      const studentMap = await findStudentsByIds(results.map((r) => r.studentId));
      for (const r of results) {
        const student = studentMap.get(scopeId(r.studentId));
        if (!student || !studentMatchesScope(student, { classId: r.classId, sectionId: r.sectionId }) ||
            !matchesAssignment(assignments, r.classId, effectiveSectionId(student))) {
          return res.status(403).json({ success: false, message: 'Forbidden: Student is outside your assigned class or section.' });
        }
        r.sectionId = effectiveSectionId(student) || null;
      }
    }

    if (isMongoConnected()) {
      // Validate the whole batch before writing: recalculation must not move a
      // submitted, verified or published result back to draft.
      for (const r of results) {
        const existing = await Result.findOne({ studentId: r.studentId, sessionId: r.sessionId, classId: r.classId }).select('workflowStatus');
        if (existing && !['DRAFT', 'REJECTED'].includes(existing.workflowStatus || 'DRAFT')) {
          return res.status(409).json({ success: false, message: 'A submitted, verified or published result cannot be overwritten. Refresh the results first.' });
        }
      }
      const saved = await withMongoTransaction(async (session) => {
        const out = [];
        for (const r of results) {
          const existing = await Result.findOne(
            { studentId: r.studentId, sessionId: r.sessionId, classId: r.classId },
            null,
            session ? { session } : {}
          );
          if (existing && !['DRAFT', 'REJECTED'].includes(existing.workflowStatus || 'DRAFT')) {
            const error = new Error('A submitted, verified or published result cannot be overwritten.');
            error.statusCode = 409;
            throw error;
          }
          const nextStatus = existing?.workflowStatus === 'REJECTED' ? 'REJECTED' : 'DRAFT';
          const doc = await Result.findOneAndUpdate(
            { studentId: r.studentId, sessionId: r.sessionId, classId: r.classId },
            {
              $set: {
                ...r,
                workflowStatus: nextStatus,
              },
            },
            { upsert: true, new: true, ...(session ? { session } : {}) }
          );
          out.push(doc.toJSON());
        }

        await recordAudit(
          req,
          {
            action: 'SAVE_DRAFT_RESULTS',
            module: 'results',
            entityType: 'result',
            newValues: { count: out.length },
          },
          { session }
        );
        return out;
      });

      return res.json({
        success: true,
        message: `Saved ${saved.length} result(s) as Draft.`,
        data: saved,
      });
    }

    const batch = db.batch();
    const saved = [];

    for (const r of results) {
      const resultDocId = `${r.studentId}_${r.sessionId}_${r.classId}`;
      const docRef = db.collection(COLLECTIONS.RESULTS).doc(resultDocId);

      const existingSnap = await docRef.get();
      const prevData = existingSnap.exists ? existingSnap.data() : null;

      if (prevData && !['DRAFT', 'REJECTED'].includes(prevData.workflowStatus || 'DRAFT')) {
        return res.status(409).json({
          success: false,
          message: 'A submitted, verified or published result cannot be overwritten. Refresh the results first.',
        });
      }

      const resultPayload = {
        ...r,
        id: resultDocId,
        workflowStatus: prevData?.workflowStatus === 'REJECTED' ? 'REJECTED' : 'DRAFT',
        updatedAt: new Date().toISOString(),
      };

      batch.set(docRef, resultPayload, { merge: true });
      saved.push(resultPayload);
    }

    await batch.commit();

    await recordAudit(req, {
      action: 'SAVE_DRAFT_RESULTS',
      module: 'results',
      entityType: 'result',
      newValues: { count: saved.length },
    });

    return res.json({
      success: true,
      message: `Saved ${saved.length} result(s) as Draft.`,
      data: saved,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, message: publicErrorMessage(error) });
  }
}

// Calculate and persist on the server so subject-scoped teachers never receive
// or submit another subject's marks in a client-controlled result payload.
async function calculateAndSaveResults(req, res) {
  const capture = () => ({ code: 200, body: null, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });
  try {
    req[INTERNAL_CALCULATION] = true;
    const calculation = capture();
    await calculateResults(req, calculation);
    if (calculation.code >= 400 || !calculation.body?.success) return res.status(calculation.code).json(calculation.body);
    const calculated = calculation.body.data || [];
    const editable = [];
    for (const result of calculated) {
      let existing;
      if (isMongoConnected()) {
        existing = await Result.findOne({ studentId: result.studentId, classId: result.classId, sessionId: result.sessionId }).select('workflowStatus').lean();
      } else {
        const id = `${result.studentId}_${result.sessionId}_${result.classId}`;
        const snap = await db.collection(COLLECTIONS.RESULTS).doc(id).get();
        existing = snap.exists ? snap.data() : null;
      }
      if (!existing || ['DRAFT', 'REJECTED'].includes(existing.workflowStatus || 'DRAFT')) editable.push(result);
    }
    if (!editable.length) return res.status(409).json({ success: false, message: 'No draft or rejected results are available to update.' });
    const originalBody = req.body;
    req.body = { results: editable };
    const saved = capture();
    try { await saveDraftResults(req, saved); } finally { req.body = originalBody; }
    if (saved.code >= 400 || !saved.body?.success) return res.status(saved.code).json(saved.body);
    return res.json({ success: true, count: editable.length, message: `Calculated and saved ${editable.length} result(s).` });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, message: publicErrorMessage(error) });
  } finally {
    delete req[INTERNAL_CALCULATION];
  }
}

async function submitResults(req, res) {
  try {
    const { resultIds } = req.body;
    if (!Array.isArray(resultIds) || resultIds.length === 0) {
      return res.status(400).json({ success: false, message: 'resultIds array is required.' });
    }

    const now = new Date().toISOString();
    const assignments = req.user.role === 'teacher' && !req.user.isOwner
      ? await getTeacherAssignments(req.user) : null;

    if (isMongoConnected()) {
      if (assignments) {
        const selected = await Result.find({ _id: { $in: resultIds } }).select('classId sectionId');
        if (selected.some((doc) => !matchesAssignment(assignments, doc.classId, doc.sectionId))) {
          return res.status(403).json({ success: false, message: 'Forbidden: Result belongs to an unassigned class.' });
        }
      }
      let submittedCount = 0;
      await withMongoTransaction(async (session) => {
        for (const id of resultIds) {
          const doc = await Result.findById(id, null, session ? { session } : {});
          if (!doc) continue;
          if (assignments && !matchesAssignment(assignments, doc.classId, doc.sectionId)) {
            const error = new Error('Forbidden: Result belongs to an unassigned class.');
            error.statusCode = 403;
            throw error;
          }
          const prevStatus = doc.workflowStatus || 'DRAFT';
          if (!['DRAFT', 'REJECTED'].includes(prevStatus)) continue;

          doc.workflowStatus = 'SUBMITTED';
          doc.submittedByEmail = req.user.email;
          doc.submittedAt = now;
          doc.rejectionReason = null;
          await doc.save(session ? { session } : {});

          await recordResultHistoryEntry(
            doc._id,
            {
              previousStatus: prevStatus,
              newStatus: 'SUBMITTED',
              action: 'SUBMIT_FOR_VERIFICATION',
              performedBy: req.user,
            },
            session
          );
          submittedCount++;
        }

        await recordAudit(
          req,
          {
            action: 'SUBMIT_RESULTS',
            module: 'results',
            entityType: 'result',
            newValues: { resultIds, submittedCount },
          },
          { session }
        );
      });

      return res.json({
        success: true,
        message: `Submitted ${submittedCount} result(s) to Admin for review.`,
      });
    }

    const batch = db.batch();
    const records = [];
    for (const id of resultIds) {
      const docRef = db.collection(COLLECTIONS.RESULTS).doc(id);
      const snap = await docRef.get();
      if (!snap.exists) continue;

      const current = snap.data();
      if (assignments && !matchesAssignment(assignments, current.classId, current.sectionId)) {
        return res.status(403).json({ success: false, message: 'Forbidden: Result belongs to an unassigned class.' });
      }
      records.push({ id, docRef, current });
    }
    let submittedCount = 0;
    for (const { id, docRef, current } of records) {
      const prevStatus = current.workflowStatus || 'DRAFT';
      if (!['DRAFT', 'REJECTED'].includes(prevStatus)) continue;
      submittedCount++;

      batch.update(docRef, {
        workflowStatus: 'SUBMITTED',
        submittedBy: req.user.uid,
        submittedByEmail: req.user.email,
        submittedAt: now,
        rejectionReason: null,
      });

      await recordResultHistoryEntry(id, {
        previousStatus: prevStatus,
        newStatus: 'SUBMITTED',
        action: 'SUBMIT_FOR_VERIFICATION',
        performedBy: req.user,
      });
    }

    await batch.commit();

    await recordAudit(req, {
      action: 'SUBMIT_RESULTS',
      module: 'results',
      entityType: 'result',
      newValues: { resultCount: submittedCount },
    });

    return res.json({
      success: true,
      message: `Submitted ${submittedCount} result(s) to Admin for review.`,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function verifyResults(req, res) {
  try {
    const { resultIds } = req.body;
    if (!Array.isArray(resultIds) || resultIds.length === 0) {
      return res.status(400).json({ success: false, message: 'resultIds array is required.' });
    }

    const now = new Date().toISOString();

    if (isMongoConnected()) {
      let verifiedCount = 0;
      await withMongoTransaction(async (session) => {
        for (const id of resultIds) {
          const doc = await Result.findById(id, null, session ? { session } : {});
          if (!doc) continue;
          const prevStatus = doc.workflowStatus;
          if (prevStatus !== 'SUBMITTED') continue;

          doc.workflowStatus = 'VERIFIED';
          doc.verifiedByEmail = req.user.email;
          doc.verifiedAt = now;
          await doc.save(session ? { session } : {});

          await recordResultHistoryEntry(
            doc._id,
            {
              previousStatus: prevStatus,
              newStatus: 'VERIFIED',
              action: 'VERIFY_RESULT',
              performedBy: req.user,
            },
            session
          );
          verifiedCount++;
        }

        await recordAudit(
          req,
          {
            action: 'VERIFY_RESULTS',
            module: 'results',
            entityType: 'result',
            newValues: { resultIds, verifiedCount },
          },
          { session }
        );
      });

      return res.json({
        success: true,
        message: `Verified ${verifiedCount} result(s). They are now ready for publication.`,
      });
    }

    const batch = db.batch();
    for (const id of resultIds) {
      const docRef = db.collection(COLLECTIONS.RESULTS).doc(id);
      const snap = await docRef.get();
      if (!snap.exists) continue;

      const current = snap.data();
      const prevStatus = current.workflowStatus;

      batch.update(docRef, {
        workflowStatus: 'VERIFIED',
        verifiedBy: req.user.uid,
        verifiedByEmail: req.user.email,
        verifiedAt: now,
      });

      await recordResultHistoryEntry(id, {
        previousStatus: prevStatus,
        newStatus: 'VERIFIED',
        action: 'VERIFY_RESULT',
        performedBy: req.user,
      });
    }

    await batch.commit();

    await recordAudit(req, {
      action: 'VERIFY_RESULTS',
      module: 'results',
      entityType: 'result',
      newValues: { resultCount: resultIds.length },
    });

    return res.json({
      success: true,
      message: `Verified ${resultIds.length} result(s). They are now ready for publication.`,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function rejectResults(req, res) {
  try {
    const { resultIds, rejectionReason } = req.body;
    if (!Array.isArray(resultIds) || resultIds.length === 0 || !rejectionReason) {
      return res.status(400).json({
        success: false,
        message: 'resultIds array and a mandatory rejectionReason are required.',
      });
    }

    const now = new Date().toISOString();
    const cleanReason = String(rejectionReason).trim();

    if (isMongoConnected()) {
      let rejectedCount = 0;
      await withMongoTransaction(async (session) => {
        for (const id of resultIds) {
          const doc = await Result.findById(id, null, session ? { session } : {});
          if (!doc) continue;
          const prevStatus = doc.workflowStatus;

          doc.workflowStatus = 'REJECTED';
          doc.rejectionReason = cleanReason;
          await doc.save(session ? { session } : {});

          await recordResultHistoryEntry(
            doc._id,
            {
              previousStatus: prevStatus,
              newStatus: 'REJECTED',
              action: 'REJECT_RESULT',
              performedBy: req.user,
              reason: cleanReason,
            },
            session
          );
          rejectedCount++;
        }

        await recordAudit(
          req,
          {
            action: 'REJECT_RESULTS',
            module: 'results',
            entityType: 'result',
            reason: cleanReason,
            newValues: { resultIds, rejectedCount },
          },
          { session }
        );
      });

      return res.json({
        success: true,
        message: `Rejected ${rejectedCount} result(s) with feedback for teacher correction.`,
      });
    }

    const batch = db.batch();
    for (const id of resultIds) {
      const docRef = db.collection(COLLECTIONS.RESULTS).doc(id);
      const snap = await docRef.get();
      if (!snap.exists) continue;

      const current = snap.data();
      const prevStatus = current.workflowStatus;

      batch.update(docRef, {
        workflowStatus: 'REJECTED',
        rejectionReason: cleanReason,
        rejectedBy: req.user.uid,
        rejectedByEmail: req.user.email,
        rejectedAt: now,
      });

      await recordResultHistoryEntry(id, {
        previousStatus: prevStatus,
        newStatus: 'REJECTED',
        action: 'REJECT_RESULT',
        performedBy: req.user,
        reason: cleanReason,
      });
    }

    await batch.commit();

    await recordAudit(req, {
      action: 'REJECT_RESULTS',
      module: 'results',
      entityType: 'result',
      reason: cleanReason,
      newValues: { resultCount: resultIds.length },
    });

    return res.json({
      success: true,
      message: `Rejected ${resultIds.length} result(s) with feedback for teacher correction.`,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function publishResults(req, res) {
  try {
    const { resultIds } = req.body;
    if (!Array.isArray(resultIds) || resultIds.length === 0) {
      return res.status(400).json({ success: false, message: 'resultIds array is required.' });
    }

    const now = new Date().toISOString();

    if (isMongoConnected()) {
      let publishedCount = 0;
      await withMongoTransaction(async (session) => {
        for (const id of resultIds) {
          const doc = await Result.findById(id, null, session ? { session } : {});
          if (!doc || doc.workflowStatus !== 'VERIFIED') continue;

          doc.workflowStatus = 'PUBLISHED';
          doc.publishedByEmail = req.user.email;
          doc.publishedAt = now;
          await doc.save(session ? { session } : {});

          await recordResultHistoryEntry(
            doc._id,
            {
              previousStatus: 'VERIFIED',
              newStatus: 'PUBLISHED',
              action: 'PUBLISH_RESULT',
              performedBy: req.user,
            },
            session
          );

          if (doc.studentId) {
            const stu = await Student.findById(doc.studentId).select('userId');
            if (stu?.userId) {
              await Notification.create(
                [
                  {
                    recipientUserId: stu.userId,
                    title: 'Result Published',
                    message: `Your result (${doc.percentage}% - ${doc.overallStatus}) has been published.`,
                    module: 'results',
                    referenceId: doc._id.toString(),
                  },
                ],
                session ? { session } : {}
              );
            }
          }

          publishedCount++;
        }

        await recordAudit(
          req,
          {
            action: 'PUBLISH_RESULTS',
            module: 'results',
            entityType: 'result',
            newValues: { resultIds, publishedCount, timestamp: now },
          },
          { session }
        );
      });

      return res.json({
        success: true,
        message: `Successfully published ${publishedCount} result(s). They are now visible on the Student Portal.`,
        publishedCount,
      });
    }

    const batch = db.batch();
    let publishedCount = 0;

    for (const id of resultIds) {
      const docRef = db.collection(COLLECTIONS.RESULTS).doc(id);
      const snap = await docRef.get();
      if (!snap.exists) continue;

      const current = snap.data();
      if (current.workflowStatus !== 'VERIFIED') continue;

      batch.update(docRef, {
        workflowStatus: 'PUBLISHED',
        publishedBy: req.user.uid,
        publishedByEmail: req.user.email,
        publishedAt: now,
      });

      await recordResultHistoryEntry(id, {
        previousStatus: current.workflowStatus,
        newStatus: 'PUBLISHED',
        action: 'PUBLISH_RESULT',
        performedBy: req.user,
      });

      publishedCount++;
    }

    await batch.commit();

    await recordAudit(req, {
      action: 'PUBLISH_RESULTS',
      module: 'results',
      entityType: 'result',
      newValues: { publishedCount, timestamp: now },
    });

    return res.json({
      success: true,
      message: `Successfully published ${publishedCount} result(s). They are now visible on the Student Portal.`,
      publishedCount,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getResultHistory(req, res) {
  try {
    const { id } = req.params;

    if (isMongoConnected()) {
      const docs = await ResultHistory.find({ resultId: id }).sort({ createdAt: -1 });
      return res.json({ success: true, count: docs.length, data: docs.map((d) => d.toJSON()) });
    }

    const snap = await db.collection(COLLECTIONS.RESULT_HISTORY).where('resultId', '==', id).get();
    const history = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    history.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    return res.json({ success: true, count: history.length, data: history });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  getResults,
  getResultById,
  calculateResults,
  calculateAndSaveResults,
  saveDraftResults,
  submitResults,
  verifyResults,
  rejectResults,
  publishResults,
  getResultHistory,
};
