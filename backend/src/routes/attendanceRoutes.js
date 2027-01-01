const express = require('express');
const router = express.Router();
const Section = require('../models/Section');
const { db, COLLECTIONS } = require('../config/firebase');
const { isMongoConnected } = require('../config/database');
const authenticate = require('../middleware/authMiddleware');
const { requireTeacherOrAdmin, requireRoles, requireTeacher } = require('../middleware/roleMiddleware');
const {
  getTeacherAttendanceScope,
  markAttendance,
  getAttendance,
  getAttendanceHistory,
  getAttendanceReports,
  getTeacherAssignedClasses,
  getStudentsForAttendance,
  getAttendanceBySubject,
  getTeacherDashboardStats,
  exportAttendance,
} = require('../controllers/attendanceController');

const { lectureRegister } = require('../controllers/lectureAttendanceController');
router.use(authenticate);
router.get('/lectures', requireRoles('super_admin','admin','teacher','student'), lectureRegister);
router.post('/lectures', requireTeacherOrAdmin, lectureRegister);

// Dedicated attendance lookup: do not broaden the general /sections API,
// which continues to enforce academic class assignments.
router.get('/sections', requireTeacherOrAdmin, async (req, res) => {
  try {
    const classId = String(req.query.classId || '').trim();
    if (!classId) return res.status(400).json({ success: false, message: 'classId is required.' });
    const scope = await getTeacherAttendanceScope(req.user,classId);
    if (scope?.error) return res.status(403).json({success:false,message:scope.error.message});
    const allowed = section => !scope || scope.assignments.some(a=>!a.sectionId || a.sectionId===String(section.id));
    if (isMongoConnected()) {
      if (!/^[a-f0-9]{24}$/i.test(classId)) return res.status(400).json({ success: false, message: 'Invalid classId.' });
      const docs = await Section.find({ classId, isActive: { $ne: false } }).sort({ name: 1 });
      return res.json({ success: true, data: docs.map(doc => doc.toJSON()).filter(allowed) });
    }
    const snap = await db.collection(COLLECTIONS.SECTIONS).where('classId', '==', classId).get();
    return res.json({ success: true, data: snap.docs.map(doc => ({ id: doc.id, ...doc.data() })).filter(section => section.isActive !== false && allowed(section)) });
  } catch (_) {
    return res.status(500).json({ success: false, message: 'Could not load attendance sections.' });
  }
});

// Teacher-only endpoints
router.get('/dashboard/stats', requireTeacher, getTeacherDashboardStats);
router.get('/assigned-classes', requireTeacher, getTeacherAssignedClasses);
router.get('/students', requireTeacherOrAdmin, getStudentsForAttendance);
router.get('/by-subject', requireTeacher, getAttendanceBySubject);

// Shared endpoints (teacher, admin, student)
router.get('/', requireRoles('super_admin', 'admin', 'teacher', 'student'), getAttendance);
router.get('/history', requireRoles('super_admin', 'admin', 'teacher'), getAttendanceHistory);
router.get('/reports', requireRoles('super_admin', 'admin', 'teacher'), getAttendanceReports);

// Teacher & Admin write; student membership is still validated by the controller.
router.post('/', requireTeacherOrAdmin, markAttendance);

// Export endpoints
router.get('/export/excel', requireRoles('super_admin', 'admin', 'teacher', 'student'), exportAttendance);

module.exports = router;
