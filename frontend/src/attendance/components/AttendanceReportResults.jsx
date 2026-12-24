import React from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

export default function AttendanceReportResults({ report }) {
  if (!report) return null;
  const rows = Object.values(report).find(Array.isArray) || [];
  const columns = [...new Set(rows.flatMap(row => Object.keys(row)))].filter(key => rows.some(row => typeof row[key] !== 'object'));
  const value = (row, column) => String(row[column] ?? '');
  const csv = () => {
    const quote = text => `"${String(text).replace(/^[=+@\-\t\r]/, "'$&").replace(/"/g, '""')}"`;
    const content = [columns, ...rows.map(row => columns.map(column => value(row, column)))].map(row => row.map(quote).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', content], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'attendance-report.csv'; link.click(); URL.revokeObjectURL(url);
  };
  const pdf = () => {
    const doc = new jsPDF({ orientation: columns.length > 6 ? 'landscape' : 'portrait' });
    doc.text('Attendance report', 14, 15);
    autoTable(doc, { head: [columns], body: rows.map(row => columns.map(column => value(row, column))), startY: 20, styles: { fontSize: 8 }, headStyles: { fillColor: [37, 99, 235] } });
    doc.save('attendance-report.pdf');
  };
  return <section className="erp-card p-4 space-y-4" aria-label="Report results">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Report results</h2><div className="flex gap-2"><button type="button" className="erp-btn erp-btn-ghost" disabled={!rows.length} onClick={csv}>Download CSV</button><button type="button" className="erp-btn erp-btn-primary" disabled={!rows.length} onClick={pdf}>Download PDF</button></div></div>
    {!rows.length ? <p className="text-sm text-slate-500">{report.message || 'No records found for this report.'}</p> : <div className="overflow-x-auto"><table className="erp-table w-full"><thead><tr>{columns.map(column => <th key={column}>{column.replace(/([A-Z])/g, ' $1')}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index}>{columns.map(column => <td key={column}>{value(row, column)}</td>)}</tr>)}</tbody></table></div>}
  </section>;
}
