import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { displayDate, displayMoney, displayValue } from './pdfLayout';
import { getPaymentMethodLabel } from './feeCalculation';

const margin = { left: 7, right: 7, bottom: 17 };
const ink = [0, 0, 0];
const text = value => displayValue(value, 'Not available');
const styles = { font: 'helvetica', fontSize: 8.5, textColor: ink, cellPadding: 1.4, overflow: 'linebreak', valign: 'top' };
const months = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function line(doc, y) {
  doc.setDrawColor(0); doc.setLineWidth(0.25);
  doc.line(margin.left, y, doc.internal.pageSize.getWidth() - margin.right, y);
}

export function generateSalarySlipPDF(salary, schoolSettings = {}) {
  if (!salary) throw new Error('A salary record is required to generate a slip.');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const width = doc.internal.pageSize.getWidth();
  const centre = width / 2;
  const period = months[Number(salary.month)] && salary.year ? `${months[Number(salary.month)]} ${salary.year}` : 'Not available';
  doc.setTextColor(...ink); doc.setFont('helvetica', 'normal'); doc.setFontSize(12);
  const school = doc.splitTextToSize(displayValue(schoolSettings.schoolName, 'School'), 145);
  doc.text(school, centre, 11, { align: 'center' });
  let headerY = 11 + school.length * 5;
  doc.setFontSize(9);
  for (const value of [schoolSettings.address, schoolSettings.phone, schoolSettings.email && `E-Mail: ${schoolSettings.email}`].filter(Boolean)) {
    const lines = doc.splitTextToSize(displayValue(value), 150);
    doc.text(lines, centre, headerY, { align: 'center' }); headerY += lines.length * 4;
  }
  const logo = schoolSettings.logoDataUrl || schoolSettings.logoUrl;
  if (typeof logo === 'string' && /^data:image\/(png|jpeg|jpg);base64,/i.test(logo)) {
    try { doc.addImage(logo, /^data:image\/png/i.test(logo) ? 'PNG' : 'JPEG', 9, 7, 18, 18, undefined, 'FAST'); } catch { /* School name remains visible if the image is invalid. */ }
  }
  headerY = Math.max(headerY + 2, 28); line(doc, headerY);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text('Salary Slip', centre, headerY + 6, { align: 'center' });
  doc.setLineWidth(0.2); doc.line(centre - 10, headerY + 7, centre + 10, headerY + 7);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(18);
  const slipLines = doc.splitTextToSize(text(salary.slipNumber), 120);
  doc.text(slipLines, 8, headerY + 13);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
  doc.text('Employee Copy', width - 8, headerY + 10, { align: 'right' });
  doc.text(`Status: ${text(salary.status)}`, width - 8, headerY + 15, { align: 'right' });
  const infoY = headerY + 18 + Math.max(0, slipLines.length - 1) * 8;
  line(doc, infoY);
  autoTable(doc, {
    startY: infoY + 1, margin, theme: 'plain', styles,
    columnStyles: { 0: { cellWidth: 26, fontStyle: 'bold' }, 1: { cellWidth: 42 }, 2: { cellWidth: 29, fontStyle: 'bold' }, 3: { cellWidth: 39 }, 4: { cellWidth: 24, fontStyle: 'bold' }, 5: { cellWidth: 36 } },
    body: [
      ['Slip No', text(salary.slipNumber), 'Pay Period', period, 'Payment Date', displayDate(salary.paymentDate)],
      ['Employee Name', text(salary.employeeName), 'Designation', text(salary.designation), 'Department', text(salary.department)],
      ['Financial Year', text(salary.financialYear), 'Payment Method', text(getPaymentMethodLabel(salary.paymentMethod)), 'Status', text(salary.status)],
      ['Transaction ID', text(salary.transactionId), 'Processed By', text(salary.processedByName), 'Print Date', displayDate(new Date())],
    ],
  });
  const start = doc.lastAutoTable.finalY + 4; line(doc, start - 1);
  autoTable(doc, {
    startY: start, margin, theme: 'plain',
    head: [['Earnings', 'Amount', 'Deductions', 'Amount']],
    body: [
      ['Basic Salary', displayMoney(salary.basicSalary), 'Deductions', displayMoney(salary.deductions)],
      ['Allowances', displayMoney(salary.allowances), '', ''],
    ],
    styles, headStyles: { textColor: ink, fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 60 }, 1: { cellWidth: 38, halign: 'right' }, 2: { cellWidth: 60 }, 3: { cellWidth: 38, halign: 'right' } },
    didDrawCell: data => {
      if (data.column.index !== 3) return;
      doc.setDrawColor(0); doc.setLineWidth(0.15); doc.setLineDashPattern(data.section === 'head' ? [] : [0.6, 0.8], 0);
      doc.line(margin.left, data.cell.y + data.cell.height, width - margin.right, data.cell.y + data.cell.height); doc.setLineDashPattern([], 0);
    },
  });
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 3, margin, theme: 'plain',
    body: [['Net salary', displayMoney(salary.netSalary)]],
    styles: { ...styles, fontStyle: 'bold', fontSize: 10 },
    columnStyles: { 0: { cellWidth: 150, halign: 'right' }, 1: { cellWidth: 46, halign: 'right' } },
  });
  const transactionStart = doc.lastAutoTable.finalY + 5; line(doc, transactionStart - 1);
  autoTable(doc, {
    startY: transactionStart, margin, theme: 'plain',
    head: [['Payment Method', 'Transaction ID', 'Payment Date', 'Net Amount']],
    body: [[text(getPaymentMethodLabel(salary.paymentMethod)), text(salary.transactionId), displayDate(salary.paymentDate), displayMoney(salary.netSalary)]],
    styles, headStyles: { fontStyle: 'bold', textColor: ink },
    columnStyles: { 0: { cellWidth: 40 }, 1: { cellWidth: 64 }, 2: { cellWidth: 44 }, 3: { cellWidth: 48, halign: 'right' } },
  });
  line(doc, doc.lastAutoTable.finalY + 1);
  autoTable(doc, { startY: doc.lastAutoTable.finalY + 4, margin, theme: 'plain', body: [['Remarks', text(salary.remarks)]], styles, columnStyles: { 0: { cellWidth: 24, fontStyle: 'bold' } } });
  for (let page = 1; page <= doc.getNumberOfPages(); page++) {
    doc.setPage(page); doc.setDrawColor(85); doc.setLineWidth(0.3);
    doc.roundedRect(3.5, 3.5, width - 7, doc.internal.pageSize.getHeight() - 7, 3, 3, 'S');
    doc.setTextColor(...ink); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5);
    doc.text('This is a computer-generated salary slip.', margin.left, doc.internal.pageSize.getHeight() - 7);
    doc.text(`Page ${page} of ${doc.getNumberOfPages()}`, width - margin.right, doc.internal.pageSize.getHeight() - 7, { align: 'right' });
  }
  return doc;
}

export function downloadSalarySlipPDF(salary, schoolSettings) {
  const doc = generateSalarySlipPDF(salary, schoolSettings);
  doc.save(`SalarySlip-${salary.slipNumber || 'payment'}.pdf`);
}
