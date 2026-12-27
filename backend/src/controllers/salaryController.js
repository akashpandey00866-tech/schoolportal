const { db, COLLECTIONS } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected, withMongoTransaction } = require('../config/database');
const Teacher = require('../models/Teacher');
const StaffSalary = require('../models/StaffSalary');
const FinancialTransaction = require('../models/FinancialTransaction');
const {
  calculateSalaryNet,
  generateSalarySlipNumberAsync,
  generateTransactionIdAsync,
} = require('../services/accountsCalculationService');
const { recordAudit } = require('../services/auditService');

const VALID_PAYMENT_METHODS = ['cash', 'upi', 'bank_transfer', 'cheque', 'other'];

// Only return the fields needed to present a slip. In particular, bank account
// details and payroll-internal references do not belong in the teacher portal.
const teacherSlipFields = ['id', 'slipNumber', 'employeeName', 'designation', 'department', 'month', 'year', 'financialYear', 'basicSalary', 'allowances', 'deductions', 'netSalary', 'paymentMethod', 'paymentDate', 'transactionId', 'status', 'remarks'];

async function getMySalarySlips(req, res) {
  if (req.user?.role !== 'teacher') return res.status(403).json({ success: false, message: 'Teacher access required.' });
  res.set('Cache-Control', 'private, no-store');
  try {
    let teacherId = req.user.teacherId;
    let records;
    if (isMongoConnected()) {
      const mongoose = require('mongoose');
      if (!teacherId && req.user._id) {
        const linked = await Teacher.findOne({ userId: req.user._id }).select('_id').lean();
        teacherId = linked?._id;
      }
      if (!teacherId || !mongoose.isValidObjectId(teacherId)) return res.json({ success: true, data: [] });
      const docs = await StaffSalary.find({ teacherId }).sort({ year: -1, month: -1 });
      records = docs.map(doc => doc.toJSON());
    } else {
      if (!teacherId && (req.user.id || req.user.uid)) {
        const linked = await db.collection(COLLECTIONS.TEACHERS).where('userId', '==', req.user.id || req.user.uid).get();
        teacherId = linked.docs[0]?.id;
      }
      if (!teacherId) return res.json({ success: true, data: [] });
      const snapshot = await db.collection(COLLECTIONS.STAFF_SALARIES).where('teacherId', '==', String(teacherId)).get();
      records = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })).sort((a, b) => Number(b.year) - Number(a.year) || Number(b.month) - Number(a.month));
    }
    const data = records.map(record => Object.fromEntries(teacherSlipFields.filter(key => record[key] !== undefined).map(key => [key, record[key]])));
    return res.json({ success: true, data });
  } catch (error) {
    console.error('[Salary] Could not load teacher slips:', error.message);
    return res.status(500).json({ success: false, message: 'Could not load salary slips.' });
  }
}

async function createSalaryRecord(req, res) {
  try {
    const user = req.user;
    const {
      teacherId,
      employeeName,
      designation,
      department,
      month,
      year,
      financialYear,
      basicSalary,
      allowances = 0,
      deductions = 0,
      paymentMethod,
      paymentDate,
      bankAccountNumber = '',
      remarks = '',
    } = req.body;

    if (
      !teacherId ||
      !employeeName ||
      !month ||
      !year ||
      !financialYear ||
      basicSalary === undefined ||
      !paymentMethod ||
      !paymentDate
    ) {
      return res.status(400).json({
        success: false,
        message: 'teacherId, employeeName, month, year, financialYear, basicSalary, paymentMethod, and paymentDate are required.',
      });
    }

    if (!VALID_PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({ success: false, message: 'Invalid paymentMethod.' });
    }

    const monthNumber = Number(month);
    const yearNumber = Number(year);
    if (!Number.isInteger(monthNumber) || monthNumber < 1 || monthNumber > 12) {
      return res.status(400).json({
        success: false,
        message: 'month must be an integer between 1 and 12.',
        errorCode: 'INVALID_SALARY_PERIOD',
      });
    }
    if (!Number.isInteger(yearNumber) || yearNumber < 2000 || yearNumber > 9999) {
      return res.status(400).json({
        success: false,
        message: 'year must be a valid four-digit year.',
        errorCode: 'INVALID_SALARY_PERIOD',
      });
    }

    const net = calculateSalaryNet({ basicSalary, allowances, deductions });
    const slipNumber = await generateSalarySlipNumberAsync();
    const transactionId = await generateTransactionIdAsync();

    if (isMongoConnected()) {
      const created = await withMongoTransaction(async (session) => {
        const opts = session ? { session } : {};
        const teacher = await Teacher.findById(teacherId, null, opts);
        if (!teacher) {
          const err = new Error('Referenced teacher record not found.');
          err.statusCode = 404;
          throw err;
        }

        const dup = await StaffSalary.findOne({ teacherId, month: monthNumber, year: yearNumber }, null, opts);
        if (dup) {
          const err = new Error(`Salary for ${employeeName} for ${month}/${year} already exists.`);
          err.statusCode = 409;
          throw err;
        }

        const [doc] = await StaffSalary.create(
          [
            {
              slipNumber,
              teacherId: teacher._id,
              employeeName: teacher.fullName || employeeName,
              designation: designation || teacher.designation || '',
              department: department || teacher.department || '',
              month: monthNumber,
              year: yearNumber,
              financialYear,
              basicSalary: net.basicSalary,
              allowances: net.allowances,
              deductions: net.deductions,
              netSalary: net.netSalary,
              paymentMethod,
              paymentDate,
              bankAccountNumber,
              remarks,
              transactionId,
              status: 'PAID',
              processedBy: user._id || null,
              processedByName: user.name || user.email,
            },
          ],
          opts
        );

        await FinancialTransaction.create(
          [
            {
              transactionId,
              type: 'SALARY_PAYMENT',
              direction: 'DEBIT',
              referenceModel: 'StaffSalary',
              referenceId: doc._id,
              receiptNumber: slipNumber,
              teacherId: teacher._id,
              amount: net.netSalary,
              paymentMethod,
              paymentDate,
              financialYear,
              remarks: `Salary ${month}/${year} - ${teacher.fullName || employeeName}`,
              status: 'COMPLETED',
              processedBy: user._id || null,
            },
          ],
          opts
        );

        await recordAudit(
          req,
          {
            action: 'SALARY_PROCESSED',
            module: 'salaries',
            entityType: 'staffSalary',
            entityId: doc._id.toString(),
            recordReference: slipNumber,
            newValues: { slipNumber, teacherId, employeeName, month: Number(month), year: Number(year), netSalary: net.netSalary },
          },
          { session, strict: true }
        );

        return doc.toJSON();
      });

      return res.status(201).json({ success: true, message: 'Salary record created.', data: created });
    }

    const dupSnap = await db
      .collection(COLLECTIONS.STAFF_SALARIES)
      .where('teacherId', '==', teacherId)
      .where('month', '==', monthNumber)
      .where('year', '==', yearNumber)
      .get();
    if (!dupSnap.empty) {
      return res.status(409).json({
        success: false,
        message: `Salary for ${employeeName} for ${month}/${year} already exists.`,
      });
    }

    const data = {
      slipNumber,
      teacherId,
      employeeName,
      designation: designation || '',
      department: department || '',
      month: monthNumber,
      year: yearNumber,
      financialYear,
      basicSalary: net.basicSalary,
      allowances: net.allowances,
      deductions: net.deductions,
      netSalary: net.netSalary,
      paymentMethod,
      paymentDate,
      bankAccountNumber,
      remarks,
      transactionId,
      status: 'PAID',
      processedBy: user.uid,
      processedByName: user.name || user.email,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const docRef = await db.collection(COLLECTIONS.STAFF_SALARIES).add(data);
    await db.collection(COLLECTIONS.TRANSACTIONS).add({
      transactionId,
      receiptNumber: slipNumber,
      type: 'SALARY_PAYMENT',
      direction: 'DEBIT',
      teacherId,
      amount: net.netSalary,
      paymentMethod,
      paymentDate,
      financialYear,
      remarks: `Salary ${month}/${year} - ${employeeName}`,
      status: 'COMPLETED',
      processedBy: user.uid,
      createdAt: new Date().toISOString(),
    });
    await recordAudit(req, {
      action: 'SALARY_PROCESSED',
      module: 'salaries',
      entityType: 'staffSalary',
      entityId: docRef.id,
      recordReference: slipNumber,
      newValues: { slipNumber, teacherId, employeeName, netSalary: net.netSalary },
    });

    return res.status(201).json({ success: true, message: 'Salary record created.', data: { id: docRef.id, ...data } });
  } catch (error) {
    if (error.errorCode) console.error('[Salary] Create rejected:', error.errorCode, error.message);
    else console.error('[Salary] Create error:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: publicErrorMessage(error),
      ...(error.errorCode ? { errorCode: error.errorCode } : {}),
    });
  }
}

async function getAllSalaryRecords(req, res) {
  try {
    const { teacherId, month, year, financialYear, status } = req.query;
    if (isMongoConnected()) {
      const filter = {};
      if (teacherId) filter.teacherId = teacherId;
      if (month) filter.month = Number(month);
      if (year) filter.year = Number(year);
      if (financialYear) filter.financialYear = financialYear;
      if (status) filter.status = status;
      const docs = await StaffSalary.find(filter).sort({ year: -1, month: -1 });
      return res.json({ success: true, data: docs.map((d) => d.toJSON()) });
    }

    let q = db.collection(COLLECTIONS.STAFF_SALARIES);
    if (teacherId) q = q.where('teacherId', '==', teacherId);
    if (month) q = q.where('month', '==', Number(month));
    if (year) q = q.where('year', '==', Number(year));
    if (financialYear) q = q.where('financialYear', '==', financialYear);
    if (status) q = q.where('status', '==', status);

    const snap = await q.get();
    const records = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    records.sort((a, b) => {
      if (a.year !== b.year) return b.year - a.year;
      return b.month - a.month;
    });
    return res.json({ success: true, data: records });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getSalaryById(req, res) {
  try {
    if (isMongoConnected()) {
      const doc = await StaffSalary.findById(req.params.id);
      if (!doc) return res.status(404).json({ success: false, message: 'Salary record not found.' });
      return res.json({ success: true, data: doc.toJSON() });
    }
    const snap = await db.collection(COLLECTIONS.STAFF_SALARIES).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Salary record not found.' });
    return res.json({ success: true, data: { id: snap.id, ...snap.data() } });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getTeachersForSalary(req, res) {
  try {
    if (isMongoConnected()) {
      const docs = await Teacher.find({ status: 'active' }).sort({ fullName: 1 });
      const teachers = docs.map((d) => ({
        id: d._id.toString(),
        name: d.fullName,
        fullName: d.fullName,
        designation: d.designation || '',
        department: d.department || '',
        employeeCode: d.employeeCode || '',
        employeeId: d.employeeCode || '',
        basicSalary: d.basicSalary || 0,
      }));
      return res.json({ success: true, data: teachers });
    }

    const snap = await db.collection(COLLECTIONS.TEACHERS).where('status', '==', 'active').get();
    const teachers = snap.docs.map((d) => {
      const td = d.data();
      const fullName = td.fullName || td.name || '';
      const employeeCode = td.employeeCode || td.employeeId || '';
      return {
        id: d.id,
        name: fullName,
        fullName,
        designation: td.designation || '',
        department: td.department || '',
        employeeCode,
        employeeId: employeeCode,
        basicSalary: td.basicSalary || 0,
      };
    });
    return res.json({ success: true, data: teachers });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  getMySalarySlips,
  createSalaryRecord,
  getAllSalaryRecords,
  getSalaryById,
  getTeachersForSalary,
};
