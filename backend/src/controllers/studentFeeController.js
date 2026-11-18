const { db, COLLECTIONS } = require('../config/firebase');
const { calculateFeeBreakdown } = require('../services/accountsCalculationService');
const { auditLog } = require('../services/auditService');

async function assignFeeStructureToStudent(req, res) {
  try {
    const user = req.user;
    const { studentId, feeStructureId, sessionId, academicYear,
      discountAmount = 0, scholarshipAmount = 0, customTuitionFee,
      customAdmissionFee, customExaminationFee, customTransportFee,
      customLibraryFee, customMiscellaneousFee, dueDate, notes = '' } = req.body;

    if (!studentId || !feeStructureId || !sessionId || !academicYear) {
      return res.status(400).json({ success: false, message: 'studentId, feeStructureId, sessionId, academicYear are required.' });
    }

    // Verify student exists
    const sSnap = await db.collection(COLLECTIONS.STUDENTS).doc(studentId).get();
    if (!sSnap.exists) return res.status(404).json({ success: false, message: 'Student not found.' });

    // Verify fee structure
    const fsSnap = await db.collection(COLLECTIONS.FEE_STRUCTURES).doc(feeStructureId).get();
    if (!fsSnap.exists) return res.status(404).json({ success: false, message: 'Fee structure not found.' });

    // Check for duplicate
    const existingSnap = await db.collection(COLLECTIONS.STUDENT_FEES)
      .where('studentId', '==', studentId)
      .where('feeStructureId', '==', feeStructureId)
      .where('sessionId', '==', sessionId)
      .get();

    if (!existingSnap.empty) {
      return res.status(409).json({ success: false, message: 'Student already has this fee structure assigned for this session.' });
    }

    const fs = fsSnap.data();
    const breakdown = calculateFeeBreakdown({
      tuitionFee: customTuitionFee ?? fs.tuitionFee,
      admissionFee: customAdmissionFee ?? fs.admissionFee,
      examinationFee: customExaminationFee ?? fs.examinationFee,
      transportFee: customTransportFee ?? fs.transportFee,
      libraryFee: customLibraryFee ?? fs.libraryFee,
      miscellaneousFee: customMiscellaneousFee ?? fs.miscellaneousFee,
      discountAmount: Number(discountAmount),
      scholarshipAmount: Number(scholarshipAmount),
      paidAmount: 0,
      dueDate: dueDate || fs.dueDate
    });

    const studentData = sSnap.data();
    const data = {
      studentId,
      feeStructureId,
      sessionId,
      academicYear,
      studentName: studentData.name || '',
      studentEnrollment: studentData.enrollmentNumber || '',
      classId: studentData.classId || fs.classId,
      sectionId: studentData.sectionId || '',
      tuitionFee: Number(customTuitionFee ?? fs.tuitionFee),
      admissionFee: Number(customAdmissionFee ?? fs.admissionFee),
      examinationFee: Number(customExaminationFee ?? fs.examinationFee),
      transportFee: Number(customTransportFee ?? fs.transportFee),
      libraryFee: Number(customLibraryFee ?? fs.libraryFee),
      miscellaneousFee: Number(customMiscellaneousFee ?? fs.miscellaneousFee),
      discountAmount: Number(discountAmount),
      scholarshipAmount: Number(scholarshipAmount),
      grossTotal: breakdown.grossTotal,
      netPayable: breakdown.netPayable,
      paidAmount: 0,
      pendingBalance: breakdown.pendingBalance,
      status: breakdown.status,
      dueDate: dueDate || fs.dueDate || '',
      notes,
      frequency: fs.frequency,
      createdBy: user.uid,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const docRef = await db.collection(COLLECTIONS.STUDENT_FEES).add(data);
    await auditLog({ action: 'STUDENT_FEE_ASSIGNED', userId: user.uid, details: { studentId, feeStructureId } });

    return res.status(201).json({ success: true, message: 'Fee structure assigned to student.', data: { id: docRef.id, ...data } });
  } catch (error) {
    console.error('[StudentFee] Assign error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getStudentFees(req, res) {
  try {
    const { studentId, sessionId, classId, status, search } = req.query;
    let snap;

    if (studentId) {
      let q = db.collection(COLLECTIONS.STUDENT_FEES).where('studentId', '==', studentId);
      if (sessionId) q = q.where('sessionId', '==', sessionId);
      snap = await q.get();
    } else {
      let q = db.collection(COLLECTIONS.STUDENT_FEES);
      if (sessionId) q = q.where('sessionId', '==', sessionId);
      if (classId) q = q.where('classId', '==', classId);
      if (status) q = q.where('status', '==', status);
      snap = await q.get();
    }

    let records = snap.docs.map(d => ({ id: d.id, ...d.data() }));

    // Search by name or enrollment number
    if (search) {
      const searchLower = search.toLowerCase();
      records = records.filter(r =>
        (r.studentName && r.studentName.toLowerCase().includes(searchLower)) ||
        (r.studentEnrollment && r.studentEnrollment.toLowerCase().includes(searchLower))
      );
    }

    return res.json({ success: true, data: records });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getStudentFeeById(req, res) {
  try {
    const snap = await db.collection(COLLECTIONS.STUDENT_FEES).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Student fee record not found.' });
    return res.json({ success: true, data: { id: snap.id, ...snap.data() } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function updateStudentFee(req, res) {
  try {
    const user = req.user;
    const snap = await db.collection(COLLECTIONS.STUDENT_FEES).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Student fee record not found.' });

    const existing = snap.data();
    const {
      discountAmount, scholarshipAmount, dueDate, notes,
      customTuitionFee, customAdmissionFee, customExaminationFee,
      customTransportFee, customLibraryFee, customMiscellaneousFee
    } = req.body;

    const breakdown = calculateFeeBreakdown({
      tuitionFee: customTuitionFee ?? existing.tuitionFee,
      admissionFee: customAdmissionFee ?? existing.admissionFee,
      examinationFee: customExaminationFee ?? existing.examinationFee,
      transportFee: customTransportFee ?? existing.transportFee,
      libraryFee: customLibraryFee ?? existing.libraryFee,
      miscellaneousFee: customMiscellaneousFee ?? existing.miscellaneousFee,
      discountAmount: Number(discountAmount ?? existing.discountAmount),
      scholarshipAmount: Number(scholarshipAmount ?? existing.scholarshipAmount),
      paidAmount: existing.paidAmount,
      dueDate: dueDate ?? existing.dueDate
    });

    const updated = {
      ...existing,
      discountAmount: Number(discountAmount ?? existing.discountAmount),
      scholarshipAmount: Number(scholarshipAmount ?? existing.scholarshipAmount),
      tuitionFee: Number(customTuitionFee ?? existing.tuitionFee),
      admissionFee: Number(customAdmissionFee ?? existing.admissionFee),
      examinationFee: Number(customExaminationFee ?? existing.examinationFee),
      transportFee: Number(customTransportFee ?? existing.transportFee),
      libraryFee: Number(customLibraryFee ?? existing.libraryFee),
      miscellaneousFee: Number(customMiscellaneousFee ?? existing.miscellaneousFee),
      grossTotal: breakdown.grossTotal,
      netPayable: breakdown.netPayable,
      pendingBalance: breakdown.pendingBalance,
      status: breakdown.status,
      dueDate: dueDate ?? existing.dueDate,
      notes: notes ?? existing.notes,
      updatedAt: new Date().toISOString(),
      updatedBy: user.uid
    };

    await db.collection(COLLECTIONS.STUDENT_FEES).doc(req.params.id).set(updated);
    await auditLog({ action: 'STUDENT_FEE_UPDATED', userId: user.uid, details: { id: req.params.id } });

    return res.json({ success: true, message: 'Student fee record updated.', data: { id: req.params.id, ...updated } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  assignFeeStructureToStudent,
  getStudentFees,
  getStudentFeeById,
  updateStudentFee
};
