const { db, COLLECTIONS } = require('../config/firebase');
const { logAudit } = require('../services/auditService');

async function getPromotions(req, res) {
  try {
    let query = db.collection(COLLECTIONS.PROMOTION_REQUESTS);

    // If teacher, show their requests
    if (req.user.role === 'teacher' && !req.user.isOwner) {
      query = query.where('teacherId', '==', req.user.teacherId || req.user.uid);
    }

    const snap = await query.get();
    let requests = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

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
      reason
    } = req.body;

    if (!currentClassId || !targetClassId || !targetSessionId || !Array.isArray(studentIds) || studentIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'currentClassId, targetClassId, targetSessionId, and studentIds array are required.'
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
      createdAt: new Date().toISOString()
    };

    const docRef = await db.collection(COLLECTIONS.PROMOTION_REQUESTS).add(requestData);

    await logAudit(req, {
      action: 'CREATE_PROMOTION_REQUEST',
      resource: 'promotions',
      details: { requestId: docRef.id, studentCount: studentIds.length, targetClassId }
    });

    return res.status(201).json({
      success: true,
      message: `Promotion request for ${studentIds.length} student(s) submitted to Admin.`,
      data: { id: docRef.id, ...requestData }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function approvePromotion(req, res) {
  try {
    const { id } = req.params;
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
    const now = new Date().toISOString();

    // Promote each student and update their academic history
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
        approvedBy: req.user.email
      };

      batch.update(studentRef, {
        currentClassId: promo.targetClassId,
        currentSectionId: promo.targetSectionId || null,
        currentSessionId: promo.targetSessionId,
        history: [...currentHistory, newHistoryEntry],
        updatedAt: now
      });
    }

    // Mark promotion request as APPROVED
    batch.update(reqRef, {
      status: 'APPROVED',
      reviewedBy: req.user.uid,
      reviewedByEmail: req.user.email,
      reviewedAt: now
    });

    await batch.commit();

    await logAudit(req, {
      action: 'APPROVE_PROMOTION',
      resource: 'promotions',
      details: { requestId: id, studentCount: promo.studentIds.length }
    });

    return res.json({
      success: true,
      message: `Promotion approved. ${promo.studentIds.length} student(s) successfully promoted to the target class.`
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function rejectPromotion(req, res) {
  try {
    const { id } = req.params;
    const { rejectionReason } = req.body;

    const reqRef = db.collection(COLLECTIONS.PROMOTION_REQUESTS).doc(id);
    const snap = await reqRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Promotion request not found.' });
    }

    const promo = snap.data();
    if (promo.status !== 'PENDING') {
      return res.status(400).json({ success: false, message: `Request is already ${promo.status}.` });
    }

    const now = new Date().toISOString();
    await reqRef.update({
      status: 'REJECTED',
      rejectionReason: rejectionReason || 'Requirements not met',
      reviewedBy: req.user.uid,
      reviewedByEmail: req.user.email,
      reviewedAt: now
    });

    await logAudit(req, {
      action: 'REJECT_PROMOTION',
      resource: 'promotions',
      details: { requestId: id, reason: rejectionReason }
    });

    return res.json({
      success: true,
      message: 'Promotion request has been rejected.'
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getPromotions,
  createPromotionRequest,
  approvePromotion,
  rejectPromotion
};
