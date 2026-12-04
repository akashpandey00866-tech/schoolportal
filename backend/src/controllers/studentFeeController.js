const { db, COLLECTIONS } = require('../config/firebase');
const { isMongoConnected, withMongoTransaction } = require('../config/database');
const Student = require('../models/Student');
const FeeStructure = require('../models/FeeStructure');
const StudentFee = require('../models/StudentFee');
const { calculateFeeBreakdown } = require('../services/accountsCalculationService');
const { recordAudit, recordSecurityEvent } = require('../services/auditService');

async function assignFeeStructureToStudent(req, res) {
  try {
    const user = req.user;
    const {
      studentId,
      feeStructureId,
      sessionId,
      academicYear,
      discountAmount = 0,
      scholarshipAmount = 0,
      customTuitionFee,
      customAdmissionFee,
      customExaminationFee,
      customTransportFee,
      customLibraryFee,
      customMiscellaneousFee,
      dueDate,
      notes = '',
    } = req.body;

    if (!studentId || !feeStructureId || !sessionId || !academicYear) {
      return res.status(400).json({
        success: false,
        message: 'studentId, feeStructureId, sessionId, and academicYear are required.',
      });
    }

    if (isMongoConnected()) {
      const created = await withMongoTransaction(async (session) => {
        const opts = session ? { session } : {};
        const student = await Student.findById(studentId, null, opts);
        if (!student) {
          const err = new Error('Student not found.');
          err.statusCode = 404;
          throw err;
        }
        const fsDoc = await FeeStructure.findById(feeStructureId, null, opts);
        if (!fsDoc) {
          const err = new Error('Fee structure not found.');
          err.statusCode = 404;
          throw err;
        }

        const existing = await StudentFee.findOne({ studentId, feeStructureId, sessionId }, null, opts);
        if (existing) {
          const err = new Error('Student already has this fee structure assigned for this session.');
          err.statusCode = 409;
          throw err;
        }

        const breakdown = calculateFeeBreakdown({
          tuitionFee: customTuitionFee ?? fsDoc.tuitionFee,
          admissionFee: customAdmissionFee ?? fsDoc.admissionFee,
          examinationFee: customExaminationFee ?? fsDoc.examinationFee,
          transportFee: customTransportFee ?? fsDoc.transportFee,
          libraryFee: customLibraryFee ?? fsDoc.libraryFee,
          miscellaneousFee: customMiscellaneousFee ?? fsDoc.miscellaneousFee,
          discountAmount: Number(discountAmount),
          scholarshipAmount: Number(scholarshipAmount),
          paidAmount: 0,
          dueDate: dueDate || fsDoc.dueDate,
        });

        const [doc] = await StudentFee.create(
          [
            {
              studentId: student._id,
              feeStructureId: fsDoc._id,
              sessionId,
              academicYear,
              studentName: student.fullName,
              studentEnrollment: student.enrollmentNumber,
              classId: student.classId || fsDoc.classId,
              sectionId: student.sectionId || null,
              tuitionFee: Number(customTuitionFee ?? fsDoc.tuitionFee),
              admissionFee: Number(customAdmissionFee ?? fsDoc.admissionFee),
              examinationFee: Number(customExaminationFee ?? fsDoc.examinationFee),
              transportFee: Number(customTransportFee ?? fsDoc.transportFee),
              libraryFee: Number(customLibraryFee ?? fsDoc.libraryFee),
              miscellaneousFee: Number(customMiscellaneousFee ?? fsDoc.miscellaneousFee),
              discountAmount: Number(discountAmount),
              scholarshipAmount: Number(scholarshipAmount),
              grossTotal: breakdown.grossTotal,
              netPayable: breakdown.netPayable,
              paidAmount: 0,
              pendingBalance: breakdown.pendingBalance,
              status: breakdown.status,
              dueDate: dueDate || fsDoc.dueDate || '',
              notes,
              frequency: fsDoc.frequency,
              createdBy: user._id || null,
            },
          ],
          opts
        );

        await recordAudit(
          req,
          {
            action: 'STUDENT_FEE_ASSIGNED',
            module: 'studentFees',
            entityType: 'studentFee',
            entityId: doc._id.toString(),
            recordReference: `${student.fullName} (${student.enrollmentNumber})`,
            newValues: { studentId, feeStructureId, netPayable: breakdown.netPayable },
          },
          { session, strict: true }
        );

        return doc.toJSON();
      });

      return res.status(201).json({ success: true, message: 'Fee structure assigned to student.', data: created });
    }

    // Legacy local transaction mode
    const sSnap = await db.collection(COLLECTIONS.STUDENTS).doc(studentId).get();
    if (!sSnap.exists) return res.status(404).json({ success: false, message: 'Student not found.' });

    const fsSnap = await db.collection(COLLECTIONS.FEE_STRUCTURES).doc(feeStructureId).get();
    if (!fsSnap.exists) return res.status(404).json({ success: false, message: 'Fee structure not found.' });

    const existingSnap = await db
      .collection(COLLECTIONS.STUDENT_FEES)
      .where('studentId', '==', studentId)
      .where('feeStructureId', '==', feeStructureId)
      .where('sessionId', '==', sessionId)
      .get();

    if (!existingSnap.empty) {
      return res.status(409).json({ success: false, message: 'Student already has this fee structure assigned for this session.' });
    }

    const fsData = fsSnap.data();
    const studentData = sSnap.data();
    const breakdown = calculateFeeBreakdown({
      tuitionFee: customTuitionFee ?? fsData.tuitionFee,
      admissionFee: customAdmissionFee ?? fsData.admissionFee,
      examinationFee: customExaminationFee ?? fsData.examinationFee,
      transportFee: customTransportFee ?? fsData.transportFee,
      libraryFee: customLibraryFee ?? fsData.libraryFee,
      miscellaneousFee: customMiscellaneousFee ?? fsData.miscellaneousFee,
      discountAmount: Number(discountAmount),
      scholarshipAmount: Number(scholarshipAmount),
      paidAmount: 0,
      dueDate: dueDate || fsData.dueDate,
    });

    const data = {
      studentId,
      feeStructureId,
      sessionId,
      academicYear,
      studentName: studentData.fullName || studentData.name || '',
      studentEnrollment: studentData.enrollmentNumber || '',
      classId: studentData.classId || studentData.currentClassId || fsData.classId || '',
      sectionId: studentData.sectionId || studentData.currentSectionId || '',
      tuitionFee: Number(customTuitionFee ?? fsData.tuitionFee),
      admissionFee: Number(customAdmissionFee ?? fsData.admissionFee),
      examinationFee: Number(customExaminationFee ?? fsData.examinationFee),
      transportFee: Number(customTransportFee ?? fsData.transportFee),
      libraryFee: Number(customLibraryFee ?? fsData.libraryFee),
      miscellaneousFee: Number(customMiscellaneousFee ?? fsData.miscellaneousFee),
      discountAmount: Number(discountAmount),
      scholarshipAmount: Number(scholarshipAmount),
      grossTotal: breakdown.grossTotal,
      netPayable: breakdown.netPayable,
      paidAmount: 0,
      pendingBalance: breakdown.pendingBalance,
      status: breakdown.status,
      dueDate: dueDate || fsData.dueDate || '',
      notes,
      frequency: fsData.frequency,
      createdBy: user.uid,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const docRef = await db.collection(COLLECTIONS.STUDENT_FEES).add(data);
    await recordAudit(req, {
      action: 'STUDENT_FEE_ASSIGNED',
      module: 'studentFees',
      entityType: 'studentFee',
      entityId: docRef.id,
      recordReference: data.studentName,
      newValues: { studentId, feeStructureId, netPayable: data.netPayable },
    });

    return res.status(201).json({ success: true, message: 'Fee structure assigned to student.', data: { id: docRef.id, ...data } });
  } catch (error) {
    console.error('[StudentFee] Assign error:', error);
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
}

async function getStudentFees(req, res) {
  try {
    const { studentId, sessionId, classId, status, search } = req.query;
    const isStudent = req.user.role === 'student' && !req.user.isOwner;
    if (isStudent && !req.user.studentId) {
      return res.status(403).json({ success: false, message: 'Student profile not linked.' });
    }

    if (isMongoConnected()) {
      const filter = {};
      if (isStudent) {
        filter.$or = [{ studentId: req.user.studentId }, { legacyStudentId: req.user.studentId }];
      } else if (studentId) {
        filter.$or = [{ studentId }, { legacyStudentId: studentId }];
      }
      if (sessionId) filter.sessionId = sessionId;
      if (classId) filter.classId = classId;
      if (status) filter.status = status;

      const docs = await StudentFee.find(filter).sort({ createdAt: -1 });
      let records = docs.map((d) => d.toJSON());

      // Populate class and section names
      const Class = require('../models/Class');
      const Section = require('../models/Section');
      const classIds = [...new Set(records.map(r => r.classId).filter(Boolean))];
      const sectionIds = [...new Set(records.map(r => r.sectionId).filter(Boolean))];
      const [classes, sections] = await Promise.all([
        Class.find({ _id: { $in: classIds } }).select('name'),
        Section.find({ _id: { $in: sectionIds } }).select('name classId')
      ]);
      const classMap = new Map(classes.map(c => [String(c._id), c.name]));
      const sectionMap = new Map(sections.map(s => [String(s._id), s.name]));

      records = records.map(r => ({
        ...r,
        className: r.classId ? classMap.get(String(r.classId)) : '',
        sectionName: r.sectionId ? sectionMap.get(String(r.sectionId)) : ''
      }));

      if (search) {
        const s = search.toLowerCase();
        records = records.filter(
          (r) =>
            (r.studentName && r.studentName.toLowerCase().includes(s)) ||
            (r.studentEnrollment && r.studentEnrollment.toLowerCase().includes(s))
        );
      }
      return res.json({ success: true, data: records });
    }

    let snap;
    if (isStudent) {
      let q = db.collection(COLLECTIONS.STUDENT_FEES).where('studentId', '==', req.user.studentId);
      if (sessionId) q = q.where('sessionId', '==', sessionId);
      snap = await q.get();
    } else if (studentId) {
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

    let records = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (search) {
      const searchLower = search.toLowerCase();
      records = records.filter(
        (r) =>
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
    let record = null;
    if (isMongoConnected()) {
      const doc = await StudentFee.findById(req.params.id);
      if (doc) record = doc.toJSON();
    } else {
      const snap = await db.collection(COLLECTIONS.STUDENT_FEES).doc(req.params.id).get();
      if (snap.exists) record = { id: snap.id, ...snap.data() };
    }
    if (!record) return res.status(404).json({ success: false, message: 'Student fee record not found.' });

    if (req.user.role === 'student' && !req.user.isOwner) {
      const ownerId = String(record.studentId || record.legacyStudentId || '');
      if (!req.user.studentId || ownerId !== String(req.user.studentId)) {
        await recordSecurityEvent(req, {
          action: 'UNAUTHORIZED_FEE_ACCESS',
          status: 'DENIED',
          module: 'studentFees',
          reason: 'Student attempted to view another student fee record.',
        });
        return res.status(403).json({ success: false, message: 'Forbidden: Cannot view another student fee record.' });
      }
    }

    return res.json({ success: true, data: record });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function updateStudentFee(req, res) {
  try {
    const user = req.user;
    const {
      discountAmount,
      scholarshipAmount,
      dueDate,
      notes,
      customTuitionFee,
      customAdmissionFee,
      customExaminationFee,
      customTransportFee,
      customLibraryFee,
      customMiscellaneousFee,
    } = req.body;

    if (isMongoConnected()) {
      const updated = await withMongoTransaction(async (session) => {
        const opts = session ? { session } : {};
        const sf = await StudentFee.findById(req.params.id, null, opts);
        if (!sf) {
          const err = new Error('Student fee record not found.');
          err.statusCode = 404;
          throw err;
        }
        const prev = sf.toJSON();
        const breakdown = calculateFeeBreakdown({
          tuitionFee: customTuitionFee ?? sf.tuitionFee,
          admissionFee: customAdmissionFee ?? sf.admissionFee,
          examinationFee: customExaminationFee ?? sf.examinationFee,
          transportFee: customTransportFee ?? sf.transportFee,
          libraryFee: customLibraryFee ?? sf.libraryFee,
          miscellaneousFee: customMiscellaneousFee ?? sf.miscellaneousFee,
          discountAmount: Number(discountAmount ?? sf.discountAmount),
          scholarshipAmount: Number(scholarshipAmount ?? sf.scholarshipAmount),
          paidAmount: sf.paidAmount,
          dueDate: dueDate ?? sf.dueDate,
        });

        sf.discountAmount = Number(discountAmount ?? sf.discountAmount);
        sf.scholarshipAmount = Number(scholarshipAmount ?? sf.scholarshipAmount);
        sf.tuitionFee = Number(customTuitionFee ?? sf.tuitionFee);
        sf.admissionFee = Number(customAdmissionFee ?? sf.admissionFee);
        sf.examinationFee = Number(customExaminationFee ?? sf.examinationFee);
        sf.transportFee = Number(customTransportFee ?? sf.transportFee);
        sf.libraryFee = Number(customLibraryFee ?? sf.libraryFee);
        sf.miscellaneousFee = Number(customMiscellaneousFee ?? sf.miscellaneousFee);
        sf.grossTotal = breakdown.grossTotal;
        sf.netPayable = breakdown.netPayable;
        sf.pendingBalance = breakdown.pendingBalance;
        sf.status = breakdown.status;
        sf.dueDate = dueDate ?? sf.dueDate;
        sf.notes = notes ?? sf.notes;
        sf.updatedBy = user._id || null;
        await sf.save(opts);

        await recordAudit(
          req,
          {
            action: 'STUDENT_FEE_UPDATED',
            module: 'studentFees',
            entityType: 'studentFee',
            entityId: sf._id.toString(),
            recordReference: sf.studentName,
            previousValues: prev,
            newValues: sf.toJSON(),
          },
          { session, strict: true }
        );

        return sf.toJSON();
      });

      return res.json({ success: true, message: 'Student fee record updated.', data: updated });
    }

    const snap = await db.collection(COLLECTIONS.STUDENT_FEES).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Student fee record not found.' });

    const existing = snap.data();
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
      dueDate: dueDate ?? existing.dueDate,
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
      updatedBy: user.uid,
    };

    await db.collection(COLLECTIONS.STUDENT_FEES).doc(req.params.id).set(updated);
    await recordAudit(req, {
      action: 'STUDENT_FEE_UPDATED',
      module: 'studentFees',
      entityType: 'studentFee',
      entityId: req.params.id,
      previousValues: existing,
      newValues: updated,
    });

    return res.json({ success: true, message: 'Student fee record updated.', data: { id: req.params.id, ...updated } });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
}

module.exports = {
  assignFeeStructureToStudent,
  getStudentFees,
  getStudentFeeById,
  updateStudentFee,
};
