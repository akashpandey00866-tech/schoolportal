const { db, auth, COLLECTIONS, isUsingLiveFirebase } = require('../config/firebase');
const { isMongoConnected, withMongoTransaction } = require('../config/database');
const { User } = require('../models/User');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const AcademicSession = require('../models/AcademicSession');
const StudentFee = require('../models/StudentFee');
const FeePayment = require('../models/FeePayment');
const Result = require('../models/Result');
const bcrypt = require('bcryptjs');
const { recordAudit, recordSecurityEvent } = require('../services/auditService');
const { sendInvitation } = require('../services/invitationService');

async function getTeacherAllowedClassIds(user) {
  if (!user.teacherId) return [];
  if (isMongoConnected()) {
    const t = await Teacher.findById(user.teacherId);
    return (t?.assignedClasses || []).map((ac) => String(ac.classId));
  }
  const tSnap = await db.collection(COLLECTIONS.TEACHERS).doc(user.teacherId).get();
  if (!tSnap.exists) return [];
  return (tSnap.data().assignedClasses || []).map((ac) => String(ac.classId));
}

async function getStudents(req, res) {
  try {
    const { classId, sectionId, sessionId, status, search } = req.query;

    // Role scoping: Teachers can ONLY view students in their assigned classes
    let teacherAllowedClasses = null;
    if (req.user.role === 'teacher' && !req.user.isOwner) {
      teacherAllowedClasses = await getTeacherAllowedClassIds(req.user);
      if (classId && !teacherAllowedClasses.includes(String(classId))) {
        await recordSecurityEvent(req, {
          action: 'UNAUTHORIZED_CLASS_STUDENTS_VIEW',
          status: 'DENIED',
          module: 'students',
          reason: 'Teacher attempted to query students of an unassigned class.',
          details: { classId },
        });
        return res.status(403).json({ success: false, message: 'Forbidden: You are not assigned to this class.' });
      }
    }

    let students = [];
    if (isMongoConnected()) {
      const filter = {};
      if (classId) filter.classId = classId;
      else if (teacherAllowedClasses) filter.classId = { $in: teacherAllowedClasses };
      if (sectionId) filter.sectionId = sectionId;
      if (sessionId) filter.sessionId = sessionId;
      if (status) filter.status = status;

      const docs = await Student.find(filter).populate('classId sectionId sessionId');
      students = docs.map((d) => d.toJSON());
    } else {
      let query = db.collection(COLLECTIONS.STUDENTS);
      if (classId) query = query.where('currentClassId', '==', classId);
      if (sectionId) query = query.where('currentSectionId', '==', sectionId);
      if (sessionId) query = query.where('currentSessionId', '==', sessionId);
      if (status) query = query.where('status', '==', status);

      const snap = await query.get();
      students = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      if (teacherAllowedClasses) {
        students = students.filter((s) => teacherAllowedClasses.includes(String(s.currentClassId || s.classId || '')));
      }
    }

    if (search) {
      const q = search.toLowerCase();
      students = students.filter(
        (s) =>
          (s.fullName && s.fullName.toLowerCase().includes(q)) ||
          (s.enrollmentNumber && s.enrollmentNumber.toLowerCase().includes(q)) ||
          (s.rollNumber && s.rollNumber.toLowerCase().includes(q)) ||
          (s.email && s.email.toLowerCase().includes(q))
      );
    }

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
    let studentData = null;

    if (isMongoConnected()) {
      const doc = await Student.findById(id).populate('classId sectionId sessionId');
      if (doc) studentData = doc.toJSON();
    } else {
      const snap = await db.collection(COLLECTIONS.STUDENTS).doc(id).get();
      if (snap.exists) studentData = { id: snap.id, ...snap.data() };
    }

    if (!studentData) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    if (req.user.role === 'student' && !req.user.isOwner) {
      if (String(req.user.studentId) !== String(id) && req.user.email !== studentData.email) {
        await recordSecurityEvent(req, {
          action: 'UNAUTHORIZED_STUDENT_PROFILE_ACCESS',
          status: 'DENIED',
          module: 'students',
          reason: 'Student attempted to view another student profile.',
          details: { targetStudentId: id },
        });
        return res.status(403).json({
          success: false,
          message: 'Access denied. You can only access your own student record.',
        });
      }
    } else if (req.user.role === 'teacher' && !req.user.isOwner) {
      const allowed = await getTeacherAllowedClassIds(req.user);
      const stuClassId = String(studentData.classId || studentData.currentClassId || '');
      if (!allowed.includes(stuClassId)) {
        return res.status(403).json({ success: false, message: 'Forbidden: Student belongs to an unassigned class.' });
      }
    }

    return res.json({ success: true, data: studentData });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function createStudent(req, res) {
  let createdFbUid = null;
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
      classId,
      currentSectionId,
      sectionId,
      currentSessionId,
      sessionId,
      password,
      // New profile fields
      admissionDate,
      parentOccupation,
      parentEmail,
      emergencyContact,
      bloodGroup,
      photoUrl,
      photoPublicId,
    } = req.body;

    const targetClassId = classId || currentClassId;
    const targetSectionId = sectionId || currentSectionId || null;
    const targetSessionId = sessionId || currentSessionId || null;

    if (!fullName || !enrollmentNumber || !targetClassId) {
      return res.status(400).json({
        success: false,
        message: 'Full Name, Enrollment Number, and Class are required.',
      });
    }

    const cleanEnrollment = enrollmentNumber.trim().toUpperCase();
    const cleanEmail = email ? email.toLowerCase().trim() : `${cleanEnrollment.toLowerCase()}@school.internal`;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
    }

    if (isMongoConnected()) {
      const created = await withMongoTransaction(async (session) => {
        const opts = session ? { session } : {};
        const dupEnr = await Student.findOne({ enrollmentNumber: cleanEnrollment }, null, opts);
        if (dupEnr) {
          const err = new Error(`A student with Enrollment Number ${cleanEnrollment} already exists.`);
          err.statusCode = 409;
          throw err;
        }

        const classDoc = await ClassModel.findById(targetClassId, null, opts);
        if (!classDoc) {
          const err = new Error('Referenced Class not found.');
          err.statusCode = 400;
          throw err;
        }
        if (targetSectionId) {
          const secDoc = await Section.findById(targetSectionId, null, opts);
          if (!secDoc || String(secDoc.classId) !== String(targetClassId)) {
            const err = new Error('Referenced Section is invalid for the selected Class.');
            err.statusCode = 400;
            throw err;
          }
        }
        if (targetSessionId) {
          const sesDoc = await AcademicSession.findById(targetSessionId, null, opts);
          if (!sesDoc) {
            const err = new Error('Referenced Academic Session not found.');
            err.statusCode = 400;
            throw err;
          }
        }

        let userDoc = await User.findOne({ email: cleanEmail }, null, opts);
        if (!userDoc) {
          if (isUsingLiveFirebase()) {
            const fbUser = await auth.createUser({
              email: cleanEmail,
              displayName: fullName.trim(),
              ...(password ? { password } : {}),
            });
            createdFbUid = fbUser.uid;
            await auth.setCustomUserClaims(createdFbUid, { role: 'student', isOwner: false });
          }
          const [createdU] = await User.create(
            [
              {
                firebaseUid: createdFbUid || undefined,
                email: cleanEmail,
                fullName: fullName.trim(),
                role: 'student',
                isOwner: false,
                isActive: true,
                portalAccess: ['student'],
                inviteStatus: isUsingLiveFirebase() && !password ? 'PENDING' : 'ACTIVE',
              },
            ],
            opts
          );
          userDoc = createdU;
        } else {
          // Do not attach a Student profile to a privileged or already-linked
          // account. This previously allowed an admin account to be reused as
          // a student while retaining its elevated role.
          if (userDoc.isOwner || userDoc.role !== 'student' || userDoc.studentId) {
            const err = new Error('This email already belongs to a different portal account. Use a different email or resolve the existing account first.');
            err.statusCode = 409;
            err.errorCode = 'EMAIL_IN_USE_BY_OTHER_ROLE';
            throw err;
          }
          userDoc.isActive = true;
          userDoc.portalAccess = ['student'];
          await userDoc.save(opts);
        }

        const [studentDoc] = await Student.create(
          [
            {
              userId: userDoc._id,
              fullName: fullName.trim(),
              enrollmentNumber: cleanEnrollment,
              rollNumber: rollNumber ? String(rollNumber).trim() : '',
              email: cleanEmail,
              dob: dob || '',
              gender: gender || 'Not Specified',
              guardianName: guardianName || '',
              guardianPhone: guardianPhone || '',
              address: address || '',
              classId: targetClassId,
              sectionId: targetSectionId,
              sessionId: targetSessionId,
              status: 'active',
              admissionDate: admissionDate || new Date().toISOString().split('T')[0],
              parentOccupation: parentOccupation || '',
              parentEmail: parentEmail || '',
              emergencyContact: emergencyContact || '',
              bloodGroup: bloodGroup || '',
              photoUrl: photoUrl || '',
              photoPublicId: photoPublicId || '',
              guardianName: guardianName || '',
              guardianPhone: guardianPhone || '',
              history: [
                {
                  sessionId: targetSessionId,
                  classId: targetClassId,
                  sectionId: targetSectionId,
                  assignedAt: new Date().toISOString(),
                  status: 'admitted',
                },
              ],
            },
          ],
          opts
        );

        userDoc.studentId = studentDoc._id;
        await userDoc.save(opts);

        await recordAudit(
          req,
          {
            action: 'CREATE_STUDENT',
            module: 'students',
            entityType: 'student',
            entityId: studentDoc._id.toString(),
            recordReference: `${studentDoc.fullName} (${cleanEnrollment})`,
            newValues: studentDoc.toJSON(),
          },
          { session, strict: true }
        );

        return studentDoc.toJSON();
      });

      if (createdFbUid && isUsingLiveFirebase()) {
        try {
          await sendInvitation({ email: cleanEmail, name: fullName.trim(), role: 'student' });
        } catch (inviteErr) {
          // Invitation delivery is best-effort; admission succeeded.
        }
      }

      return res.status(201).json({
        success: true,
        message: 'Student admitted successfully.',
        data: created,
      });
    }

    // Legacy local transition path
    const existingSnap = await db.collection(COLLECTIONS.STUDENTS).where('enrollmentNumber', '==', cleanEnrollment).get();
    if (!existingSnap.empty) {
      return res.status(409).json({
        success: false,
        message: `A student with Enrollment Number ${cleanEnrollment} already exists.`,
      });
    }

    let userId = null;
    const userSnap = await db.collection(COLLECTIONS.USERS).where('email', '==', cleanEmail).get();
    if (userSnap.empty) {
      const salt = await bcrypt.genSalt(10);
      const passwordHash = password ? await bcrypt.hash(password, salt) : undefined;
      const userRef = await db.collection(COLLECTIONS.USERS).add({
        email: cleanEmail,
        name: fullName.trim(),
        fullName: fullName.trim(),
        role: 'student',
        isOwner: false,
        isActive: true,
        ...(passwordHash ? { passwordHash } : {}),
        portalAccess: ['student'],
        createdAt: new Date().toISOString(),
      });
      userId = userRef.id;
    } else {
      const existingUser = userSnap.docs[0].data();
      if (existingUser.isOwner || existingUser.role !== 'student' || existingUser.studentId) {
        return res.status(409).json({
          success: false,
          message: 'This email already belongs to a different portal account. Use a different email or resolve the existing account first.',
          errorCode: 'EMAIL_IN_USE_BY_OTHER_ROLE',
        });
      }
      userId = userSnap.docs[0].id;
      await db.collection(COLLECTIONS.USERS).doc(userId).update({
        isActive: true,
        portalAccess: ['student'],
        updatedAt: new Date().toISOString(),
      });
    }

    const studentData = {
      userId,
      fullName: fullName.trim(),
      enrollmentNumber: cleanEnrollment,
      rollNumber: rollNumber ? String(rollNumber).trim() : '',
      email: cleanEmail,
      dob: dob || '',
      gender: gender || 'Not Specified',
      guardianName: guardianName || '',
      guardianPhone: guardianPhone || '',
      address: address || '',
      currentClassId: targetClassId,
      currentSectionId: targetSectionId,
      currentSessionId: targetSessionId,
      classId: targetClassId,
      sectionId: targetSectionId,
      sessionId: targetSessionId,
      status: 'active',
      history: [
        {
          sessionId: targetSessionId,
          classId: targetClassId,
          sectionId: targetSectionId,
          assignedAt: new Date().toISOString(),
          status: 'admitted',
        },
      ],
      createdAt: new Date().toISOString(),
    };

    const studentRef = await db.collection(COLLECTIONS.STUDENTS).add(studentData);
    if (userId) {
      await db.collection(COLLECTIONS.USERS).doc(userId).update({ studentId: studentRef.id });
    }

    await recordAudit(req, {
      action: 'CREATE_STUDENT',
      module: 'students',
      entityType: 'student',
      entityId: studentRef.id,
      recordReference: `${studentData.fullName} (${cleanEnrollment})`,
      newValues: studentData,
    });

    return res.status(201).json({
      success: true,
      message: 'Student admitted successfully.',
      data: { id: studentRef.id, ...studentData },
    });
  } catch (error) {
    if (createdFbUid && isUsingLiveFirebase()) {
      await auth.deleteUser(createdFbUid).catch(() => {});
    }
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message,
      ...(error.errorCode ? { errorCode: error.errorCode } : {}),
    });
  }
}

async function updateStudent(req, res) {
  try {
    const { id } = req.params;
    const {
      fullName,
      rollNumber,
      dob,
      gender,
      guardianName,
      guardianPhone,
      address,
      currentClassId,
      classId,
      currentSectionId,
      sectionId,
      currentSessionId,
      sessionId,
      status,
      // New profile fields
      admissionDate,
      parentOccupation,
      parentEmail,
      emergencyContact,
      bloodGroup,
      photoUrl,
      photoPublicId,
    } = req.body;

    const nextClassId = classId !== undefined ? classId : currentClassId;
    const nextSectionId = sectionId !== undefined ? sectionId : currentSectionId;
    const nextSessionId = sessionId !== undefined ? sessionId : currentSessionId;

    if (isMongoConnected()) {
      const updated = await withMongoTransaction(async (session) => {
        const opts = session ? { session } : {};
        const doc = await Student.findById(id, null, opts);
        if (!doc) {
          const err = new Error('Student not found.');
          err.statusCode = 404;
          throw err;
        }
        const prev = doc.toJSON();

        if (fullName !== undefined) doc.fullName = fullName.trim();
        if (rollNumber !== undefined) doc.rollNumber = String(rollNumber).trim();
        if (dob !== undefined) doc.dob = dob;
        if (gender !== undefined) doc.gender = gender;
        if (guardianName !== undefined) doc.guardianName = guardianName;
        if (guardianPhone !== undefined) doc.guardianPhone = guardianPhone;
        if (address !== undefined) doc.address = address;
        if (nextClassId !== undefined) doc.classId = nextClassId;
        if (nextSectionId !== undefined) doc.sectionId = nextSectionId;
        if (nextSessionId !== undefined) doc.sessionId = nextSessionId;
        if (status !== undefined) doc.status = status;
        // New profile fields
        if (admissionDate !== undefined) doc.admissionDate = admissionDate;
        if (parentOccupation !== undefined) doc.parentOccupation = parentOccupation;
        if (parentEmail !== undefined) doc.parentEmail = parentEmail;
        if (emergencyContact !== undefined) doc.emergencyContact = emergencyContact;
        if (bloodGroup !== undefined) doc.bloodGroup = bloodGroup;
        if (photoUrl !== undefined) doc.photoUrl = photoUrl;
        if (photoPublicId !== undefined) doc.photoPublicId = photoPublicId;

        await doc.save(opts);

        // Single-source-of-truth propagation to linked user, fee, payment, and result records
        const feeUpdate = {};
        const paymentUpdate = {};
        const resultUpdate = {};
        const userUpdate = {};
        if (fullName !== undefined) {
          userUpdate.fullName = doc.fullName;
          feeUpdate.studentName = doc.fullName;
          paymentUpdate.studentName = doc.fullName;
          resultUpdate.studentName = doc.fullName;
        }
        if (rollNumber !== undefined) resultUpdate.rollNumber = doc.rollNumber;
        if (nextClassId !== undefined) feeUpdate.classId = doc.classId;
        if (nextSectionId !== undefined) feeUpdate.sectionId = doc.sectionId;
        if (status !== undefined) userUpdate.isActive = doc.status === 'active';

        if (doc.userId && Object.keys(userUpdate).length > 0) {
          await User.updateOne({ _id: doc.userId }, { $set: userUpdate }, opts);
        }
        if (Object.keys(feeUpdate).length > 0) {
          await StudentFee.updateMany({ studentId: doc._id }, { $set: feeUpdate }, opts);
        }
        if (Object.keys(paymentUpdate).length > 0) {
          await FeePayment.updateMany({ studentId: doc._id }, { $set: paymentUpdate }, opts);
        }
        if (Object.keys(resultUpdate).length > 0) {
          await Result.updateMany({ studentId: doc._id }, { $set: resultUpdate }, opts);
        }

        await recordAudit(
          req,
          {
            action: 'UPDATE_STUDENT',
            module: 'students',
            entityType: 'student',
            entityId: doc._id.toString(),
            recordReference: `${doc.fullName} (${doc.enrollmentNumber})`,
            previousValues: prev,
            newValues: doc.toJSON(),
          },
          { session, strict: true }
        );

        return doc.toJSON();
      });

      return res.json({ success: true, message: 'Student profile updated successfully.', data: updated });
    }

    const studentRef = db.collection(COLLECTIONS.STUDENTS).doc(id);
    const snap = await studentRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    const existing = snap.data();
    const updates = {};
    if (fullName !== undefined) updates.fullName = fullName.trim();
    if (rollNumber !== undefined) updates.rollNumber = String(rollNumber).trim();
    if (dob !== undefined) updates.dob = dob;
    if (gender !== undefined) updates.gender = gender;
    if (guardianName !== undefined) updates.guardianName = guardianName;
    if (guardianPhone !== undefined) updates.guardianPhone = guardianPhone;
    if (address !== undefined) updates.address = address;
    if (nextClassId !== undefined) {
      updates.currentClassId = nextClassId;
      updates.classId = nextClassId;
    }
    if (nextSectionId !== undefined) {
      updates.currentSectionId = nextSectionId;
      updates.sectionId = nextSectionId;
    }
    if (nextSessionId !== undefined) {
      updates.currentSessionId = nextSessionId;
      updates.sessionId = nextSessionId;
    }
    if (status !== undefined) updates.status = status;

    await studentRef.update(updates);
    const updatedSnap = await studentRef.get();
    const updatedData = updatedSnap.data();

    // Propagate updates to linked User, StudentFee, FeePayment, and Result records
    if (existing.userId && (fullName !== undefined || status !== undefined)) {
      const uPatch = {};
      if (fullName !== undefined) { uPatch.fullName = updatedData.fullName; uPatch.name = updatedData.fullName; }
      if (status !== undefined) uPatch.isActive = updatedData.status === 'active';
      await db.collection(COLLECTIONS.USERS).doc(existing.userId).update(uPatch).catch(() => {});
    }
    if (fullName !== undefined || nextClassId !== undefined || nextSectionId !== undefined) {
      const sfSnap = await db.collection(COLLECTIONS.STUDENT_FEES).where('studentId', '==', id).get();
      for (const sfDoc of sfSnap.docs) {
        const sfPatch = {};
        if (fullName !== undefined) sfPatch.studentName = updatedData.fullName;
        if (nextClassId !== undefined) sfPatch.classId = updatedData.classId;
        if (nextSectionId !== undefined) sfPatch.sectionId = updatedData.sectionId;
        await db.collection(COLLECTIONS.STUDENT_FEES).doc(sfDoc.id).update(sfPatch);
      }
    }
    if (fullName !== undefined) {
      const fpSnap = await db.collection(COLLECTIONS.FEE_PAYMENTS).where('studentId', '==', id).get();
      for (const fpDoc of fpSnap.docs) {
        await db.collection(COLLECTIONS.FEE_PAYMENTS).doc(fpDoc.id).update({ studentName: updatedData.fullName });
      }
    }
    if (fullName !== undefined || rollNumber !== undefined) {
      const rSnap = await db.collection(COLLECTIONS.RESULTS).where('studentId', '==', id).get();
      for (const rDoc of rSnap.docs) {
        const rPatch = {};
        if (fullName !== undefined) rPatch.studentName = updatedData.fullName;
        if (rollNumber !== undefined) rPatch.rollNumber = updatedData.rollNumber;
        await db.collection(COLLECTIONS.RESULTS).doc(rDoc.id).update(rPatch);
      }
    }

    await recordAudit(req, {
      action: 'UPDATE_STUDENT',
      module: 'students',
      entityType: 'student',
      entityId: id,
      recordReference: `${existing.fullName} (${existing.enrollmentNumber})`,
      previousValues: existing,
      newValues: updatedSnap.data(),
    });

    return res.json({ success: true, message: 'Student profile updated successfully.', data: { id, ...updatedData } });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
}

async function deleteStudent(req, res) {
  try {
    const { id } = req.params;
    if (isMongoConnected()) {
      const doc = await Student.findById(id);
      if (!doc) return res.status(404).json({ success: false, message: 'Student not found.' });
      const prev = { status: doc.status };
      doc.status = 'inactive';
      await doc.save();
      if (doc.userId) {
        await User.updateOne({ _id: doc.userId }, { $set: { isActive: false, inviteStatus: 'SUSPENDED' } });
      }
      await recordAudit(req, {
        action: 'DEACTIVATE_STUDENT',
        module: 'students',
        entityType: 'student',
        entityId: id,
        recordReference: `${doc.fullName} (${doc.enrollmentNumber})`,
        previousValues: prev,
        newValues: { status: 'inactive' },
      });
      return res.json({ success: true, message: 'Student deactivated successfully.' });
    }

    const studentRef = db.collection(COLLECTIONS.STUDENTS).doc(id);
    const snap = await studentRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    const existing = snap.data();
    await studentRef.update({ status: 'inactive' });

    await recordAudit(req, {
      action: 'DEACTIVATE_STUDENT',
      module: 'students',
      entityType: 'student',
      entityId: id,
      recordReference: existing.fullName || id,
      previousValues: { status: existing.status },
      newValues: { status: 'inactive' },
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
  deleteStudent,
};
