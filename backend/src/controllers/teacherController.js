const { db, COLLECTIONS } = require('../config/firebase');
const { logAudit } = require('../services/auditService');
const bcrypt = require('bcryptjs');

async function getTeachers(req, res) {
  try {
    const snap = await db.collection(COLLECTIONS.TEACHERS).get();
    let teachers = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    teachers.sort((a, b) => (a.fullName || '').localeCompare(b.fullName || ''));

    return res.json({ success: true, count: teachers.length, data: teachers });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getTeacherById(req, res) {
  try {
    const { id } = req.params;
    const snap = await db.collection(COLLECTIONS.TEACHERS).doc(id).get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Teacher not found.' });
    }
    return res.json({ success: true, data: { id: snap.id, ...snap.data() } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getMyAssignments(req, res) {
  try {
    // If Super Admin, allow viewing all classes or teacher assignments
    if (req.user.isOwner || req.user.role === 'super_admin') {
      const classSnap = await db.collection(COLLECTIONS.CLASSES).get();
      const secSnap = await db.collection(COLLECTIONS.SECTIONS).get();
      const subSnap = await db.collection(COLLECTIONS.SUBJECTS).get();

      const classes = classSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      const sections = secSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      const subjects = subSnap.docs.map(d => ({ id: d.id, ...d.data() }));

      return res.json({
        success: true,
        isSuperAdminPreview: true,
        assignedClasses: classes,
        assignedSections: sections,
        assignedSubjects: subjects
      });
    }

    if (!req.user.teacherId) {
      return res.status(404).json({
        success: false,
        message: 'No teacher profile linked to your user account.'
      });
    }

    const tSnap = await db.collection(COLLECTIONS.TEACHERS).doc(req.user.teacherId).get();
    if (!tSnap.exists) {
      return res.status(404).json({ success: false, message: 'Teacher record not found.' });
    }

    const teacher = tSnap.data();
    return res.json({
      success: true,
      teacher,
      assignedClasses: teacher.assignedClasses || [],
      assignedSubjects: teacher.assignedSubjects || []
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function createTeacher(req, res) {
  try {
    const {
      fullName,
      employeeCode,
      email,
      phone,
      assignedSubjects = [],
      assignedClasses = [],
      password
    } = req.body;

    if (!fullName || !email) {
      return res.status(400).json({
        success: false,
        message: 'Full Name and Email are required.'
      });
    }

    const cleanEmail = email.toLowerCase().trim();

    // Check duplicate
    const existingSnap = await db.collection(COLLECTIONS.TEACHERS).where('email', '==', cleanEmail).get();
    if (!existingSnap.empty) {
      return res.status(400).json({
        success: false,
        message: 'A teacher with this email already exists.'
      });
    }

    // Create user account for Teacher Portal login
    let userId = null;
    const userSnap = await db.collection(COLLECTIONS.USERS).where('email', '==', cleanEmail).get();
    if (userSnap.empty) {
      const defaultPassword = password || 'password123';
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(defaultPassword, salt);
      const userRef = await db.collection(COLLECTIONS.USERS).add({
        email: cleanEmail,
        name: fullName.trim(),
        role: 'teacher',
        isOwner: false,
        isActive: true,
        passwordHash,
        portalAccess: ['teacher'],
        createdAt: new Date().toISOString()
      });
      userId = userRef.id;
    } else {
      userId = userSnap.docs[0].id;
      await db.collection(COLLECTIONS.USERS).doc(userId).update({
        role: 'teacher',
        portalAccess: ['teacher']
      });
    }

    const teacherData = {
      userId,
      employeeCode: employeeCode ? employeeCode.trim().toUpperCase() : `TCH-${Date.now().toString().slice(-4)}`,
      fullName: fullName.trim(),
      email: cleanEmail,
      phone: phone || '',
      assignedSubjects: Array.isArray(assignedSubjects) ? assignedSubjects : [],
      assignedClasses: Array.isArray(assignedClasses) ? assignedClasses : [],
      status: 'active',
      createdAt: new Date().toISOString()
    };

    const docRef = await db.collection(COLLECTIONS.TEACHERS).add(teacherData);

    // Link teacherId in user document
    if (userId) {
      await db.collection(COLLECTIONS.USERS).doc(userId).update({
        teacherId: docRef.id
      });
    }

    await logAudit(req, {
      action: 'CREATE_TEACHER',
      resource: 'teachers',
      details: { teacherId: docRef.id, fullName, email: cleanEmail }
    });

    return res.status(201).json({
      success: true,
      message: 'Teacher added successfully.',
      data: { id: docRef.id, ...teacherData }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function updateTeacher(req, res) {
  try {
    const { id } = req.params;
    const teacherRef = db.collection(COLLECTIONS.TEACHERS).doc(id);
    const snap = await teacherRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Teacher not found.' });
    }

    const {
      fullName,
      employeeCode,
      phone,
      assignedSubjects,
      assignedClasses,
      status
    } = req.body;

    const updates = {};
    if (fullName !== undefined) updates.fullName = fullName.trim();
    if (employeeCode !== undefined) updates.employeeCode = employeeCode.trim().toUpperCase();
    if (phone !== undefined) updates.phone = phone;
    if (assignedSubjects !== undefined) updates.assignedSubjects = assignedSubjects;
    if (assignedClasses !== undefined) updates.assignedClasses = assignedClasses;
    if (status !== undefined) updates.status = status;

    await teacherRef.update(updates);

    await logAudit(req, {
      action: 'UPDATE_TEACHER',
      resource: 'teachers',
      details: { teacherId: id, updates }
    });

    return res.json({ success: true, message: 'Teacher profile updated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function deleteTeacher(req, res) {
  try {
    const { id } = req.params;
    const teacherRef = db.collection(COLLECTIONS.TEACHERS).doc(id);
    const snap = await teacherRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Teacher not found.' });
    }

    await teacherRef.update({ status: 'inactive' });

    await logAudit(req, {
      action: 'DEACTIVATE_TEACHER',
      resource: 'teachers',
      details: { teacherId: id }
    });

    return res.json({ success: true, message: 'Teacher deactivated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getTeachers,
  getTeacherById,
  getMyAssignments,
  createTeacher,
  updateTeacher,
  deleteTeacher
};
