import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PDF_COLORS, addPageFooters, displayDate, displayValue, schoolHeader } from './pdfLayout';

const dash = value => displayValue(value, '-');

/** Build a marksheet from the supplied result snapshot without inventing values. */
export function createMarksheetPDF(result, schoolSettings = {}) {
  if (!result) throw new Error('A result is required to generate a marksheet.');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const workflow = result.workflowStatus ? `Record status: ${displayValue(result.workflowStatus)}` : '';
  const startY = schoolHeader(doc, schoolSettings, 'Academic marksheet', workflow);
  const className = displayValue(result.className || result.classId);
  const sectionName = displayValue(result.sectionName || result.sectionId);
  autoTable(doc, {
    startY, margin: { left: 14, right: 14, bottom: 18 }, theme: 'plain',
    body: [
      ['Student', dash(result.studentName), 'Enrollment', dash(result.enrollmentNumber)],
      ['Class', className, 'Section', sectionName],
      ['Roll number', dash(result.rollNumber), 'Session', displayValue(result.sessionName || result.sessionId)],
      ['Published', displayDate(result.publishedAt), 'Exam', displayValue(result.examName)],
    ],
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 2.5, textColor: PDF_COLORS.ink, overflow: 'linebreak' },
    columnStyles: { 0: { cellWidth: 27, textColor: PDF_COLORS.muted }, 1: { cellWidth: 64, fontStyle: 'bold' }, 2: { cellWidth: 27, textColor: PDF_COLORS.muted }, 3: { cellWidth: 64, fontStyle: 'bold' } },
  });
  const subjects = Array.isArray(result.subjectResults) ? result.subjectResults : [];
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 7, margin: { left: 14, right: 14, bottom: 20 },
    head: [['Subject', 'ST1', 'ST2', 'ST3', 'Theory', 'Practical', 'Total', 'Max', 'Grade', 'Status']],
    body: subjects.length ? subjects.map(subject => [dash(subject.subjectName || subject.name), dash(subject.st1Marks), dash(subject.st2Marks), dash(subject.st3Marks), dash(subject.finalTheoryMarks ?? subject.theoryMarks), dash(subject.practicalMarks), dash(subject.obtainedTotal), dash(subject.maxTotal), dash(subject.grade), dash(subject.status)]) : [['No subject results available', '', '', '', '', '', '', '', '', '']],
    theme: 'grid', styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2, textColor: PDF_COLORS.ink, lineColor: PDF_COLORS.rule, lineWidth: 0.15, overflow: 'linebreak', halign: 'center' },
    headStyles: { fillColor: PDF_COLORS.blue, textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] }, columnStyles: { 0: { cellWidth: 39, halign: 'left', fontStyle: 'bold' } },
  });
  let summaryY = doc.lastAutoTable.finalY + 7;
  if (summaryY + 42 > doc.internal.pageSize.getHeight() - 20) { doc.addPage(); summaryY = 20; }
  autoTable(doc, {
    startY: summaryY, margin: { left: 14, right: 14, bottom: 20 }, theme: 'grid',
    head: [['Grand total', 'Percentage', 'Grade', 'Result', 'Rank']],
    body: [[`${dash(result.grandTotalObtained)} / ${dash(result.grandTotalMax)}`, result.percentage == null ? '-' : `${dash(result.percentage)}%`, dash(result.grade), dash(result.overallStatus), dash(result.rank)]],
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 3, lineColor: PDF_COLORS.rule, textColor: PDF_COLORS.ink, halign: 'center' },
    headStyles: { fillColor: PDF_COLORS.pale, textColor: PDF_COLORS.ink, fontStyle: 'bold' },
  });
  const remarks = result.remarks || (Array.isArray(result.failedSubjects) && result.failedSubjects.length ? `Failed subjects: ${result.failedSubjects.join(', ')}` : '');
  if (remarks) autoTable(doc, { startY: doc.lastAutoTable.finalY + 4, margin: { left: 14, right: 14, bottom: 20 }, theme: 'plain', body: [['Remarks', displayValue(remarks)]], styles: { fontSize: 8.5, textColor: PDF_COLORS.muted, overflow: 'linebreak' }, columnStyles: { 0: { cellWidth: 25 } } });
  autoTable(doc, { startY: doc.lastAutoTable.finalY + 8, margin: { left: 14, right: 14, bottom: 20 }, theme: 'plain', body: [['Class teacher', 'Examination controller', displayValue(schoolSettings.principalSignatureText, 'Principal / signatory')]], styles: { minCellHeight: 18, valign: 'bottom', fontSize: 8, textColor: PDF_COLORS.muted, halign: 'center', overflow: 'linebreak' }, rowPageBreak: 'avoid', didDrawCell: ({ cell, doc: page }) => { page.setDrawColor(...PDF_COLORS.rule); page.line(cell.x + 8, cell.y + 8, cell.x + cell.width - 8, cell.y + 8); } });
  addPageFooters(doc, 'Academic record');
  return doc;
}

export function generateMarksheetPDF(result, schoolSettings = {}, shouldPrint = false) {
  const doc = createMarksheetPDF(result, schoolSettings);
  if (shouldPrint) { doc.autoPrint(); window.open(doc.output('bloburl'), '_blank'); }
  else doc.save(`Marksheet_${result.enrollmentNumber || 'Student'}_${displayValue(result.sessionName, 'Session')}.pdf`);
}
