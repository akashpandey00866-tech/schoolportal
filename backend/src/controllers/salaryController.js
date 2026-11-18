const { db, COLLECTIONS } = require('../config/firebase');
const {
  calculateSalaryNet,
  generateSalarySlipNumber
} = require('../services/accountsCalculationService');
const { auditLog } = require('../services/auditService');

const VALID_PAYMENT_METHODS = ['cash', 'upi', 'bank_transfer', 'cheque', 'other'];

async function createSalaryRecord(req, res) {
  try {
    const user = req.user;
    const {
      teacherId, employeeName, designation, department,
      month, year, financialYear,
      basicSalary, allowances = 0, deductions = 0,
      paymentMethod, paymentDate, bankAccountNumber = '',
      remarks = ''
    } = req.body;

    if (!teacherId || !employeeName || !month || !year || !financialYear ||
        basicSalary === undefined || !paymentMethod || !paymentDate) {
      return res.status(400).json({
        success: false,
        message: 'teacherId, employeeName, month, year, financialYear, basicSalary, paymentMethod, paymentDate are required.'
      });
    }

    if (!VALID_PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({ success: false, message: 'Invalid paymentMethod.' });
    }

    // Check duplicate salary for same teacher/month/year
    const dupSnap = await db.collection(COLLECTIONS.STAFF_SALARIES)
      .where('teacherId', '==', teacherId)
      .where('month', '==', Number(month))
      .where('year', '==', Number(year))
      .get();
    if (!dupSnap.empty) {
      return res.status(409).json({
        success: false,
        message: `Salary for ${employeeName} for ${month}/${year} already exists.`
      });
    }

    const net = calculateSalaryNet({
      basicSalary: Number(basicSalary),
      allowances: Number(allowances),
      deductions: Number(deductions)
    });

    const slipNumber = generateSalarySlipNumber();
    const data = {
      slipNumber,
      teacherId,
      employeeName,
      designation: designation || '',
      department: department || '',
      month: Number(month),
      year: Number(year),
      financialYear,
      basicSalary: net.basicSalary,
      allowances: net.allowances,
      deductions: net.deductions,
      netSalary: net.netSalary,
      paymentMethod,
      paymentDate,
      bankAccountNumber,
      remarks,
      status: 'PAID',
      processedBy: user.uid,
      processedByName: user.name || user.email,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const docRef = await db.collection(COLLECTIONS.STAFF_SALARIES).add(data);
    await auditLog({
      action: 'SALARY_PROCESSED',
      userId: user.uid,
      details: { slipNumber, teacherId, employeeName, netSalary: net.netSalary }
    });

    return res.status(201).json({ success: true, message: 'Salary record created.', data: { id: docRef.id, ...data } });
  } catch (error) {
    console.error('[Salary] Create error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getAllSalaryRecords(req, res) {
  try {
    const { teacherId, month, year, financialYear, status } = req.query;
    let q = db.collection(COLLECTIONS.STAFF_SALARIES);
    if (teacherId) q = q.where('teacherId', '==', teacherId);
    if (month) q = q.where('month', '==', Number(month));
    if (year) q = q.where('year', '==', Number(year));
    if (financialYear) q = q.where('financialYear', '==', financialYear);
    if (status) q = q.where('status', '==', status);

    const snap = await q.get();
    const records = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    records.sort((a, b) => {
      if (a.year !== b.year) return b.year - a.year;
      return b.month - a.month;
    });
    return res.json({ success: true, data: records });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getSalaryById(req, res) {
  try {
    const snap = await db.collection(COLLECTIONS.STAFF_SALARIES).doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Salary record not found.' });
    return res.json({ success: true, data: { id: snap.id, ...snap.data() } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getTeachersForSalary(req, res) {
  try {
    const snap = await db.collection(COLLECTIONS.TEACHERS).where('status', '==', 'active').get();
    const teachers = snap.docs.map(d => ({
      id: d.id,
      name: d.data().name,
      designation: d.data().designation || '',
      department: d.data().department || '',
      employeeId: d.data().employeeId || '',
      basicSalary: d.data().basicSalary || 0
    }));
    return res.json({ success: true, data: teachers });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  createSalaryRecord,
  getAllSalaryRecords,
  getSalaryById,
  getTeachersForSalary
};
