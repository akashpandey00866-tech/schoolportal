const { db, COLLECTIONS } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected } = require('../config/database');
const FeePayment = require('../models/FeePayment');
const StudentFee = require('../models/StudentFee');
const Expense = require('../models/Expense');
const StaffSalary = require('../models/StaffSalary');
const { recordAudit } = require('../services/auditService');
const PdfPrinter = require('pdfmake');
const ExcelJS = require('exceljs');

async function loadCollection(mongoModel, legacyCollection) {
  if (isMongoConnected()) {
    const docs = await mongoModel.find({});
    return docs.map((d) => d.toJSON());
  }
  const snap = await db.collection(legacyCollection).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function fetchReportData({ type = 'fee_collection_summary', fromDate, toDate, sessionId, classId, financialYear, category, userRole }) {
  if (type === 'salary_summary' && userRole === 'accounts_staff') {
    return { statusCode: 403, error: 'Forbidden: Salary summary report is restricted for Accounts Staff.' };
  }

  let reportData = {};
  switch (type) {
    case 'fee_collection_summary': {
      let payments = (await loadCollection(FeePayment, COLLECTIONS.FEE_PAYMENTS)).filter((p) => p.status === 'COMPLETED');
      if (fromDate) payments = payments.filter((p) => p.paymentDate >= fromDate);
      if (toDate) payments = payments.filter((p) => p.paymentDate <= toDate);
      if (sessionId) payments = payments.filter((p) => String(p.sessionId || '') === String(sessionId));
      const totalAmount = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
      const byMethod = {};
      for (const p of payments) {
        byMethod[p.paymentMethod] = (byMethod[p.paymentMethod] || 0) + Number(p.amount || 0);
      }
      reportData = { title: 'Fee Collection Summary', payments, totalAmount, byMethod, count: payments.length };
      break;
    }
    case 'monthly_collection': {
      let payments = (await loadCollection(FeePayment, COLLECTIONS.FEE_PAYMENTS)).filter((p) => p.status === 'COMPLETED');
      if (fromDate) payments = payments.filter((p) => p.paymentDate >= fromDate);
      if (toDate) payments = payments.filter((p) => p.paymentDate <= toDate);
      const byMonth = {};
      for (const p of payments) {
        const ym = (p.paymentDate || '').slice(0, 7) || 'Unknown';
        if (!byMonth[ym]) byMonth[ym] = { month: ym, count: 0, amount: 0 };
        byMonth[ym].count += 1;
        byMonth[ym].amount += Number(p.amount || 0);
      }
      const monthly = Object.values(byMonth).sort((a, b) => a.month.localeCompare(b.month));
      reportData = { title: 'Monthly Collection Report', monthly, totalAmount: payments.reduce((s, p) => s + Number(p.amount || 0), 0) };
      break;
    }
    case 'class_wise_collection': {
      let fees = await loadCollection(StudentFee, COLLECTIONS.STUDENT_FEES);
      if (sessionId) fees = fees.filter((f) => String(f.sessionId || '') === String(sessionId));
      const byClass = {};
      for (const f of fees) {
        const cls = String(f.classId || f.legacyClassId || 'Unassigned');
        if (!byClass[cls]) byClass[cls] = { classId: cls, students: 0, netPayable: 0, collected: 0, pending: 0 };
        byClass[cls].students += 1;
        byClass[cls].netPayable += Number(f.netPayable || 0);
        byClass[cls].collected += Number(f.paidAmount || 0);
        byClass[cls].pending += Number(f.pendingBalance || 0);
      }
      reportData = { title: 'Class-wise Fee Collection Report', classSummary: Object.values(byClass) };
      break;
    }
    case 'payment_mode_breakdown': {
      let payments = (await loadCollection(FeePayment, COLLECTIONS.FEE_PAYMENTS)).filter((p) => p.status === 'COMPLETED');
      if (fromDate) payments = payments.filter((p) => p.paymentDate >= fromDate);
      if (toDate) payments = payments.filter((p) => p.paymentDate <= toDate);
      const modes = {};
      for (const p of payments) {
        const m = p.paymentMethod || 'other';
        if (!modes[m]) modes[m] = { paymentMethod: m, count: 0, amount: 0 };
        modes[m].count += 1;
        modes[m].amount += Number(p.amount || 0);
      }
      reportData = { title: 'Payment Mode Breakdown', modeSummary: Object.values(modes), totalAmount: payments.reduce((s, p) => s + Number(p.amount || 0), 0) };
      break;
    }
    case 'outstanding_fees': {
      let fees = (await loadCollection(StudentFee, COLLECTIONS.STUDENT_FEES)).filter((f) => f.status !== 'PAID');
      if (sessionId) fees = fees.filter((f) => String(f.sessionId || '') === String(sessionId));
      if (classId) fees = fees.filter((f) => String(f.classId || f.legacyClassId || '') === String(classId));
      const totalOutstanding = fees.reduce((s, f) => s + Number(f.pendingBalance || 0), 0);
      reportData = { title: 'Outstanding Fee Report', fees, totalOutstanding, count: fees.length };
      break;
    }
    case 'expense_summary': {
      let expenses = (await loadCollection(Expense, COLLECTIONS.EXPENSES)).filter((e) => !e.isDeleted);
      if (category) expenses = expenses.filter((e) => e.category === category);
      if (financialYear) expenses = expenses.filter((e) => e.financialYear === financialYear);
      if (fromDate) expenses = expenses.filter((e) => e.expenseDate >= fromDate);
      if (toDate) expenses = expenses.filter((e) => e.expenseDate <= toDate);
      const totalAmount = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
      const byCategory = {};
      for (const e of expenses) {
        byCategory[e.category] = (byCategory[e.category] || 0) + Number(e.amount || 0);
      }
      reportData = { title: 'Expense Summary Report', expenses, totalAmount, byCategory, count: expenses.length };
      break;
    }
    case 'salary_summary': {
      let salaries = await loadCollection(StaffSalary, COLLECTIONS.STAFF_SALARIES);
      if (financialYear) salaries = salaries.filter((s) => s.financialYear === financialYear);
      if (fromDate) salaries = salaries.filter((s) => s.paymentDate >= fromDate);
      if (toDate) salaries = salaries.filter((s) => s.paymentDate <= toDate);
      const totalBasic = salaries.reduce((s, r) => s + Number(r.basicSalary || 0), 0);
      const totalAllowances = salaries.reduce((s, r) => s + Number(r.allowances || 0), 0);
      const totalDeductions = salaries.reduce((s, r) => s + Number(r.deductions || 0), 0);
      const totalNet = salaries.reduce((s, r) => s + Number(r.netSalary || 0), 0);
      reportData = { title: 'Salary Summary Report', salaries, totalBasic, totalAllowances, totalDeductions, totalNet, count: salaries.length };
      break;
    }
    case 'income_vs_expense': {
      let fees = (await loadCollection(FeePayment, COLLECTIONS.FEE_PAYMENTS)).filter((p) => p.status === 'COMPLETED');
      let expenses = (await loadCollection(Expense, COLLECTIONS.EXPENSES)).filter((e) => !e.isDeleted);
      let salaries = (await loadCollection(StaffSalary, COLLECTIONS.STAFF_SALARIES)).filter((s) => s.status !== 'CANCELLED');
      if (fromDate) {
        fees = fees.filter((p) => p.paymentDate >= fromDate);
        expenses = expenses.filter((e) => e.expenseDate >= fromDate);
        salaries = salaries.filter((s) => s.paymentDate >= fromDate);
      }
      if (toDate) {
        fees = fees.filter((p) => p.paymentDate <= toDate);
        expenses = expenses.filter((e) => e.expenseDate <= toDate);
        salaries = salaries.filter((s) => s.paymentDate <= toDate);
      }
      const totalIncome = fees.reduce((s, p) => s + Number(p.amount || 0), 0);
      const totalOperatingExpense = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
      const totalSalaryExpense = salaries.reduce((s, sl) => s + Number(sl.netSalary || 0), 0);
      const totalExpense = totalOperatingExpense + totalSalaryExpense;
      reportData = {
        title: 'Income vs Expense Report',
        totalIncome,
        totalOperatingExpense,
        totalSalaryExpense,
        totalExpense,
        netBalance: totalIncome - totalExpense,
      };
      break;
    }
    case 'student_fee_status': {
      let all = await loadCollection(StudentFee, COLLECTIONS.STUDENT_FEES);
      if (sessionId) all = all.filter((f) => String(f.sessionId || '') === String(sessionId));
      if (classId) all = all.filter((f) => String(f.classId || f.legacyClassId || '') === String(classId));
      const paid = all.filter((f) => f.status === 'PAID');
      const partial = all.filter((f) => f.status === 'PARTIAL');
      const pending = all.filter((f) => f.status === 'PENDING');
      const overdue = all.filter((f) => f.status === 'OVERDUE');
      reportData = { title: 'Student Fee Status Report', all, paid, partial, pending, overdue, total: all.length };
      break;
    }
    case 'daily_collection': {
      const targetFrom = fromDate || new Date().toISOString().split('T')[0];
      const targetTo = toDate || targetFrom;
      const payments = (await loadCollection(FeePayment, COLLECTIONS.FEE_PAYMENTS)).filter(
        (p) => p.paymentDate >= targetFrom && p.paymentDate <= targetTo && p.status === 'COMPLETED'
      );
      const total = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
      reportData = { title: 'Daily Collection Report', payments, total, count: payments.length, fromDate: targetFrom, toDate: targetTo };
      break;
    }
    case 'discount_scholarship': {
      let fees = await loadCollection(StudentFee, COLLECTIONS.STUDENT_FEES);
      if (sessionId) fees = fees.filter((f) => String(f.sessionId || '') === String(sessionId));
      const withDiscount = fees.filter((f) => f.discountAmount > 0 || f.scholarshipAmount > 0);
      const totalDiscount = withDiscount.reduce((s, f) => s + Number(f.discountAmount || 0) + Number(f.scholarshipAmount || 0), 0);
      reportData = { title: 'Discount & Scholarship Report', records: withDiscount, totalDiscount, count: withDiscount.length };
      break;
    }
    default:
      return { statusCode: 400, error: `Unknown report type: ${type}` };
  }
  return { data: reportData };
}

function normalizeQueryFilters(query, userRole) {
  return {
    type: query.type || 'fee_collection_summary',
    fromDate: query.fromDate || query.from || '',
    toDate: query.toDate || query.to || '',
    sessionId: query.sessionId || '',
    classId: query.classId || '',
    financialYear: query.financialYear || '',
    category: query.category || '',
    userRole,
  };
}

async function generateReport(req, res) {
  try {
    const filters = normalizeQueryFilters(req.query, req.user.role);
    const result = await fetchReportData(filters);
    if (result.error) {
      return res.status(result.statusCode || 400).json({ success: false, message: result.error });
    }
    return res.json({
      success: true,
      reportType: filters.type,
      generatedAt: new Date().toISOString(),
      data: result.data,
    });
  } catch (error) {
    console.error('[AccountsReport] Error:', error);
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function generateReportExport(req, res) {
  try {
    const { format } = req.params;
    const filters = normalizeQueryFilters(req.query, req.user.role);
    const result = await fetchReportData(filters);
    if (result.error) {
      return res.status(result.statusCode || 400).json({ success: false, message: result.error });
    }
    const data = result.data;

    await recordAudit(req, {
      action: 'EXPORT_ACCOUNTS_REPORT',
      module: 'reports',
      entityType: 'report',
      entityId: filters.type,
      details: { format, ...filters },
    });

    if (format === 'pdf') {
      const vfsModule = require('pdfmake/build/vfs_fonts.js');
      const vfs = vfsModule.pdfMake?.vfs || vfsModule;
      const fonts = {
        Roboto: {
          normal: Buffer.from(vfs['Roboto-Regular.ttf'], 'base64'),
          bold: Buffer.from(vfs['Roboto-Medium.ttf'], 'base64'),
        },
      };
      const printer = new PdfPrinter(fonts);
      const body = [];

      if (data.payments) {
        body.push(['Date', 'Receipt', 'Student', 'Amount (INR)', 'Method']);
        data.payments.forEach((p) =>
          body.push([p.paymentDate || '-', p.receiptNumber || '-', p.studentName || '-', String(p.amount || 0), p.paymentMethod || '-'])
        );
      } else if (data.fees || data.all) {
        const list = data.fees || data.all;
        body.push(['Student', 'Enrollment', 'Net Payable', 'Paid', 'Pending', 'Status']);
        list.forEach((f) =>
          body.push([
            f.studentName || '-',
            f.studentEnrollment || '-',
            String(f.netPayable || 0),
            String(f.paidAmount || 0),
            String(f.pendingBalance || 0),
            f.status || '-',
          ])
        );
      } else if (data.expenses) {
        body.push(['Date', 'Voucher', 'Category', 'Paid To', 'Amount (INR)']);
        data.expenses.forEach((e) =>
          body.push([e.expenseDate || '-', e.expenseNumber || '-', e.category || '-', e.paidTo || '-', String(e.amount || 0)])
        );
      } else if (data.salaries) {
        body.push(['Date', 'Slip', 'Employee', 'Period', 'Net Salary']);
        data.salaries.forEach((s) =>
          body.push([s.paymentDate || '-', s.slipNumber || '-', s.employeeName || '-', `${s.month}/${s.year}`, String(s.netSalary || 0)])
        );
      } else if (data.records) {
        body.push(['Student', 'Discount', 'Scholarship', 'Net Payable']);
        data.records.forEach((r) =>
          body.push([r.studentName || '-', String(r.discountAmount || 0), String(r.scholarshipAmount || 0), String(r.netPayable || 0)])
        );
      } else if (data.monthly) {
        body.push(['Month', 'Payments', 'Total Collected (INR)']);
        data.monthly.forEach((m) => body.push([m.month, String(m.count), String(m.amount)]));
      } else if (data.classSummary) {
        body.push(['Class', 'Students', 'Net Payable', 'Collected', 'Pending']);
        data.classSummary.forEach((c) =>
          body.push([c.classId, String(c.students), String(c.netPayable), String(c.collected), String(c.pending)])
        );
      } else if (data.modeSummary) {
        body.push(['Payment Mode', 'Count', 'Total Amount (INR)']);
        data.modeSummary.forEach((m) => body.push([m.paymentMethod, String(m.count), String(m.amount)]));
      } else if (data.totalIncome !== undefined) {
        body.push(['Metric', 'Amount (INR)']);
        body.push(['Total Fee Income', String(data.totalIncome || 0)]);
        body.push(['Operating Expenses', String(data.totalOperatingExpense || 0)]);
        body.push(['Staff Salaries', String(data.totalSalaryExpense || 0)]);
        body.push(['Total Outflow', String(data.totalExpense || 0)]);
        body.push(['Net Balance', String(data.netBalance || 0)]);
      } else {
        body.push(['No data available for this report']);
      }

      if (body.length === 1 && body[0].length > 1) {
        body.push(Array(body[0].length).fill('—'));
      }

      const docDefinition = {
        content: [
          { text: data.title || 'Accounts Report', fontSize: 15, bold: true, margin: [0, 0, 0, 8] },
          { text: `Generated: ${new Date().toLocaleString()}`, fontSize: 9, color: '#666666', margin: [0, 0, 0, 12] },
          { table: { headerRows: 1, widths: Array(body[0].length).fill('*'), body } },
        ],
      };

      const pdfDoc = printer.createPdfKitDocument(docDefinition);
      const chunks = [];
      pdfDoc.on('data', (chunk) => chunks.push(chunk));
      pdfDoc.on('end', () => {
        const resultPdf = Buffer.concat(chunks);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${filters.type}_report.pdf"`);
        return res.send(resultPdf);
      });
      pdfDoc.end();
      return undefined;
    }

    if (format === 'excel') {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Report');

      if (data.payments) {
        sheet.columns = [
          { header: 'Date', key: 'date', width: 15 },
          { header: 'Receipt No', key: 'receipt', width: 18 },
          { header: 'Student', key: 'student', width: 25 },
          { header: 'Amount', key: 'amount', width: 12 },
          { header: 'Method', key: 'method', width: 15 },
        ];
        data.payments.forEach((p) =>
          sheet.addRow({ date: p.paymentDate || '-', receipt: p.receiptNumber || '-', student: p.studentName || '-', amount: p.amount || 0, method: p.paymentMethod || '-' })
        );
      } else if (data.fees || data.all) {
        const list = data.fees || data.all;
        sheet.columns = [
          { header: 'Student', key: 'student', width: 25 },
          { header: 'Enrollment', key: 'enr', width: 16 },
          { header: 'Net Payable', key: 'net', width: 14 },
          { header: 'Paid', key: 'paid', width: 14 },
          { header: 'Pending', key: 'pending', width: 14 },
          { header: 'Status', key: 'status', width: 12 },
        ];
        list.forEach((f) =>
          sheet.addRow({ student: f.studentName || '-', enr: f.studentEnrollment || '-', net: f.netPayable || 0, paid: f.paidAmount || 0, pending: f.pendingBalance || 0, status: f.status })
        );
      } else if (data.expenses) {
        sheet.columns = [
          { header: 'Date', key: 'date', width: 15 },
          { header: 'Voucher', key: 'voucher', width: 16 },
          { header: 'Category', key: 'category', width: 20 },
          { header: 'Paid To', key: 'paidTo', width: 20 },
          { header: 'Amount', key: 'amount', width: 12 },
        ];
        data.expenses.forEach((e) =>
          sheet.addRow({ date: e.expenseDate || '-', voucher: e.expenseNumber || '-', category: e.category, paidTo: e.paidTo || '-', amount: e.amount || 0 })
        );
      } else if (data.salaries) {
        sheet.columns = [
          { header: 'Date', key: 'date', width: 15 },
          { header: 'Slip No', key: 'slip', width: 16 },
          { header: 'Employee', key: 'employee', width: 25 },
          { header: 'Period', key: 'period', width: 12 },
          { header: 'Net Salary', key: 'net', width: 12 },
        ];
        data.salaries.forEach((s) =>
          sheet.addRow({ date: s.paymentDate || '-', slip: s.slipNumber || '-', employee: s.employeeName || '-', period: `${s.month}/${s.year}`, net: s.netSalary || 0 })
        );
      } else if (data.records) {
        sheet.columns = [
          { header: 'Student', key: 'student', width: 25 },
          { header: 'Discount', key: 'discount', width: 12 },
          { header: 'Scholarship', key: 'scholarship', width: 15 },
          { header: 'Net Payable', key: 'net', width: 14 },
        ];
        data.records.forEach((r) =>
          sheet.addRow({ student: r.studentName || '-', discount: r.discountAmount || 0, scholarship: r.scholarshipAmount || 0, net: r.netPayable || 0 })
        );
      } else if (data.monthly) {
        sheet.columns = [
          { header: 'Month', key: 'month', width: 15 },
          { header: 'Count', key: 'count', width: 12 },
          { header: 'Total Collected', key: 'amount', width: 18 },
        ];
        data.monthly.forEach((m) => sheet.addRow(m));
      } else if (data.classSummary) {
        sheet.columns = [
          { header: 'Class', key: 'classId', width: 18 },
          { header: 'Students', key: 'students', width: 12 },
          { header: 'Net Payable', key: 'netPayable', width: 15 },
          { header: 'Collected', key: 'collected', width: 15 },
          { header: 'Pending', key: 'pending', width: 15 },
        ];
        data.classSummary.forEach((c) => sheet.addRow(c));
      } else if (data.modeSummary) {
        sheet.columns = [
          { header: 'Payment Mode', key: 'paymentMethod', width: 18 },
          { header: 'Count', key: 'count', width: 12 },
          { header: 'Amount', key: 'amount', width: 15 },
        ];
        data.modeSummary.forEach((m) => sheet.addRow(m));
      } else if (data.totalIncome !== undefined) {
        sheet.columns = [{ header: 'Metric', key: 'metric', width: 25 }, { header: 'Amount', key: 'amount', width: 15 }];
        sheet.addRow({ metric: 'Total Fee Income', amount: data.totalIncome || 0 });
        sheet.addRow({ metric: 'Operating Expenses', amount: data.totalOperatingExpense || 0 });
        sheet.addRow({ metric: 'Staff Salaries', amount: data.totalSalaryExpense || 0 });
        sheet.addRow({ metric: 'Total Outflow', amount: data.totalExpense || 0 });
        sheet.addRow({ metric: 'Net Balance', amount: data.netBalance || 0 });
      } else {
        sheet.addRow(['No data available for this report']);
      }

      const buffer = await workbook.xlsx.writeBuffer();
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filters.type}_report.xlsx"`);
      return res.send(buffer);
    }

    return res.status(400).json({ success: false, message: 'Invalid format. Use pdf or excel.' });
  } catch (err) {
    console.error('[ReportExport] Error:', err);
    return res.status(500).json({ success: false, message: publicErrorMessage(err) });
  }
}

module.exports = { generateReport, generateReportExport };
