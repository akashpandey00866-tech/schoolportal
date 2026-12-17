import React from 'react';
import { generateMarksheetPDF } from '../services/pdfService';
import StatusBadge from './StatusBadge';
import { Download, Printer, X, Award, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  Card,
  CardHeader,
  Badge,
} from './erp/ErpUI';

export default function MarksheetModal({ isOpen, result, schoolSettings = {}, onClose }) {
  if (!isOpen || !result) return null;

  const isPass = result.overallStatus === 'PASS';

  const handleDownload = () => {
    generateMarksheetPDF(result, schoolSettings, false);
  };

  const handlePrint = () => {
    generateMarksheetPDF(result, schoolSettings, true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6" style={{ background: 'rgba(10, 20, 16, 0.55)', backdropFilter: 'blur(3px)' }}>
      <div className="erp relative w-full max-w-4xl overflow-hidden rounded-xl border shadow-xl" style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }} role="dialog" aria-modal="true" aria-label="Academic Marksheet Preview">
        {/* Top Action Bar */}
        <div className="flex items-center justify-between p-4 border-b" style={{ borderColor: 'var(--e-rule)' }}>
          <div className="flex items-center space-x-2">
            <Award className="w-5 h-5" style={{ color: 'var(--e-pine)' }} />
            <h2 className="text-sm sm:text-base font-bold" style={{ color: 'var(--e-ink)' }}>
              Official Academic Marksheet Preview
            </h2>
            <StatusBadge status={result.workflowStatus} />
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={handlePrint}
              type="button"
              className="erp-btn erp-btn-ghost text-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Print</span>
            </button>
            <button
              onClick={handleDownload}
              type="button"
              className="erp-btn erp-btn-primary text-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF</span>
            </button>
            <button
              onClick={onClose}
              className="erp-icon-btn"
              aria-label="Close dialog"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Marksheet Body Container */}
        <div className="p-4 sm:p-6 max-h-[80vh] overflow-y-auto">
          {/* Header */}
          <div className="text-center pb-5 border-b" style={{ borderColor: 'var(--e-rule)' }}>
            <h1 className="text-xl sm:text-2xl font-bold uppercase tracking-tight" style={{ color: 'var(--e-ink)' }}>
              {schoolSettings.schoolName || 'Academic marksheet'}
            </h1>
            {(schoolSettings.affiliationCode || schoolSettings.schoolCode) && (
              <p className="text-xs mt-1" style={{ color: 'var(--e-ink-muted)' }}>
                {schoolSettings.affiliationCode ? `Affiliation No: ${schoolSettings.affiliationCode}` : ''}
                {schoolSettings.affiliationCode && schoolSettings.schoolCode ? ' &bull; ' : ''}
                {schoolSettings.schoolCode ? `School Code: ${schoolSettings.schoolCode}` : ''}
              </p>
            )}
            {schoolSettings.address && (
              <p className="text-xs" style={{ color: 'var(--e-ink-muted)' }}>
                {schoolSettings.address}
              </p>
            )}
            <div className="inline-block mt-3 px-4 py-1 rounded-full text-xs font-bold uppercase tracking-wide" style={{ background: 'var(--e-pine-soft)', borderColor: 'var(--e-pine)', color: 'var(--e-pine)' }}>
              Annual Academic Performance Statement
            </div>
          </div>

          {/* Student Meta Details */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-5 border-b text-xs" style={{ borderColor: 'var(--e-rule)' }}>
            <div>
              <span className="block font-medium" style={{ color: 'var(--e-ink-muted)' }}>Student Name:</span>
              <span className="font-bold text-sm" style={{ color: 'var(--e-ink)' }}>
                {result.studentName}
              </span>
            </div>
            <div>
              <span className="block font-medium" style={{ color: 'var(--e-ink-muted)' }}>Enrollment No:</span>
              <span className="font-bold font-mono" style={{ color: 'var(--e-ink)' }}>
                {result.enrollmentNumber}
              </span>
            </div>
            <div>
              <span className="block font-medium" style={{ color: 'var(--e-ink-muted)' }}>Roll Number:</span>
              <span className="font-bold" style={{ color: 'var(--e-ink)' }}>
                {result.rollNumber || 'N/A'}
              </span>
            </div>
            <div>
              <span className="block font-medium" style={{ color: 'var(--e-ink-muted)' }}>Class &amp; Section:</span>
              <span className="font-bold" style={{ color: 'var(--e-ink)' }}>
                {result.classId?.replace('class_', 'Class ')} (Sec {result.sectionId?.replace(/.*_/, '') || 'A'})
              </span>
            </div>
          </div>

          {/* Subject Breakdown Table */}
          <div className="mt-6 overflow-x-auto">
            <table className="erp-table w-full">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th className="text-center">ST1 (20)</th>
                  <th className="text-center">ST2 (20)</th>
                  <th className="text-center">ST3 (20)</th>
                  <th className="text-center">Final (80)</th>
                  <th className="text-center">Practical (20)</th>
                  <th className="text-center">Obt. Total</th>
                  <th className="text-center">Max</th>
                  <th className="text-center">Grade</th>
                  <th className="text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {(result.subjectResults || []).map((sub, idx) => (
                  <tr key={idx}>
                    <td className="font-semibold" style={{ color: 'var(--e-ink)' }}>
                      {sub.subjectName}
                    </td>
                    <td className="text-center font-mono">{sub.st1Marks ?? '-'}</td>
                    <td className="text-center font-mono">{sub.st2Marks ?? '-'}</td>
                    <td className="text-center font-mono">{sub.st3Marks ?? '-'}</td>
                    <td className="text-center font-mono">{sub.finalTheoryMarks ?? '-'}</td>
                    <td className="text-center font-mono">{sub.practicalMarks ?? '-'}</td>
                    <td className="text-center font-bold" style={{ color: 'var(--e-ink)' }}>
                      {sub.obtainedTotal}
                    </td>
                    <td className="text-center text-slate-500 font-mono">{sub.maxTotal}</td>
                    <td className="text-center font-bold" style={{ color: 'var(--e-pine)' }}>
                      {sub.grade}
                    </td>
                    <td className="text-center">
                      <Badge tone={sub.status === 'PASS' ? 'positive' : 'negative'}>
                        {sub.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Performance Summary Banner */}
          <div className="mt-6 p-4 rounded-xl border flex flex-wrap items-center justify-between gap-4" style={{ background: 'var(--e-surface-2)', borderColor: 'var(--e-rule)' }}>
            <div>
              <p className="erp-stat-label">Grand Performance</p>
              <div className="flex items-baseline space-x-4 mt-1">
                <div>
                  <span className="text-lg font-black" style={{ color: 'var(--e-ink)' }}>
                    {result.grandTotalObtained}
                  </span>
                  <span className="text-xs" style={{ color: 'var(--e-ink-muted)' }}> / {result.grandTotalMax}</span>
                </div>
                <div>
                  <span className="text-xs font-semibold" style={{ color: 'var(--e-ink-muted)' }}>Percentage: </span>
                  <span className="text-base font-bold font-mono" style={{ color: 'var(--e-pine)' }}>
                    {result.percentage}%
                  </span>
                </div>
                <div>
                  <span className="text-xs font-semibold" style={{ color: 'var(--e-ink-muted)' }}>Grade: </span>
                  <span className="text-base font-bold" style={{ color: 'var(--e-pine)' }}>
                    {result.grade}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center space-x-4">
              {result.rank && (
                <div className="text-center px-3 py-1 rounded-lg" style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }}>
                  <span className="text-[10px] uppercase tracking-wider block" style={{ color: 'var(--e-ink-muted)' }}>Rank</span>
                  <span className="text-sm font-bold" style={{ color: 'var(--e-ink)' }}>
                    #{result.rank}
                  </span>
                </div>
              )}
              <div className={`flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider ${isPass ? 'bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-950 dark:text-rose-300'}`} style={isPass ? { color: 'var(--e-positive)' } : { color: 'var(--e-negative)' }}>
                {isPass ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                <span>{isPass ? 'PASSED &amp; PROMOTED' : 'NEEDS IMPROVEMENT (FAIL)'}</span>
              </div>
            </div>
          </div>

          {result.failedSubjects && result.failedSubjects.length > 0 && (
            <div className="mt-4 p-3 rounded-lg text-xs" style={{ background: 'var(--e-negative-soft)', borderColor: 'var(--e-negative)', color: 'var(--e-negative)' }}>
              <span className="font-bold">Failed in Subject(s): </span>
              {result.failedSubjects.join(', ')}
            </div>
          )}

          {/* Footer Remarks &amp; Signature placeholders */}
          <div className="mt-12 pt-6 border-t flex justify-between text-center text-xs" style={{ borderColor: 'var(--e-rule)', color: 'var(--e-ink-muted)' }}>
            <div>
              <div className="w-36 border-b pb-1 mb-1 font-semibold" style={{ borderColor: 'var(--e-rule)', color: 'var(--e-ink-soft)' }}>
                Class Teacher
              </div>
              <span>Evaluated By</span>
            </div>
            <div>
              <div className="w-36 border-b pb-1 mb-1 font-semibold" style={{ borderColor: 'var(--e-rule)', color: 'var(--e-ink-soft)' }}>
                Examination Head
              </div>
              <span>Verified &amp; Audited</span>
            </div>
            <div>
              <div className="w-36 border-b pb-1 mb-1 font-semibold" style={{ borderColor: 'var(--e-rule)', color: 'var(--e-ink-soft)' }}>
                {schoolSettings.principalName || 'Principal'}
              </div>
              <span>Authorized Signatory</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}