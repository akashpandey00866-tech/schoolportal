const { db, COLLECTIONS } = require('../config/firebase');
const { isMongoConnected, withMongoTransaction } = require('../config/database');
const PromotionRequest = require('../models/PromotionRequest');
const Student = require('../models/Student');
const { recordAudit } = require('../services/auditService');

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
    return res.status(500).json({ success: false, message: error.message });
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
        studentIds,
        reason: reason || 'Annual Academic Promotion',
        status: 'PENDING',
      });

      await recordAudit(req, {
        action: 'CREATE_PROMOTION_REQUEST',
        module: 'promotions',
        entityType: 'promotionRequest',
        entityId: created._id.toString(),
        newValues: { studentCount: studentIds.length, targetClassId },
      });

      return res.status(201).json({
        success: true,
        message: `Promotion request for ${studentIds.length} student(s) submitted to Admin.`,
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
      studentIds,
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
      newValues: { requestId: docRef.id, studentCount: studentIds.length, targetClassId },
    });

    return res.status(201).json({
      success: true,
      message: `Promotion request for ${studentIds.length} student(s) submitted to Admin.`,
      data: { id: docRef.id, ...requestData },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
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

      await withMongoTransaction(async (session) => {
        for (const studentId of promo.studentIds) {
          const stu = await Student.findById(studentId, null, session ? { session } : {});
          if (!stu) continue;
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

    const batch = db.batch();

    for (const studentId of promo.studentIds) {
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
        currentClassId: promo.targetClassId,
        currentSectionId: promo.targetSectionId || null,
        currentSessionId: promo.targetSessionId,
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
      message: `Promotion approved. ${promo.studentIds.length} student(s) successfully promoted to the target class.`,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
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
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getPromotions,
  createPromotionRequest,
  approvePromotion,
  rejectPromotion,
};
