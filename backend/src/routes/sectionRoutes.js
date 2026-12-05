const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireAccountsAccess, requireAccountsStaff, requireAccountsAdmin } = require('../middleware/roleMiddleware');
const { requirePortalAccess } = require('../middleware/portalMiddleware');
const Section = require('../models/Section');
const { recordAudit } = require('../services/auditService');
const { isMongoConnected } = require('../config/database');
const { db, COLLECTIONS } = require('../config/firebase');
const { recordSecurityEvent } = require('../services/auditService');

router.use(authenticate, requirePortalAccess('accounts'));

// Get sections for a class
router.get('/', requireAccountsAccess, async (req, res) => {
  try {
    const { classId, isActive } = req.query;
    
    if (isMongoConnected()) {
      const filter = {};
      if (classId) filter.classId = classId;
      if (isActive !== undefined) filter.isActive = isActive === 'true';
      
      const docs = await Section.find(filter).sort({ name: 1 });
      return res.json({ success: true, data: docs.map((d) => d.toJSON()) });
    }
    
    let q = db.collection(COLLECTIONS.SECTIONS);
    if (classId) q = q.where('classId', '==', classId);
    if (isActive !== undefined) q = q.where('isActive', '==', isActive === 'true');
    
    const snap = await q.get();
    const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Get section by ID
router.get('/:id', requireAccountsAccess, async (req, res) => {
  try {
    if (isMongoConnected()) {
      const doc = await Section.findById(req.params.id);
      if (!doc) return res.status(404).json({ success: false, message: 'Section not found.' });
      return res.json({ success: true, data: doc.toJSON() });
    }
    const snap = await db.collection(COLLECTIONS.SECTIONS).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Section not found.' });
    return res.json({ success: true, data: { id: snap.id, ...snap.data() } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Create section (standalone, not nested under class)
router.post('/', requireAccountsStaff, async (req, res) => {
  try {
    const user = req.user;
    const { classId, name, roomNumber, classTeacherId } = req.body;
    
    if (!classId || !name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'classId and section name are required.' });
    }
    
    const cleanSecName = String(name).trim().toUpperCase();
    
    if (isMongoConnected()) {
      // Verify class exists
      const ClassModel = require('../models/Class');
      const cls = await ClassModel.findById(classId);
      if (!cls) {
        return res.status(404).json({ success: false, message: 'Class not found.' });
      }
      
      const dup = await Section.findOne({ classId: cls._id, name: cleanSecName });
      if (dup) {
        return res.status(409).json({ success: false, message: 'Section already exists in this class.' });
      }
      
      const created = await Section.create({
        classId: cls._id,
        name: cleanSecName,
        roomNumber: roomNumber ? String(roomNumber) : '',
        classTeacherId: classTeacherId || null,
        isActive: true,
      });
      
      await recordAudit(req, {
        action: 'ADD_SECTION',
        module: 'sections',
        entityType: 'section',
        entityId: created._id.toString(),
        recordReference: `${cls.name} - ${cleanSecName}`,
        newValues: created.toJSON(),
      });
      
      return res.status(201).json({ success: true, message: 'Section added successfully.', data: created.toJSON() });
    }
    
    // Legacy mode
    const classSnap = await db.collection(COLLECTIONS.CLASSES).doc(classId).get();
    if (!classSnap.exists) {
      return res.status(404).json({ success: false, message: 'Class not found.' });
    }
    
    const sectionData = {
      classId,
      name: cleanSecName,
      roomNumber: roomNumber ? String(roomNumber) : '',
      classTeacherId: classTeacherId || null,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    
    const secRef = await db.collection(COLLECTIONS.SECTIONS).add(sectionData);
    
    await recordAudit(req, {
      action: 'ADD_SECTION',
      module: 'sections',
      entityType: 'section',
      entityId: secRef.id,
      newValues: { sectionId: secRef.id, classId, name: cleanSecName },
    });
    
    return res.status(201).json({ success: true, message: 'Section added successfully.', data: { id: secRef.id, ...sectionData } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Update section
router.patch('/:id', requireAccountsAdmin, async (req, res) => {
  try {
    const { name, roomNumber, classTeacherId, isActive } = req.body;
    const sectionId = req.params.id;
    
    if (isMongoConnected()) {
      const existing = await Section.findById(sectionId);
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Section not found.' });
      }
      const prev = existing.toJSON();
      
      if (name !== undefined) existing.name = String(name).trim().toUpperCase();
      if (roomNumber !== undefined) existing.roomNumber = String(roomNumber);
      if (classTeacherId !== undefined) existing.classTeacherId = classTeacherId || null;
      if (isActive !== undefined) existing.isActive = Boolean(isActive);
      await existing.save();
      
      await recordAudit(req, {
        action: 'UPDATE_SECTION',
        module: 'sections',
        entityType: 'section',
        entityId: sectionId,
        previousValues: prev,
        newValues: existing.toJSON(),
      });
      
      return res.json({ success: true, message: 'Section updated successfully.', data: existing.toJSON() });
    }
    
    // Legacy mode
    const secRef = db.collection(COLLECTIONS.SECTIONS).doc(sectionId);
    const snap = await secRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Section not found.' });
    }
    
    const prev = snap.data();
    const updates = {};
    if (name !== undefined) updates.name = String(name).trim().toUpperCase();
    if (roomNumber !== undefined) updates.roomNumber = String(roomNumber);
    if (classTeacherId !== undefined) updates.classTeacherId = classTeacherId || null;
    if (isActive !== undefined) updates.isActive = Boolean(isActive);
    updates.updatedAt = new Date().toISOString();
    updates.updatedBy = req.user.uid;
    
    await secRef.update(updates);
    
    await recordAudit(req, {
      action: 'UPDATE_SECTION',
      module: 'sections',
      entityType: 'section',
      entityId: sectionId,
      previousValues: prev,
      newValues: updates,
    });
    
    return res.json({ success: true, message: 'Section updated successfully.', data: { id: sectionId, ...updates } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Delete section
router.delete('/:id', requireAccountsAdmin, async (req, res) => {
  try {
    const { reason = '' } = req.body;
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ success: false, message: 'Deletion reason is required.' });
    }
    
    if (isMongoConnected()) {
      const doc = await Section.findById(req.params.id);
      if (!doc) return res.status(404).json({ success: false, message: 'Section not found.' });
      
      doc.isDeleted = true;
      doc.isActive = false;
      doc.deletionReason = reason;
      doc.deletedAt = new Date().toISOString();
      await doc.save();
      
      await recordAudit(req, {
        action: 'DELETE_SECTION',
        module: 'sections',
        entityType: 'section',
        entityId: req.params.id,
        reason,
      });
      
      return res.json({ success: true, message: 'Section deleted.' });
    }
    
    // Legacy mode
    const secRef = db.collection(COLLECTIONS.SECTIONS).doc(req.params.id);
    const snap = await secRef.get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Section not found.' });
    
    await secRef.update({
      isDeleted: true,
      isActive: false,
      deletionReason: reason,
      deletedAt: new Date().toISOString(),
    });
    
    await recordAudit(req, {
      action: 'DELETE_SECTION',
      module: 'sections',
      entityType: 'section',
      entityId: req.params.id,
      reason,
    });
    
    return res.json({ success: true, message: 'Section deleted.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;