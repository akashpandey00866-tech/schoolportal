import jsPDF from 'jspdf';

/**
 * Generates a printable PDF fee receipt.
 * @param {Object} payment - Payment record from FEE_PAYMENTS collection
 * @param {Object} schoolSettings - School settings from DB
 */
export function generateReceiptPDF(payment, schoolSettings = {}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 12;
  const contentW = pageW - margin * 2;
  let y = 10;

  const schoolName = schoolSettings.schoolName || 'St. Xavier Public Senior Secondary School';
  const schoolAddress = schoolSettings.address || 'Knowledge Park III, Greater Noida, UP';
  const schoolPhone = schoolSettings.phone || '';
  const principalName = schoolSettings.principalName || 'Principal';

  // Header - School Name
  doc.setFillColor(59, 130, 246); // blue-500
  doc.rect(0, 0, pageW, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(schoolName, pageW / 2, y + 5, { align: 'center' });
  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.text(schoolAddress, pageW / 2, y + 11, { align: 'center' });
  if (schoolPhone) doc.text(`Tel: ${schoolPhone}`, pageW / 2, y + 16, { align: 'center' });
  y = 26;

  // Receipt Title Banner
  doc.setFillColor(241, 245, 249); // slate-100
  doc.rect(margin, y, contentW, 8, 'F');
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('FEE PAYMENT RECEIPT', pageW / 2, y + 5.5, { align: 'center' });
  y += 12;

  // Receipt Number and Date
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);

  const leftCol = margin;
  const rightCol = pageW / 2 + 5;

  const drawField = (label, value, xL, xV, yPos) => {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text(label, xL, yPos);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(String(value || '-'), xV, yPos);
  };

  drawField('Receipt No:', payment.receiptNumber, leftCol, leftCol + 22, y);
  drawField('Payment Date:', payment.paymentDate, rightCol, rightCol + 26, y);
  y += 6;
  drawField('Transaction ID:', payment.transactionId, leftCol, leftCol + 26, y);
  if (payment.transactionRef) {
    drawField('Ref No:', payment.transactionRef, rightCol, rightCol + 16, y);
  }
  y += 8;

  // Divider
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  // Student Details
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text('STUDENT DETAILS', leftCol, y);
  y += 5;

  drawField('Student Name:', payment.studentName, leftCol, leftCol + 26, y);
  drawField('Enrollment No:', payment.studentEnrollment, rightCol, rightCol + 26, y);
  y += 6;
  drawField('Class / Section:', `${payment.classId || ''} / ${payment.sectionId || ''}`, leftCol, leftCol + 26, y);
  drawField('Academic Session:', payment.sessionId || '', rightCol, rightCol + 30, y);
  y += 8;

  // Divider
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  // Payment Details
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text('PAYMENT DETAILS', leftCol, y);
  y += 5;

  const paymentMethodLabel = {
    cash: 'Cash', upi: 'UPI', bank_transfer: 'Bank Transfer', cheque: 'Cheque', other: 'Other'
  };

  drawField('Payment Method:', paymentMethodLabel[payment.paymentMethod] || payment.paymentMethod, leftCol, leftCol + 28, y);
  y += 6;

  // Fee Summary Table
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y, contentW, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Description', leftCol + 2, y + 5);
  doc.text('Amount (₹)', pageW - margin - 2, y + 5, { align: 'right' });
  y += 10;

  const drawRow = (label, amount, isBold = false) => {
    doc.setFont('helvetica', isBold ? 'bold' : 'normal');
    doc.setTextColor(isBold ? 15 : 71, isBold ? 23 : 85, isBold ? 42 : 105);
    doc.setFontSize(8);
    doc.text(label, leftCol + 2, y);
    doc.text(`₹${Number(amount || 0).toLocaleString('en-IN')}`, pageW - margin - 2, y, { align: 'right' });
    y += 5.5;
  };

  drawRow('Total Fee Amount', payment.totalFee);
  drawRow('Previous Paid Amount', payment.previousPaidAmount);

  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 4;

  doc.setFillColor(239, 246, 255);
  doc.rect(margin, y - 1, contentW, 8, 'F');
  drawRow('Amount Paid (This Receipt)', payment.amount, true);

  doc.setFillColor(payment.newPendingBalance > 0 ? 254 : 240, payment.newPendingBalance > 0 ? 242 : 253, payment.newPendingBalance > 0 ? 242 : 244);
  doc.rect(margin, y - 1, contentW, 8, 'F');
  drawRow(`Remaining Balance`, payment.newPendingBalance, true);

  y += 5;

  // Payment Status Badge
  const statusColor = payment.newPendingBalance > 0 ? [234, 179, 8] : [34, 197, 94];
  doc.setFillColor(...statusColor);
  doc.roundedRect(leftCol, y, 35, 7, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text(payment.newPendingBalance > 0 ? 'PARTIAL PAYMENT' : 'PAID IN FULL', leftCol + 17.5, y + 4.5, { align: 'center' });
  y += 12;

  // Remarks
  if (payment.remarks) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Remarks: ${payment.remarks}`, leftCol, y);
    y += 7;
  }

  // Footer
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);

  doc.text('Authorized Signatory', pageW - margin - 20, y + 12, { align: 'center' });
  doc.line(pageW - margin - 38, y + 14, pageW - margin - 2, y + 14);
  doc.text(principalName, pageW - margin - 20, y + 18, { align: 'center' });

  doc.text('This is a computer-generated receipt. No signature required if digitally generated.', pageW / 2, y + 24, { align: 'center' });

  return doc;
}

export function downloadReceiptPDF(payment, schoolSettings) {
  const doc = generateReceiptPDF(payment, schoolSettings);
  doc.save(`Receipt-${payment.receiptNumber}.pdf`);
}

export function printReceiptPDF(payment, schoolSettings) {
  const doc = generateReceiptPDF(payment, schoolSettings);
  doc.autoPrint();
  doc.output('dataurlnewwindow');
}
