const { db, COLLECTIONS } = require('../config/firebase');
const { isMongoConnected } = require('../config/database');
const { User } = require('../models/User');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const AcademicSession = require('../models/AcademicSession');
const Result = require('../models/Result');
const PromotionRequest = require('../models/PromotionRequest');
const AuditLog = require('../models/AuditLog');
const StudentFee = require('../models/StudentFee');
const FeePayment = require('../models/FeePayment');
const Attendance = require('../models/Attendance');
const Notification = require('../models/Notification');

async function getDashboardStats(req, res) {
  try {
    const user = req.user;

    // 1. Admin / Super Admin metrics
    if (user.isOwner || user.role === 'super_admin' || user.role === 'admin') {
      if (isMongoConnected()) {
        const [
          totalStudents,
          totalTeachers,
          totalClasses,
          totalSections,
          totalActiveUsers,
          activeSessionDoc,
          resultCounts,
          pendingPromotionRequests,
          recentAuditDocs,
          classDocs,
          studentDocs,
          feePaymentDocs,
          studentFeeDocs,
        ] = await Promise.all([
          Student.countDocuments({ status: 'active' }),
          Teacher.countDocuments({ status: 'active' }),
          ClassModel.countDocuments({ isActive: true }),
          Section.countDocuments({ isActive: true }),
          User.countDocuments({ isActive: true }),
          AcademicSession.findOne({ isActive: true }),
          Result.aggregate([{ $group: { _id: '$workflowStatus', count: { $sum: 1 } } }]),
          PromotionRequest.countDocuments({ status: 'PENDING' }),
          user.isOwner || user.role === 'super_admin'
            ? AuditLog.find({}).sort({ createdAt: -1 }).limit(10)
            : Promise.resolve([]),
          ClassModel.find({ isActive: true }).sort({ gradeLevel: 1 }),
          Student.find({ status: 'active' }).select('classId'),
          user.isOwner || user.role === 'super_admin'
            ? FeePayment.find({ status: 'COMPLETED' }).select('amount')
            : Promise.resolve([]),
          user.isOwner || user.role === 'super_admin'
            ? StudentFee.find({}).select('pendingBalance')
            : Promise.resolve([]),
        ]);

        const statusMap = {};
        for (const row of resultCounts) {
          statusMap[row._id] = row.count;
        }

        // Dynamic class-wise student distribution for charts (zero hardcoded formula)
        const classCountMap = new Map();
        for (const s of studentDocs) {
          const cid = String(s.classId);
          classCountMap.set(cid, (classCountMap.get(cid) || 0) + 1);
        }
        const classDistribution = classDocs.map((c) => ({
          classId: c._id.toString(),
          name: c.name,
          students: classCountMap.get(c._id.toString()) || 0,
        }));

        const data = {
          totalStudents,
          totalTeachers,
          totalClasses,
          totalSections,
          totalActiveUsers,
          activeAcademicSession: activeSessionDoc ? activeSessionDoc.name : 'None Set',
          activeSessionDetails: activeSessionDoc ? activeSessionDoc.toJSON() : null,
          resultsPendingVerification: statusMap.SUBMITTED || 0,
          draftResults: statusMap.DRAFT || 0,
          verifiedResults: statusMap.VERIFIED || 0,
          publishedResults: statusMap.PUBLISHED || 0,
          rejectedResults: statusMap.REJECTED || 0,
          pendingPromotionRequests,
          classDistribution,
        };

        if (user.isOwner || user.role === 'super_admin') {
          data.recentAuditActivity = recentAuditDocs.map((a) => a.toJSON());
          data.financialSummary = {
            totalFeeCollection: feePaymentDocs.reduce((sum, p) => sum + Number(p.amount || 0), 0),
            totalPendingFees: studentFeeDocs.reduce((sum, f) => sum + Number(f.pendingBalance || 0), 0),
          };
        }

        return res.json({ success: true, role: user.role, data });
      }

      const [
        studentsSnap,
        teachersSnap,
        classesSnap,
        sectionsSnap,
        sessionsSnap,
        resultsSnap,
        promotionsSnap,
        usersSnap,
        auditSnap,
        paymentsSnap,
        feesSnap,
      ] = await Promise.all([
        db.collection(COLLECTIONS.STUDENTS).where('status', '==', 'active').get(),
        db.collection(COLLECTIONS.TEACHERS).where('status', '==', 'active').get(),
        db.collection(COLLECTIONS.CLASSES).where('isActive', '==', true).get(),
        db.collection(COLLECTIONS.SECTIONS).where('isActive', '==', true).get(),
        db.collection(COLLECTIONS.ACADEMIC_SESSIONS).where('isActive', '==', true).get(),
        db.collection(COLLECTIONS.RESULTS).get(),
        db.collection(COLLECTIONS.PROMOTION_REQUESTS).where('status', '==', 'PENDING').get(),
        db.collection(COLLECTIONS.USERS).get(),
        user.isOwner || user.role === 'super_admin'
          ? db.collection(COLLECTIONS.AUDIT_LOGS).get()
          : Promise.resolve({ docs: [] }),
        user.isOwner || user.role === 'super_admin'
          ? db.collection(COLLECTIONS.FEE_PAYMENTS).get()
          : Promise.resolve({ docs: [] }),
        user.isOwner || user.role === 'super_admin'
          ? db.collection(COLLECTIONS.STUDENT_FEES).get()
          : Promise.resolve({ docs: [] }),
      ]);

      const activeSession =
        sessionsSnap.docs.length > 0 ? { id: sessionsSnap.docs[0].id, ...sessionsSnap.docs[0].data() } : null;

      const allResults = resultsSnap.docs.map((d) => d.data());
      const activeUsersCount = usersSnap.docs.filter((d) => d.data().isActive !== false).length;

      const studentClassCount = new Map();
      for (const sd of studentsSnap.docs) {
        const s = sd.data();
        const cid = String(s.currentClassId || s.classId || '');
        studentClassCount.set(cid, (studentClassCount.get(cid) || 0) + 1);
      }
      const classDistribution = classesSnap.docs.map((cd) => ({
        classId: cd.id,
        name: cd.data().name,
        students: studentClassCount.get(cd.id) || 0,
      }));

      const data = {
        totalStudents: studentsSnap.size,
        totalTeachers: teachersSnap.size,
        totalClasses: classesSnap.size,
        totalSections: sectionsSnap.size,
        totalActiveUsers: activeUsersCount,
        activeAcademicSession: activeSession ? activeSession.name : 'None Set',
        activeSessionDetails: activeSession,
        resultsPendingVerification: allResults.filter((r) => r.workflowStatus === 'SUBMITTED').length,
        draftResults: allResults.filter((r) => r.workflowStatus === 'DRAFT').length,
        verifiedResults: allResults.filter((r) => r.workflowStatus === 'VERIFIED').length,
        publishedResults: allResults.filter((r) => r.workflowStatus === 'PUBLISHED').length,
        rejectedResults: allResults.filter((r) => r.workflowStatus === 'REJECTED').length,
        pendingPromotionRequests: promotionsSnap.size,
        classDistribution,
      };

      if (user.isOwner || user.role === 'super_admin') {
        const logs = auditSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0))
          .slice(0, 10);
        data.recentAuditActivity = logs;
        data.financialSummary = {
          totalFeeCollection: paymentsSnap.docs
            .map((d) => d.data())
            .filter((p) => p.status === 'COMPLETED')
            .reduce((s, p) => s + Number(p.amount || 0), 0),
          totalPendingFees: feesSnap.docs
            .map((d) => d.data())
            .reduce((s, f) => s + Number(f.pendingBalance || 0), 0),
        };
      }

      return res.json({ success: true, role: user.role, data });
    }

    // 2. Teacher metrics
    if (user.role === 'teacher') {
      let tClasses = [];
      let assignedSubjectsCount = 0;

      if (isMongoConnected()) {
        if (user.teacherId) {
          const t = await Teacher.findById(user.teacherId);
          if (t) {
            tClasses = t.assignedClasses || [];
            assignedSubjectsCount = (t.assignedSubjects || []).length;
          }
        }
        const classIds = [...new Set(tClasses.map((c) => c.classId).filter(Boolean))];
        const sectionIds = [...new Set(tClasses.map((c) => c.sectionId).filter(Boolean))];

        const [assignedStudentsCount, teacherResults] = await Promise.all([
          classIds.length > 0 ? Student.countDocuments({ classId: { $in: classIds }, status: 'active' }) : 0,
          classIds.length > 0 ? Result.find({ classId: { $in: classIds } }).select('workflowStatus') : [],
        ]);

        return res.json({
          success: true,
          role: 'teacher',
          data: {
            assignedClassesCount: classIds.length,
            assignedSectionsCount: sectionIds.length,
            assignedSubjectsCount,
            assignedStudentsCount,
            pendingMarksEntry: teacherResults.filter((r) => r.workflowStatus === 'DRAFT').length,
            draftResults: teacherResults.filter((r) => r.workflowStatus === 'DRAFT').length,
            submittedResults: teacherResults.filter((r) => r.workflowStatus === 'SUBMITTED').length,
            verifiedResults: teacherResults.filter((r) => r.workflowStatus === 'VERIFIED').length,
            publishedResults: teacherResults.filter((r) => r.workflowStatus === 'PUBLISHED').length,
            rejectedResults: teacherResults.filter((r) => r.workflowStatus === 'REJECTED').length,
          },
        });
      }

      if (user.teacherId) {
        const tSnap = await db.collection(COLLECTIONS.TEACHERS).doc(user.teacherId).get();
        if (tSnap.exists) {
          const tData = tSnap.data();
          tClasses = tData.assignedClasses || [];
          assignedSubjectsCount = (tData.assignedSubjects || []).length;
        }
      }

      const assignedClassIds = new Set(tClasses.map((c) => c.classId).filter(Boolean));
      const assignedSectionIds = new Set(tClasses.map((c) => c.sectionId).filter(Boolean));

      const [resSnap, stuSnap] = await Promise.all([
        db.collection(COLLECTIONS.RESULTS).get(),
        db.collection(COLLECTIONS.STUDENTS).where('status', '==', 'active').get(),
      ]);

      const assignedStudentsCount = stuSnap.docs.filter((d) => {
        const s = d.data();
        return assignedClassIds.has(s.currentClassId || s.classId);
      }).length;

      const allTeacherResults = resSnap.docs
        .map((d) => d.data())
        .filter((r) => assignedClassIds.has(r.classId));

      return res.json({
        success: true,
        role: 'teacher',
        data: {
          assignedClassesCount: assignedClassIds.size,
          assignedSectionsCount: assignedSectionIds.size,
          assignedSubjectsCount,
          assignedStudentsCount,
          pendingMarksEntry: allTeacherResults.filter((r) => r.workflowStatus === 'DRAFT').length,
          draftResults: allTeacherResults.filter((r) => r.workflowStatus === 'DRAFT').length,
          submittedResults: allTeacherResults.filter((r) => r.workflowStatus === 'SUBMITTED').length,
          verifiedResults: allTeacherResults.filter((r) => r.workflowStatus === 'VERIFIED').length,
          publishedResults: allTeacherResults.filter((r) => r.workflowStatus === 'PUBLISHED').length,
          rejectedResults: allTeacherResults.filter((r) => r.workflowStatus === 'REJECTED').length,
        },
      });
    }

    // 3. Student metrics
    if (user.role === 'student') {
      let publishedResultsCount = 0;
      let studentProfile = null;
      let feeSummary = { totalPayable: 0, totalPaid: 0, pendingBalance: 0 };
      let attendanceSummary = { totalDays: 0, presentDays: 0, percentage: 0 };
      let unreadNotificationsCount = 0;

      if (isMongoConnected() && user.studentId) {
        const [sDoc, pubCount, fees, attDocs, unreadCount] = await Promise.all([
          Student.findById(user.studentId).populate('classId sectionId sessionId'),
          Result.countDocuments({ studentId: user.studentId, workflowStatus: 'PUBLISHED' }),
          StudentFee.find({ studentId: user.studentId }),
          Attendance.find({ 'records.studentId': user.studentId }),
          user._id ? Notification.countDocuments({ recipientUserId: user._id, isRead: false }) : 0,
        ]);

        if (sDoc) studentProfile = sDoc.toJSON();
        publishedResultsCount = pubCount;
        unreadNotificationsCount = unreadCount;

        for (const f of fees) {
          feeSummary.totalPayable += Number(f.netPayable || 0);
          feeSummary.totalPaid += Number(f.paidAmount || 0);
          feeSummary.pendingBalance += Number(f.pendingBalance || 0);
        }

        let presentDays = 0;
        for (const att of attDocs) {
          const rec = (att.records || []).find((r) => String(r.studentId) === String(user.studentId));
          if (rec && (rec.status === 'PRESENT' || rec.status === 'LATE')) presentDays++;
        }
        attendanceSummary = {
          totalDays: attDocs.length,
          presentDays,
          percentage: attDocs.length > 0 ? Number(((presentDays / attDocs.length) * 100).toFixed(1)) : 0,
        };
      } else if (user.studentId) {
        const [sSnap, rSnap, feesSnap] = await Promise.all([
          db.collection(COLLECTIONS.STUDENTS).doc(user.studentId).get(),
          db
            .collection(COLLECTIONS.RESULTS)
            .where('studentId', '==', user.studentId)
            .where('workflowStatus', '==', 'PUBLISHED')
            .get(),
          db.collection(COLLECTIONS.STUDENT_FEES).where('studentId', '==', user.studentId).get(),
        ]);

        if (sSnap.exists) studentProfile = { id: sSnap.id, ...sSnap.data() };
        publishedResultsCount = rSnap.size;
        for (const fDoc of feesSnap.docs) {
          const f = fDoc.data();
          feeSummary.totalPayable += Number(f.netPayable || 0);
          feeSummary.totalPaid += Number(f.paidAmount || 0);
          feeSummary.pendingBalance += Number(f.pendingBalance || 0);
        }
      }

      return res.json({
        success: true,
        role: 'student',
        data: {
          studentProfile,
          publishedResultsCount,
          feeSummary,
          attendanceSummary,
          unreadNotificationsCount,
        },
      });
    }

    return res.json({ success: true, role: user.role, data: {} });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getDashboardStats,
};
