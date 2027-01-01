const { markGeneral, subjectRecords } = require('./lectureAttendanceController');
const { db, COLLECTIONS } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected, withMongoTransaction } = require('../config/database');
const Attendance = require('../models/Attendance');
const Teacher = require('../models/Teacher');
const Student = require('../models/Student');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const Subject = require('../models/Subject');
const { recordAudit, recordSecurityEvent } = require('../services/auditService');
const { validateStudentsInScope, normalizeId, findStudentsByIds, studentMatchesScope } = require('../services/studentMembershipService');

const VALID_STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'LEAVE', 'EXCUSED'];
const INVALID_CLASS_ID_MESSAGE = 'Invalid classId. Expected a valid 24-character class ID.';

function isMongoObjectIdString(value) {
  return /^[a-f0-9]{24}$/i.test(String(value || ''));
}

/**
 * Extracts a class identifier from an ObjectId, populated Mongoose document,
 * plain object, JSON string, or stringified Mongoose document. Legacy local DB
 * IDs are preserved; MongoDB callers separately enforce 24-hex ObjectIds.
 */
function extractAttendanceClassId(value) {
  if (value === null || value === undefined) return '';

  if (typeof value === 'object') {
    if (typeof value.toHexString === 'function') {
      try {
        return value.toHexString();
      } catch (_) {
        return '';
      }
    }
    if (value._id !== undefined && value._id !== value) {
      return extractAttendanceClassId(value._id);
    }
    if (value.id !== undefined && value.id !== value) {
      return extractAttendanceClassId(value.id);
    }
    return '';
  }

  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (!text) return '';
  if (isMongoObjectIdString(text)) return text;

  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      return extractAttendanceClassId(JSON.parse(text));
    } catch (_) {
      // Continue with Mongoose/util.inspect string formats below.
    }
  }

  const objectIdMatch = text.match(/ObjectId\(\s*['"]([a-f0-9]{24})['"]\s*\)/i);
  if (objectIdMatch) return objectIdMatch[1];

  const idFieldMatch = text.match(/(?:^|[{,\s])(?:_id|id)\s*:\s*['"]([^'"]+)['"]/i);
  if (idFieldMatch) return idFieldMatch[1].trim();

  // Local Firestore emulation can use legacy non-ObjectId class identifiers.
  if (/^[A-Za-z0-9_-]+$/.test(text)) return text;
  return '';
}

function parseAttendanceClassId(value) {
  const provided = value !== undefined && value !== null && value !== '';
  const id = extractAttendanceClassId(value);
  return {
    provided,
    id,
    valid: !provided || Boolean(id),
    mongoValid: !provided || isMongoObjectIdString(id),
  };
}

function hasInvalidClassIdForCurrentDatabase(parsedClassId) {
  return (
    !parsedClassId.valid ||
    (parsedClassId.provided && isMongoConnected() && !parsedClassId.mongoValid)
  );
}

function sendInvalidClassId(res) {
  return res.status(400).json({
    success: false,
    message: INVALID_CLASS_ID_MESSAGE,
    errorCode: 'INVALID_CLASS_ID',
  });
}

async function verifyTeacherClass(user, classId, sectionId = null) {
  if (user.isOwner || user.role === 'super_admin' || user.role === 'admin') return true;
  if (user.role !== 'teacher' || !classId) return false;
  const scope = await getTeacherAttendanceScope(user, classId, sectionId);
  // Single-register reads must never pick an arbitrary unassigned section.
  return !scope.error && scope.assignments.some(a => sectionId || !a.sectionId);
}

async function getTeacherAssignedClasses(user) {
  if (!user._id && !user.uid && !user.teacherId) return [];

  if (isMongoConnected()) {
    // teacherId is the authoritative academic-profile link on the user. Keep
    // the legacy userId lookup for older records that do not have it populated.
    const teacher = user.teacherId
      ? await Teacher.findById(user.teacherId).select('assignedClasses status')
      : await Teacher.findOne({ userId: user._id || user.uid }).select('assignedClasses status');
    if (!teacher || teacher.status !== 'active') return [];
    const owned = await Section.find({classTeacherId:teacher._id,isActive:true}).populate('classId','name');
    const ownedIds = new Set(owned.map(section => String(section._id)));
    const assignments = [];
    for (const item of teacher.assignedClasses) {
      const isClassTeacher = ownedIds.has(extractAttendanceClassId(item.sectionId));
      // Keep independent teaching assignments after a class teacher changes.
      if (item.isClassTeacher && !item.subjectId && !isClassTeacher) continue;
      assignments.push({
        classId: item.classId, sectionId: item.sectionId, subjectId: item.subjectId, isClassTeacher,
      });
    }
    for (const section of owned) {
      if (!assignments.some(item => extractAttendanceClassId(item.sectionId) === String(section._id))) {
        assignments.push({classId:section.classId,sectionId:section,subjectId:null,isClassTeacher:true});
      }
    }
    return assignments;
  }

  if (user.teacherId) {
    const snap = await db.collection(COLLECTIONS.TEACHERS).doc(user.teacherId).get();
    if (snap.exists) return snap.data().assignedClasses || [];
  }
  const snap = await db.collection(COLLECTIONS.TEACHERS).where('userId', '==', user._id || user.uid).get();
  if (snap.empty) return [];
  return snap.docs[0].data().assignedClasses || [];
}

// Resolve class AND section assignments as pairs. Independent class/section
// allowlists would accidentally allow class A + section B when only class B +
// section B is assigned, so response records are also checked pair-by-pair.
async function getTeacherAttendanceScope(user, classId, sectionId) {
  if (user.role !== 'teacher' || user.isOwner) return null;
  const denied = {error:{status:403,message:'This class or section is not assigned to you.'}};
  if (sectionId && typeof sectionId !== 'string') return denied;
  const assignments = [];
  for (const item of await getTeacherAssignedClasses(user)) {
    const cls = extractAttendanceClassId(item.classId);
    const sec = extractAttendanceClassId(item.sectionId);
    if (!cls || (item.sectionId && !sec) || (classId && classId !== cls)) continue;
    if (sectionId && sec && sectionId !== sec) continue;
    assignments.push({classId:cls,sectionId:sectionId || sec || null});
  }
  if (!assignments.length && (classId || sectionId)) return denied;
  return {assignments,empty:!assignments.length,classIds:[...new Set(assignments.map(a=>a.classId))]};
}

function matchesTeacherAttendanceScope(record, scope) {
  if (!scope) return true;
  const recordClassId = extractAttendanceClassId(record.classId);
  if (!recordClassId) return false;
  return scope.assignments.some((ac) => {
    const assignmentClassId = extractAttendanceClassId(ac.classId);
    const classMatch = assignmentClassId && assignmentClassId === recordClassId;
    const sectionMatch = !ac.sectionId || extractAttendanceClassId(ac.sectionId) === extractAttendanceClassId(record.sectionId);
    return classMatch && sectionMatch;
  });
}



// Resolve references before the data reaches the register. Only return the
// statuses needed for counts, not student identities or private remarks.
async function dashboardLabels(assignments, sheets) {
  const entries = [...assignments, ...(sheets || [])];
  async function names(field, Model, collection) {
    const ids = [...new Set(entries.map(row => extractAttendanceClassId(row[field])).filter(Boolean))];
    if (!ids.length) return new Map();
    if (isMongoConnected()) {
      const rows = await Model.find({_id:{$in:ids.filter(isMongoObjectIdString)}}).select('name').lean();
      return new Map(rows.map(row=>[String(row._id),row.name]));
    }
    if (!collection) return new Map();
    return new Map(await Promise.all(ids.map(async id=>{
      const doc = await db.collection(collection).doc(id).get();
      return [id,doc.exists ? doc.data().name : ''];
    })));
  }
  const [classes,sections,subjects] = await Promise.all([
    names('classId',ClassModel,COLLECTIONS.CLASSES),
    names('sectionId',Section,COLLECTIONS.SECTIONS),
    names('subjectId',Subject,COLLECTIONS.SUBJECTS),
  ]);
  const labels = row => ({
    className:classes.get(extractAttendanceClassId(row.classId)) || row.className || '',
    sectionName:sections.get(extractAttendanceClassId(row.sectionId)) || row.sectionName || '',
  });
  return {
    assignedClasses:assignments.map(row=>({...row,...labels(row),
      subjectName:subjects.get(row.subjectId) || row.subjectName || ''})),
    todayAttendance:sheets && sheets.map(row=>({
      id:String(row._id || row.id),date:row.date,classId:row.classId,sectionId:row.sectionId,
      ...labels(row), records:(row.records || []).map(({status})=>({status})),
    })),
  };
}

async function getTeacherDashboardStats(req, res) {
  try {
    const user = req.user;
    const assignments = await getTeacherAssignedClasses(req.user);
    const assignedClasses = assignments.map(ac => ({
      classId: extractAttendanceClassId(ac.classId),
      sectionId: extractAttendanceClassId(ac.sectionId) || null,
      subjectId: extractAttendanceClassId(ac.subjectId) || null,
      className: ac.classId?.name || '',
      sectionName: ac.sectionId?.name || '',
      subjectName: ac.subjectId?.name || '',
      isClassTeacher: Boolean(ac.isClassTeacher),
    }));
    
    if (!assignedClasses.length) {
      return res.json({
        success: true,
        data: {
          totalClasses: 0,
          totalStudents: 0,
          todayAttendance: null,
          todayPresent: 0,
          todayAbsent: 0,
          attendancePercentage: 0,
          pendingAttendance: 0,
          assignedClasses: [],
        },
      });
    }

    const today = new Date().toISOString().split('T')[0];
    const classIds = [...new Set(assignedClasses.map(ac => ac.classId).filter(Boolean))];
    const sectionIds = assignedClasses.map(ac => ac.sectionId).filter(Boolean);

    let totalStudents = 0;
    let todayAttendance = null;
    let todayPresent = 0;
    let todayAbsent = 0;
    let todayTotal = 0;
    let pendingAttendance = 0;

    if (isMongoConnected()) {
      const Student = require('../models/Student');
      const Attendance = require('../models/Attendance');

      // Total students in assigned classes/sections
      const students = await Student.find({
        classId: { $in: classIds },
        status: 'active',
      });
      const scope = { assignments: assignedClasses };
      totalStudents = students.filter(student => matchesTeacherAttendanceScope(student, scope)).length;

      // Today's attendance for assigned classes
      const todayAttendanceRecords = (await Attendance.find({
        classId: { $in: classIds },
        date: today,
      }).select('classId sectionId date records.status').lean()).filter(record => matchesTeacherAttendanceScope(record, scope));

      if (todayAttendanceRecords.length > 0) {
        todayAttendance = todayAttendanceRecords;
        
        for (const att of todayAttendanceRecords) {
          todayTotal += (att.records || []).length;
          const presentCount = (att.records || []).filter(r => 
            ['PRESENT', 'LATE', 'HALF_DAY'].includes(r.status)
          ).length;
          const absentCount = (att.records || []).filter(r => 
            ['ABSENT'].includes(r.status)
          ).length;
          todayPresent += presentCount;
          todayAbsent += absentCount;
        }
      }

      // Pending attendance (classes without attendance marked today)
      const classesWithAttendance = new Set(todayAttendanceRecords.map(a => String(a.classId)));
      const classSectionsMap = new Map();
      
      for (const ac of assignedClasses) {
        if (!classSectionsMap.has(String(ac.classId))) {
          classSectionsMap.set(String(ac.classId), new Set());
        }
        classSectionsMap.get(String(ac.classId)).add(String(ac.sectionId || ''));
      }

      for (const classId of classIds) {
        const sections = classSectionsMap.get(String(classId)) || new Set();
        for (const sectionId of sections) {
          const hasAttendance = todayAttendanceRecords.some(a => 
            String(a.classId) === String(classId) && String(a.sectionId || '') === String(sectionId || '')
          );
          if (!hasAttendance) pendingAttendance++;
        }
      }
    } else {
      // Local mode
      let studentsSnap;
      if (classIds.length > 0) {
        studentsSnap = await db.collection(COLLECTIONS.STUDENTS)
          .where('classId', 'in', classIds)
          .where('status', '==', 'active')
          .get();
      } else {
        studentsSnap = { docs: [] };
      }
      totalStudents = studentsSnap.docs.filter(doc => matchesTeacherAttendanceScope(doc.data(), { assignments: assignedClasses })).length;

      // Local mode attendance stats
      const today = new Date().toISOString().split('T')[0];
      let todayAttendanceRecords = [];
      try {
        const attendanceSnap = await db.collection(COLLECTIONS.ATTENDANCE)
          .where('classId', 'in', classIds)
          .where('date', '==', today)
          .get();
        todayAttendanceRecords = attendanceSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(record => matchesTeacherAttendanceScope(record, { assignments: assignedClasses }));
      } catch (e) {
        // Attendance collection might not exist in local mode
        todayAttendanceRecords = [];
      }

      if (todayAttendanceRecords.length > 0) {
        todayAttendance = todayAttendanceRecords;
        for (const att of todayAttendanceRecords) {
          todayTotal += (att.records || []).length;
          const presentCount = (att.records || []).filter(r => 
            ['PRESENT', 'LATE', 'HALF_DAY'].includes(r.status)
          ).length;
          const absentCount = (att.records || []).filter(r => 
            ['ABSENT'].includes(r.status)
          ).length;
          todayPresent += presentCount;
          todayAbsent += absentCount;
        }
      }

      // Pending attendance (classes without attendance marked today)
      const classesWithAttendance = new Set(todayAttendanceRecords.map(a => String(a.classId)));
      const classSectionsMap = new Map();
      
      for (const ac of assignedClasses) {
        if (!classSectionsMap.has(String(ac.classId))) {
          classSectionsMap.set(String(ac.classId), new Set());
        }
        classSectionsMap.get(String(ac.classId)).add(String(ac.sectionId || ''));
      }

      for (const classId of classIds) {
        const sections = classSectionsMap.get(String(classId)) || new Set();
        for (const sectionId of sections) {
          const hasAttendance = todayAttendanceRecords.some(a => 
            String(a.classId) === String(classId) && String(a.sectionId || '') === String(sectionId || '')
          );
          if (!hasAttendance) pendingAttendance++;
        }
      }
    }

    const attendancePercentage = todayTotal > 0
      ? ((todayPresent / todayTotal) * 100).toFixed(1)
      : 0;

    const dashboard = await dashboardLabels(assignedClasses, todayAttendance);

    return res.json({
      success: true,
      data: {
        totalClasses: assignedClasses.length,
        totalStudents,
        todayAttendance: dashboard.todayAttendance,
        todayPresent,
        todayAbsent,
        attendancePercentage: parseFloat(attendancePercentage),
        pendingAttendance,
        assignedClasses: dashboard.assignedClasses,
      },
    });
  } catch (error) {
    console.error('[Attendance] Dashboard stats error:', error);
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function markAttendance(req, res) {
  try {
    const { classId, sectionId, sessionId, date, subjectId, records } = req.body;
    
    if (!classId || !date || !Array.isArray(records) || records.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'classId, date, and records array are required.',
      });
    }

    // Validate date format
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ success: false, message: 'Date must be in YYYY-MM-DD format.' });
    }

    // Validate records
    for (const rec of records) {
      if (!rec.studentId || !rec.status) {
        return res.status(400).json({ success: false, message: 'Each record must have studentId and status.' });
      }
      if (!VALID_STATUSES.includes(rec.status)) {
        return res.status(400).json({ success: false, message: `Invalid status: ${rec.status}` });
      }
    }

    const admin = req.user.isOwner || ['admin','super_admin'].includes(req.user.role);
    if (!admin && !sectionId) return res.status(403).json({success:false,message:'Select your assigned section.'});
    if (sectionId && isMongoConnected()) return await markGeneral(req,res);
    if (!isMongoConnected()) {
      // The development store has no lecture register. Authorize its daily
      // register against the same section owner before validating membership.
      const doc = typeof sectionId === 'string' && sectionId &&
        await db.collection(COLLECTIONS.SECTIONS).doc(sectionId).get();
      const section = doc?.exists ? doc.data() : null;
      if (!section || section.isActive === false || section.classId !== classId ||
          (!admin && (req.user.role !== 'teacher' || !req.user.teacherId || section.classTeacherId !== req.user.teacherId))) {
        return res.status(403).json({success:false,message:'Only the class teacher or an admin can mark a full day.'});
      }
    }
    // Never allow a sectioned class to bypass ownership by omitting the section.
    if (isMongoConnected() && (typeof classId !== 'string' || !isMongoObjectIdString(classId) ||
        await Section.exists({classId}))) {
      return res.status(403).json({success:false,message:'Select your assigned section for general attendance.'});
    }

    // Verify teacher has access to this class/section
    const allowed = await verifyTeacherClass(req.user, classId, sectionId);
    if (!allowed) {
      await recordSecurityEvent(req, {
        action: 'UNAUTHORIZED_ATTENDANCE_MARK',
        status: 'DENIED',
        module: 'attendance',
        reason: 'Teacher attempted to mark attendance for an unassigned class.',
        details: { classId, sectionId, date },
      });
      return res.status(403).json({ success: false, message: 'Forbidden: Not assigned to this class/section.' });
    }

    // Every submitted student must belong to the submitted class/section/session
    // before any attendance record is written.
    const submittedStudentIds = [...new Set(records.map((rec) => normalizeId(rec.studentId)).filter(Boolean))];
    if (submittedStudentIds.length !== records.length) {
      return res.status(400).json({ success: false, message: 'Each student may appear only once in an attendance submission.' });
    }
    const membership = await validateStudentsInScope(submittedStudentIds, {
      classId,
      sectionId,
      sessionId,
    });
    if (!membership.ok) {
      await recordSecurityEvent(req, {
        action: 'CROSS_CLASS_ATTENDANCE_REJECTED',
        status: 'DENIED',
        module: 'attendance',
        reason: 'Attendance submission referenced students outside the submitted class/section/session scope.',
        details: {
          classId,
          sectionId: sectionId || null,
          sessionId: sessionId || null,
          date,
          missingCount: membership.missing.length,
          mismatchedCount: membership.mismatched.length,
        },
      });
      if (membership.missing.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'One or more submitted student records could not be found.',
          errorCode: 'INVALID_STUDENT_REFERENCE',
        });
      }
      return res.status(403).json({
        success: false,
        message: 'Submitted students do not belong to the selected class, section, or session.',
        errorCode: 'STUDENT_OUTSIDE_CLASS_SCOPE',
      });
    }

    if (isMongoConnected()) {
      return await withMongoTransaction(async (session) => {
        const opts = session ? { session } : {};
        
        // Check for existing attendance
        const filter = { classId, sectionId: sectionId || null, date };
        
        const existing = await Attendance.findOne(filter).session(session);
        
        if (existing) {
          // Check if this is a duplicate submission (same records)
          const existingRecords = existing.records.map(r => JSON.stringify([String(r.studentId), r.status, r.remarks || ''])).sort().join(',');
          const newRecords = records.map(r => JSON.stringify([String(r.studentId), r.status, r.remarks || ''])).sort().join(',');
          
          if (existingRecords === newRecords && String(existing.subjectId || '') === String(subjectId || '') && String(existing.sessionId || '') === String(sessionId || '')) {
            return res.status(409).json({ 
              success: false, 
              message: 'Attendance already submitted for this class/section/date.',
              data: existing.toJSON(),
              duplicate: true,
            });
          }
        }
        
        const payload = {
          classId,
          sectionId: sectionId || null,
          sessionId: sessionId || null,
          date,
          subjectId: subjectId || null,
          records: records.map(r => ({
            studentId: r.studentId,
            status: r.status,
            remarks: r.remarks || '',
            subjectId: subjectId || null,
          })),
          markedBy: existing?.markedBy || req.user._id || null,
          updatedBy: existing ? req.user._id : null,
          markedByEmail: req.user.email,
        };
        
        const doc = await Attendance.findOneAndUpdate(
          { classId, sectionId: sectionId || null, date },
          { $set: payload },
          { upsert: true, new: true, session }
        );
        
        await recordAudit(req, {
          action: 'MARK_ATTENDANCE',
          module: 'attendance',
          entityType: 'attendance',
          entityId: doc._id.toString(),
          recordReference: `${classId}:${date}`,
          previousValues: existing ? { records: existing.records.map(r => ({ studentId: String(r.studentId), status: r.status, remarks: r.remarks || '' })) } : null,
          newValues: { classId, sectionId: sectionId || null, date, records, subjectId: subjectId || null },
        }, { session, strict: true });
        
        return res.json({ success: true, message: 'Attendance saved successfully.', data: doc.toJSON() });
      });
    }

    // Local fallback
    const payload = {
      classId,
      sectionId: sectionId || null,
      sessionId: sessionId || null,
      date,
      records: records.map(r => ({
        studentId: r.studentId,
        status: r.status,
        remarks: r.remarks || '',
        subjectId: subjectId || null,
      })),
      markedBy: req.user.uid,
      markedByEmail: req.user.email,
      updatedAt: new Date().toISOString(),
    };
    
    const existingSnap = await db.collection(COLLECTIONS.ATTENDANCE).where('classId', '==', classId).where('date', '==', date).get();
    const matches = existingSnap.docs.filter(doc => (doc.data().sectionId || null) === (sectionId || null));
    if (matches.length) return res.status(409).json({success:false,message:'Attendance already submitted for this section and date.'});
    const docId = matches[0]?.id || `${classId}_${sectionId || 'all'}_${date}`;
    await db.collection(COLLECTIONS.ATTENDANCE).doc(docId).set({
      ...payload,
      _id: docId,
      createdAt: new Date().toISOString(),
    }, { merge: true });
    
    await recordAudit(req, {
      action: 'MARK_ATTENDANCE',
      module: 'attendance',
      entityType: 'attendance',
      entityId: docId,
      previousValues: matches[0] ? { records: matches[0].data().records } : null,
      newValues: { classId, sectionId: sectionId || null, date, records, subjectId: subjectId || null },
    });
    
    return res.json({ success: true, message: 'Attendance saved successfully.', data: { id: docId, ...payload } });
  } catch (error) {
    console.error('[Attendance] Mark error:', error);
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getAttendance(req, res) {
  try {
    const { classId, sectionId, sessionId, date, studentId, fromDate, toDate, subjectId, status, page = 1, limit = 50 } = req.query;
    const user = req.user;

    // Student can ONLY read their own attendance
    if (user.role === 'student' && !user.isOwner) {
      if (!user.studentId) {
        return res.status(403).json({ success: false, message: 'Student profile not linked.' });
      }
      const targetStudentId = user.studentId;
      
      if (isMongoConnected()) {
        const filter = { 'records.studentId': targetStudentId };
        if (fromDate) filter.date = { ...filter.date, $gte: fromDate };
        if (toDate) filter.date = { ...filter.date, $lte: toDate };
        
        const docs = await Attendance.find(filter)
          .populate('subjectId', 'name code')
          .sort({ date: -1 });
        const summary = docs.map((d) => {
          const rec = (d.records || []).find((r) => String(r.studentId) === String(targetStudentId));
          return {
            id: d._id.toString(),
            date: d.date,
            classId: d.classId,
            sectionId: d.sectionId,
            sessionId: d.sessionId,
            subjectId: d.subjectId || null,
            subjectName: d.subjectId?.name || d.subjectName || '',
            status: rec?.status || 'UNKNOWN',
            remarks: rec?.remarks || '',
          };
        });
        const filtered = status ? summary.filter(item => item.status === status) : summary;
        return res.json({ success: true, count: filtered.length, data: filtered });
      }
      
      // Local fallback
      const snap = await db.collection(COLLECTIONS.ATTENDANCE).get();
      const summary = [];
      for (const doc of snap.docs) {
        const d = doc.data();
        if ((fromDate && d.date < fromDate) || (toDate && d.date > toDate)) continue;
        const rec = (d.records || []).find((r) => String(r.studentId) === String(targetStudentId));
        if (rec && (!status || rec.status === status)) {
          summary.push({
            id: doc.id,
            date: d.date,
            classId: d.classId,
            sectionId: d.sectionId,
            subjectId: d.subjectId || null,
            subjectName: d.subjectName || '',
            status: rec.status,
            remarks: rec.remarks || '',
          });
        }
      }
      summary.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      return res.json({ success: true, count: summary.length, data: summary });
    }

    const parsedClassId = parseAttendanceClassId(classId);
    if (hasInvalidClassIdForCurrentDatabase(parsedClassId)) {
      return sendInvalidClassId(res);
    }

    const teacherScope = await getTeacherAttendanceScope(user, parsedClassId.id, sectionId);
    if (teacherScope?.error) {
      return res.status(teacherScope.error.status).json({ success: false, message: teacherScope.error.message });
    }
    if (teacherScope?.empty) {
      const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 50));
      return res.json({
        success: true,
        data: [],
        pagination: { page: Math.max(1, parseInt(page) || 1), limit: limitNum, total: 0, totalPages: 0 },
      });
    }

    // History screens need one row per student, not one row per attendance sheet.
    // Keep the existing grouped response for the marking and dashboard screens.
    if (req.query.format === 'rows') {
      let sheets;
      let students;
      let users;
      let classes;
      let sections;
      if (isMongoConnected()) {
        const filter = {};
        if (teacherScope) filter.classId = { $in: teacherScope.classIds.filter(isMongoObjectIdString) };
        else if (parsedClassId.provided) filter.classId = parsedClassId.id;
        if (!teacherScope && sectionId) filter.sectionId = sectionId;
        if (sessionId) filter.sessionId = sessionId;
        if (subjectId) filter.subjectId = subjectId;
        if (date) filter.date = date;
        if (fromDate || toDate) filter.date = { ...(fromDate ? { $gte: fromDate } : {}), ...(toDate ? { $lte: toDate } : {}) };
        sheets = (await Attendance.find(filter).sort({ date: -1, createdAt: -1 }).lean())
          .filter(sheet => matchesTeacherAttendanceScope(sheet, teacherScope));
        const ids = [...new Set(sheets.flatMap(sheet => (sheet.records || []).map(record => String(record.studentId))))].filter(isMongoObjectIdString);
        const markerIds = [...new Set(sheets.map(sheet => String(sheet.markedBy || '')).filter(isMongoObjectIdString))];
        const { User } = require('../models/User');
        [students, users, classes, sections] = await Promise.all([
          Student.find({ _id: { $in: ids } }).select('fullName enrollmentNumber rollNumber').lean(),
          User.find({ _id: { $in: markerIds } }).select('fullName name email').lean(),
          ClassModel.find({ _id: { $in: sheets.map(s => s.classId).filter(Boolean) } }).select('name').lean(),
          Section.find({ _id: { $in: sheets.map(s => s.sectionId).filter(Boolean) } }).select('name').lean(),
        ]);
      } else {
        const collections = [COLLECTIONS.ATTENDANCE, COLLECTIONS.STUDENTS, COLLECTIONS.USERS, COLLECTIONS.CLASSES, COLLECTIONS.SECTIONS];
        const snapshots = await Promise.all(collections.map(name => db.collection(name).get()));
        [sheets, students, users, classes, sections] = snapshots.map(snapshot => snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
        sheets = sheets.filter(sheet => matchesTeacherAttendanceScope(sheet, teacherScope));
      }
      const mapById = items => new Map(items.map(item => [String(item._id || item.id), item]));
      const studentMap = mapById(students), userMap = mapById(users), classMap = mapById(classes), sectionMap = mapById(sections);
      const search = String(req.query.search || '').trim().toLowerCase();
      const rows = [];
      for (const sheet of sheets) {
        if (parsedClassId.provided && String(sheet.classId) !== parsedClassId.id) continue;
        if (sectionId && String(sheet.sectionId || '') !== String(sectionId)) continue;
        if (sessionId && String(sheet.sessionId || '') !== String(sessionId)) continue;
        if (subjectId && String(sheet.subjectId || '') !== String(subjectId)) continue;
        if ((date && sheet.date !== date) || (fromDate && sheet.date < fromDate) || (toDate && sheet.date > toDate)) continue;
        const marker = userMap.get(String(sheet.markedBy || ''));
        for (const record of sheet.records || []) {
          if (studentId && String(record.studentId) !== String(studentId)) continue;
          if (status && record.status !== status) continue;
          const student = studentMap.get(String(record.studentId));
          const studentName = student?.fullName || '';
          const enrollmentNumber = student?.enrollmentNumber || '';
          if (search && !`${studentName} ${enrollmentNumber}`.toLowerCase().includes(search)) continue;
          rows.push({ id: `${sheet._id || sheet.id}:${record.studentId}`, date: sheet.date, className: classMap.get(String(sheet.classId))?.name || '', sectionName: sectionMap.get(String(sheet.sectionId))?.name || '', studentName, enrollmentNumber, status: record.status, remarks: record.remarks || '', markedByName: marker?.fullName || marker?.name || '', markedByEmail: marker?.email || sheet.markedByEmail || '', createdAt: sheet.createdAt || '' });
        }
      }
      rows.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
      const pageNum = Math.max(1, parseInt(page, 10) || 1), limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
      return res.json({ success: true, data: rows.slice((pageNum - 1) * limitNum, pageNum * limitNum), pagination: { page: pageNum, limit: limitNum, total: rows.length, totalPages: Math.ceil(rows.length / limitNum) } });
    }

    if (isMongoConnected()) {
      const filter = {};
      if (teacherScope) {
        filter.classId = { $in: teacherScope.classIds.filter(isMongoObjectIdString) };
      } else {
        if (parsedClassId.provided) filter.classId = parsedClassId.id;
        if (sectionId) filter.sectionId = sectionId;
      }
      if (sessionId) filter.sessionId = sessionId;
      if (date) filter.date = date;
      if (fromDate || toDate) {
        filter.date = {};
        if (fromDate) filter.date.$gte = fromDate;
        if (toDate) filter.date.$lte = toDate;
      }
      if (studentId) filter['records.studentId'] = studentId;
      
      const pageNum = Math.max(1, parseInt(page) || 1);
      const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 50));
      const skip = (pageNum - 1) * limitNum;
      
      let docs;
      let total;
      if (teacherScope) {
        const scopedDocs = await Attendance.find(filter).sort({ date: -1, createdAt: -1 });
        const permittedDocs = scopedDocs.filter((doc) => matchesTeacherAttendanceScope(doc, teacherScope));
        total = permittedDocs.length;
        docs = permittedDocs.slice(skip, skip + limitNum);
      } else {
        [docs, total] = await Promise.all([
          Attendance.find(filter).sort({ date: -1, createdAt: -1 }).skip(skip).limit(limitNum),
          Attendance.countDocuments(filter),
        ]);
      }

      // Populate class and section names
      const classIds = [...new Set(docs.map(d => d.classId).filter(Boolean))];
      const sectionIds = [...new Set(docs.map(d => d.sectionId).filter(Boolean))];
      
      const [classes, sections] = await Promise.all([
        classIds.length ? require('../models/Class').find({ _id: { $in: classIds } }).select('name') : Promise.resolve([]),
        sectionIds.length ? require('../models/Section').find({ _id: { $in: sectionIds } }).select('name') : Promise.resolve([]),
      ]);
      
      const classMap = new Map(classes.map(c => [String(c._id), c.name]));
      const sectionMap = new Map(sections.map(s => [String(s._id), s.name]));
      
      const records = docs.map((d) => ({
        ...d.toJSON(),
        className: d.classId ? classMap.get(String(d.classId)) : '',
        sectionName: d.sectionId ? sectionMap.get(String(d.sectionId)) : '',
      }));
      
      return res.json({ 
        success: true, 
        data: records,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total: total,
          totalPages: Math.ceil(total / limitNum),
        }
      });
    }

    // Local fallback
    let query = db.collection(COLLECTIONS.ATTENDANCE);
    if (teacherScope) {
      query = query.where('classId', 'in', teacherScope.classIds);
    } else {
      if (parsedClassId.provided) query = query.where('classId', '==', parsedClassId.id);
      if (sectionId) query = query.where('sectionId', '==', sectionId);
    }
    if (date) query = query.where('date', '==', date);
    if (fromDate) query = query.where('date', '>=', fromDate);
    if (toDate) query = query.where('date', '<=', toDate);
    
    const snap = await query.get();
    let records = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (teacherScope) {
      records = records.filter((record) => matchesTeacherAttendanceScope(record, teacherScope));
    }

    if (sessionId) {
      records = records.filter((record) => String(record.sessionId || '') === String(sessionId));
    }

    if (studentId) {
      records = records.filter((a) => (a.records || []).some((r) => String(r.studentId) === String(studentId)));
    }
    
    records.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    
    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 50));
    const skip = (pageNum - 1) * limitNum;
    const paginated = records.slice(skip, skip + limitNum);
    
    return res.json({ 
      success: true, 
      data: paginated,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total: records.length,
        totalPages: Math.ceil(records.length / limitNum),
      }
    });
  } catch (error) {
    console.error('[Attendance] Get error:', error);
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getAttendanceHistory(req, res) {
  try {
    const { classId, sectionId, date, studentId, subjectId } = req.query;
    const user = req.user;
    
    if (!classId || !date) {
      return res.status(400).json({ success: false, message: 'classId and date are required.' });
    }

    const parsedClassId = parseAttendanceClassId(classId);
    if (hasInvalidClassIdForCurrentDatabase(parsedClassId)) {
      return sendInvalidClassId(res);
    }
    
    // Verify teacher access
    if (user.role === 'teacher' && !user.isOwner) {
      const allowed = await verifyTeacherClass(user, parsedClassId.id, sectionId);
      if (!allowed) {
        return res.status(403).json({ success: false, message: 'Forbidden: Not assigned to this class.' });
      }
    }
    
    if (isMongoConnected()) {
      const filter = { classId: parsedClassId.id, date };
      if (sectionId) filter.sectionId = sectionId;
      
      const doc = await Attendance.findOne(filter);
      if (!doc) {
        return res.status(404).json({ success: false, message: 'Attendance record not found.' });
      }
      
      let records = doc.records || [];
      if (studentId) {
        records = records.filter(r => String(r.studentId) === String(studentId));
      }
      
      // Populate student details
      const Student = require('../models/Student');
      const studentIds = records.map(r => r.studentId);
      const students = await Student.find({ _id: { $in: studentIds } }).select('fullName enrollmentNumber rollNumber');
      const studentMap = new Map(students.map(s => [String(s._id), s]));
      
      const enrichedRecords = records.map(r => ({
        ...r,
        studentName: studentMap.get(String(r.studentId))?.fullName || '',
        enrollmentNumber: studentMap.get(String(r.studentId))?.enrollmentNumber || '',
        rollNumber: studentMap.get(String(r.studentId))?.rollNumber || '',
      }));
      
      return res.json({ success: true, data: { ...doc.toJSON(), records: enrichedRecords } });
    }
    
    // Local fallback
    const snap = await db.collection(COLLECTIONS.ATTENDANCE).where('classId', '==', parsedClassId.id).where('date', '==', date).get();
    const matches = snap.docs.filter(doc => (doc.data().sectionId || null) === (sectionId || null));
    if (matches.length > 1) return res.status(409).json({ success: false, message: 'Multiple attendance records exist for this class, section and date.' });
    if (!matches.length) {
      return res.status(404).json({ success: false, message: 'Attendance record not found.' });
    }

    return res.json({ success: true, data: { id: matches[0].id, ...matches[0].data() } });
  } catch (error) {
    console.error('[Attendance] History error:', error);
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

function summarizeAttendanceReport(docs, type, fromDate, toDate, studentMap = new Map()) {
  const keys = { daily: 'dailyData', weekly: 'weekly', monthly: 'monthly', yearly: 'yearly', student_wise: 'students', class_wise: 'classes', section_wise: 'sections', subject_wise: 'subjects', absent_list: 'absentList' };
  if (!keys[type]) return null;
  const groups = new Map();
  const absentList = [];
  for (const doc of docs) {
    for (const record of doc.records || []) {
      const studentId = String(record.studentId);
      const student = studentMap.get(studentId) || {};
      if (type === 'absent_list') {
        if (record.status === 'ABSENT') absentList.push({ date: doc.date, studentName: student.fullName || '', enrollmentNumber: student.enrollmentNumber || '', rollNumber: student.rollNumber || '', classId: String(doc.classId || ''), sectionId: String(doc.sectionId || ''), remarks: record.remarks || '' });
        continue;
      }
      let key;
      let label;
      if (type === 'student_wise') { key = studentId; label = { studentId, studentName: student.fullName || '', enrollmentNumber: student.enrollmentNumber || '', rollNumber: student.rollNumber || '' }; }
      else if (type === 'class_wise') { key = String(doc.classId || ''); label = { classId: key }; }
      else if (type === 'section_wise') { key = `${doc.classId}:${doc.sectionId || ''}`; label = { classId: String(doc.classId || ''), sectionId: String(doc.sectionId || '') }; }
      else if (type === 'subject_wise') { key = String(doc.subjectId || ''); label = { subjectId: key || 'General' }; }
      else if (type === 'monthly') { key = doc.date.slice(0, 7); label = { month: key }; }
      else if (type === 'yearly') { key = doc.date.slice(0, 4); label = { year: key }; }
      else if (type === 'weekly') { const day = new Date(`${doc.date}T00:00:00Z`); day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7); key = day.toISOString().slice(0, 10); label = { weekStarting: key }; }
      else { key = doc.date; label = { date: key }; }
      if (!groups.has(key)) groups.set(key, { ...label, total: 0, present: 0, absent: 0, late: 0, halfDay: 0, leave: 0, excused: 0 });
      const row = groups.get(key);
      row.total++;
      if (['PRESENT', 'LATE', 'HALF_DAY'].includes(record.status)) row.present++;
      if (record.status === 'ABSENT') row.absent++;
      if (record.status === 'LATE') row.late++;
      if (record.status === 'HALF_DAY') row.halfDay++;
      if (record.status === 'LEAVE') row.leave++;
      if (record.status === 'EXCUSED') row.excused++;
    }
  }
  const rows = type === 'absent_list' ? absentList : [...groups.values()].map(row => ({ ...row, attendancePct: row.total ? Number((row.present * 100 / row.total).toFixed(1)) : 0 }));
  return { type, fromDate, toDate, [keys[type]]: rows };
}

async function getAttendanceReports(req, res) {
  try {
    const { type, classId, sectionId, sessionId, fromDate, toDate, subjectId } = req.query;
    const user = req.user;
    
    if (!type) {
      return res.status(400).json({ success: false, message: 'Report type is required.' });
    }
    
    if (!fromDate || !toDate) {
      return res.status(400).json({ success: false, message: 'fromDate and toDate are required.' });
    }

    const parsedClassId = parseAttendanceClassId(classId);
    if (hasInvalidClassIdForCurrentDatabase(parsedClassId)) {
      return sendInvalidClassId(res);
    }
    
    const reportScope = await getTeacherAttendanceScope(user, parsedClassId.id, sectionId);
    if (reportScope?.error) return res.status(reportScope.error.status).json({ success: false, message: reportScope.error.message });

    if (isMongoConnected()) {
      const filter = { date: { $gte: fromDate, $lte: toDate } };
      if (parsedClassId.provided) filter.classId = parsedClassId.id;
      if (sectionId) filter.sectionId = sectionId;
      if (sessionId) filter.sessionId = sessionId;
      if (subjectId) filter.subjectId = subjectId;
      
      let docs = type === 'subject_wise' || subjectId
        ? await subjectRecords(user,filter)
        : await Attendance.find(filter).sort({ date: 1 });
      if (reportScope) docs = docs.filter(doc => matchesTeacherAttendanceScope(doc, reportScope));
      
      // Populate student names
      const Student = require('../models/Student');
      const allStudentIds = [...new Set(docs.flatMap(d => (d.records || []).map(r => r.studentId)))];
      const students = await Student.find({ _id: { $in: allStudentIds } }).select('fullName enrollmentNumber rollNumber classId sectionId');
      const studentMap = new Map(students.map(s => [String(s._id), s]));
      if (['weekly', 'yearly', 'subject_wise'].includes(type)) {
        return res.json({ success: true, data: summarizeAttendanceReport(docs, type, fromDate, toDate, studentMap) });
      }
      
      let reportData = {};
      
      switch (type) {
        case 'daily': {
          const grouped = {};
          for (const doc of docs) {
            const date = doc.date;
            if (!grouped[date]) {
              grouped[date] = { total: 0, present: 0, absent: 0, late: 0, halfDay: 0, leave: 0, excused: 0 };
            }
            for (const rec of doc.records) {
              grouped[date].total++;
              if (rec.status === 'PRESENT' || rec.status === 'LATE' || rec.status === 'HALF_DAY') grouped[date].present++;
              else if (rec.status === 'ABSENT') grouped[date].absent++;
              if (rec.status === 'LATE') grouped[date].late++;
              else if (rec.status === 'HALF_DAY') grouped[date].halfDay++;
              else if (rec.status === 'LEAVE') grouped[date].leave++;
              else if (rec.status === 'EXCUSED') grouped[date].excused++;
            }
          }
          reportData = { 
            type: 'daily',
            fromDate, toDate,
            dailyData: Object.entries(grouped).map(([date, stats]) => ({ date, ...stats })),
          };
          break;
        }
          
        case 'monthly': {
          const monthly = {};
          for (const doc of docs) {
            const month = doc.date.slice(0, 7); // YYYY-MM
            if (!monthly[month]) {
              monthly[month] = { total: 0, present: 0, absent: 0, late: 0, halfDay: 0, leave: 0, excused: 0 };
            }
            for (const rec of doc.records) {
              monthly[month].total++;
              if (rec.status === 'PRESENT' || rec.status === 'LATE' || rec.status === 'HALF_DAY') monthly[month].present++;
              else if (rec.status === 'ABSENT') monthly[month].absent++;
              if (rec.status === 'LATE') monthly[month].late++;
              else if (rec.status === 'HALF_DAY') monthly[month].halfDay++;
              else if (rec.status === 'LEAVE') monthly[month].leave++;
              else if (rec.status === 'EXCUSED') monthly[month].excused++;
            }
          }
          reportData = { type: 'monthly', fromDate, toDate, monthly: Object.entries(monthly).map(([month, stats]) => ({ month, ...stats })) };
          break;
        }
          
        case 'student_wise': {
          const studentStats = {};
          for (const doc of docs) {
            for (const rec of doc.records) {
              const sid = String(rec.studentId);
              if (!studentStats[sid]) {
                const student = studentMap.get(sid);
                studentStats[sid] = {
                  studentId: sid,
                  studentName: student?.fullName || '',
                  enrollmentNumber: student?.enrollmentNumber || '',
                  rollNumber: student?.rollNumber || '',
                  classId: student?.classId,
                  sectionId: student?.sectionId,
                  total: 0, present: 0, absent: 0, late: 0, halfDay: 0, leave: 0, excused: 0,
                };
              }
              studentStats[sid].total++;
              if (rec.status === 'PRESENT') studentStats[sid].present++;
              else if (rec.status === 'ABSENT') studentStats[sid].absent++;
              else if (rec.status === 'LATE') studentStats[sid].late++;
              else if (rec.status === 'HALF_DAY') studentStats[sid].halfDay++;
              else if (rec.status === 'LEAVE') studentStats[sid].leave++;
              else if (rec.status === 'EXCUSED') studentStats[sid].excused++;
            }
          }
          reportData = { 
            type: 'student_wise', 
            fromDate, toDate,
            students: Object.values(studentStats).map(s => ({ 
              ...s, 
              attendancePct: s.total > 0 ? (((s.present + s.late + s.halfDay) / s.total) * 100).toFixed(1) : 0
            }))
          };
          break;
        }
          
        case 'class_wise': {
          const classStats = {};
          for (const doc of docs) {
            const cid = String(doc.classId);
            if (!classStats[cid]) {
              classStats[cid] = { classId: cid, total: 0, present: 0, absent: 0, late: 0, halfDay: 0, leave: 0, excused: 0 };
            }
            for (const rec of doc.records) {
              classStats[cid].total++;
              if (rec.status === 'PRESENT' || rec.status === 'LATE' || rec.status === 'HALF_DAY') classStats[cid].present++;
              else if (rec.status === 'ABSENT') classStats[cid].absent++;
              if (rec.status === 'LATE') classStats[cid].late++;
              else if (rec.status === 'HALF_DAY') classStats[cid].halfDay++;
              else if (rec.status === 'LEAVE') classStats[cid].leave++;
              else if (rec.status === 'EXCUSED') classStats[cid].excused++;
            }
          }
          reportData = { type: 'class_wise', fromDate, toDate, classes: Object.values(classStats) };
          break;
        }
          
        case 'section_wise': {
          const sectionStats = {};
          for (const doc of docs) {
            const sid = String(doc.sectionId || 'none');
            if (!sectionStats[sid]) {
              sectionStats[sid] = { sectionId: sid, total: 0, present: 0, absent: 0, late: 0, halfDay: 0, leave: 0, excused: 0 };
            }
            for (const rec of doc.records) {
              sectionStats[sid].total++;
              if (rec.status === 'PRESENT' || rec.status === 'LATE' || rec.status === 'HALF_DAY') sectionStats[sid].present++;
              else if (rec.status === 'ABSENT') sectionStats[sid].absent++;
              if (rec.status === 'LATE') sectionStats[sid].late++;
              else if (rec.status === 'HALF_DAY') sectionStats[sid].halfDay++;
              else if (rec.status === 'LEAVE') sectionStats[sid].leave++;
              else if (rec.status === 'EXCUSED') sectionStats[sid].excused++;
            }
          }
          reportData = { type: 'section_wise', fromDate, toDate, sections: Object.values(sectionStats) };
          break;
        }
          
        case 'absent_list': {
          const absentList = [];
          for (const doc of docs) {
            for (const rec of doc.records) {
              if (rec.status === 'ABSENT') {
                const student = studentMap.get(String(rec.studentId));
                absentList.push({
                  date: doc.date,
                  studentName: student?.fullName || '',
                  enrollmentNumber: student?.enrollmentNumber || '',
                  rollNumber: student?.rollNumber || '',
                  classId: doc.classId,
                  sectionId: doc.sectionId,
                  remarks: rec.remarks || '',
                });
              }
            }
          }
          reportData = { type: 'absent_list', fromDate, toDate, absentList };
           break;
        }
          
        default:
          return res.status(400).json({ success: false, message: 'Unknown report type.' });
      }
      
      return res.json({ success: true, data: reportData });
    }
    
    // Local fallback
    let query = db.collection(COLLECTIONS.ATTENDANCE);
    query = query.where('date', '>=', fromDate).where('date', '<=', toDate);
    if (parsedClassId.provided) query = query.where('classId', '==', parsedClassId.id);
    if (sectionId) query = query.where('sectionId', '==', sectionId);
    
    const snap = await query.get();
    let docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (reportScope) docs = docs.filter(doc => matchesTeacherAttendanceScope(doc, reportScope));
    if (sessionId) docs = docs.filter(doc => String(doc.sessionId || '') === String(sessionId));
    if (subjectId) docs = docs.filter(doc => String(doc.subjectId || '') === String(subjectId));
    const studentSnap = await db.collection(COLLECTIONS.STUDENTS).get();
    const studentMap = new Map(studentSnap.docs.map(doc => [String(doc.id), doc.data()]));
    const result = summarizeAttendanceReport(docs, type, fromDate, toDate, studentMap);
    if (!result) return res.status(400).json({ success: false, message: 'Unknown report type.' });
    return res.json({ success: true, data: result });
  } catch (error) {
    console.error('[Attendance] Reports error:', error);
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getTeacherAssignedClassesHandler(req, res) {
  try {
    const assignedClasses = await getTeacherAssignedClasses(req.user);
    
    if (isMongoConnected()) {
      const ClassModel = require('../models/Class');
      const Section = require('../models/Section');
      const Subject = require('../models/Subject');
      
      const classIds = [...new Set(assignedClasses.map(ac => extractAttendanceClassId(ac.classId)).filter(Boolean))];
      const sectionIds = [...new Set(assignedClasses.map(ac => extractAttendanceClassId(ac.sectionId)).filter(Boolean))];
      const subjectIds = [...new Set(assignedClasses.map(ac => extractAttendanceClassId(ac.subjectId)).filter(Boolean))];
      
      const [classes, sections, subjects] = await Promise.all([
        classIds.length ? ClassModel.find({ _id: { $in: classIds } }).select('name gradeLevel') : Promise.resolve([]),
        sectionIds.length ? Section.find({ _id: { $in: sectionIds } }).select('name classId') : Promise.resolve([]),
        subjectIds.length ? Subject.find({ _id: { $in: subjectIds } }).select('name') : Promise.resolve([]),
      ]);
      
      const classMap = new Map(classes.map(c => [String(c._id), c]));
      const sectionMap = new Map(sections.map(s => [String(s._id), { name: s.name, classId: String(s.classId) }]));
      const subjectMap = new Map(subjects.map(s => [String(s._id), s.name]));
      
      const enriched = assignedClasses.map(ac => ({
        classId: extractAttendanceClassId(ac.classId),
        className: classMap.get(extractAttendanceClassId(ac.classId))?.name || '',
        gradeLevel: classMap.get(extractAttendanceClassId(ac.classId))?.gradeLevel || 0,
        sectionId: extractAttendanceClassId(ac.sectionId) || null,
        sectionName: sectionMap.get(extractAttendanceClassId(ac.sectionId))?.name || '',
        subjectId: extractAttendanceClassId(ac.subjectId) || null,
        subjectName: subjectMap.get(extractAttendanceClassId(ac.subjectId)) || '',
        isClassTeacher: ac.isClassTeacher,
      }));
      
      return res.json({ success: true, data: enriched });
    }
    
    return res.json({ success: true, data: assignedClasses });
  } catch (error) {
    console.error('[Attendance] Assigned classes error:', error);
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getStudentsForAttendance(req, res) {
  try {
    const { classId, sectionId, sessionId } = req.query;
    const user = req.user;
    
    if (!classId) {
      return res.status(400).json({ success: false, message: 'classId is required.' });
    }
    
    const allowed = await verifyTeacherClass(user, classId, sectionId);
    if (!allowed) {
      return res.status(403).json({ success: false, message: 'Forbidden: Not assigned to this class/section.' });
    }
    
    if (isMongoConnected()) {
      const Student = require('../models/Student');
      const filter = { classId, status: 'active' };
      if (sectionId) filter.sectionId = sectionId;
      if (sessionId) filter.sessionId = sessionId;
      
      const students = await Student.find(filter)
        .select('fullName enrollmentNumber rollNumber classId sectionId sessionId')
        .sort({ rollNumber: 1 });
      
      return res.json({ success: true, data: students });
    }
    
    // Local fallback
    const snap = await db.collection(COLLECTIONS.STUDENTS).where('status', '==', 'active').get();
    const students = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(student => studentMatchesScope(student, { classId, sectionId, sessionId }));
    return res.json({ success: true, data: students });
  } catch (error) {
    console.error('[Attendance] Get students error:', error);
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getAttendanceBySubject(req, res) {
  try {
    const { classId, sectionId, subjectId, fromDate, toDate } = req.query;
    const user = req.user;
    
    if (!classId || !subjectId) {
      return res.status(400).json({ success: false, message: 'classId and subjectId are required.' });
    }

    const parsedClassId = parseAttendanceClassId(classId);
    if (hasInvalidClassIdForCurrentDatabase(parsedClassId)) {
      return sendInvalidClassId(res);
    }
    
    const allowed = await verifyTeacherClass(user, parsedClassId.id, sectionId);
    if (!allowed) {
      return res.status(403).json({ success: false, message: 'Forbidden: Not assigned to this class.' });
    }
    
    if (!fromDate || !toDate) {
      return res.status(400).json({ success: false, message: 'fromDate and toDate are required.' });
    }
    
    if (isMongoConnected()) {
      const filter = { classId: parsedClassId.id, subjectId, date: { $gte: fromDate, $lte: toDate } };
      if (sectionId) filter.sectionId = sectionId;
      
      const docs = await subjectRecords(user,filter);
      
      // Group by date
      const subjectStats = {};
      for (const doc of docs) {
        if (!subjectStats[doc.date]) {
          subjectStats[doc.date] = { date: doc.date, total: 0, present: 0, absent: 0, late: 0, halfDay: 0, leave: 0, excused: 0 };
        }
        for (const rec of doc.records) {
          subjectStats[doc.date].total++;
          if (rec.status === 'PRESENT' || rec.status === 'LATE' || rec.status === 'HALF_DAY') subjectStats[doc.date].present++;
          else if (rec.status === 'ABSENT') subjectStats[doc.date].absent++;
          if (rec.status === 'LATE') subjectStats[doc.date].late++;
          else if (rec.status === 'HALF_DAY') subjectStats[doc.date].halfDay++;
          else if (rec.status === 'LEAVE') subjectStats[doc.date].leave++;
          else if (rec.status === 'EXCUSED') subjectStats[doc.date].excused++;
        }
      }
      
      return res.json({ success: true, data: Object.values(subjectStats).sort((a, b) => a.date.localeCompare(b.date)) });
    }
    
    return res.status(501).json({ success: false, message: 'Subject-wise attendance requires MongoDB mode.' });
  } catch (error) {
    console.error('[Attendance] Subject-wise error:', error);
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function exportAttendance(req, res) {
  try {
    const user = req.user;
    const { format = 'excel', classId, sectionId, sessionId, studentId, fromDate, toDate, status, subjectId } = req.query;

    // Students can only export their own attendance
    let targetStudentId = null;
    if (user.role === 'student' && !user.isOwner) {
      if (!user.studentId) {
        return res.status(403).json({ success: false, message: 'Student profile not linked.' });
      }
      targetStudentId = user.studentId;
    } else if (studentId) {
      targetStudentId = studentId;
    }

    const parsedClassId = parseAttendanceClassId(classId);
    if (hasInvalidClassIdForCurrentDatabase(parsedClassId)) {
      return sendInvalidClassId(res);
    }

    const teacherScope = await getTeacherAttendanceScope(user, parsedClassId.id, sectionId);
    if (teacherScope?.error) {
      return res.status(teacherScope.error.status).json({ success: false, message: teacherScope.error.message });
    }

    let docs = [];
    if (teacherScope?.empty) {
      docs = [];
    } else if (isMongoConnected()) {
      const filter = {};
      if (teacherScope) {
        filter.classId = { $in: teacherScope.classIds.filter(isMongoObjectIdString) };
      } else {
        if (parsedClassId.provided) filter.classId = parsedClassId.id;
        if (sectionId) filter.sectionId = sectionId;
      }
      if (sessionId) filter.sessionId = sessionId;
      if (subjectId) filter.subjectId = subjectId;
      if (fromDate) filter.date = { ...filter.date, $gte: fromDate };
      if (toDate) filter.date = { ...filter.date, $lte: toDate };
      if (status) filter['records.status'] = status;

      if (targetStudentId) filter['records.studentId'] = targetStudentId;
      const docsRaw = await Attendance.find(filter).sort({ date: -1 });
      docs = docsRaw.map(d => d.toJSON());
    } else {
      let q = db.collection(COLLECTIONS.ATTENDANCE);
      if (teacherScope) {
        q = q.where('classId', 'in', teacherScope.classIds);
      } else {
        if (parsedClassId.provided) q = q.where('classId', '==', parsedClassId.id);
        if (sectionId) q = q.where('sectionId', '==', sectionId);
      }
      if (sessionId) q = q.where('sessionId', '==', sessionId);
      if (fromDate) q = q.where('date', '>=', fromDate);
      if (toDate) q = q.where('date', '<=', toDate);
      if (status) q = q.where('records.status', '==', status);

      const snap = await q.get();
      docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    }

    if (teacherScope) {
      docs = docs.filter((doc) => matchesTeacherAttendanceScope(doc, teacherScope));
    }

    // Filter by student if needed
    if (targetStudentId) {
      docs = docs.map(d => ({...d, records:(d.records || []).filter(r=>String(r.studentId)===String(targetStudentId))}))
        .filter(d=>d.records.length);
    }

    // Load student details for enrichment
    const allStudentIds = [...new Set(docs.flatMap(d => (d.records || []).map(r => r.studentId)))];
    const studentMap = await findStudentsByIds(allStudentIds);

    // Prepare data for export
    const rows = [];
    for (const doc of docs) {
      for (const rec of doc.records || []) {
        if (targetStudentId && String(rec.studentId) !== String(targetStudentId)) continue;
        if (status && rec.status !== status) continue;
        const student = studentMap.get(String(rec.studentId));
        rows.push({
          date: doc.date,
          classId: doc.classId,
          sectionId: doc.sectionId,
          studentName: student?.fullName || '',
          enrollmentNumber: student?.enrollmentNumber || '',
          rollNumber: student?.rollNumber || '',
          status: rec.status,
          remarks: rec.remarks || '',
          markedBy: doc.markedByName || doc.markedByEmail || '',
          markedAt: doc.createdAt,
        });
      }
    }

    const ExcelJS = require('exceljs');
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Attendance');
    
    sheet.columns = [
      { header: 'Date', key: 'date', width: 15 },
      { header: 'Class', key: 'classId', width: 15 },
      { header: 'Section', key: 'sectionId', width: 15 },
      { header: 'Student Name', key: 'studentName', width: 25 },
      { header: 'Enrollment No', key: 'enrollmentNumber', width: 18 },
      { header: 'Roll No', key: 'rollNumber', width: 12 },
      { header: 'Status', key: 'status', width: 12 },
      { header: 'Remarks', key: 'remarks', width: 20 },
      { header: 'Marked By', key: 'markedBy', width: 20 },
      { header: 'Marked At', key: 'markedAt', width: 20 },
    ];

    rows.forEach(r => sheet.addRow(r));

    const buffer = await workbook.xlsx.writeBuffer();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="attendance_${new Date().toISOString().split('T')[0]}.xlsx"`);
    return res.send(buffer);
  } catch (error) {
    console.error('[Attendance] Export error:', error);
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  markAttendance,
  getAttendance,
  getAttendanceHistory,
  getAttendanceReports,
  getTeacherAttendanceScope,
  getTeacherAssignedClasses: getTeacherAssignedClassesHandler,
  getStudentsForAttendance,
  getAttendanceBySubject,
  getTeacherDashboardStats,
  exportAttendance,
};
