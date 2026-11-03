const { db, COLLECTIONS } = require('../config/firebase');

async function getDashboardStats(req, res) {
  try {
    const user = req.user;

    // Admin / Super Admin live metrics
    if (user.isOwner || user.role === 'super_admin' || user.role === 'admin') {
      const [
        studentsSnap,
        teachersSnap,
        classesSnap,
        sectionsSnap,
        sessionsSnap,
        resultsSnap,
        promotionsSnap
      ] = await Promise.all([
        db.collection(COLLECTIONS.STUDENTS).where('status', '==', 'active').get(),
        db.collection(COLLECTIONS.TEACHERS).where('status', '==', 'active').get(),
        db.collection(COLLECTIONS.CLASSES).where('isActive', '==', true).get(),
        db.collection(COLLECTIONS.SECTIONS).where('isActive', '==', true).get(),
        db.collection(COLLECTIONS.ACADEMIC_SESSIONS).where('isActive', '==', true).get(),
        db.collection(COLLECTIONS.RESULTS).get(),
        db.collection(COLLECTIONS.PROMOTION_REQUESTS).where('status', '==', 'PENDING').get()
      ]);

      const activeSession = sessionsSnap.docs.length > 0
        ? { id: sessionsSnap.docs[0].id, ...sessionsSnap.docs[0].data() }
        : null;

      const allResults = resultsSnap.docs.map(d => d.data());
      const pendingVerification = allResults.filter(r => r.workflowStatus === 'SUBMITTED').length;
      const verifiedResults = allResults.filter(r => r.workflowStatus === 'VERIFIED').length;
      const publishedResults = allResults.filter(r => r.workflowStatus === 'PUBLISHED').length;
      const rejectedResults = allResults.filter(r => r.workflowStatus === 'REJECTED').length;

      return res.json({
        success: true,
        role: 'admin',
        data: {
          totalStudents: studentsSnap.size,
          totalTeachers: teachersSnap.size,
          totalClasses: classesSnap.size,
          totalSections: sectionsSnap.size,
          activeAcademicSession: activeSession ? activeSession.name : 'None Set',
          activeSessionDetails: activeSession,
          resultsPendingVerification: pendingVerification,
          verifiedResults,
          publishedResults,
          rejectedResults,
          pendingPromotionRequests: promotionsSnap.size
        }
      });
    }

    // Teacher live metrics
    if (user.role === 'teacher') {
      let assignedClassesCount = 0;
      let assignedSectionsCount = 0;
      let teacherStudentCount = 0;

      let tClasses = [];
      if (user.teacherId) {
        const tSnap = await db.collection(COLLECTIONS.TEACHERS).doc(user.teacherId).get();
        if (tSnap.exists) {
          const tData = tSnap.data();
          tClasses = tData.assignedClasses || [];
          assignedClassesCount = new Set(tClasses.map(c => c.classId)).size;
          assignedSectionsCount = new Set(tClasses.map(c => c.sectionId)).size;
        }
      }

      // Teacher class results
      const resSnap = await db.collection(COLLECTIONS.RESULTS).get();
      const allTeacherResults = resSnap.docs
        .map(d => d.data())
        .filter(r => tClasses.some(tc => tc.classId === r.classId));

      const draftCount = allTeacherResults.filter(r => r.workflowStatus === 'DRAFT').length;
      const submittedCount = allTeacherResults.filter(r => r.workflowStatus === 'SUBMITTED').length;
      const verifiedCount = allTeacherResults.filter(r => r.workflowStatus === 'VERIFIED').length;
      const publishedCount = allTeacherResults.filter(r => r.workflowStatus === 'PUBLISHED').length;
      const rejectedCount = allTeacherResults.filter(r => r.workflowStatus === 'REJECTED').length;

      return res.json({
        success: true,
        role: 'teacher',
        data: {
          assignedClassesCount,
          assignedSectionsCount,
          pendingMarksEntry: draftCount,
          draftResults: draftCount,
          submittedResults: submittedCount,
          verifiedResults: verifiedCount,
          publishedResults: publishedCount,
          rejectedResults: rejectedCount
        }
      });
    }

    // Student metrics
    if (user.role === 'student') {
      let publishedResultsCount = 0;
      let studentProfile = null;

      if (user.studentId) {
        const sSnap = await db.collection(COLLECTIONS.STUDENTS).doc(user.studentId).get();
        if (sSnap.exists) studentProfile = sSnap.data();

        const rSnap = await db.collection(COLLECTIONS.RESULTS)
          .where('studentId', '==', user.studentId)
          .where('workflowStatus', '==', 'PUBLISHED')
          .get();

        publishedResultsCount = rSnap.size;
      }

      return res.json({
        success: true,
        role: 'student',
        data: {
          studentProfile,
          publishedResultsCount
        }
      });
    }

    return res.json({ success: true, data: {} });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getDashboardStats
};
