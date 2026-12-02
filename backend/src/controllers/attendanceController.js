const { db, COLLECTIONS } = require('../config/firebase');
const { isMongoConnected } = require('../config/database');
const Attendance = require('../models/Attendance');
const Teacher = require('../models/Teacher');
const { recordAudit, recordSecurityEvent } = require('../services/auditService');

async function verifyTeacherClass(user, classId) {
  if (user.isOwner || user.role === 'super_admin' || user.role === 'admin') return true;
  if (user.role !== 'teacher' || !user.teacherId) return false;

  if (isMongoConnected()) {
    const t = await Teacher.findById(user.teacherId);
    return (t?.assignedClasses || []).some((ac) => String(ac.classId) === String(classId));
  }
  const snap = await db.collection(COLLECTIONS.TEACHERS).doc(user.teacherId).get();
  if (!snap.exists) return false;
  return (snap.data().assignedClasses || []).some((ac) => String(ac.classId) === String(classId));
}

async function markAttendance(req, res) {
  try {
    const { classId, sectionId, sessionId, date, records } = req.body;
    if (!classId || !date || !Array.isArray(records)) {
      return res.status(400).json({
        success: false,
        message: 'classId, date (YYYY-MM-DD), and records array are required.',
      });
    }

    const allowed = await verifyTeacherClass(req.user, classId);
    if (!allowed) {
      await recordSecurityEvent(req, {
        action: 'UNAUTHORIZED_ATTENDANCE_MARK',
        status: 'DENIED',
        module: 'attendance',
        reason: 'Teacher attempted to mark attendance for an unassigned class.',
        details: { classId, date },
      });
      return res.status(403).json({ success: false, message: 'Forbidden: Not assigned to this class.' });
    }

    if (isMongoConnected()) {
      const doc = await Attendance.findOneAndUpdate(
        { classId, sectionId: sectionId || null, date },
        {
          $set: {
            classId,
            sectionId: sectionId || null,
            sessionId: sessionId || null,
            date,
            records,
            markedBy: req.user._id,
          },
        },
        { upsert: true, new: true }
      );

      await recordAudit(req, {
        action: 'MARK_ATTENDANCE',
        module: 'attendance',
        entityType: 'attendance',
        entityId: doc._id.toString(),
        recordReference: `${classId}:${date}`,
        newValues: { classId, sectionId: sectionId || null, date, count: records.length },
      });

      return res.json({ success: true, message: 'Attendance saved successfully.', data: doc.toJSON() });
    }

    const docId = `${classId}_${sectionId || 'all'}_${date}`;
    const payload = {
      classId,
      sectionId: sectionId || null,
      sessionId: sessionId || null,
      date,
      records,
      markedBy: req.user.uid,
      markedByEmail: req.user.email,
      updatedAt: new Date().toISOString(),
    };
    await db.collection(COLLECTIONS.ATTENDANCE).doc(docId).set(payload, { merge: true });

    await recordAudit(req, {
      action: 'MARK_ATTENDANCE',
      module: 'attendance',
      entityType: 'attendance',
      entityId: docId,
      newValues: { classId, date, count: records.length },
    });

    return res.json({ success: true, message: 'Attendance saved successfully.', data: { id: docId, ...payload } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getAttendance(req, res) {
  try {
    const { classId, sectionId, date, studentId } = req.query;

    // Student can ONLY read their own attendance
    if (req.user.role === 'student' && !req.user.isOwner) {
      if (!req.user.studentId) {
        return res.status(403).json({ success: false, message: 'Student profile not linked.' });
      }
      const targetStudentId = req.user.studentId;
      if (isMongoConnected()) {
        const docs = await Attendance.find({ 'records.studentId': targetStudentId }).sort({ date: -1 });
        const summary = docs.map((d) => {
          const rec = (d.records || []).find((r) => String(r.studentId) === String(targetStudentId));
          return {
            id: d._id.toString(),
            date: d.date,
            classId: d.classId,
            sectionId: d.sectionId,
            status: rec?.status || 'UNKNOWN',
            remarks: rec?.remarks || '',
          };
        });
        return res.json({ success: true, count: summary.length, data: summary });
      }

      const snap = await db.collection(COLLECTIONS.ATTENDANCE).get();
      const summary = [];
      for (const doc of snap.docs) {
        const d = doc.data();
        const rec = (d.records || []).find((r) => String(r.studentId) === String(targetStudentId));
        if (rec) {
          summary.push({
            id: doc.id,
            date: d.date,
            classId: d.classId,
            sectionId: d.sectionId,
            status: rec.status,
            remarks: rec.remarks || '',
          });
        }
      }
      summary.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      return res.json({ success: true, count: summary.length, data: summary });
    }

    if (req.user.role === 'teacher' && !req.user.isOwner && classId) {
      const allowed = await verifyTeacherClass(req.user, classId);
      if (!allowed) {
        return res.status(403).json({ success: false, message: 'Forbidden: Not assigned to this class.' });
      }
    }

    if (isMongoConnected()) {
      const filter = {};
      if (classId) filter.classId = classId;
      if (sectionId) filter.sectionId = sectionId;
      if (date) filter.date = date;
      if (studentId) filter['records.studentId'] = studentId;
      const docs = await Attendance.find(filter).sort({ date: -1 }).limit(100);
      return res.json({ success: true, count: docs.length, data: docs.map((d) => d.toJSON()) });
    }

    let query = db.collection(COLLECTIONS.ATTENDANCE);
    if (classId) query = query.where('classId', '==', classId);
    if (sectionId) query = query.where('sectionId', '==', sectionId);
    if (date) query = query.where('date', '==', date);
    const snap = await query.get();
    let list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (studentId) {
      list = list.filter((a) => (a.records || []).some((r) => String(r.studentId) === String(studentId)));
    }
    list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return res.json({ success: true, count: list.length, data: list });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  markAttendance,
  getAttendance,
};
