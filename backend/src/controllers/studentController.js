const { auth, db, COLLECTIONS, isUsingLiveFirebase } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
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
const { invalidateCache } = require('../middleware/responseCacheMiddleware');
const { withAcademicNames } = require('../services/academicReferenceService');

async function getTeacherAssignments(user) {
  if (!user.teacherId) return [];
  if (!isMongoConnected()) {
    const snap = await db.collection(COLLECTIONS.TEACHERS).doc(user.teacherId).get();
    return snap.exists ? (snap.data().assignedClasses || []) : [];
  }
  const t = await Teacher.findById(user.teacherId).select('assignedClasses').lean();
  return t?.assignedClasses || [];
}
const scopeId = (value) => value == null ? '' : String(value._id || value.id || value);
const matchesAssignment = (assignments, student) => assignments.some((a) =>
  scopeId(a.classId) === scopeId(student.currentClassId || student.classId) &&
  (!a.sectionId || scopeId(a.sectionId) === scopeId(student.currentSectionId || student.sectionId))
);

async function getStudents(req, res) {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    const { classId, sectionId, sessionId, status, search } = req.query;

    // Role scoping: Teachers can ONLY view students in their assigned classes
    let teacherAllowedClasses = null;
    let teacherAssignments = null;
    if (req.user.role === 'teacher' && !req.user.isOwner) {
      teacherAssignments = await getTeacherAssignments(req.user);
      teacherAllowedClasses = teacherAssignments.map((a) => scopeId(a.classId));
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

    const filter = {};
    if (classId) filter.classId = classId;
    else if (teacherAllowedClasses) filter.classId = { $in: teacherAllowedClasses };
    if (sectionId) filter.sectionId = sectionId;
    if (sessionId) filter.sessionId = sessionId;
    if (status) filter.status = status;

    // Existing unpaged rosters still return every student in roll order.
    // Scope and sort before paging so totals cannot expose other sections.
    const paged = req.query.page !== undefined || req.query.limit !== undefined;
    const query = Student.find(filter);
    const docs = paged
      ? await query.select('classId sectionId fullName email enrollmentNumber rollNumber')
      : await query.populate('classId sectionId sessionId');
    let students = docs.map((d) => d.toJSON());
    if (teacherAssignments) students = students.filter((student) => matchesAssignment(teacherAssignments, student));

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

    if (paged) {
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
      const total = students.length;
      const ids = students.slice((page - 1) * limit, page * limit).map(s => s.id);
      const rows = ids.length ? await Student.find({ ...filter, _id: { $in: ids } })
        .populate('classId sectionId sessionId') : [];
      const byId = new Map(rows.map(row => [String(row._id), row.toJSON()]));
      const data = ids.map(id => byId.get(id)).filter(row =>
        row && (!teacherAssignments || matchesAssignment(teacherAssignments, row)));
      return res.json({ success: true, count: data.length, data,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
    }
    return res.json({ success: true, count: students.length, data: students });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getMyProfile(req, res) {
  try {
    if (!isMongoConnected()) {
      let snap = req.user.studentId ? await db.collection(COLLECTIONS.STUDENTS).doc(req.user.studentId).get() : null;
      if (!snap?.exists) {
        const users = await db.collection(COLLECTIONS.STUDENTS).get();
        snap = users.docs.find((doc) => String(doc.data().userId || '') === String(req.user.id) ||
          (req.user.email && String(doc.data().email || '').toLowerCase() === String(req.user.email).toLowerCase()));
      }
      if (!snap?.exists) return res.status(404).json({ success: false, message: 'Student profile not found' });
      const student = snap.data();
      const academicHistory = await withAcademicNames(student.history, { mongo: false });
      const [classDoc, sectionDoc, sessionDoc] = await Promise.all([
        (student.classId || student.currentClassId) ? db.collection(COLLECTIONS.CLASSES).doc(student.classId || student.currentClassId).get() : null,
        (student.sectionId || student.currentSectionId) ? db.collection(COLLECTIONS.SECTIONS).doc(student.sectionId || student.currentSectionId).get() : null,
        (student.sessionId || student.currentSessionId) ? db.collection(COLLECTIONS.ACADEMIC_SESSIONS).doc(student.sessionId || student.currentSessionId).get() : null,
      ]);
      return res.json({ success: true, data: { ...student, id: snap.id, academicHistory,
        className: classDoc?.data()?.name || null, sectionName: sectionDoc?.data()?.name || null,
        sessionName: sessionDoc?.data()?.name || null, avatarUrl: student.photoUrl || student.avatarUrl || null } });
    }
    const email = String(req.user.email || '').trim();
    const emailRegex = email ? new RegExp(`^${email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') : null;
    const fallbackOr = [{ userId: req.user.id }, ...(emailRegex ? [{ email: emailRegex }] : [])];

    let student = null;
    if (req.user.studentId) {
      // One round trip for the profile and its three display labels.
      const joins = [
        ['classId', ClassModel, { name:1, gradeLevel:1 }],
        ['sectionId', Section, { name:1 }],
        ['sessionId', AcademicSession, { name:1 }],
      ].flatMap(([field, model, fields]) => [
        { $lookup:{ from:model.collection.name, localField:field, foreignField:'_id',
          pipeline:[{ $project:fields }], as:field } },
        { $set:{ [field]:{ $ifNull:[{ $arrayElemAt:['$'+field,0] },null] } } },
      ]);
      [student] = await Student.aggregate([
        { $match:{ _id:Student.schema.path('_id').cast(req.user.studentId) } },
        ...joins,
      ]);
    }
    if (!student) {
      student = await Student.findOne({ $or: fallbackOr })
        .populate('classId', 'name gradeLevel')
        .populate('sectionId', 'name')
        .populate('sessionId', 'name')
        .lean();
    }

    if (!student) {
      return res.status(404).json({ success: false, message: 'Student profile not found' });
    }

    const academicHistory = await withAcademicNames(student.history, { mongo: true });

    return res.json({
      success: true,
      data: {
        ...student,
        academicHistory,
        id: student._id.toString(),
        fullName: student.fullName || student.name || null,
        email: student.email || req.user.email || null,
        className: student.classId?.name || null,
        sectionName: student.sectionId?.name || null,
        sessionName: student.sessionId?.name || null,
        rollNumber: student.rollNumber || null,
        enrollmentNumber: student.enrollmentNumber || student.admissionNumber || null,
        avatarUrl: student.photoUrl || student.avatarUrl || null,
      },
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: publicErrorMessage(err, 'Failed to fetch student profile'),
    });
  }
}

async function getStudentById(req, res) {
  try {
    const { id } = req.params;
    let studentData = null;

    if (isMongoConnected()) {
      const doc = await Student.findById(id).populate('classId sectionId sessionId');
      if (!doc) {
        return res.status(404).json({ success: false, message: 'Student not found.' });
      }
      studentData = doc.toJSON();
    } else {
      // Firestore / localDb fallback
      const { db, COLLECTIONS } = require('../config/firebase');
      const snap = await db.collection(COLLECTIONS.STUDENTS).doc(id).get();
      if (!snap.exists) {
        return res.status(404).json({ success: false, message: 'Student not found.' });
      }
      studentData = { id: snap.id, ...snap.data() };
      // Populate class/section/session names if needed (similar to populate)
      if (studentData.classId) {
        const classSnap = await db.collection(COLLECTIONS.CLASSES).doc(studentData.classId).get();
        if (classSnap.exists) studentData.classIdObj = { id: classSnap.id, ...classSnap.data() };
      }
      if (studentData.sectionId) {
        const sectionSnap = await db.collection(COLLECTIONS.SECTIONS).doc(studentData.sectionId).get();
        if (sectionSnap.exists) studentData.sectionIdObj = { id: sectionSnap.id, ...sectionSnap.data() };
      }
      if (studentData.sessionId) {
        const sessionSnap = await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).doc(studentData.sessionId).get();
        if (sessionSnap.exists) studentData.sessionIdObj = { id: sessionSnap.id, ...sessionSnap.data() };
      }
    }

    if (!studentData) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    if (req.user.role === 'student' && !req.user.isOwner) {
      // A linked student ID is authoritative. Only use the legacy account or
      // email link when no student ID is configured, and never let empty emails
      // or a conflicting account link grant access.
      const linkedStudent = req.user.studentId ? String(req.user.studentId) === String(id) : null;
      const studentUserId = scopeId(studentData.userId);
      const accountId = scopeId(req.user._id || req.user.id);
      const linkedAccount = !req.user.studentId && studentUserId && accountId && studentUserId === accountId;
      const legacyEmail = !req.user.studentId && !studentUserId &&
        typeof req.user.email === 'string' && req.user.email.trim() &&
        typeof studentData.email === 'string' && studentData.email.trim() &&
        req.user.email.trim().toLowerCase() === studentData.email.trim().toLowerCase();
      if (!linkedStudent && !linkedAccount && !legacyEmail) {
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
      const assignments = await getTeacherAssignments(req.user);
      if (!matchesAssignment(assignments, studentData)) {
        return res.status(403).json({ success: false, message: 'Forbidden: Student belongs to an unassigned class or section.' });
      }
    }

    return res.json({ success: true, data: studentData });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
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

    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    const cleanEnrollment = enrollmentNumber.trim().toUpperCase();
    const cleanEmail = email ? email.toLowerCase().trim() : `${cleanEnrollment.toLowerCase()}@school.internal`;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
    }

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

    // Invalidate cache after successful creation
    invalidateCache('students');
    invalidateCache('fees');
    invalidateCache('results');
    invalidateCache('attendance');
    invalidateCache('dashboard');

    if (createdFbUid && isUsingLiveFirebase()) {
      try {
        await sendInvitation({
          email: cleanEmail,
          name: fullName.trim(),
          role: 'student',
          requestContext: { requestId: req.requestId, actorId: req.user?.id }
        });
      } catch (inviteErr) {
        // Invitation delivery is best-effort; admission succeeded.
      }
    }

    return res.status(201).json({
      success: true,
      message: 'Student admitted successfully.',
      data: created,
    });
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

    // Invalidate cache after successful update
    invalidateCache('students');
    invalidateCache('fees');
    invalidateCache('results');
    invalidateCache('attendance');
    invalidateCache('dashboard');

    return res.json({ success: true, message: 'Student profile updated successfully.', data: updated });
    } else {
      // Firestore/localDb fallback
      const { db, COLLECTIONS } = require('../config/firebase');

      const studentRef = db.collection(COLLECTIONS.STUDENTS).doc(id);
      const studentSnap = await studentRef.get();
      if (!studentSnap.exists) {
        return res.status(404).json({ success: false, message: 'Student not found.' });
      }
      const studentData = studentSnap.data();
      const prev = { ...studentData, id };

      const updateData = { updatedAt: new Date().toISOString() };
      if (fullName !== undefined) updateData.fullName = fullName.trim();
      if (rollNumber !== undefined) updateData.rollNumber = String(rollNumber).trim();
      if (dob !== undefined) updateData.dob = dob;
      if (gender !== undefined) updateData.gender = gender;
      if (guardianName !== undefined) updateData.guardianName = guardianName;
      if (guardianPhone !== undefined) updateData.guardianPhone = guardianPhone;
      if (address !== undefined) updateData.address = address;
      if (nextClassId !== undefined) updateData.classId = nextClassId;
      if (nextSectionId !== undefined) updateData.sectionId = nextSectionId;
      if (nextSessionId !== undefined) updateData.sessionId = nextSessionId;
      if (status !== undefined) updateData.status = status;
      if (admissionDate !== undefined) updateData.admissionDate = admissionDate;
      if (parentOccupation !== undefined) updateData.parentOccupation = parentOccupation;
      if (parentEmail !== undefined) updateData.parentEmail = parentEmail;
      if (emergencyContact !== undefined) updateData.emergencyContact = emergencyContact;
      if (bloodGroup !== undefined) updateData.bloodGroup = bloodGroup;
      if (photoUrl !== undefined) updateData.photoUrl = photoUrl;
      if (photoPublicId !== undefined) updateData.photoPublicId = photoPublicId;

      await studentRef.set(updateData, { merge: true });

      // Propagate fullName change to linked records (simplified for localDb)
      if (fullName !== undefined) {
        const newFullName = fullName.trim();

        // Update user record
        if (studentData.userId) {
          await db.collection(COLLECTIONS.USERS).doc(studentData.userId).set({ fullName: newFullName }, { merge: true });
        }

        // Update student fees
        const feesSnap = await db.collection(COLLECTIONS.STUDENT_FEES).where('studentId', '==', id).get();
        for (const feeDoc of feesSnap.docs) {
          await db.collection(COLLECTIONS.STUDENT_FEES).doc(feeDoc.id).set({ studentName: newFullName }, { merge: true });
        }

        // Update fee payments
        const paymentsSnap = await db.collection(COLLECTIONS.FEE_PAYMENTS).where('studentId', '==', id).get();
        for (const paymentDoc of paymentsSnap.docs) {
          await db.collection(COLLECTIONS.FEE_PAYMENTS).doc(paymentDoc.id).set({ studentName: newFullName }, { merge: true });
        }

        // Update results
        const resultsSnap = await db.collection(COLLECTIONS.RESULTS).where('studentId', '==', id).get();
        for (const resultDoc of resultsSnap.docs) {
          await db.collection(COLLECTIONS.RESULTS).doc(resultDoc.id).set({ studentName: newFullName }, { merge: true });
        }
      }

      // Record audit log (simplified)
      const auditData = {
        action: 'UPDATE_STUDENT',
        module: 'students',
        entityType: 'student',
        entityId: id,
        recordReference: `${updateData.fullName || studentData.fullName} (${studentData.enrollmentNumber})`,
        previousValues: prev,
        newValues: { ...studentData, ...updateData, id },
        timestamp: new Date().toISOString(),
      };
      await db.collection(COLLECTIONS.AUDIT_LOGS).add(auditData);

      // Invalidate cache after successful update
      invalidateCache('students');
      invalidateCache('fees');
      invalidateCache('results');
      invalidateCache('attendance');
      invalidateCache('dashboard');

      const updatedStudent = { ...studentData, ...updateData, id };
      return res.json({ success: true, message: 'Student profile updated successfully.', data: updatedStudent });
    }
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function deleteStudent(req, res) {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    const { id } = req.params;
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

    // Invalidate cache after successful deactivation
    invalidateCache('students');
    invalidateCache('fees');
    invalidateCache('results');
    invalidateCache('attendance');
    invalidateCache('dashboard');

    return res.json({ success: true, message: 'Student deactivated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  getStudents,
  getMyProfile,
  getStudentById,
  createStudent,
  updateStudent,
  deleteStudent,
};
