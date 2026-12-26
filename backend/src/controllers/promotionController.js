const { db, COLLECTIONS } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected, withMongoTransaction } = require('../config/database');
const PromotionRequest = require('../models/PromotionRequest');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const mongoose = require('mongoose');
const { recordAudit, recordSecurityEvent } = require('../services/auditService');
const { validateStudentsInScope, normalizeId, studentMatchesScope, findStudentsByIds, effectiveSectionId } = require('../services/studentMembershipService');

async function verifyTeacherPromotionScope(user, classId, sectionId = null) {
  if (user.isOwner || user.role === 'super_admin' || user.role === 'admin') return true;
  if (user.role !== 'teacher' || !user.teacherId) return false;

  const teacherId = normalizeId(user.teacherId);
  let teacherData = null;
  if (isMongoConnected()) {
    let teacher = null;
    if (mongoose.isValidObjectId(teacherId)) {
      teacher = await Teacher.findById(teacherId);
    }
    if (!teacher) teacher = await Teacher.findOne({ legacyId: teacherId });
    teacherData = teacher ? teacher.toObject() : null;
  } else {
    const teacherSnap = await db.collection(COLLECTIONS.TEACHERS).doc(teacherId).get();
    teacherData = teacherSnap.exists ? teacherSnap.data() : null;
  }
  if (!teacherData) return false;

  return (teacherData.assignedClasses || []).some((ac) => {
    const classMatch = normalizeId(ac.classId) === normalizeId(classId);
    const sectionMatch = !ac.sectionId || (sectionId && normalizeId(ac.sectionId) === normalizeId(sectionId));
    return classMatch && sectionMatch;
  });
}

async function validatePromotionStudents(req, studentIds, scope, stage) {
  const membership = await validateStudentsInScope(studentIds, {
    classId: scope.classId,
    sectionId: scope.sectionId,
    sessionId: scope.sessionId,
  });
  if (membership.ok) return null;

  await recordSecurityEvent(req, {
    action: 'CROSS_CLASS_PROMOTION_REJECTED',
    status: 'DENIED',
    module: 'promotions',
    stage,
    reason: 'Promotion request referenced students outside the submitted class/section/session scope.',
    details: {
      classId: scope.classId || null,
      sectionId: scope.sectionId || null,
      sessionId: scope.sessionId || null,
      missingCount: membership.missing.length,
      mismatchedCount: membership.mismatched.length,
    },
  });

  if (membership.missing.length > 0) {
    return {
      status: 400,
      body: {
        success: false,
        message: 'One or more students in the promotion request could not be found.',
        errorCode: 'INVALID_STUDENT_REFERENCE',
      },
    };
  }
  return {
    status: 403,
    body: {
      success: false,
      message: 'Promotion students must belong to the request class, section, and session.',
      errorCode: 'STUDENT_OUTSIDE_CLASS_SCOPE',
    },
  };
}

async function getPromotions(req, res) {
  try {
    if (isMongoConnected()) {
      const filter = {};
      if (req.user.role === 'teacher' && !req.user.isOwner) {
        filter.teacherId = req.user.teacherId || req.user._id;
      }
      const docs = await PromotionRequest.find(filter).sort({ createdAt: -1 });
      const requests = docs.map((d) => d.toJSON());
      return res.json({ success: true, count: requests.length, data: requests });
    }

    let query = db.collection(COLLECTIONS.PROMOTION_REQUESTS);
    if (req.user.role === 'teacher' && !req.user.isOwner) {
      query = query.where('teacherId', '==', req.user.teacherId || req.user.uid);
    }

    const snap = await query.get();
    const requests = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    requests.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return res.json({ success: true, count: requests.length, data: requests });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function createPromotionRequest(req, res) {
  try {
    const {
      currentSessionId,
      targetSessionId,
      currentClassId,
      currentSectionId,
      targetClassId,
      targetSectionId,
      studentIds,
      reason,
    } = req.body;

    if (!currentClassId || !targetClassId || !targetSessionId || !Array.isArray(studentIds) || studentIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'currentClassId, targetClassId, targetSessionId, and studentIds array are required.',
      });
    }

    const normalizedStudentIds = [];
    for (const rawId of studentIds) {
      const normalized = normalizeId(rawId).trim();
      if (!normalized) {
        return res.status(400).json({
          success: false,
          message: 'studentIds must contain valid student identifiers.',
          errorCode: 'INVALID_STUDENT_REFERENCE',
        });
      }
      if (!normalizedStudentIds.includes(normalized)) normalizedStudentIds.push(normalized);
    }

    let teacherAllowed = currentSectionId
      ? await verifyTeacherPromotionScope(req.user, currentClassId, currentSectionId)
      : true;
    if (!teacherAllowed) {
      await recordSecurityEvent(req, {
        action: 'UNAUTHORIZED_PROMOTION_REQUEST',
        status: 'DENIED',
        module: 'promotions',
        reason: 'Teacher attempted to create a promotion request for an unassigned class/section.',
        details: { currentClassId, currentSectionId: currentSectionId || null },
      });
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You are not assigned to this class or section.',
        errorCode: 'TEACHER_NOT_ASSIGNED',
      });
    }

    const rejected = await validatePromotionStudents(req, normalizedStudentIds, {
      classId: currentClassId,
      sectionId: currentSectionId || null,
      sessionId: currentSessionId || null,
    }, 'create');
    if (rejected) {
      return res.status(rejected.status).json(rejected.body);
    }
    if (req.user.role === 'teacher' && !req.user.isOwner) {
      const studentMap = await findStudentsByIds(normalizedStudentIds);
      for (const studentId of normalizedStudentIds) {
        const student = studentMap.get(studentId);
        if (!student || !(await verifyTeacherPromotionScope(req.user, currentClassId, effectiveSectionId(student)))) {
          return res.status(403).json({ success: false, message: 'Forbidden: Student belongs to an unassigned class or section.', errorCode: 'TEACHER_NOT_ASSIGNED' });
        }
      }
    }

    if (isMongoConnected()) {
      const created = await PromotionRequest.create({
        teacherId: req.user.teacherId || null,
        teacherName: req.user.fullName || req.user.name || req.user.email,
        teacherEmail: req.user.email,
        currentSessionId: currentSessionId || null,
        targetSessionId,
        currentClassId,
        currentSectionId: currentSectionId || null,
        targetClassId,
        targetSectionId: targetSectionId || null,
        studentIds: normalizedStudentIds,
        reason: reason || 'Annual Academic Promotion',
        status: 'PENDING',
      });

      await recordAudit(req, {
        action: 'CREATE_PROMOTION_REQUEST',
        module: 'promotions',
        entityType: 'promotionRequest',
        entityId: created._id.toString(),
        newValues: { studentCount: normalizedStudentIds.length, targetClassId },
      });

      return res.status(201).json({
        success: true,
        message: `Promotion request for ${normalizedStudentIds.length} student(s) submitted to Admin.`,
        data: created.toJSON(),
      });
    }

    const requestData = {
      teacherId: req.user.teacherId || req.user.uid,
      teacherName: req.user.name || req.user.email,
      teacherEmail: req.user.email,
      currentSessionId: currentSessionId || null,
      targetSessionId,
      currentClassId,
      currentSectionId: currentSectionId || null,
      targetClassId,
      targetSectionId: targetSectionId || null,
      studentIds: normalizedStudentIds,
      reason: reason || 'Annual Academic Promotion',
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    };

    const docRef = await db.collection(COLLECTIONS.PROMOTION_REQUESTS).add(requestData);

    await recordAudit(req, {
      action: 'CREATE_PROMOTION_REQUEST',
      module: 'promotions',
      entityType: 'promotionRequest',
      entityId: docRef.id,
      newValues: { requestId: docRef.id, studentCount: normalizedStudentIds.length, targetClassId },
    });

    return res.status(201).json({
      success: true,
      message: `Promotion request for ${normalizedStudentIds.length} student(s) submitted to Admin.`,
      data: { requestId: docRef.id, id: docRef.id, ...requestData },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function approvePromotion(req, res) {
  try {
    const { id } = req.params;
    const now = new Date().toISOString();

    if (isMongoConnected()) {
      const promo = await PromotionRequest.findById(id);
      if (!promo) {
        return res.status(404).json({ success: false, message: 'Promotion request not found.' });
      }
      if (promo.status !== 'PENDING') {
        return res.status(400).json({ success: false, message: `Request is already ${promo.status}.` });
      }

      const promoStudentIds = Array.isArray(promo.studentIds) ? promo.studentIds : [];
      const rejected = await validatePromotionStudents(req, promoStudentIds, {
        classId: promo.currentClassId,
        sectionId: promo.currentSectionId || null,
        sessionId: promo.currentSessionId || null,
      }, 'approve');
      if (rejected) {
        return res.status(rejected.status).json(rejected.body);
      }

      await withMongoTransaction(async (session) => {
        const opts = session ? { session } : {};
        for (const studentId of promoStudentIds) {
          const stu = await Student.findById(studentId, null, opts);
          if (!stu) {
            const err = new Error('A student in this promotion request no longer exists.');
            err.statusCode = 400;
            err.errorCode = 'INVALID_STUDENT_REFERENCE';
            throw err;
          }
          if (!studentMatchesScope(stu, {
            classId: promo.currentClassId,
            sectionId: promo.currentSectionId || null,
            sessionId: promo.currentSessionId || null,
          })) {
            const err = new Error('A student no longer belongs to the request class, section, or session.');
            err.statusCode = 403;
            err.errorCode = 'STUDENT_OUTSIDE_CLASS_SCOPE';
            throw err;
          }
          stu.classId = promo.targetClassId;
          stu.sectionId = promo.targetSectionId || null;
          stu.sessionId = promo.targetSessionId;
          stu.history.push({
            sessionId: promo.targetSessionId,
            classId: promo.targetClassId,
            sectionId: promo.targetSectionId || null,
            promotedAt: now,
            status: 'promoted',
            approvedBy: req.user.email,
          });
          await stu.save(session ? { session } : {});
        }

        promo.status = 'APPROVED';
        promo.reviewedBy = req.user._id || null;
        promo.reviewedByEmail = req.user.email;
        promo.reviewedAt = now;
        await promo.save(session ? { session } : {});

        await recordAudit(
          req,
          {
            action: 'APPROVE_PROMOTION',
            module: 'promotions',
            entityType: 'promotionRequest',
            entityId: id,
            newValues: { status: 'APPROVED', studentCount: promo.studentIds.length },
          },
          { session }
        );
      });

      return res.json({
        success: true,
        message: `Promotion approved. ${promo.studentIds.length} student(s) successfully promoted to the target class.`,
      });
    }

    const reqRef = db.collection(COLLECTIONS.PROMOTION_REQUESTS).doc(id);
    const snap = await reqRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Promotion request not found.' });
    }

    const promo = snap.data();
    if (promo.status !== 'PENDING') {
      return res.status(400).json({ success: false, message: `Request is already ${promo.status}.` });
    }

    const promoStudentIds = Array.isArray(promo.studentIds) ? promo.studentIds : [];
    const rejected = await validatePromotionStudents(req, promoStudentIds, {
      classId: promo.currentClassId,
      sectionId: promo.currentSectionId || null,
      sessionId: promo.currentSessionId || null,
    }, 'approve');
    if (rejected) {
      return res.status(rejected.status).json(rejected.body);
    }

    const batch = db.batch();

    for (const studentId of promoStudentIds) {
      const studentRef = db.collection(COLLECTIONS.STUDENTS).doc(studentId);
      const sSnap = await studentRef.get();
      if (!sSnap.exists) continue;

      const sData = sSnap.data();
      const currentHistory = Array.isArray(sData.history) ? sData.history : [];

      const newHistoryEntry = {
        sessionId: promo.targetSessionId,
        classId: promo.targetClassId,
        sectionId: promo.targetSectionId,
        promotedAt: now,
        status: 'promoted',
        approvedBy: req.user.email,
      };

      batch.update(studentRef, {
        classId: promo.targetClassId,
        sectionId: promo.targetSectionId || null,
        sessionId: promo.targetSessionId,
        history: [...currentHistory, newHistoryEntry],
        updatedAt: now,
      });
    }

    batch.update(reqRef, {
      status: 'APPROVED',
      reviewedBy: req.user.uid,
      reviewedByEmail: req.user.email,
      reviewedAt: now,
    });

    await batch.commit();

    await recordAudit(req, {
      action: 'APPROVE_PROMOTION',
      module: 'promotions',
      entityType: 'promotionRequest',
      entityId: id,
      newValues: { status: 'APPROVED', studentCount: promo.studentIds.length },
    });

    return res.json({
      success: true,
      message: `Promotion approved. ${promoStudentIds.length} student(s) successfully promoted to the target class.`,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: publicErrorMessage(error),
      ...(error.errorCode ? { errorCode: error.errorCode } : {}),
    });
  }
}

async function rejectPromotion(req, res) {
  try {
    const { id } = req.params;
    const { rejectionReason } = req.body;
    const now = new Date().toISOString();
    const cleanReason = rejectionReason || 'Requirements not met';

    if (isMongoConnected()) {
      const promo = await PromotionRequest.findById(id);
      if (!promo) {
        return res.status(404).json({ success: false, message: 'Promotion request not found.' });
      }
      if (promo.status !== 'PENDING') {
        return res.status(400).json({ success: false, message: `Request is already ${promo.status}.` });
      }

      promo.status = 'REJECTED';
      promo.rejectionReason = cleanReason;
      promo.reviewedBy = req.user._id || null;
      promo.reviewedByEmail = req.user.email;
      promo.reviewedAt = now;
      await promo.save();

      await recordAudit(req, {
        action: 'REJECT_PROMOTION',
        module: 'promotions',
        entityType: 'promotionRequest',
        entityId: id,
        reason: cleanReason,
        newValues: { status: 'REJECTED' },
      });

      return res.json({
        success: true,
        message: 'Promotion request has been rejected.',
      });
    }

    const reqRef = db.collection(COLLECTIONS.PROMOTION_REQUESTS).doc(id);
    const snap = await reqRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Promotion request not found.' });
    }

    const promo = snap.data();
    if (promo.status !== 'PENDING') {
      return res.status(400).json({ success: false, message: `Request is already ${promo.status}.` });
    }

    await reqRef.update({
      status: 'REJECTED',
      rejectionReason: cleanReason,
      reviewedBy: req.user.uid,
      reviewedByEmail: req.user.email,
      reviewedAt: now,
    });

    await recordAudit(req, {
      action: 'REJECT_PROMOTION',
      module: 'promotions',
      entityType: 'promotionRequest',
      entityId: id,
      reason: cleanReason,
      newValues: { status: 'REJECTED' },
    });

    return res.json({
      success: true,
      message: 'Promotion request has been rejected.',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  getPromotions,
  createPromotionRequest,
  approvePromotion,
  rejectPromotion,
};
