import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getPaymentMethodLabel } from './feeCalculation';
import { displayDate, displayMoney, displayValue } from './pdfLayout';

const margin = { left: 7, right: 7, bottom: 16 };
const ink = [0, 0, 0];
const baseStyles = { font: 'helvetica', fontSize: 8, textColor: ink, cellPadding: 1, overflow: 'linebreak', valign: 'top' };
const knownMoney = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
const idValue = value => displayValue(value, 'Not available');
const recordedAt = value => {
  if (!value) return 'Not available';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not available' : date.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
};

function amountInWords(amount) {
  if (!knownMoney(amount) || Number(amount) < 0) return null;
  const paiseTotal = Math.round(Number(amount) * 100);
  if (!Number.isSafeInteger(paiseTotal) || paiseTotal > 999999999999) return null;
  const small = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const belowHundred = n => n < 20 ? small[n] : `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${small[n % 10]}` : ''}`;
  const words = number => {
    if (number < 100) return belowHundred(number);
    if (number < 1000) return `${small[Math.floor(number / 100)]} Hundred${number % 100 ? ` ${belowHundred(number % 100)}` : ''}`;
    for (const [size, name] of [[10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand']]) {
      if (number >= size) return `${words(Math.floor(number / size))} ${name}${number % size ? ` ${words(number % size)}` : ''}`;
    }
    return '';
  };
  const rupees = Math.floor(paiseTotal / 100);
  const paise = paiseTotal % 100;
  return `Rupees ${words(rupees)}${paise ? ` and ${words(paise)} Paise` : ''} Only`;
}

function horizontalLine(doc, y) {
  doc.setDrawColor(0); doc.setLineWidth(0.25);
  doc.line(margin.left, y, doc.internal.pageSize.getWidth() - margin.right, y);
}

/** Build an A4 receipt using recorded values; no fee allocation is inferred. */
export function generateReceiptPDF(payment, schoolSettings = {}, studentFee = null, studentProfile = null) {
  if (!payment) throw new Error('A payment is required to generate a receipt.');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const width = doc.internal.pageSize.getWidth();
  const centre = width / 2;
  const profile = studentProfile || {};
  doc.setTextColor(...ink);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(12);
  const schoolName = doc.splitTextToSize(displayValue(schoolSettings.schoolName, 'School'), 145);
  doc.text(schoolName, centre, 11, { align: 'center' });
  let headerY = 11 + schoolName.length * 5;
  doc.setFontSize(9);
  for (const value of [schoolSettings.address, schoolSettings.phone, schoolSettings.email && `E-Mail: ${schoolSettings.email}`].filter(Boolean)) {
    const lines = doc.splitTextToSize(displayValue(value), 150);
    doc.text(lines, centre, headerY, { align: 'center' });
    headerY += lines.length * 4;
  }
  const logo = schoolSettings.logoDataUrl || schoolSettings.logoUrl;
  if (typeof logo === 'string' && /^data:image\/(png|jpeg|jpg);base64,/i.test(logo)) {
    try { doc.addImage(logo, /^data:image\/png/i.test(logo) ? 'PNG' : 'JPEG', 9, 7, 18, 18, undefined, 'FAST'); } catch { /* The receipt remains usable if the logo is invalid. */ }
  }
  headerY = Math.max(headerY + 2, 28);
  horizontalLine(doc, headerY);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
  doc.text('Fee Receipt', centre, headerY + 6, { align: 'center' });
  doc.setLineWidth(0.2); doc.line(centre - 11, headerY + 7, centre + 11, headerY + 7);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(19);
  const receiptText = doc.splitTextToSize(idValue(payment.receiptNumber), 118);
  doc.text(receiptText, 8, headerY + 13);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
  doc.text('Student Copy', width - 8, headerY + 10, { align: 'right' });
  doc.text(`Payment status: ${idValue(payment.status)}`, width - 8, headerY + 15, { align: 'right' });
  const infoY = headerY + 18 + Math.max(0, receiptText.length - 1) * 8;
  horizontalLine(doc, infoY);

  autoTable(doc, {
    startY: infoY + 1, margin, theme: 'plain', styles: baseStyles,
    columnStyles: { 0: { cellWidth: 30, fontStyle: 'bold' }, 1: { cellWidth: 68 }, 2: { cellWidth: 30, fontStyle: 'bold' }, 3: { cellWidth: 68 } },
    body: [
      ['Student Name', idValue(payment.studentName || profile.fullName), 'Enrollment No', idValue(payment.studentEnrollment || profile.enrollmentNumber)],
      ['Guardian Name', idValue(profile.guardianName || payment.guardianName), 'Admission No', idValue(profile.admissionNumber || payment.admissionNumber)],
      ['Class', idValue(payment.className || studentFee?.className), 'Section', idValue(payment.sectionName || studentFee?.sectionName)],
      ['Session', idValue(payment.sessionName || studentFee?.academicYear), 'Receipt Date', displayDate(payment.paymentDate)],
      ['Transaction ID', idValue(payment.transactionId), 'Recorded At (IST)', recordedAt(payment.paymentTimestamp)],
      ['Collected By', idValue(payment.collectedByName), 'Order Created', recordedAt(payment.createdAt)],
      ['Receipt No', idValue(payment.receiptNumber), 'Print Date', displayDate(new Date())],
      [{ content: 'Address', styles: { fontStyle: 'bold' } }, { content: idValue(profile.address || payment.studentAddress), colSpan: 3 }],
    ],
  });

  const feeBefore = knownMoney(payment.totalFee) && knownMoney(payment.previousPaidAmount)
    ? Math.max(0, Number(payment.totalFee) - Number(payment.previousPaidAmount)) : null;
  const components = studentFee ? [
    ['Tuition fee', studentFee.tuitionFee], ['Admission fee', studentFee.admissionFee],
    ['Examination fee', studentFee.examinationFee], ['Transport fee', studentFee.transportFee],
    ['Library fee', studentFee.libraryFee], ['Miscellaneous fee', studentFee.miscellaneousFee],
  ].filter(([, value]) => knownMoney(value) && Number(value) > 0) : [];
  const feeRows = components.map(([name, value], index) => [String(index + 1), displayDate(studentFee.dueDate), name, displayMoney(value), '-', '-']);
  feeRows.push([String(feeRows.length + 1), displayDate(studentFee?.dueDate), 'School fee payment', displayMoney(feeBefore), displayMoney(payment.amount), displayMoney(payment.newPendingBalance)]);
  const feeStart = doc.lastAutoTable.finalY + 3;
  horizontalLine(doc, feeStart - 1);
  autoTable(doc, {
    startY: feeStart, margin, theme: 'plain',
    head: [['S.No', 'Due Date', 'Head Name', 'Assigned / due', 'Received', 'Balance']], body: feeRows,
    styles: { ...baseStyles, cellPadding: 1.1 }, headStyles: { fontStyle: 'bold', textColor: ink },
    columnStyles: { 0: { cellWidth: 12 }, 1: { cellWidth: 25 }, 2: { cellWidth: 58 }, 3: { cellWidth: 34, halign: 'right' }, 4: { cellWidth: 34, halign: 'right' }, 5: { cellWidth: 33, halign: 'right' } },
    didDrawCell: data => {
      if (data.column.index !== 5) return;
      const lineY = data.cell.y + data.cell.height;
      doc.setDrawColor(0); doc.setLineWidth(0.15);
      doc.setLineDashPattern(data.section === 'head' ? [] : [0.6, 0.8], 0);
      doc.line(margin.left, lineY, width - margin.right, lineY);
      doc.setLineDashPattern([], 0);
    },
    didParseCell: data => { if (data.section === 'body' && data.row.index === feeRows.length - 1) data.cell.styles.fontStyle = 'bold'; },
  });
  let y = doc.lastAutoTable.finalY + 3;
  if (components.length) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7);
    doc.text('Fee heads are from the current assignment; individual payment allocations are not recorded.', margin.left, y);
    y += 3;
  }
  const paymentRows = [
    ['Total fee', displayMoney(payment.totalFee ?? studentFee?.netPayable)],
    ['Previously paid', displayMoney(payment.previousPaidAmount)],
    ['Paid in this transaction', displayMoney(payment.amount)],
    ...(Number.isSafeInteger(payment.gatewayAmountPaise) && Number.isSafeInteger(payment.platformFeePaise) ? [
      ['Platform fee (2%)', displayMoney(payment.platformFeePaise / 100)],
      ['Total paid', displayMoney(payment.gatewayAmountPaise / 100)],
    ] : []),
    ['Remaining balance', displayMoney(payment.newPendingBalance)],
  ];
  autoTable(doc, { startY: y, margin, theme: 'plain', body: paymentRows, styles: { ...baseStyles, cellPadding: 0.75 }, columnStyles: { 0: { halign: 'right', fontStyle: 'bold', cellWidth: 150 }, 1: { halign: 'right', cellWidth: 46 } } });
  const totalPaid = Number.isSafeInteger(payment.gatewayAmountPaise) ? payment.gatewayAmountPaise / 100 : payment.amount;
  const transactionStart = doc.lastAutoTable.finalY + 4;
  horizontalLine(doc, transactionStart - 1);
  autoTable(doc, {
    startY: transactionStart, margin, theme: 'plain',
    head: [['S.No', 'Payment Mode', 'Transaction No.', 'Transaction Date', 'Amount']],
    body: [['1', idValue(getPaymentMethodLabel(payment.paymentMethod)), idValue(payment.razorpayPaymentId || payment.transactionRef || payment.transactionId), displayDate(payment.paymentDate), displayMoney(totalPaid)]],
    styles: { ...baseStyles, cellPadding: 1.2 }, headStyles: { fontStyle: 'bold', textColor: ink },
    columnStyles: { 0: { cellWidth: 14 }, 1: { cellWidth: 38 }, 2: { cellWidth: 64 }, 3: { cellWidth: 42 }, 4: { cellWidth: 38, halign: 'right' } },
    didDrawCell: data => {
      if (data.section !== 'head' || data.column.index !== 4) return;
      doc.setDrawColor(0); doc.setLineWidth(0.15); doc.setLineDashPattern([0.6, 0.8], 0);
      doc.line(margin.left, data.cell.y + data.cell.height, width - margin.right, data.cell.y + data.cell.height);
      doc.setLineDashPattern([], 0);
    },
  });
  y = doc.lastAutoTable.finalY + 2;
  horizontalLine(doc, y);
  autoTable(doc, { startY: y + 2, margin, theme: 'plain', body: [['Remark:', idValue(payment.remarks)]], styles: baseStyles, columnStyles: { 0: { cellWidth: 20 } } });
  y = doc.lastAutoTable.finalY + 3;
  const acknowledgement = payment.status === 'COMPLETED' ? 'WE THANKFULLY ACKNOWLEDGE THE RECEIPT OF' : `PAYMENT STATUS: ${idValue(payment.status)}`;
  autoTable(doc, { startY: y, margin, theme: 'plain', body: [[acknowledgement, displayMoney(totalPaid)], [amountInWords(totalPaid) || 'Amount in words: Not available', '']], styles: baseStyles, columnStyles: { 0: { cellWidth: 150 }, 1: { cellWidth: 46, halign: 'right' } } });
  for (let page = 1; page <= doc.getNumberOfPages(); page++) {
    doc.setPage(page); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...ink);
    doc.text('*This receipt is computer generated; no signature is required.', margin.left, doc.internal.pageSize.getHeight() - 7);
    doc.text(`Page ${page} of ${doc.getNumberOfPages()}`, width - margin.right, doc.internal.pageSize.getHeight() - 7, { align: 'right' });
  }
  return doc;
}

export function downloadReceiptPDF(payment, schoolSettings, studentFee = null, studentProfile = null) {
  const doc = generateReceiptPDF(payment, schoolSettings, studentFee, studentProfile);
  doc.save(`Receipt-${payment.receiptNumber || 'payment'}.pdf`);
}

export function printReceiptPDF(payment, schoolSettings, studentFee = null, studentProfile = null, targetWindow = null) {
  const doc = generateReceiptPDF(payment, schoolSettings, studentFee, studentProfile);
  doc.autoPrint();
  if (targetWindow && !targetWindow.closed) targetWindow.location.href = String(doc.output('bloburl'));
  else doc.output('dataurlnewwindow');
}
