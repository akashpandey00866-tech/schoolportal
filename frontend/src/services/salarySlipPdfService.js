import { jsPDF } from 'jspdf';

export function generateSalarySlipPDF(salary, schoolSettings = {}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 12;
  const contentW = pageW - margin * 2;
  let y = 10;

  const schoolName = schoolSettings.schoolName || 'St. Xavier Public Senior Secondary School';
  const schoolAddress = schoolSettings.address || 'Knowledge Park III, Greater Noida, UP';

  // Header
  doc.setFillColor(16, 185, 129); // emerald-500
  doc.rect(0, 0, pageW, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(schoolName, pageW / 2, y + 5, { align: 'center' });
  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.text(schoolAddress, pageW / 2, y + 11, { align: 'center' });
  y = 26;

  // Title Banner
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentW, 8, 'F');
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('SALARY SLIP', pageW / 2, y + 5.5, { align: 'center' });
  y += 12;

  const months = ['', 'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);

  const drawField = (label, value, xL, xV, yPos) => {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text(label, xL, yPos);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(String(value || '-'), xV, yPos);
  };

  const leftCol = margin;
  const rightCol = pageW / 2 + 5;

  drawField('Slip No:', salary.slipNumber, leftCol, leftCol + 16, y);
  drawField('Pay Period:', `${months[salary.month]} ${salary.year}`, rightCol, rightCol + 22, y);
  y += 7;

  // Divider
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(8.5);
  doc.text('EMPLOYEE DETAILS', leftCol, y);
  y += 5;

  drawField('Name:', salary.employeeName, leftCol, leftCol + 14, y);
  drawField('Payment Date:', salary.paymentDate, rightCol, rightCol + 26, y);
  y += 6;
  drawField('Designation:', salary.designation, leftCol, leftCol + 22, y);
  drawField('Method:', salary.paymentMethod.replace('_', ' ').toUpperCase(), rightCol, rightCol + 18, y);
  y += 6;
  if (salary.department) {
    drawField('Department:', salary.department, leftCol, leftCol + 22, y);
    y += 6;
  }

  // Divider
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  // Salary Breakdown
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text('EARNINGS & DEDUCTIONS', leftCol, y);
  y += 5;

  // Table header
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y, contentW, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Earnings', leftCol + 2, y + 4.5);
  doc.text('Amount (₹)', pageW / 2 - 2, y + 4.5, { align: 'right' });
  doc.text('Deductions', pageW / 2 + 3, y + 4.5);
  doc.text('Amount (₹)', pageW - margin - 2, y + 4.5, { align: 'right' });
  y += 9;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('Basic Salary', leftCol + 2, y);
  doc.text(`₹${salary.basicSalary.toLocaleString('en-IN')}`, pageW / 2 - 2, y, { align: 'right' });
  doc.text('PF / Tax Deductions', pageW / 2 + 3, y);
  doc.text(`₹${salary.deductions.toLocaleString('en-IN')}`, pageW - margin - 2, y, { align: 'right' });
  y += 5.5;
  doc.text('Allowances', leftCol + 2, y);
  doc.text(`₹${salary.allowances.toLocaleString('en-IN')}`, pageW / 2 - 2, y, { align: 'right' });
  y += 7;

  // Total row
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 3;

  doc.setFillColor(240, 253, 244);
  doc.rect(margin, y, contentW, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(22, 163, 74);
  doc.text('NET SALARY PAYABLE', leftCol + 2, y + 5.5);
  doc.text(`₹${salary.netSalary.toLocaleString('en-IN')}`, pageW - margin - 2, y + 5.5, { align: 'right' });
  y += 14;

  if (salary.remarks) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Remarks: ${salary.remarks}`, leftCol, y);
    y += 7;
  }

  // Footer
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('Authorized Signatory', pageW - margin - 20, y + 10, { align: 'center' });
  doc.line(pageW - margin - 38, y + 12, pageW - margin - 2, y + 12);
  doc.text('Accounts Department', pageW - margin - 20, y + 16, { align: 'center' });
  doc.text('This is a computer-generated salary slip.', pageW / 2, y + 22, { align: 'center' });

  return doc;
}

export function downloadSalarySlipPDF(salary, schoolSettings) {
  const doc = generateSalarySlipPDF(salary, schoolSettings);
  doc.save(`SalarySlip-${salary.slipNumber}.pdf`);
}
