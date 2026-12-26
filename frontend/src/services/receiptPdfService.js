import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getPaymentMethodLabel } from './feeCalculation';
import { PDF_COLORS, addPageFooters, displayDate, displayMoney, displayValue, schoolHeader } from './pdfLayout';

const tableStyles = { font: 'helvetica', fontSize: 8.5, cellPadding: 2.4, textColor: PDF_COLORS.ink, overflow: 'linebreak' };
const margins = { left: 14, right: 14, bottom: 20 };

/** Builds a receipt from the recorded payment, including its actual status. */
export function generateReceiptPDF(payment, schoolSettings = {}, studentFee = null) {
  if (!payment) throw new Error('A payment is required to generate a receipt.');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
  const status = displayValue(payment.status, 'Not available');
  const startY = schoolHeader(doc, schoolSettings, 'Fee payment receipt', `Payment status: ${status}`);
  autoTable(doc, {
    startY, margin: margins, theme: 'plain',
    body: [
      ['Receipt no.', displayValue(payment.receiptNumber)],
      ['Payment date', displayDate(payment.paymentDate)],
      ['Transaction ID', displayValue(payment.transactionId)],
      ...(payment.transactionRef ? [['Reference', displayValue(payment.transactionRef)]] : []),
      ['Student', displayValue(payment.studentName)],
      ['Enrollment', displayValue(payment.studentEnrollment)],
      ['Class', displayValue(payment.className || payment.classId)],
      ['Section', displayValue(payment.sectionName || payment.sectionId)],
      ['Session', displayValue(payment.sessionName || payment.sessionId)],
      ['Method', displayValue(getPaymentMethodLabel(payment.paymentMethod))],
    ],
    styles: tableStyles,
    columnStyles: { 0: { cellWidth: 35, textColor: PDF_COLORS.muted }, 1: { fontStyle: 'bold' } },
  });
  if (studentFee) {
    const components = [
      ['Tuition fee', studentFee.tuitionFee], ['Admission fee', studentFee.admissionFee],
      ['Examination fee', studentFee.examinationFee], ['Transport fee', studentFee.transportFee],
      ['Library fee', studentFee.libraryFee], ['Miscellaneous fee', studentFee.miscellaneousFee],
    ].filter(([, value]) => value != null && Number(value) > 0).map(([label, value]) => [label, displayMoney(value)]);
    if (studentFee.grossTotal != null) components.push(['Gross total', displayMoney(studentFee.grossTotal)]);
    if (Number(studentFee.discountAmount) > 0) components.push(['Less: discount', displayMoney(-Number(studentFee.discountAmount))]);
    if (Number(studentFee.scholarshipAmount) > 0) components.push(['Less: scholarship', displayMoney(-Number(studentFee.scholarshipAmount))]);
    if (studentFee.netPayable != null) components.push(['Net payable', displayMoney(studentFee.netPayable)]);
    if (components.length) autoTable(doc, { startY: doc.lastAutoTable.finalY + 5, margin: margins, head: [['Fee breakdown', 'Amount']], body: components, theme: 'grid', styles: { ...tableStyles, lineColor: PDF_COLORS.rule, lineWidth: 0.15 }, headStyles: { fillColor: PDF_COLORS.pale, textColor: PDF_COLORS.ink }, columnStyles: { 1: { halign: 'right' } } });
  }
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 6, margin: margins,
    head: [['Payment summary', 'Amount']],
    body: [
      ['Total fee', displayMoney(payment.totalFee ?? studentFee?.netPayable)],
      ['Previously paid', displayMoney(payment.previousPaidAmount)],
      ['Paid in this transaction', displayMoney(payment.amount)],
      ...(Number.isSafeInteger(payment.gatewayAmountPaise) && Number.isSafeInteger(payment.platformFeePaise) ? [
        ['Platform fee (2%)', displayMoney(payment.platformFeePaise / 100)],
        ['Total paid', displayMoney(payment.gatewayAmountPaise / 100)],
      ] : []),
      ['Remaining balance', displayMoney(payment.newPendingBalance)],
    ], theme: 'grid',
    styles: { ...tableStyles, lineColor: PDF_COLORS.rule, lineWidth: 0.15 },
    headStyles: { fillColor: PDF_COLORS.blue, textColor: [255, 255, 255] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
  });
  if (payment.remarks) autoTable(doc, { startY: doc.lastAutoTable.finalY + 4, margin: margins, theme: 'plain', body: [['Remarks', displayValue(payment.remarks)]], styles: { ...tableStyles, textColor: PDF_COLORS.muted }, columnStyles: { 0: { cellWidth: 25 } } });
  addPageFooters(doc, 'Payment record');
  return doc;
}

export function downloadReceiptPDF(payment, schoolSettings, studentFee = null) {
  const doc = generateReceiptPDF(payment, schoolSettings, studentFee);
  doc.save(`Receipt-${payment.receiptNumber || 'payment'}.pdf`);
}

export function printReceiptPDF(payment, schoolSettings, studentFee = null) {
  const doc = generateReceiptPDF(payment, schoolSettings, studentFee);
  doc.autoPrint();
  doc.output('dataurlnewwindow');
}
