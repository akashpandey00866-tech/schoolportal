const { db, COLLECTIONS } = require('../config/firebase');
const { isMongoConnected, withMongoTransaction } = require('../config/database');
const Student = require('../models/Student');
const FeeStructure = require('../models/FeeStructure');
const StudentFee = require('../models/StudentFee');
const { calculateFeeBreakdown } = require('../services/feeCalculationService');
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
    const { studentId, sessionId, classId, status, search, paymentMethod, fromDate, toDate, page = 1, limit = 20 } = req.query;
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
      if (paymentMethod) filter.paymentMethod = paymentMethod;
      if (fromDate || toDate) {
        filter.dueDate = {};
        if (fromDate) filter.dueDate.$gte = fromDate;
        if (toDate) filter.dueDate.$lte = toDate;
      }

      const pageNum = Math.max(1, parseInt(page) || 1);
      const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20));
      const skip = (pageNum - 1) * limitNum;

      const totalDocs = await StudentFee.countDocuments(filter);
      let docs = await StudentFee.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limitNum);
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
      return res.json({ 
        success: true, 
        data: records,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total: totalDocs,
          totalPages: Math.ceil(totalDocs / limitNum)
        }
      });
    }

    let snap;
    if (isStudent) {
      let q = db.collection(COLLECTIONS.STUDENT_FEES).where('studentId', '==', req.user.studentId);
      if (sessionId) q = q.where('sessionId', '==', sessionId);
      if (classId) q = q.where('classId', '==', classId);
      if (status) q = q.where('status', '==', status);
      snap = await q.get();
    } else if (studentId) {
      let q = db.collection(COLLECTIONS.STUDENT_FEES).where('studentId', '==', studentId);
      if (sessionId) q = q.where('sessionId', '==', sessionId);
      if (classId) q = q.where('classId', '==', classId);
      if (status) q = q.where('status', '==', status);
      snap = await q.get();
    } else {
      let q = db.collection(COLLECTIONS.STUDENT_FEES);
      if (sessionId) q = q.where('sessionId', '==', sessionId);
      if (classId) q = q.where('classId', '==', classId);
      if (status) q = q.where('status', '==', status);
      if (fromDate) q = q.where('dueDate', '>=', fromDate);
      if (toDate) q = q.where('dueDate', '<=', toDate);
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

    // Pagination for local mode
    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20));
    const skip = (pageNum - 1) * limitNum;
    const totalDocs = records.length;
    records = records.slice(skip, skip + limitNum);

    return res.json({ 
      success: true, 
      data: records,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total: totalDocs,
        totalPages: Math.ceil(totalDocs / limitNum)
      }
    });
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

/**
 * Bulk assign fee structure to multiple students
 * Supports: individual students, entire class, section, or multiple sections
 */
async function bulkAssignFeeStructure(req, res) {
  try {
    const user = req.user;
    const {
      studentIds = [],
      feeStructureId,
      sessionId,
      academicYear,
      discountAmount = 0,
      scholarshipAmount = 0,
      dueDate,
      notes = '',
      assignmentType = 'individual', // 'individual', 'class', 'section', 'multiple_sections'
      classId,
      sectionIds = []
    } = req.body;

    if (!feeStructureId || !sessionId || !academicYear) {
      return res.status(400).json({
        success: false,
        message: 'feeStructureId, sessionId, and academicYear are required.'
      });
    }

    if (isMongoConnected()) {
      const result = await withMongoTransaction(async (session) => {
        const opts = session ? { session } : {};
        
        const fsDoc = await FeeStructure.findById(feeStructureId, null, opts);
        if (!fsDoc) {
          const err = new Error('Fee structure not found.');
          err.statusCode = 404;
          throw err;
        }

        // Determine target students based on assignment type
        let targetStudents = [];
        const Student = require('../models/Student');

        if (assignmentType === 'individual' && studentIds.length > 0) {
          targetStudents = await Student.find({ _id: { $in: studentIds } }, null, opts);
        } else if (assignmentType === 'class' && classId) {
          targetStudents = await Student.find({ classId, status: 'active' }, null, opts);
        } else if (assignmentType === 'section' && classId && sectionIds.length > 0) {
          targetStudents = await Student.find({ 
            classId, 
            sectionId: { $in: sectionIds },
            status: 'active' 
          }, null, opts);
        } else if (assignmentType === 'multiple_sections' && sectionIds.length > 0) {
          targetStudents = await Student.find({ 
            sectionId: { $in: sectionIds },
            status: 'active' 
          }, null, opts);
        } else {
          const err = new Error('Invalid assignment type or missing required parameters.');
          err.statusCode = 400;
          throw err;
        }

        if (targetStudents.length === 0) {
          return { assigned: 0, skipped: 0, errors: ['No eligible students found.'] };
        }

        // Check for existing assignments to prevent duplicates
        const studentIdsToCheck = targetStudents.map(s => s._id.toString());
        const existingAssignments = await StudentFee.find({
          studentId: { $in: studentIdsToCheck },
          feeStructureId,
          sessionId
        }, null, opts);

        const existingStudentIds = new Set(existingAssignments.map(e => e.studentId.toString()));
        
        const newStudents = targetStudents.filter(s => !existingStudentIds.has(s._id.toString()));
        const skippedCount = targetStudents.length - newStudents.length;

        if (newStudents.length === 0) {
          return { 
            assigned: 0, 
            skipped: skippedCount, 
            errors: ['All selected students already have this fee structure assigned for this session.'] 
          };
        }

        // Calculate fee breakdown once
        const breakdown = calculateFeeBreakdown({
          tuitionFee: fsDoc.tuitionFee,
          admissionFee: fsDoc.admissionFee,
          examinationFee: fsDoc.examinationFee,
          transportFee: fsDoc.transportFee,
          libraryFee: fsDoc.libraryFee,
          miscellaneousFee: fsDoc.miscellaneousFee,
          discountAmount: Number(discountAmount),
          scholarshipAmount: Number(scholarshipAmount),
          paidAmount: 0,
          dueDate: dueDate || fsDoc.dueDate,
        });

        // Create student fee records
        const feeRecords = newStudents.map(student => ({
          studentId: student._id,
          feeStructureId: fsDoc._id,
          sessionId,
          academicYear,
          studentName: student.fullName,
          studentEnrollment: student.enrollmentNumber,
          classId: student.classId || fsDoc.classId,
          sectionId: student.sectionId || null,
          tuitionFee: fsDoc.tuitionFee,
          admissionFee: fsDoc.admissionFee,
          examinationFee: fsDoc.examinationFee,
          transportFee: fsDoc.transportFee,
          libraryFee: fsDoc.libraryFee,
          miscellaneousFee: fsDoc.miscellaneousFee,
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
        }));

        const created = await StudentFee.create(feeRecords, opts);

        await recordAudit(
          req,
          {
            action: 'BULK_STUDENT_FEE_ASSIGNED',
            module: 'studentFees',
            entityType: 'studentFee',
            recordReference: `${created.length} students assigned ${fsDoc.name}`,
            newValues: { 
              count: created.length, 
              skipped: skippedCount,
              feeStructureId,
              sessionId,
              assignmentType
            },
          },
          { session, strict: true }
        );

        return { 
          assigned: created.length, 
          skipped: skippedCount,
          students: created.map(c => c.toJSON()),
          errors: skippedCount > 0 ? [`${skippedCount} student(s) already had this fee structure assigned.`] : []
        };
      });

      return res.status(201).json({ 
        success: true, 
        message: `Fee structure assigned to ${result.assigned} student(s). ${result.skipped} skipped (already assigned).`,
        data: result
      });
    }

    // Legacy local mode not implemented for bulk operations
    return res.status(501).json({ 
      success: false, 
      message: 'Bulk assignment requires MongoDB connection. Not available in local emulation mode.' 
    });
  } catch (error) {
    console.error('[StudentFee] Bulk assign error:', error);
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
}

/**
 * Preview bulk fee assignment without creating records
 * Returns: eligible students, already assigned, new assignments, totals
 */
async function previewBulkAssignFeeStructure(req, res) {
  try {
    const {
      studentIds = [],
      feeStructureId,
      sessionId,
      academicYear,
      discountAmount = 0,
      scholarshipAmount = 0,
      dueDate,
      assignmentType = 'individual',
      classId,
      sectionIds = []
    } = req.body;

    if (!feeStructureId || !sessionId || !academicYear) {
      return res.status(400).json({
        success: false,
        message: 'feeStructureId, sessionId, and academicYear are required for preview.'
      });
    }

    if (isMongoConnected()) {
      const fsDoc = await FeeStructure.findById(feeStructureId);
      if (!fsDoc) {
        return res.status(404).json({ success: false, message: 'Fee structure not found.' });
      }

      const Student = require('../models/Student');

      // Determine target students based on assignment type
      let targetStudents = [];

      if (assignmentType === 'individual' && studentIds.length > 0) {
        targetStudents = await Student.find({ _id: { $in: studentIds } });
      } else if (assignmentType === 'class' && classId) {
        targetStudents = await Student.find({ classId, status: 'active' });
      } else if (assignmentType === 'section' && classId && sectionIds.length > 0) {
        targetStudents = await Student.find({ 
          classId, 
          sectionId: { $in: sectionIds },
          status: 'active' 
        });
      } else if (assignmentType === 'multiple_sections' && sectionIds.length > 0) {
        targetStudents = await Student.find({ 
          sectionId: { $in: sectionIds },
          status: 'active' 
        });
      } else {
        return res.status(400).json({ success: false, message: 'Invalid assignment type or missing required parameters.' });
      }

      if (targetStudents.length === 0) {
        return res.json({ 
          success: true, 
          data: { 
            totalEligible: 0, 
            alreadyAssigned: 0, 
            newAssignments: 0, 
            totalAmount: 0,
            students: [],
            errors: ['No eligible students found.']
          }
        });
      }

      // Check for existing assignments
      const studentIdsToCheck = targetStudents.map(s => s._id.toString());
      const existingAssignments = await StudentFee.find({
        studentId: { $in: studentIdsToCheck },
        feeStructureId,
        sessionId
      });

      const existingStudentIds = new Set(existingAssignments.map(e => e.studentId.toString()));
      
      const newStudents = targetStudents.filter(s => !existingStudentIds.has(s._id.toString()));
      const alreadyAssignedStudents = targetStudents.filter(s => existingStudentIds.has(s._id.toString()));
      const skippedCount = alreadyAssignedStudents.length;

      // Calculate fee breakdown
      const breakdown = calculateFeeBreakdown({
        tuitionFee: fsDoc.tuitionFee,
        admissionFee: fsDoc.admissionFee,
        examinationFee: fsDoc.examinationFee,
        transportFee: fsDoc.transportFee,
        libraryFee: fsDoc.libraryFee,
        miscellaneousFee: fsDoc.miscellaneousFee,
        discountAmount: Number(discountAmount),
        scholarshipAmount: Number(scholarshipAmount),
        paidAmount: 0,
        dueDate: dueDate || fsDoc.dueDate,
      });

      // Prepare preview data
      const previewStudents = [
        ...newStudents.map(s => ({
          id: s._id.toString(),
          name: s.fullName,
          enrollment: s.enrollmentNumber,
          classId: s.classId?.toString() || fsDoc.classId?.toString() || '',
          sectionId: s.sectionId?.toString() || '',
          status: 'NEW',
          netPayable: breakdown.netPayable
        })),
        ...alreadyAssignedStudents.map(s => ({
          id: s._id.toString(),
          name: s.fullName,
          enrollment: s.enrollmentNumber,
          classId: s.classId?.toString() || '',
          sectionId: s.sectionId?.toString() || '',
          status: 'ALREADY_ASSIGNED',
          netPayable: 0
        }))
      ];

      const totalAmount = newStudents.length * breakdown.netPayable;

      return res.json({ 
        success: true, 
        data: { 
          totalEligible: targetStudents.length,
          alreadyAssigned: skippedCount,
          newAssignments: newStudents.length,
          totalAmount,
          feeBreakdown: breakdown,
          students: previewStudents,
          errors: skippedCount > 0 ? [`${skippedCount} student(s) already have this fee structure assigned for this session.`] : []
        }
      });
    }

    return res.status(501).json({ 
      success: false, 
      message: 'Preview requires MongoDB connection. Not available in local emulation mode.' 
    });
  } catch (error) {
    console.error('[StudentFee] Preview bulk assign error:', error);
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
}

module.exports = {
  assignFeeStructureToStudent,
  bulkAssignFeeStructure,
  previewBulkAssignFeeStructure,
  getStudentFees,
  getStudentFeeById,
  updateStudentFee,
};
