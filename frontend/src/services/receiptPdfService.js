import { jsPDF } from 'jspdf';
import { formatCurrency, formatDateForDisplay, getPaymentMethodLabel } from './feeCalculation';

/**
 * Generates a printable PDF fee receipt with detailed fee breakdown.
 * @param {Object} payment - Payment record from FEE_PAYMENTS collection
 * @param {Object} schoolSettings - School settings from DB
 * @param {Object} studentFee - Student fee record (optional, for detailed breakdown)
 */
export function generateReceiptPDF(payment, schoolSettings = {}, studentFee = null) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 12;
  const contentW = pageW - margin * 2;
  let y = 10;

  const schoolName = schoolSettings.schoolName || 'St. Xavier Public Senior Secondary School';
  const schoolAddress = schoolSettings.address || 'Knowledge Park III, Greater Noida, UP';
  const schoolPhone = schoolSettings.phone || '';
  const schoolLogo = schoolSettings.logoUrl || '';
  const principalName = schoolSettings.principalName || 'Principal';
  const affiliationCode = schoolSettings.affiliationCode || '';
  const schoolCode = schoolSettings.schoolCode || '';

  // Helper to format currency
  const fmt = (n) => formatCurrency(n);

  // Helper to draw a field
  const drawField = (label, value, xL, xV, yPos, fontSize = 8, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(100, 116, 139);
    doc.text(label, xL, yPos);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(String(value || '-'), xV, yPos);
  };

  // ========== HEADER ==========
  // School logo placeholder (if URL provided)
  if (schoolLogo) {
    try {
      doc.addImage(schoolLogo, 'PNG', margin, y, 15, 15);
    } catch (e) {
      // Ignore image errors
    }
  }

  // Header background
  doc.setFillColor(59, 130, 246); // blue-500
  doc.rect(0, 0, pageW, 28, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text(schoolName, pageW / 2, 8, { align: 'center' });
  
  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.text(schoolAddress, pageW / 2, 14, { align: 'center' });
  if (schoolPhone) doc.text(`Tel: ${schoolPhone}`, pageW / 2, 19, { align: 'center' });
  if (affiliationCode) doc.text(`Affiliation: ${affiliationCode}`, pageW / 2, 24, { align: 'center' });
  if (schoolCode) doc.text(`School Code: ${schoolCode}`, pageW / 2, 27, { align: 'center' });
  y = 32;

  // ========== RECEIPT TITLE ==========
  doc.setFillColor(241, 245, 249); // slate-100
  doc.rect(margin, y, contentW, 9, 'F');
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('FEE PAYMENT RECEIPT', pageW / 2, y + 6, { align: 'center' });
  y += 14;

  // ========== RECEIPT NUMBER & DATE ==========
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);

  const leftCol = margin;
  const rightCol = pageW / 2 + 5;

  drawField('Receipt No:', payment.receiptNumber, leftCol, leftCol + 24, y);
  drawField('Payment Date:', formatDateForDisplay(payment.paymentDate, false), rightCol, rightCol + 28, y);
  y += 6;
  drawField('Transaction ID:', payment.transactionId, leftCol, leftCol + 28, y);
  if (payment.transactionRef) {
    drawField('Ref No:', payment.transactionRef, rightCol, rightCol + 18, y);
  }
  y += 8;

  // Divider
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  // ========== STUDENT DETAILS ==========
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text('STUDENT DETAILS', leftCol, y);
  y += 5;

  drawField('Student Name:', payment.studentName, leftCol, leftCol + 26, y);
  drawField('Enrollment No:', payment.studentEnrollment, rightCol, rightCol + 28, y);
  y += 5;
  
  // Use class/section names if available, fallback to IDs
  const className = payment.className || payment.classId || '';
  const sectionName = payment.sectionName || payment.sectionId || '';
  drawField('Class / Section:', `${className} / ${sectionName}`, leftCol, leftCol + 26, y);
  drawField('Academic Session:', payment.sessionId || '', rightCol, rightCol + 30, y);
  y += 8;

  // Divider
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  // ========== FEE BREAKDOWN (if studentFee provided) ==========
  if (studentFee) {
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text('FEE COMPONENT BREAKDOWN', leftCol, y);
    y += 5;

    // Table header
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y, contentW, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text('Component', leftCol + 2, y + 4.5);
    doc.text('Amount (₹)', pageW - margin - 2, y + 4.5, { align: 'right' });
    y += 9;

    const drawFeeRow = (label, amount, isConcession = false, isTotal = false) => {
      doc.setFont('helvetica', isTotal ? 'bold' : 'normal');
      doc.setFontSize(7.5);
      if (isConcession) {
        doc.setTextColor(202, 138, 4); // amber-600
      } else if (isTotal) {
        doc.setTextColor(15, 23, 42);
      } else {
        doc.setTextColor(71, 85, 105);
      }
      doc.text(label, leftCol + 2, y);
      doc.text(fmt(amount), pageW - margin - 2, y, { align: 'right' });
      y += 5;
    };

    // Fee components
    if (studentFee.tuitionFee > 0) drawFeeRow('Tuition Fee', studentFee.tuitionFee);
    if (studentFee.admissionFee > 0) drawFeeRow('Admission Fee', studentFee.admissionFee);
    if (studentFee.examinationFee > 0) drawFeeRow('Examination Fee', studentFee.examinationFee);
    if (studentFee.transportFee > 0) drawFeeRow('Transport Fee', studentFee.transportFee);
    if (studentFee.libraryFee > 0) drawFeeRow('Library Fee', studentFee.libraryFee);
    if (studentFee.miscellaneousFee > 0) drawFeeRow('Miscellaneous Fee', studentFee.miscellaneousFee);

    // Gross total
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageW - margin, y);
    y += 3;
    drawFeeRow('Gross Total', studentFee.grossTotal, false, true);

    // Concessions
    if (studentFee.discountAmount > 0) {
      drawFeeRow('Less: Discount', -studentFee.discountAmount, true);
    }
    if (studentFee.scholarshipAmount > 0) {
      drawFeeRow('Less: Scholarship', -studentFee.scholarshipAmount, true);
    }

    // Net payable
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageW - margin, y);
    y += 3;
    drawFeeRow('Net Payable', studentFee.netPayable, false, true);

    y += 5;
    doc.line(margin, y, pageW - margin, y);
    y += 5;
  }

  // ========== PAYMENT DETAILS ==========
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text('PAYMENT DETAILS', leftCol, y);
  y += 5;

  drawField('Payment Method:', getPaymentMethodLabel(payment.paymentMethod), leftCol, leftCol + 30, y);
  y += 6;

  // Payment Summary Table
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y, contentW, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Description', leftCol + 2, y + 4.5);
  doc.text('Amount (₹)', pageW - margin - 2, y + 4.5, { align: 'right' });
  y += 9;

  const drawPayRow = (label, amount, isBold = false, isHighlight = false) => {
    doc.setFont('helvetica', isBold ? 'bold' : 'normal');
    doc.setFontSize(7.5);
    if (isHighlight) {
      doc.setTextColor(15, 23, 42);
    } else {
      doc.setTextColor(71, 85, 105);
    }
    doc.text(label, leftCol + 2, y);
    doc.text(fmt(amount), pageW - margin - 2, y, { align: 'right' });
    y += 5;
  };

  drawPayRow('Total Fee Amount', payment.totalFee || studentFee?.netPayable);
  drawPayRow('Previous Paid Amount', payment.previousPaidAmount);

  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 3;

  doc.setFillColor(239, 246, 255); // light blue
  doc.rect(margin, y - 1, contentW, 8, 'F');
  drawPayRow('Amount Paid (This Receipt)', payment.amount, true, true);

  const pendingColor = payment.newPendingBalance > 0 ? [254, 242, 242] : [240, 253, 244];
  doc.setFillColor(...pendingColor);
  doc.rect(margin, y - 1, contentW, 8, 'F');
  drawPayRow(`Remaining Balance`, payment.newPendingBalance, true, true);

  y += 5;

  // Payment Status Badge
  const statusColor = payment.newPendingBalance > 0 ? [234, 179, 8] : [34, 197, 94];
  doc.setFillColor(...statusColor);
  doc.roundedRect(leftCol, y, 38, 7, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text(payment.newPendingBalance > 0 ? 'PARTIAL PAYMENT' : 'PAID IN FULL', leftCol + 19, y + 4.5, { align: 'center' });
  y += 12;

  // Remarks
  if (payment.remarks) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Remarks: ${payment.remarks}`, leftCol, y);
    y += 7;
  }

  // ========== FOOTER ==========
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

export function downloadReceiptPDF(payment, schoolSettings, studentFee = null) {
  const doc = generateReceiptPDF(payment, schoolSettings, studentFee);
  doc.save(`Receipt-${payment.receiptNumber}.pdf`);
}

export function printReceiptPDF(payment, schoolSettings, studentFee = null) {
  const doc = generateReceiptPDF(payment, schoolSettings, studentFee);
  doc.autoPrint();
  doc.output('dataurlnewwindow');
}