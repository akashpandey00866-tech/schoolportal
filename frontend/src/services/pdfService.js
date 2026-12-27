import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { displayDate, displayValue } from './pdfLayout';
import { academicName } from './academicName';

const dash = value => displayValue(value, '-');
const ink = [0, 0, 0];
const muted = [85, 85, 85];
const rule = [140, 140, 140];

function marksheetHeader(doc, settings, workflow) {
  const width = doc.internal.pageSize.getWidth();
  doc.setTextColor(...ink); doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
  const name = doc.splitTextToSize(displayValue(settings.schoolName, 'Academic marksheet'), width - 28);
  doc.text(name, width / 2, 15, { align: 'center' });
  let y = 15 + name.length * 6;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
  for (const line of [settings.address, [settings.affiliationCode && `Affiliation: ${settings.affiliationCode}`, settings.schoolCode && `School code: ${settings.schoolCode}`].filter(Boolean).join(' | ')].filter(Boolean)) {
    const wrapped = doc.splitTextToSize(displayValue(line), width - 28);
    doc.text(wrapped, width / 2, y, { align: 'center' }); y += wrapped.length * 4;
  }
  y += 2; doc.setDrawColor(0); doc.setLineWidth(0.4); doc.line(14, y, width - 14, y);
  y += 8; doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text('ACADEMIC MARKSHEET', width / 2, y, { align: 'center' });
  if (workflow) { y += 5; doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.text(workflow, width / 2, y, { align: 'center' }); }
  return y + 7;
}

/** Build a marksheet from the supplied result snapshot without inventing values. */
export function createMarksheetPDF(result, schoolSettings = {}) {
  if (!result) throw new Error('A result is required to generate a marksheet.');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const workflow = result.workflowStatus ? `Record status: ${displayValue(result.workflowStatus)}` : '';
  const startY = marksheetHeader(doc, schoolSettings, workflow);
  const className = displayValue(academicName(result.className, typeof result.classIdObj === 'object' ? result.classIdObj : null, typeof result.classId === 'object' ? result.classId : null));
  const sectionName = displayValue(academicName(result.sectionName, typeof result.sectionIdObj === 'object' ? result.sectionIdObj : null, typeof result.sectionId === 'object' ? result.sectionId : null));
  const sessionName = displayValue(academicName(result.sessionName, typeof result.sessionIdObj === 'object' ? result.sessionIdObj : null, typeof result.sessionId === 'object' ? result.sessionId : null));
  autoTable(doc, {
    startY, margin: { left: 14, right: 14, bottom: 18 }, theme: 'plain',
    body: [
      ['Student', dash(result.studentName), 'Enrollment', dash(result.enrollmentNumber)],
      ['Class', className, 'Section', sectionName],
      ['Roll number', dash(result.rollNumber), 'Session', sessionName],
      ['Published', displayDate(result.publishedAt), 'Exam', displayValue(result.examName)],
    ],
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 2.5, textColor: ink, overflow: 'linebreak' },
    columnStyles: { 0: { cellWidth: 27, textColor: muted }, 1: { cellWidth: 64, fontStyle: 'bold' }, 2: { cellWidth: 27, textColor: muted }, 3: { cellWidth: 64, fontStyle: 'bold' } },
  });
  const subjects = Array.isArray(result.subjectResults) ? result.subjectResults : [];
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 7, margin: { left: 14, right: 14, bottom: 20 },
    head: [['Subject', 'ST1', 'ST2', 'ST3', 'Theory', 'Practical', 'Total', 'Max', 'Grade', 'Status']],
    body: subjects.length ? subjects.map(subject => [dash(subject.subjectName || subject.name), dash(subject.st1Marks), dash(subject.st2Marks), dash(subject.st3Marks), dash(subject.finalTheoryMarks ?? subject.theoryMarks), dash(subject.practicalMarks), dash(subject.obtainedTotal), dash(subject.maxTotal), dash(subject.grade), dash(subject.status)]) : [['No subject results available', '', '', '', '', '', '', '', '', '']],
    theme: 'grid', styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2, textColor: ink, lineColor: rule, lineWidth: 0.15, overflow: 'linebreak', halign: 'center' },
    headStyles: { fillColor: [255, 255, 255], textColor: ink, fontStyle: 'bold', lineColor: ink, lineWidth: 0.2 },
    columnStyles: { 0: { cellWidth: 39, halign: 'left', fontStyle: 'bold' } },
  });
  let summaryY = doc.lastAutoTable.finalY + 7;
  if (summaryY + 42 > doc.internal.pageSize.getHeight() - 20) { doc.addPage(); summaryY = 20; }
  autoTable(doc, {
    startY: summaryY, margin: { left: 14, right: 14, bottom: 20 }, theme: 'grid',
    head: [['Grand total', 'Percentage', 'Grade', 'Result', 'Rank']],
    body: [[`${dash(result.grandTotalObtained)} / ${dash(result.grandTotalMax)}`, result.percentage == null ? '-' : `${dash(result.percentage)}%`, dash(result.grade), dash(result.overallStatus), dash(result.rank)]],
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 3, lineColor: rule, textColor: ink, halign: 'center' },
    headStyles: { fillColor: [255, 255, 255], textColor: ink, fontStyle: 'bold' },
  });
  const remarks = result.remarks || (Array.isArray(result.failedSubjects) && result.failedSubjects.length ? `Failed subjects: ${result.failedSubjects.join(', ')}` : '');
  if (remarks) autoTable(doc, { startY: doc.lastAutoTable.finalY + 4, margin: { left: 14, right: 14, bottom: 20 }, theme: 'plain', body: [['Remarks', displayValue(remarks)]], styles: { fontSize: 8.5, textColor: muted, overflow: 'linebreak' }, columnStyles: { 0: { cellWidth: 25 } } });
  autoTable(doc, { startY: doc.lastAutoTable.finalY + 8, margin: { left: 14, right: 14, bottom: 20 }, theme: 'plain', body: [['Class teacher', 'Examination controller', displayValue(schoolSettings.principalSignatureText, 'Principal / signatory')]], styles: { minCellHeight: 18, valign: 'bottom', fontSize: 8, textColor: muted, halign: 'center', overflow: 'linebreak' }, rowPageBreak: 'avoid', didDrawCell: ({ cell, doc: page }) => { page.setDrawColor(...rule); page.line(cell.x + 8, cell.y + 8, cell.x + cell.width - 8, cell.y + 8); } });
  for (let page = 1; page <= doc.getNumberOfPages(); page++) {
    doc.setPage(page); const width = doc.internal.pageSize.getWidth(); const height = doc.internal.pageSize.getHeight();
    doc.setDrawColor(...rule); doc.setLineWidth(0.35); doc.roundedRect(8, 6, width - 16, height - 11, 3, 3, 'S');
    doc.setDrawColor(...rule); doc.line(14, height - 12, width - 14, height - 12); doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...muted);
    doc.text('Academic record', 14, height - 7); doc.text(`Page ${page} of ${doc.getNumberOfPages()}`, width - 14, height - 7, { align: 'right' });
  }
  return doc;
}

export function generateMarksheetPDF(result, schoolSettings = {}, shouldPrint = false) {
  const doc = createMarksheetPDF(result, schoolSettings);
  if (shouldPrint) { doc.autoPrint(); window.open(doc.output('bloburl'), '_blank'); }
  else doc.save(`Marksheet_${result.enrollmentNumber || 'Student'}_${displayValue(result.sessionName, 'Session')}.pdf`);
}
