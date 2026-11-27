const { db, COLLECTIONS } = require('../config/firebase');

// Helper to fetch report data based on query params
async function fetchReportData({ type, fromDate, toDate, sessionId, classId, financialYear, category }) {
  let reportData = {};
  switch (type) {
    case 'fee_collection_summary': {
      let q = db.collection(COLLECTIONS.FEE_PAYMENTS).where('status', '==', 'COMPLETED');
      const snap = await q.get();
      let payments = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      if (fromDate) payments = payments.filter(p => p.paymentDate >= fromDate);
      if (toDate) payments = payments.filter(p => p.paymentDate <= toDate);
      if (sessionId) payments = payments.filter(p => p.sessionId === sessionId);
      const totalAmount = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
      const byMethod = {};
      for (const p of payments) {
        byMethod[p.paymentMethod] = (byMethod[p.paymentMethod] || 0) + Number(p.amount || 0);
      }
      reportData = { title: 'Fee Collection Summary', payments, totalAmount, byMethod, count: payments.length };
      break;
    }
    case 'outstanding_fees': {
      let q = db.collection(COLLECTIONS.STUDENT_FEES);
      if (sessionId) q = q.where('sessionId', '==', sessionId);
      if (classId) q = q.where('classId', '==', classId);
      const snap = await q.get();
      const fees = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(f => f.status !== 'PAID');
      const totalOutstanding = fees.reduce((s, f) => s + Number(f.pendingBalance || 0), 0);
      reportData = { title: 'Outstanding Fee Report', fees, totalOutstanding, count: fees.length };
      break;
    }
    case 'expense_summary': {
      let q = db.collection(COLLECTIONS.EXPENSES).where('isDeleted', '==', false);
      if (category) q = q.where('category', '==', category);
      if (financialYear) q = q.where('financialYear', '==', financialYear);
      const snap = await q.get();
      let expenses = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      if (fromDate) expenses = expenses.filter(e => e.expenseDate >= fromDate);
      if (toDate) expenses = expenses.filter(e => e.expenseDate <= toDate);
      const totalAmount = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
      const byCategory = {};
      for (const e of expenses) {
        byCategory[e.category] = (byCategory[e.category] || 0) + Number(e.amount || 0);
      }
      reportData = { title: 'Expense Summary Report', expenses, totalAmount, byCategory, count: expenses.length };
      break;
    }
    case 'salary_summary': {
      let q = db.collection(COLLECTIONS.STAFF_SALARIES);
      if (financialYear) q = q.where('financialYear', '==', financialYear);
      const snap = await q.get();
      let salaries = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      if (fromDate) salaries = salaries.filter(s => s.paymentDate >= fromDate);
      if (toDate) salaries = salaries.filter(s => s.paymentDate <= toDate);
      const totalBasic = salaries.reduce((s, r) => s + Number(r.basicSalary || 0), 0);
      const totalAllowances = salaries.reduce((s, r) => s + Number(r.allowances || 0), 0);
      const totalDeductions = salaries.reduce((s, r) => s + Number(r.deductions || 0), 0);
      const totalNet = salaries.reduce((s, r) => s + Number(r.netSalary || 0), 0);
      reportData = { title: 'Salary Summary Report', salaries, totalBasic, totalAllowances, totalDeductions, totalNet, count: salaries.length };
      break;
    }
    case 'income_vs_expense': {
      const [feeSnap, expSnap] = await Promise.all([
        db.collection(COLLECTIONS.FEE_PAYMENTS).get(),
        db.collection(COLLECTIONS.EXPENSES).where('isDeleted', '==', false).get()
      ]);
      let fees = feeSnap.docs.map(d => d.data()).filter(p => p.status !== 'CANCELLED');
      let expenses = expSnap.docs.map(d => d.data());
      if (fromDate) { fees = fees.filter(p => p.paymentDate >= fromDate); expenses = expenses.filter(e => e.expenseDate >= fromDate); }
      if (toDate) { fees = fees.filter(p => p.paymentDate <= toDate); expenses = expenses.filter(e => e.expenseDate <= toDate); }
      const totalIncome = fees.reduce((s, p) => s + Number(p.amount || 0), 0);
      const totalExpense = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
      reportData = { title: 'Income vs Expense Report', totalIncome, totalExpense, netBalance: totalIncome - totalExpense };
      break;
    }
    case 'student_fee_status': {
      let q = db.collection(COLLECTIONS.STUDENT_FEES);
      if (sessionId) q = q.where('sessionId', '==', sessionId);
      if (classId) q = q.where('classId', '==', classId);
      const snap = await q.get();
      const all = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      const paid = all.filter(f => f.status === 'PAID');
      const partial = all.filter(f => f.status === 'PARTIAL');
      const pending = all.filter(f => f.status === 'PENDING');
      const overdue = all.filter(f => f.status === 'OVERDUE');
      reportData = { title: 'Student Fee Status Report', all, paid, partial, pending, overdue, total: all.length };
      break;
    }
    case 'daily_collection': {
      if (!fromDate) return { error: 'fromDate is required for daily_collection report.' };
      const date = toDate || fromDate;
      const snap = await db.collection(COLLECTIONS.FEE_PAYMENTS).get();
      const payments = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => p.paymentDate >= fromDate && p.paymentDate <= date && p.status !== 'CANCELLED');
      const total = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
      reportData = { title: 'Daily Collection Report', payments, total, count: payments.length, fromDate, toDate: date };
      break;
    }
    case 'discount_scholarship': {
      const snap = await db.collection(COLLECTIONS.STUDENT_FEES).get();
      let fees = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      if (sessionId) fees = fees.filter(f => f.sessionId === sessionId);
      const withDiscount = fees.filter(f => f.discountAmount > 0 || f.scholarshipAmount > 0);
      const totalDiscount = withDiscount.reduce((s, f) => s + Number(f.discountAmount || 0) + Number(f.scholarshipAmount || 0), 0);
      reportData = { title: 'Discount & Scholarship Report', records: withDiscount, totalDiscount, count: withDiscount.length };
      break;
    }
    default:
      return { error: `Unknown report type: ${type}` };
  }
  return { data: reportData };
}

async function generateReport(req, res) {
  try {
    const { type, fromDate, toDate, sessionId, classId, financialYear, category } = req.query;
    const result = await fetchReportData({ type, fromDate, toDate, sessionId, classId, financialYear, category });
    if (result.error) return res.status(400).json({ success: false, message: result.error });
    return res.json({ success: true, reportType: type, generatedAt: new Date().toISOString(), data: result.data });
  } catch (error) {
    console.error('[AccountsReport] Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
}

// ---------------------------------------------------------------
// Export (PDF / Excel) endpoint
// ---------------------------------------------------------------
const PdfPrinter = require('pdfmake');
const ExcelJS = require('exceljs');

async function generateReportExport(req, res) {
  try {
    const { format } = req.params; // pdf or excel
    const { type, fromDate, toDate, sessionId, classId, financialYear, category } = req.query;
    const result = await fetchReportData({ type, fromDate, toDate, sessionId, classId, financialYear, category });
    if (result.error) return res.status(400).json({ success: false, message: result.error });
    const data = result.data;

    if (format === 'pdf') {
      // Minimal PDF generation using pdfmake
      const fonts = {
        Roboto: {
          normal: require('pdfmake/build/vfs_fonts.js').pdfMake.vfs['Roboto-Regular.ttf'],
          bold: require('pdfmake/build/vfs_fonts.js').pdfMake.vfs['Roboto-Medium.ttf']
        }
      };
      const printer = new PdfPrinter(fonts);
      const body = [];
      // Build header & rows based on data shape
      if (data.payments) {
        body.push(['Date', 'Student', 'Amount', 'Method']);
        data.payments.forEach(p => body.push([p.paymentDate || '-', p.studentName || '-', p.amount?.toString() || '0', p.paymentMethod || '-']));
      } else if (data.fees) {
        body.push(['Student', 'Status', 'Pending']);
        data.fees.forEach(f => body.push([f.studentName || '-', f.status, f.pendingBalance?.toString() || '0']));
      } else if (data.expenses) {
        body.push(['Date', 'Category', 'Amount']);
        data.expenses.forEach(e => body.push([e.expenseDate || '-', e.category, e.amount?.toString() || '0']));
      } else if (data.salaries) {
        body.push(['Date', 'Employee', 'Net Salary']);
        data.salaries.forEach(s => body.push([s.paymentDate || '-', s.employeeName || '-', s.netSalary?.toString() || '0']));
      } else if (data.records) {
        body.push(['Student', 'Discount', 'Scholarship']);
        data.records.forEach(r => body.push([r.studentName || '-', r.discountAmount?.toString() || '0', r.scholarshipAmount?.toString() || '0']));
      } else if (data.totalIncome !== undefined) {
        body.push(['Metric', 'Amount']);
        body.push(['Total Income', data.totalIncome?.toString() || '0']);
        body.push(['Total Expense', data.totalExpense?.toString() || '0']);
        body.push(['Net Balance', data.netBalance?.toString() || '0']);
      } else {
        body.push(['No data available for this report']);
      }

      const docDefinition = {
        content: [{ text: data.title || 'Report', style: 'header' }, { table: { headerRows: 1, widths: Array(body[0].length).fill('*'), body } }]
      };
      const pdfDoc = printer.createPdfKitDocument(docDefinition);
      const chunks = [];
      pdfDoc.on('data', chunk => chunks.push(chunk));
      pdfDoc.on('end', () => {
        const resultPdf = Buffer.concat(chunks);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${type}_report.pdf"`);
        res.send(resultPdf);
      });
      pdfDoc.end();
    } else if (format === 'excel') {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Report');
      if (data.payments) {
        sheet.columns = [
          { header: 'Date', key: 'date', width: 15 },
          { header: 'Student', key: 'student', width: 25 },
          { header: 'Amount', key: 'amount', width: 10 },
          { header: 'Method', key: 'method', width: 15 }
        ];
        data.payments.forEach(p => sheet.addRow({ date: p.paymentDate || '-', student: p.studentName || '-', amount: p.amount || 0, method: p.paymentMethod || '-' }));
      } else if (data.fees) {
        sheet.columns = [
          { header: 'Student', key: 'student', width: 25 },
          { header: 'Status', key: 'status', width: 12 },
          { header: 'Pending Balance', key: 'pending', width: 15 }
        ];
        data.fees.forEach(f => sheet.addRow({ student: f.studentName || '-', status: f.status, pending: f.pendingBalance || 0 }));
      } else if (data.expenses) {
        sheet.columns = [
          { header: 'Date', key: 'date', width: 15 },
          { header: 'Category', key: 'category', width: 20 },
          { header: 'Amount', key: 'amount', width: 10 }
        ];
        data.expenses.forEach(e => sheet.addRow({ date: e.expenseDate || '-', category: e.category, amount: e.amount || 0 }));
      } else if (data.salaries) {
        sheet.columns = [
          { header: 'Date', key: 'date', width: 15 },
          { header: 'Employee', key: 'employee', width: 25 },
          { header: 'Net Salary', key: 'net', width: 12 }
        ];
        data.salaries.forEach(s => sheet.addRow({ date: s.paymentDate || '-', employee: s.employeeName || '-', net: s.netSalary || 0 }));
      } else if (data.records) {
        sheet.columns = [
          { header: 'Student', key: 'student', width: 25 },
          { header: 'Discount', key: 'discount', width: 12 },
          { header: 'Scholarship', key: 'scholarship', width: 15 }
        ];
        data.records.forEach(r => sheet.addRow({ student: r.studentName || '-', discount: r.discountAmount || 0, scholarship: r.scholarshipAmount || 0 }));
      } else if (data.totalIncome !== undefined) {
        sheet.columns = [{ header: 'Metric', key: 'metric', width: 20 }, { header: 'Amount', key: 'amount', width: 15 }];
        sheet.addRow({ metric: 'Total Income', amount: data.totalIncome || 0 });
        sheet.addRow({ metric: 'Total Expense', amount: data.totalExpense || 0 });
        sheet.addRow({ metric: 'Net Balance', amount: data.netBalance || 0 });
      } else {
        sheet.addRow(['No data available for this report']);
      }
      const buffer = await workbook.xlsx.writeBuffer();
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${type}_report.xlsx"`);
      res.send(buffer);
    } else {
      return res.status(400).json({ success: false, message: 'Invalid format. Use pdf or excel.' });
    }
  } catch (err) {
    console.error('[ReportExport] Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
}

module.exports = { generateReport, generateReportExport };

