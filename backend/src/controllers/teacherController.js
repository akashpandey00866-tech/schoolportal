const { db, auth, COLLECTIONS, isUsingLiveFirebase } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected, withMongoTransaction } = require('../config/database');
const { User } = require('../models/User');
const Teacher = require('../models/Teacher');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const Subject = require('../models/Subject');
const bcrypt = require('bcryptjs');
const { recordAudit, recordSecurityEvent } = require('../services/auditService');
const { sendInvitation } = require('../services/invitationService');
const { nonNegativeNumber } = require('../services/moneyService');

function normalizeTeacherBasicSalary(value) {
  if (value === undefined || value === null || value === '') return 0;
  return nonNegativeNumber(value, 'basicSalary');
}

async function getTeachers(req, res) {
  try {
    if (isMongoConnected()) {
      const docs = await Teacher.find({}).sort({ fullName: 1 });
      return res.json({ success: true, count: docs.length, data: docs.map((d) => d.toJSON()) });
    }
    const snap = await db.collection(COLLECTIONS.TEACHERS).get();
    const teachers = snap.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .sort((a, b) => (a.fullName || '').localeCompare(b.fullName || ''));
    return res.json({ success: true, count: teachers.length, data: teachers });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getTeacherById(req, res) {
  try {
    const { id } = req.params;
    if (req.user.role === 'teacher' && !req.user.isOwner && String(req.user.teacherId) !== String(id)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Teachers can only view their own profile.' });
    }
    if (isMongoConnected()) {
      const doc = await Teacher.findById(id);
      if (!doc) return res.status(404).json({ success: false, message: 'Teacher not found.' });
      return res.json({ success: true, data: doc.toJSON() });
    }
    const snap = await db.collection(COLLECTIONS.TEACHERS).doc(id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Teacher not found.' });
    return res.json({ success: true, data: { id: snap.id, ...snap.data() } });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getMyAssignments(req, res) {
  try {
    if (req.user.isOwner || req.user.role === 'super_admin') {
      if (isMongoConnected()) {
        const [classes, sections, subjects] = await Promise.all([
          ClassModel.find({ isActive: true }),
          Section.find({ isActive: true }),
          Subject.find({ isActive: true }),
        ]);
        return res.json({
          success: true,
          isSuperAdminPreview: true,
          assignedClasses: classes.map((d) => d.toJSON()),
          assignedSections: sections.map((d) => d.toJSON()),
          assignedSubjects: subjects.map((d) => d.toJSON()),
        });
      }
      const [classSnap, secSnap, subSnap] = await Promise.all([
        db.collection(COLLECTIONS.CLASSES).get(),
        db.collection(COLLECTIONS.SECTIONS).get(),
        db.collection(COLLECTIONS.SUBJECTS).get(),
      ]);
      return res.json({
        success: true,
        isSuperAdminPreview: true,
        assignedClasses: classSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        assignedSections: secSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        assignedSubjects: subSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      });
    }

    if (!req.user._id && !req.user.uid) {
      return res.status(404).json({ success: false, message: 'No teacher profile linked to your user account.' });
    }

    let teacher = null;
    if (isMongoConnected()) {
      const t = await Teacher.findOne({ userId: req.user._id || req.user.uid });
      if (t) teacher = t.toJSON();
    } else {
      const tSnap = await db.collection(COLLECTIONS.TEACHERS).where('userId', '==', req.user._id || req.user.uid).get();
      if (!tSnap.empty) teacher = { id: tSnap.docs[0].id, ...tSnap.docs[0].data() };
    }

    if (!teacher) return res.status(404).json({ success: false, message: 'Teacher record not found.' });

    return res.json({
      success: true,
      teacher,
      assignedClasses: teacher.assignedClasses || [],
      assignedSubjects: teacher.assignedSubjects || [],
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function createTeacher(req, res) {
  let createdFbUid = null;
  try {
    const {
      fullName,
      employeeCode,
      employeeId,
      email,
      phone,
      designation = '',
      department = '',
      basicSalary = 0,
      assignedSubjects = [],
      assignedClasses = [],
      password,
      address = '',
      dateOfBirth = '',
      gender = 'Not Specified',
      dateOfJoining = '',
      isClassTeacher = false,
      classTeacherClassId = null,
    } = req.body;

    if (!fullName || !email) {
      return res.status(400).json({ success: false, message: 'Full Name and Email are required.' });
    }

    const cleanEmail = email.toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
    }
    const finalEmpCode = (employeeCode || employeeId || `TCH-${Date.now().toString().slice(-4)}`).trim().toUpperCase();
    const normalizedBasicSalary = normalizeTeacherBasicSalary(basicSalary);

    // Process assignedClasses to handle isClassTeacher flag
    const processedAssignedClasses = Array.isArray(assignedClasses) ? assignedClasses.map(ac => ({
      classId: ac.classId,
      sectionId: ac.sectionId || null,
      subjectId: ac.subjectId || null,
      isClassTeacher: Boolean(ac.isClassTeacher),
    })) : [];

    // If isClassTeacher is true and classTeacherClassId provided, ensure that class has isClassTeacher=true
    if (isClassTeacher && classTeacherClassId) {
      const classIndex = processedAssignedClasses.findIndex(ac => String(ac.classId) === String(classTeacherClassId));
      if (classIndex >= 0) {
        processedAssignedClasses[classIndex].isClassTeacher = true;
      } else {
        processedAssignedClasses.push({
          classId: classTeacherClassId,
          sectionId: null,
          subjectId: null,
          isClassTeacher: true,
        });
      }
    }

    if (isMongoConnected()) {
      const created = await withMongoTransaction(async (session) => {
        const opts = session ? { session } : {};
        const existing = await Teacher.findOne({ email: cleanEmail }, null, opts);
        if (existing) {
          const err = new Error('A teacher with this email already exists.');
          err.statusCode = 409;
          throw err;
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
            await auth.setCustomUserClaims(createdFbUid, { role: 'teacher', isOwner: false });
          }
          const [createdU] = await User.create(
            [
              {
                firebaseUid: createdFbUid || undefined,
                email: cleanEmail,
                fullName: fullName.trim(),
                role: 'teacher',
                isOwner: false,
                isActive: true,
                portalAccess: ['teacher'],
                inviteStatus: isUsingLiveFirebase() && !password ? 'PENDING' : 'ACTIVE',
              },
            ],
            opts
          );
          userDoc = createdU;
        } else {
          // Never convert an existing privileged or academic account into a
          // teacher by email. Reuse only an existing teacher account.
          if (userDoc.isOwner || userDoc.role !== 'teacher' || userDoc.teacherId) {
            const err = new Error('This email already belongs to a different portal account. Use a different email or resolve the existing account first.');
            err.statusCode = 409;
            err.errorCode = 'EMAIL_IN_USE_BY_OTHER_ROLE';
            throw err;
          }
          userDoc.isActive = true;
          userDoc.portalAccess = ['teacher'];
          await userDoc.save(opts);
        }

        const [teacherDoc] = await Teacher.create(
          [
            {
              userId: userDoc._id,
              employeeCode: finalEmpCode,
              fullName: fullName.trim(),
              email: cleanEmail,
              phone: phone || '',
              designation: designation || '',
              department: department || '',
              basicSalary: normalizedBasicSalary,
              assignedSubjects: Array.isArray(assignedSubjects) ? assignedSubjects : [],
              assignedClasses: processedAssignedClasses,
              address: address || '',
              dateOfBirth: dateOfBirth || '',
              gender: gender || 'Not Specified',
              dateOfJoining: dateOfJoining || new Date().toISOString().split('T')[0],
              status: 'active',
            },
          ],
          opts
        );

        userDoc.teacherId = teacherDoc._id;
        await userDoc.save(opts);

        await recordAudit(
          req,
          {
            action: 'CREATE_TEACHER',
            module: 'teachers',
            entityType: 'teacher',
            entityId: teacherDoc._id.toString(),
            recordReference: `${teacherDoc.fullName} (${finalEmpCode})`,
            newValues: teacherDoc.toJSON(),
          },
          { session, strict: true }
        );

        return teacherDoc.toJSON();
      });

      if (createdFbUid && isUsingLiveFirebase()) {
        try {
          await sendInvitation({
            email: cleanEmail,
            name: fullName.trim(),
            role: 'teacher',
            requestContext: { requestId: req.requestId, actorId: req.user?.id }
          });
        } catch (inviteErr) {
          // Invitation delivery is best-effort; account creation succeeded.
        }
      }

      return res.status(201).json({ success: true, message: 'Teacher added successfully.', data: created });
    }

    const existingSnap = await db.collection(COLLECTIONS.TEACHERS).where('email', '==', cleanEmail).get();
    if (!existingSnap.empty) {
      return res.status(409).json({ success: false, message: 'A teacher with this email already exists.' });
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
        role: 'teacher',
        isOwner: false,
        isActive: true,
        ...(passwordHash ? { passwordHash } : {}),
        portalAccess: ['teacher'],
        createdAt: new Date().toISOString(),
      });
      userId = userRef.id;
    } else {
      const existingUser = userSnap.docs[0].data();
      if (existingUser.isOwner || existingUser.role !== 'teacher' || existingUser.teacherId) {
        return res.status(409).json({
          success: false,
          message: 'This email already belongs to a different portal account. Use a different email or resolve the existing account first.',
          errorCode: 'EMAIL_IN_USE_BY_OTHER_ROLE',
        });
      }
      userId = userSnap.docs[0].id;
      await db.collection(COLLECTIONS.USERS).doc(userId).update({
        isActive: true,
        portalAccess: ['teacher'],
        updatedAt: new Date().toISOString(),
      });
    }

    const teacherData = {
      userId,
      employeeCode: finalEmpCode,
      fullName: fullName.trim(),
      email: cleanEmail,
      phone: phone || '',
      designation: designation || '',
      department: department || '',
      basicSalary: normalizedBasicSalary,
      assignedSubjects: Array.isArray(assignedSubjects) ? assignedSubjects : [],
      assignedClasses: processedAssignedClasses,
      address: address || '',
      dateOfBirth: dateOfBirth || '',
      gender: gender || 'Not Specified',
      dateOfJoining: dateOfJoining || new Date().toISOString().split('T')[0],
      status: 'active',
      createdAt: new Date().toISOString(),
    };

    const docRef = await db.collection(COLLECTIONS.TEACHERS).add(teacherData);
    if (userId) {
      await db.collection(COLLECTIONS.USERS).doc(userId).update({ teacherId: docRef.id });
    }

    await recordAudit(req, {
      action: 'CREATE_TEACHER',
      module: 'teachers',
      entityType: 'teacher',
      entityId: docRef.id,
      recordReference: `${teacherData.fullName} (${finalEmpCode})`,
      newValues: teacherData,
    });

    return res.status(201).json({ success: true, message: 'Teacher added successfully.', data: { id: docRef.id, ...teacherData } });
  } catch (error) {
    if (createdFbUid && isUsingLiveFirebase()) {
      await auth.deleteUser(createdFbUid).catch(() => {});
    }
    return res.status(error.statusCode || 500).json({
      success: false,
      message: publicErrorMessage(error),
      ...(error.errorCode ? { errorCode: error.errorCode } : {}),
    });
  }
}

async function updateTeacher(req, res) {
  try {
    const { id } = req.params;
    const {
      fullName,
      employeeCode,
      phone,
      designation,
      department,
      basicSalary,
      assignedSubjects,
      assignedClasses,
      status,
      address,
      dateOfBirth,
      gender,
      dateOfJoining,
      photoUrl,
      photoPublicId,
      isClassTeacher,
      classTeacherClassId,
    } = req.body;

    const normalizedBasicSalary = basicSalary !== undefined
      ? normalizeTeacherBasicSalary(basicSalary)
      : undefined;

    // Process assignedClasses to handle isClassTeacher flag
    let processedAssignedClasses = assignedClasses;
    if (assignedClasses !== undefined) {
      processedAssignedClasses = Array.isArray(assignedClasses) ? assignedClasses.map(ac => ({
        classId: ac.classId,
        sectionId: ac.sectionId || null,
        subjectId: ac.subjectId || null,
        isClassTeacher: Boolean(ac.isClassTeacher),
      })) : [];

      // If isClassTeacher is true and classTeacherClassId provided, ensure that class has isClassTeacher=true
      if (isClassTeacher && classTeacherClassId) {
        const classIndex = processedAssignedClasses.findIndex(ac => String(ac.classId) === String(classTeacherClassId));
        if (classIndex >= 0) {
          processedAssignedClasses[classIndex].isClassTeacher = true;
        } else {
          processedAssignedClasses.push({
            classId: classTeacherClassId,
            sectionId: null,
            subjectId: null,
            isClassTeacher: true,
          });
        }
      }
    }

    if (isMongoConnected()) {
      const doc = await Teacher.findById(id);
      if (!doc) return res.status(404).json({ success: false, message: 'Teacher not found.' });
      const prev = doc.toJSON();

      if (fullName !== undefined) doc.fullName = fullName.trim();
      if (employeeCode !== undefined) doc.employeeCode = employeeCode.trim().toUpperCase();
      if (phone !== undefined) doc.phone = phone;
      if (designation !== undefined) doc.designation = designation;
      if (department !== undefined) doc.department = department;
      if (basicSalary !== undefined) doc.basicSalary = normalizedBasicSalary;
      if (assignedSubjects !== undefined) doc.assignedSubjects = assignedSubjects;
      if (processedAssignedClasses !== undefined) doc.assignedClasses = processedAssignedClasses;
      if (status !== undefined) doc.status = status;
      if (address !== undefined) doc.address = address;
      if (dateOfBirth !== undefined) doc.dateOfBirth = dateOfBirth;
      if (gender !== undefined) doc.gender = gender;
      if (dateOfJoining !== undefined) doc.dateOfJoining = dateOfJoining;
      if (photoUrl !== undefined) doc.photoUrl = photoUrl;
      if (photoPublicId !== undefined) doc.photoPublicId = photoPublicId;
      await doc.save();

      await recordAudit(req, {
        action: 'UPDATE_TEACHER',
        module: 'teachers',
        entityType: 'teacher',
        entityId: doc._id.toString(),
        recordReference: `${doc.fullName} (${doc.employeeCode})`,
        previousValues: prev,
        newValues: doc.toJSON(),
      });

      return res.json({ success: true, message: 'Teacher profile updated successfully.', data: doc.toJSON() });
    }

    const teacherRef = db.collection(COLLECTIONS.TEACHERS).doc(id);
    const snap = await teacherRef.get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Teacher not found.' });

    const existing = snap.data();
    const updates = {};
    if (fullName !== undefined) updates.fullName = fullName.trim();
    if (employeeCode !== undefined) updates.employeeCode = employeeCode.trim().toUpperCase();
    if (phone !== undefined) updates.phone = phone;
    if (designation !== undefined) updates.designation = designation;
    if (department !== undefined) updates.department = department;
    if (basicSalary !== undefined) updates.basicSalary = normalizedBasicSalary;
    if (assignedSubjects !== undefined) updates.assignedSubjects = assignedSubjects;
    if (processedAssignedClasses !== undefined) updates.assignedClasses = processedAssignedClasses;
    if (status !== undefined) updates.status = status;
    if (address !== undefined) updates.address = address;
    if (dateOfBirth !== undefined) updates.dateOfBirth = dateOfBirth;
    if (gender !== undefined) updates.gender = gender;
    if (dateOfJoining !== undefined) updates.dateOfJoining = dateOfJoining;
    if (photoUrl !== undefined) updates.photoUrl = photoUrl;
    if (photoPublicId !== undefined) updates.photoPublicId = photoPublicId;

    await teacherRef.update(updates);
    const updatedSnap = await teacherRef.get();

    await recordAudit(req, {
      action: 'UPDATE_TEACHER',
      module: 'teachers',
      entityType: 'teacher',
      entityId: id,
      recordReference: existing.fullName || id,
      previousValues: existing,
      newValues: updatedSnap.data(),
    });

    return res.json({ success: true, message: 'Teacher profile updated successfully.' });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: publicErrorMessage(error),
      ...(error.errorCode ? { errorCode: error.errorCode } : {}),
    });
  }
}

async function deleteTeacher(req, res) {
  try {
    const { id } = req.params;
    if (isMongoConnected()) {
      const doc = await Teacher.findById(id);
      if (!doc) return res.status(404).json({ success: false, message: 'Teacher not found.' });
      const prev = { status: doc.status };
      doc.status = 'inactive';
      await doc.save();
      if (doc.userId) {
        await User.updateOne({ _id: doc.userId }, { $set: { isActive: false, inviteStatus: 'SUSPENDED' } });
      }
      await recordAudit(req, {
        action: 'DEACTIVATE_TEACHER',
        module: 'teachers',
        entityType: 'teacher',
        entityId: id,
        recordReference: `${doc.fullName} (${doc.employeeCode})`,
        previousValues: prev,
        newValues: { status: 'inactive' },
      });
      return res.json({ success: true, message: 'Teacher deactivated successfully.' });
    }

    const teacherRef = db.collection(COLLECTIONS.TEACHERS).doc(id);
    const snap = await teacherRef.get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Teacher not found.' });

    const existing = snap.data();
    await teacherRef.update({ status: 'inactive' });

    await recordAudit(req, {
      action: 'DEACTIVATE_TEACHER',
      module: 'teachers',
      entityType: 'teacher',
      entityId: id,
      recordReference: existing.fullName || id,
      previousValues: { status: existing.status },
      newValues: { status: 'inactive' },
    });

    return res.json({ success: true, message: 'Teacher deactivated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  getTeachers,
  getTeacherById,
  getMyAssignments,
  createTeacher,
  updateTeacher,
  deleteTeacher,
};
