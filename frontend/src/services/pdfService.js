import { jsPDF } from 'jspdf';
import { applyPlugin } from 'jspdf-autotable';

applyPlugin(jsPDF);

/**
 * Generates and downloads or previews a professional school marksheet PDF
 * @param {Object} result - Result record with subject breakdown, totals, percentages
 * @param {Object} schoolSettings - School profile settings (name, address, affiliation, logo)
 * @param {Boolean} shouldPrint - If true, triggers browser print dialog immediately
 */
export function generateMarksheetPDF(result, schoolSettings = {}, shouldPrint = false) {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Outer Border & Decorative Margins
  doc.setDrawColor(79, 70, 229); // Brand Indigo
  doc.setLineWidth(0.8);
  doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

  doc.setDrawColor(203, 213, 225); // Slate border
  doc.setLineWidth(0.3);
  doc.rect(11.5, 11.5, pageWidth - 23, pageHeight - 23);

  // School Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(30, 41, 59); // Slate-800
  const schoolName = schoolSettings.schoolName || 'ST. XAVIER PUBLIC SENIOR SECONDARY SCHOOL';
  doc.text(schoolName.toUpperCase(), pageWidth / 2, 22, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const affText = `Affiliation No: ${schoolSettings.affiliationCode || 'CBSE/AFF/2026/88392'} | School Code: ${schoolSettings.schoolCode || 'SCH-88392'}`;
  doc.text(affText, pageWidth / 2, 27, { align: 'center' });

  const address = schoolSettings.address || '124 Academic Enclave, Knowledge Park III, Greater Noida, UP - 201306';
  doc.text(address, pageWidth / 2, 32, { align: 'center' });

  doc.setDrawColor(226, 232, 240);
  doc.line(15, 36, pageWidth - 15, 36);

  // Title Box
  doc.setFillColor(238, 242, 255); // Indigo 50
  doc.rect(pageWidth / 2 - 45, 39, 90, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(67, 56, 202); // Indigo 700
  doc.text('OFFICIAL ACADEMIC MARKSHEET', pageWidth / 2, 44.5, { align: 'center' });

  // Student Details Grid
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);

  const startY = 53;
  const col1 = 18;
  const col2 = 62;
  const col3 = 115;
  const col4 = 158;

  // Row 1
  doc.setFont('helvetica', 'bold');
  doc.text('Student Name:', col1, startY);
  doc.setFont('helvetica', 'normal');
  doc.text(String(result.studentName || 'N/A'), col2, startY);

  doc.setFont('helvetica', 'bold');
  doc.text('Academic Session:', col3, startY);
  doc.setFont('helvetica', 'normal');
  doc.text(String(result.sessionId?.replace('session_', '') || '2025-2026'), col4, startY);

  // Row 2
  doc.setFont('helvetica', 'bold');
  doc.text('Enrollment No:', col1, startY + 6);
  doc.setFont('helvetica', 'normal');
  doc.text(String(result.enrollmentNumber || 'N/A'), col2, startY + 6);

  doc.setFont('helvetica', 'bold');
  doc.text('Roll Number:', col3, startY + 6);
  doc.setFont('helvetica', 'normal');
  doc.text(String(result.rollNumber || 'N/A'), col4, startY + 6);

  // Row 3
  doc.setFont('helvetica', 'bold');
  doc.text('Class & Section:', col1, startY + 12);
  doc.setFont('helvetica', 'normal');
  doc.text(`${result.classId?.replace('class_', 'Class ') || 'Class 10'} (Section ${result.sectionId?.replace(/.*_/, '') || 'A'})`, col2, startY + 12);

  doc.setFont('helvetica', 'bold');
  doc.text('Date of Issue:', col3, startY + 12);
  doc.setFont('helvetica', 'normal');
  const pubDate = result.publishedAt ? new Date(result.publishedAt).toLocaleDateString('en-GB') : new Date().toLocaleDateString('en-GB');
  doc.text(pubDate, col4, startY + 12);

  // Subject Table
  const tableHead = [
    ['S.No', 'Subject Name', 'ST1\n(20)', 'ST2\n(20)', 'ST3\n(20)', 'Final\n(80)', 'Practical\n(20)', 'Total\nObt.', 'Max\nMarks', 'Status', 'Grade']
  ];

  const tableBody = (result.subjectResults || []).map((sub, idx) => [
    idx + 1,
    sub.subjectName || sub.name || 'Subject',
    sub.st1Marks ?? '-',
    sub.st2Marks ?? '-',
    sub.st3Marks ?? '-',
    sub.finalTheoryMarks ?? sub.theoryMarks ?? '-',
    sub.practicalMarks ?? '-',
    sub.obtainedTotal,
    sub.maxTotal,
    sub.status || 'PASS',
    sub.grade || 'A1'
  ]);

  doc.autoTable({
    startY: startY + 18,
    head: tableHead,
    body: tableBody,
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2.2,
      halign: 'center',
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.2
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      halign: 'center'
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 46, halign: 'left', fontStyle: 'bold' },
      9: { fontStyle: 'bold' },
      10: { fontStyle: 'bold', textColor: [67, 56, 202] }
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 9) {
        if (data.cell.raw === 'FAIL' || data.cell.raw === 'ABSENT') {
          data.cell.styles.textColor = [220, 38, 38]; // Red
        } else {
          data.cell.styles.textColor = [22, 101, 52]; // Green
        }
      }
    }
  });

  const finalY = doc.lastAutoTable.finalY + 8;

  // Summary Card Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(15, finalY, pageWidth - 30, 38, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);

  // Grand Total & Max
  doc.text(`Grand Total: ${result.grandTotalObtained} / ${result.grandTotalMax}`, 22, finalY + 8);
  doc.text(`Percentage: ${result.percentage}%`, 90, finalY + 8);
  doc.text(`Overall Grade: ${result.grade}`, 150, finalY + 8);

  // Result Status Badge
  const isPass = result.overallStatus === 'PASS';
  doc.setFontSize(10.5);
  doc.text('Final Result:', 22, finalY + 18);
  if (isPass) {
    doc.setTextColor(22, 101, 52); // Green
    doc.text('PASSED (QUALIFIED)', 46, finalY + 18);
  } else {
    doc.setTextColor(220, 38, 38); // Red
    doc.text('FAILED (NEEDS IMPROVEMENT)', 46, finalY + 18);
  }

  // Class Rank & Failed Subjects
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const rankText = result.rank ? `#${result.rank} in Class-Section` : 'N/A';
  doc.text(`Class Rank: ${rankText}`, 150, finalY + 18);

  if (result.failedSubjects && result.failedSubjects.length > 0) {
    doc.setTextColor(220, 38, 38);
    doc.text(`Failed Subject(s): ${result.failedSubjects.join(', ')}`, 22, finalY + 28);
  } else {
    doc.setTextColor(71, 85, 105);
    doc.text('Remarks: Promoted to next academic level. Exemplary conduct.', 22, finalY + 28);
  }

  // Signatures Area
  const sigY = pageHeight - 32;
  doc.setDrawColor(148, 163, 184);
  doc.line(22, sigY, 65, sigY);
  doc.line(pageWidth / 2 - 20, sigY, pageWidth / 2 + 20, sigY);
  doc.line(pageWidth - 65, sigY, pageWidth - 22, sigY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('Class Teacher Signature', 26, sigY + 5);
  doc.text('Examination Controller', pageWidth / 2 - 16, sigY + 5);
  doc.text(schoolSettings.principalSignatureText || 'Principal / Signatory', pageWidth - 60, sigY + 5);

  // Verification QR / Notice
  doc.setFontSize(7);
  doc.text('Computer Generated Official Document. Valid only with school seal and signature.', pageWidth / 2, pageHeight - 14, { align: 'center' });

  if (shouldPrint) {
    doc.autoPrint();
    const blobUrl = doc.output('bloburl');
    window.open(blobUrl, '_blank');
  } else {
    doc.save(`Marksheet_${result.enrollmentNumber || 'Student'}_${result.sessionId || 'Session'}.pdf`);
  }
}
