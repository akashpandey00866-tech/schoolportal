const express = require('express');
const { publicErrorMessage } = require('../utils/errorResponse');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireAccountsAccess, requireAccountsStaff, requireAccountsAdmin, requireRoles } = require('../middleware/roleMiddleware');
const { requirePortalAccess } = require('../middleware/portalMiddleware');
const Section = require('../models/Section');
const ClassModel = require('../models/Class');
const Teacher = require('../models/Teacher');
const Student = require('../models/Student');
const { recordAudit } = require('../services/auditService');
const { isMongoConnected } = require('../config/database');

router.use(authenticate);

function normalizeAssignedId(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    if (typeof value.toHexString === 'function') return value.toHexString();
    if (value._id !== undefined && value._id !== value) return normalizeAssignedId(value._id);
    if (value.id !== undefined && value.id !== value) return normalizeAssignedId(value.id);
    return '';
  }
  return String(value).trim();
}

async function canReadClassSections(user, classId) {
  if (user.isOwner || ['super_admin', 'admin', 'accounts_admin', 'accounts_staff'].includes(user.role)) {
    return true;
  }

  const normalizedClassId = normalizeAssignedId(classId);
  if (!normalizedClassId) return false;

  if (user.role === 'teacher' && user.teacherId) {
    const teacher = await Teacher.findById(user.teacherId).select('assignedClasses');
    return (teacher?.assignedClasses || []).some(
      (assignment) => normalizeAssignedId(assignment.classId) === normalizedClassId
    );
  }

  if (user.role === 'student' && user.studentId) {
    const student = await Student.findById(user.studentId).select('classId');
    return Boolean(student) && normalizeAssignedId(student.classId) === normalizedClassId;
  }

  return false;
}

// Get sections for a class. Teachers are limited to assigned classes and
// Students to their own class; existing Accounts/Admin access is preserved.
router.get(
  '/',
  requireRoles('super_admin', 'admin', 'accounts_admin', 'accounts_staff', 'teacher', 'student'),
  async (req, res) => {
    try {
      if (!isMongoConnected()) {
        return res.status(503).json({
          success: false,
          message: 'Database service unavailable. MongoDB connection is required.',
          errorCode: 'MONGODB_UNAVAILABLE',
        });
      }

      const { classId, isActive } = req.query;
      if ((req.user.role === 'teacher' || req.user.role === 'student') && !req.user.isOwner) {
        if (!classId) {
          return res.status(400).json({
            success: false,
            message: 'classId is required for section lookup.',
            errorCode: 'CLASS_ID_REQUIRED',
          });
        }
        const allowed = await canReadClassSections(req.user, classId);
        if (!allowed) {
          return res.status(403).json({
            success: false,
            message: 'Forbidden: You are not assigned to this class.',
            errorCode: 'UNASSIGNED_CLASS',
          });
        }
      }

      const filter = {};
      if (classId) filter.classId = normalizeAssignedId(classId);
      if (isActive !== undefined) filter.isActive = isActive === 'true';

      const docs = await Section.find(filter).sort({ name: 1 });
      return res.json({ success: true, data: docs.map((d) => d.toJSON()) });
    } catch (error) {
      return res.status(500).json({ success: false, message: publicErrorMessage(error) });
    }
  }
);

// Preserve the existing Accounts portal requirement for all other section
// routes (lookup by ID and management operations).
router.use(requirePortalAccess('accounts'));

// Get section by ID
router.get('/:id', requireAccountsAccess, async (req, res) => {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    const doc = await Section.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: 'Section not found.' });
    return res.json({ success: true, data: doc.toJSON() });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
});

// Create section (standalone, not nested under class)
router.post('/', requireAccountsStaff, async (req, res) => {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    const user = req.user;
    const { classId, name, roomNumber, classTeacherId } = req.body;
    
    if (!classId || !name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'classId and section name are required.' });
    }
    
    const cleanSecName = String(name).trim().toUpperCase();
    
    // Verify class exists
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
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
});

// Update section
router.patch('/:id', requireAccountsAdmin, async (req, res) => {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    const { name, roomNumber, classTeacherId, isActive } = req.body;
    const sectionId = req.params.id;
    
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
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
});

// Delete section
router.delete('/:id', requireAccountsAdmin, async (req, res) => {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    const { reason = '' } = req.body;
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ success: false, message: 'Deletion reason is required.' });
    }
    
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
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
});

module.exports = router;