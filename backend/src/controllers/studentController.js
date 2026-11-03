const { db, COLLECTIONS } = require('../config/firebase');
const { logAudit } = require('../services/auditService');
const bcrypt = require('bcryptjs');

async function getStudents(req, res) {
  try {
    const { classId, sectionId, sessionId, status, search } = req.query;

    let query = db.collection(COLLECTIONS.STUDENTS);

    if (classId) {
      query = query.where('currentClassId', '==', classId);
    }
    if (sectionId) {
      query = query.where('currentSectionId', '==', sectionId);
    }
    if (sessionId) {
      query = query.where('currentSessionId', '==', sessionId);
    }
    if (status) {
      query = query.where('status', '==', status);
    }

    const snap = await query.get();
    let students = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // Apply search filter if provided
    if (search) {
      const q = search.toLowerCase();
      students = students.filter(s =>
        (s.fullName && s.fullName.toLowerCase().includes(q)) ||
        (s.enrollmentNumber && s.enrollmentNumber.toLowerCase().includes(q)) ||
        (s.rollNumber && s.rollNumber.toLowerCase().includes(q)) ||
        (s.email && s.email.toLowerCase().includes(q))
      );
    }

    // Sort by rollNumber or fullName
    students.sort((a, b) => {
      const rA = parseInt(a.rollNumber, 10);
      const rB = parseInt(b.rollNumber, 10);
      if (!isNaN(rA) && !isNaN(rB)) return rA - rB;
      return (a.fullName || '').localeCompare(b.fullName || '');
    });

    return res.json({ success: true, count: students.length, data: students });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getStudentById(req, res) {
  try {
    const { id } = req.params;
    const snap = await db.collection(COLLECTIONS.STUDENTS).doc(id).get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    const studentData = snap.data();

    // Security check: if requester is a student, they can ONLY view their own profile!
    if (req.user.role === 'student' && !req.user.isOwner) {
      if (req.user.studentId !== id && req.user.email !== studentData.email) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. You can only access your own student record.'
        });
      }
    }

    return res.json({ success: true, data: { id: snap.id, ...studentData } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function createStudent(req, res) {
  try {
    const {
      fullName,
      enrollmentNumber,
      rollNumber,
      email,
      dob,
      gender,
      guardianName,
      guardianPhone,
      address,
      currentClassId,
      currentSectionId,
      currentSessionId,
      password
    } = req.body;

    if (!fullName || !enrollmentNumber || !currentClassId) {
      return res.status(400).json({
        success: false,
        message: 'Full Name, Enrollment Number, and Class are required.'
      });
    }

    // Check duplicate enrollmentNumber
    const existingSnap = await db.collection(COLLECTIONS.STUDENTS)
      .where('enrollmentNumber', '==', enrollmentNumber.trim())
      .get();

    if (!existingSnap.empty) {
      return res.status(400).json({
        success: false,
        message: `A student with Enrollment Number ${enrollmentNumber} already exists.`
      });
    }

    let userId = null;
    const cleanEmail = email ? email.toLowerCase().trim() : `${enrollmentNumber.toLowerCase()}@school.internal`;

    // Create a corresponding user account for student portal login
    const userSnap = await db.collection(COLLECTIONS.USERS).where('email', '==', cleanEmail).get();
    if (userSnap.empty) {
      const defaultPassword = password || 'password123';
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(defaultPassword, salt);
      const userRef = await db.collection(COLLECTIONS.USERS).add({
        email: cleanEmail,
        name: fullName.trim(),
        role: 'student',
        isOwner: false,
        isActive: true,
        passwordHash,
        portalAccess: ['student'],
        createdAt: new Date().toISOString()
      });
      userId = userRef.id;
    } else {
      userId = userSnap.docs[0].id;
    }

    const studentData = {
      userId,
      fullName: fullName.trim(),
      enrollmentNumber: enrollmentNumber.trim().toUpperCase(),
      rollNumber: rollNumber ? String(rollNumber).trim() : '',
      email: cleanEmail,
      dob: dob || '',
      gender: gender || 'Not Specified',
      guardianName: guardianName || '',
      guardianPhone: guardianPhone || '',
      address: address || '',
      currentClassId,
      currentSectionId: currentSectionId || null,
      currentSessionId: currentSessionId || null,
      status: 'active',
      history: [
        {
          sessionId: currentSessionId,
          classId: currentClassId,
          sectionId: currentSectionId,
          assignedAt: new Date().toISOString(),
          status: 'admitted'
        }
      ],
      createdAt: new Date().toISOString()
    };

    const studentRef = await db.collection(COLLECTIONS.STUDENTS).add(studentData);

    // Link studentId back to user
    if (userId) {
      await db.collection(COLLECTIONS.USERS).doc(userId).update({
        studentId: studentRef.id
      });
    }

    await logAudit(req, {
      action: 'CREATE_STUDENT',
      resource: 'students',
      details: { studentId: studentRef.id, enrollmentNumber, fullName }
    });

    return res.status(201).json({
      success: true,
      message: 'Student admitted successfully.',
      data: { id: studentRef.id, ...studentData }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function updateStudent(req, res) {
  try {
    const { id } = req.params;
    const studentRef = db.collection(COLLECTIONS.STUDENTS).doc(id);
    const snap = await studentRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    const {
      fullName,
      rollNumber,
      dob,
      gender,
      guardianName,
      guardianPhone,
      address,
      currentClassId,
      currentSectionId,
      currentSessionId,
      status
    } = req.body;

    const updates = {};
    if (fullName !== undefined) updates.fullName = fullName.trim();
    if (rollNumber !== undefined) updates.rollNumber = String(rollNumber).trim();
    if (dob !== undefined) updates.dob = dob;
    if (gender !== undefined) updates.gender = gender;
    if (guardianName !== undefined) updates.guardianName = guardianName;
    if (guardianPhone !== undefined) updates.guardianPhone = guardianPhone;
    if (address !== undefined) updates.address = address;
    if (currentClassId !== undefined) updates.currentClassId = currentClassId;
    if (currentSectionId !== undefined) updates.currentSectionId = currentSectionId;
    if (currentSessionId !== undefined) updates.currentSessionId = currentSessionId;
    if (status !== undefined) updates.status = status;

    await studentRef.update(updates);

    await logAudit(req, {
      action: 'UPDATE_STUDENT',
      resource: 'students',
      details: { studentId: id, updates }
    });

    return res.json({ success: true, message: 'Student profile updated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function deleteStudent(req, res) {
  try {
    const { id } = req.params;
    const studentRef = db.collection(COLLECTIONS.STUDENTS).doc(id);
    const snap = await studentRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    // Soft delete: mark status inactive
    await studentRef.update({ status: 'inactive' });

    await logAudit(req, {
      action: 'DEACTIVATE_STUDENT',
      resource: 'students',
      details: { studentId: id }
    });

    return res.json({ success: true, message: 'Student deactivated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getStudents,
  getStudentById,
  createStudent,
  updateStudent,
  deleteStudent
};
