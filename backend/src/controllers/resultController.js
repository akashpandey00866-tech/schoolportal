const { db, COLLECTIONS } = require('../config/firebase');
const {
  calculateSubjectResult,
  calculateStudentResult,
  assignClassRanks
} = require('../services/calculationService');
const { logAudit } = require('../services/auditService');

/**
 * Record a state transition in resultHistory collection
 */
async function recordResultHistory(resultId, { previousStatus, newStatus, action, performedBy, reason = null }) {
  try {
    await db.collection(COLLECTIONS.RESULT_HISTORY).add({
      resultId,
      previousStatus,
      newStatus,
      action,
      performedBy: {
        uid: performedBy.uid,
        email: performedBy.email,
        name: performedBy.name,
        role: performedBy.role
      },
      reason,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    console.error('Failed to record result history:', err.message);
  }
}

/**
 * Get results list with role-based visibility filters
 */
async function getResults(req, res) {
  try {
    const { classId, sectionId, sessionId, workflowStatus, studentId } = req.query;

    let query = db.collection(COLLECTIONS.RESULTS);

    // If requester is a Student:
    // STRICT SECURITY: Students can ONLY view their own PUBLISHED results!
    if (req.user.role === 'student' && !req.user.isOwner) {
      if (!req.user.studentId) {
        return res.status(403).json({ success: false, message: 'Student profile not linked.' });
      }
      query = query.where('studentId', '==', req.user.studentId).where('workflowStatus', '==', 'PUBLISHED');
    } else {
      // Admin or Teacher
      if (studentId) query = query.where('studentId', '==', studentId);
      if (classId) query = query.where('classId', '==', classId);
      if (sectionId) query = query.where('sectionId', '==', sectionId);
      if (sessionId) query = query.where('sessionId', '==', sessionId);
      if (workflowStatus) query = query.where('workflowStatus', '==', workflowStatus);
    }

    const snap = await query.get();
    let results = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // Sort by rollNumber or studentName
    results.sort((a, b) => {
      const rA = parseInt(a.rollNumber, 10);
      const rB = parseInt(b.rollNumber, 10);
      if (!isNaN(rA) && !isNaN(rB)) return rA - rB;
      return (a.studentName || '').localeCompare(b.studentName || '');
    });

    return res.json({
      success: true,
      count: results.length,
      data: results
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

/**
 * Get single detailed result record
 */
async function getResultById(req, res) {
  try {
    const { id } = req.params;
    const snap = await db.collection(COLLECTIONS.RESULTS).doc(id).get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Result record not found.' });
    }

    const result = snap.data();

    // Security check for students
    if (req.user.role === 'student' && !req.user.isOwner) {
      if (result.studentId !== req.user.studentId) {
        return res.status(403).json({ success: false, message: 'Unauthorized: Cannot view another student’s result.' });
      }
      if (result.workflowStatus !== 'PUBLISHED') {
        return res.status(403).json({ success: false, message: 'Result is not yet published.' });
      }
    }

    return res.json({ success: true, data: { id: snap.id, ...result } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

/**
 * Calculate results for an entire class-section based on entered marks and subject configs
 */
async function calculateResults(req, res) {
  try {
    const { classId, sectionId, sessionId } = req.body;

    if (!classId || !sessionId) {
      return res.status(400).json({
        success: false,
        message: 'classId and sessionId are required.'
      });
    }

    // 1. Fetch Students
    let sQuery = db.collection(COLLECTIONS.STUDENTS).where('currentClassId', '==', classId);
    if (sectionId) sQuery = sQuery.where('currentSectionId', '==', sectionId);
    const studentSnap = await sQuery.get();
    const students = studentSnap.docs.map(d => ({ id: d.id, ...d.data() }));

    if (students.length === 0) {
      return res.status(404).json({ success: false, message: 'No students found in the specified class/section.' });
    }

    // 2. Fetch Subjects
    const subSnap = await db.collection(COLLECTIONS.SUBJECTS).where('classId', '==', classId).get();
    const subjects = subSnap.docs.map(d => ({ id: d.id, ...d.data() }));

    // 3. Fetch Marks
    let mQuery = db.collection(COLLECTIONS.MARKS)
      .where('classId', '==', classId)
      .where('sessionId', '==', sessionId);
    if (sectionId) mQuery = mQuery.where('sectionId', '==', sectionId);
    const marksSnap = await mQuery.get();
    const allMarks = marksSnap.docs.map(d => ({ id: d.id, ...d.data() }));

    // 4. Fetch School Settings (for passing percentage)
    const settingsSnap = await db.collection(COLLECTIONS.SCHOOL_SETTINGS).doc('default').get();
    const schoolSettings = settingsSnap.exists ? settingsSnap.data() : { passingPercentage: 33 };

    // Group marks by studentId and subjectId
    const marksLookup = new Map(); // key: `${studentId}_${subjectId}` -> { st1, st2, st3, finalTheory, practical, isAbsent }
    for (const m of allMarks) {
      const key = `${m.studentId}_${m.subjectId}`;
      if (!marksLookup.has(key)) {
        marksLookup.set(key, { st1: 0, st2: 0, st3: 0, finalTheory: 0, practical: 0, isAbsent: false });
      }
      const item = marksLookup.get(key);
      if (m.isAbsent) item.isAbsent = true;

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

    // 5. Calculate for each student
    const calculatedStudentResults = [];
    for (const student of students) {
      const subjectResults = [];

      for (const sub of subjects) {
        const markEntry = marksLookup.get(`${student.id}_${sub.id}`) || {
          st1: 0,
          st2: 0,
          st3: 0,
          finalTheory: 0,
          practical: 0,
          isAbsent: false
        };

        const subRes = calculateSubjectResult(markEntry, sub, {
          passingPercentage: schoolSettings.passingPercentage,
          stMethod: 'BEST_OF_3'
        });
        subjectResults.push(subRes);
      }

      const fullResult = calculateStudentResult(student, subjectResults, schoolSettings);
      calculatedStudentResults.push(fullResult);
    }

    // 6. Assign class ranks
    const finalRankedResults = assignClassRanks(calculatedStudentResults);

    return res.json({
      success: true,
      message: 'Results calculated successfully.',
      count: finalRankedResults.length,
      data: finalRankedResults
    });
  } catch (error) {
    console.error('[Calculate Results Error]:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
}

/**
 * Save calculated results as DRAFT
 */
async function saveDraftResults(req, res) {
  try {
    const { results } = req.body; // Array of calculated student results
    if (!Array.isArray(results) || results.length === 0) {
      return res.status(400).json({ success: false, message: 'Invalid or empty results array.' });
    }

    const batch = db.batch();
    const saved = [];

    for (const r of results) {
      const resultDocId = `${r.studentId}_${r.sessionId}_${r.classId}`;
      const docRef = db.collection(COLLECTIONS.RESULTS).doc(resultDocId);

      const existingSnap = await docRef.get();
      const prevData = existingSnap.exists ? existingSnap.data() : null;

      const resultPayload = {
        ...r,
        id: resultDocId,
        workflowStatus: prevData?.workflowStatus === 'REJECTED' ? 'REJECTED' : 'DRAFT',
        updatedAt: new Date().toISOString()
      };

      batch.set(docRef, resultPayload, { merge: true });
      saved.push(resultPayload);
    }

    await batch.commit();

    await logAudit(req, {
      action: 'SAVE_DRAFT_RESULTS',
      resource: 'results',
      details: { count: saved.length }
    });

    return res.json({
      success: true,
      message: `Saved ${saved.length} result(s) as Draft.`,
      data: saved
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

/**
 * Submit results to Admin for verification (Teacher action)
 * Transitions from DRAFT or REJECTED -> SUBMITTED
 */
async function submitResults(req, res) {
  try {
    const { resultIds } = req.body; // Array of result IDs
    if (!Array.isArray(resultIds) || resultIds.length === 0) {
      return res.status(400).json({ success: false, message: 'resultIds array is required.' });
    }

    const batch = db.batch();
    const now = new Date().toISOString();

    for (const id of resultIds) {
      const docRef = db.collection(COLLECTIONS.RESULTS).doc(id);
      const snap = await docRef.get();
      if (!snap.exists) continue;

      const current = snap.data();
      const prevStatus = current.workflowStatus || 'DRAFT';

      batch.update(docRef, {
        workflowStatus: 'SUBMITTED',
        submittedBy: req.user.uid,
        submittedByEmail: req.user.email,
        submittedAt: now,
        rejectionReason: null
      });

      await recordResultHistory(id, {
        previousStatus: prevStatus,
        newStatus: 'SUBMITTED',
        action: 'SUBMIT_FOR_VERIFICATION',
        performedBy: req.user
      });
    }

    await batch.commit();

    await logAudit(req, {
      action: 'SUBMIT_RESULTS',
      resource: 'results',
      details: { resultCount: resultIds.length }
    });

    return res.json({
      success: true,
      message: `Submitted ${resultIds.length} result(s) to Admin for review.`
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

/**
 * Verify results (Admin action)
 * Transitions from SUBMITTED -> VERIFIED
 */
async function verifyResults(req, res) {
  try {
    const { resultIds } = req.body;
    if (!Array.isArray(resultIds) || resultIds.length === 0) {
      return res.status(400).json({ success: false, message: 'resultIds array is required.' });
    }

    const batch = db.batch();
    const now = new Date().toISOString();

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
        verifiedAt: now
      });

      await recordResultHistory(id, {
        previousStatus: prevStatus,
        newStatus: 'VERIFIED',
        action: 'VERIFY_RESULT',
        performedBy: req.user
      });
    }

    await batch.commit();

    await logAudit(req, {
      action: 'VERIFY_RESULTS',
      resource: 'results',
      details: { resultCount: resultIds.length }
    });

    return res.json({
      success: true,
      message: `Verified ${resultIds.length} result(s). They are now ready for publication.`
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

/**
 * Reject results with mandatory reason (Admin action)
 * Transitions from SUBMITTED -> REJECTED
 */
async function rejectResults(req, res) {
  try {
    const { resultIds, rejectionReason } = req.body;
    if (!Array.isArray(resultIds) || resultIds.length === 0 || !rejectionReason) {
      return res.status(400).json({
        success: false,
        message: 'resultIds array and a mandatory rejectionReason are required.'
      });
    }

    const batch = db.batch();
    const now = new Date().toISOString();

    for (const id of resultIds) {
      const docRef = db.collection(COLLECTIONS.RESULTS).doc(id);
      const snap = await docRef.get();
      if (!snap.exists) continue;

      const current = snap.data();
      const prevStatus = current.workflowStatus;

      batch.update(docRef, {
        workflowStatus: 'REJECTED',
        rejectionReason: rejectionReason.trim(),
        rejectedBy: req.user.uid,
        rejectedByEmail: req.user.email,
        rejectedAt: now
      });

      await recordResultHistory(id, {
        previousStatus: prevStatus,
        newStatus: 'REJECTED',
        action: 'REJECT_RESULT',
        performedBy: req.user,
        reason: rejectionReason.trim()
      });
    }

    await batch.commit();

    await logAudit(req, {
      action: 'REJECT_RESULTS',
      resource: 'results',
      details: { resultCount: resultIds.length, reason: rejectionReason }
    });

    return res.json({
      success: true,
      message: `Rejected ${resultIds.length} result(s) with feedback for teacher correction.`
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

/**
 * Publish verified results (Admin action)
 * Transitions from VERIFIED -> PUBLISHED
 * Makes results officially visible to students
 */
async function publishResults(req, res) {
  try {
    const { resultIds } = req.body;
    if (!Array.isArray(resultIds) || resultIds.length === 0) {
      return res.status(400).json({ success: false, message: 'resultIds array is required.' });
    }

    const batch = db.batch();
    const now = new Date().toISOString();
    let publishedCount = 0;

    for (const id of resultIds) {
      const docRef = db.collection(COLLECTIONS.RESULTS).doc(id);
      const snap = await docRef.get();
      if (!snap.exists) continue;

      const current = snap.data();
      // Only verified results can be published
      if (current.workflowStatus !== 'VERIFIED') {
        continue;
      }

      batch.update(docRef, {
        workflowStatus: 'PUBLISHED',
        publishedBy: req.user.uid,
        publishedByEmail: req.user.email,
        publishedAt: now
      });

      await recordResultHistory(id, {
        previousStatus: current.workflowStatus,
        newStatus: 'PUBLISHED',
        action: 'PUBLISH_RESULT',
        performedBy: req.user
      });

      publishedCount++;
    }

    await batch.commit();

    await logAudit(req, {
      action: 'PUBLISH_RESULTS',
      resource: 'results',
      details: { publishedCount, timestamp: now }
    });

    return res.json({
      success: true,
      message: `Successfully published ${publishedCount} result(s). They are now visible on the Student Portal.`,
      publishedCount
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

/**
 * Get Result Transition Audit History
 */
async function getResultHistory(req, res) {
  try {
    const { id } = req.params;
    const snap = await db.collection(COLLECTIONS.RESULT_HISTORY)
      .where('resultId', '==', id)
      .get();

    const history = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    history.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    return res.json({ success: true, count: history.length, data: history });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getResults,
  getResultById,
  calculateResults,
  saveDraftResults,
  submitResults,
  verifyResults,
  rejectResults,
  publishResults,
  getResultHistory
};
