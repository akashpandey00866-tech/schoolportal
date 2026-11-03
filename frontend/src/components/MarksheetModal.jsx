import React from 'react';
import { generateMarksheetPDF } from '../services/pdfService';
import StatusBadge from './StatusBadge';
import { Download, Printer, X, Award, CheckCircle2, AlertCircle } from 'lucide-react';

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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/60 backdrop-blur-xs overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 my-8 overflow-hidden">
        {/* Top Action Bar */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-50 dark:bg-slate-850 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center space-x-2">
            <Award className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Official Academic Marksheet Preview
            </h2>
            <StatusBadge status={result.workflowStatus} />
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={handlePrint}
              type="button"
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-750 transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Print</span>
            </button>
            <button
              onClick={handleDownload}
              type="button"
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Marksheet Body Container */}
        <div className="p-6 sm:p-8 max-h-[80vh] overflow-y-auto">
          {/* Header */}
          <div className="text-center pb-5 border-b border-slate-200 dark:border-slate-800">
            <h1 className="text-xl sm:text-2xl font-bold uppercase tracking-tight text-slate-900 dark:text-white">
              {schoolSettings.schoolName || 'ST. XAVIER PUBLIC SENIOR SECONDARY SCHOOL'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Affiliation No: {schoolSettings.affiliationCode || 'CBSE/AFF/2026/88392'} &bull; School Code: {schoolSettings.schoolCode || 'SCH-88392'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {schoolSettings.address || '124 Academic Enclave, Knowledge Park III, Greater Noida, UP - 201306'}
            </p>
            <div className="inline-block mt-3 px-4 py-1 bg-indigo-50 dark:bg-indigo-950/60 rounded-full border border-indigo-200 dark:border-indigo-800">
              <span className="text-xs font-bold text-indigo-700 dark:text-indigo-400 tracking-wide uppercase">
                Annual Academic Performance Statement
              </span>
            </div>
          </div>

          {/* Student Meta Details */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-5 border-b border-slate-200 dark:border-slate-800 text-xs">
            <div>
              <span className="text-slate-400 block font-medium">Student Name:</span>
              <span className="font-bold text-slate-900 dark:text-white text-sm">
                {result.studentName}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Enrollment No:</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 font-mono">
                {result.enrollmentNumber}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Roll Number:</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">
                {result.rollNumber || 'N/A'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Class & Section:</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">
                {result.classId?.replace('class_', 'Class ')} (Sec {result.sectionId?.replace(/.*_/, '') || 'A'})
              </span>
            </div>
          </div>

          {/* Subject Breakdown Table */}
          <div className="mt-6 overflow-x-auto">
            <table className="w-full text-left text-xs border border-slate-200 dark:border-slate-800 rounded-lg">
              <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-3">Subject</th>
                  <th className="py-2.5 px-2 text-center">ST1 (20)</th>
                  <th className="py-2.5 px-2 text-center">ST2 (20)</th>
                  <th className="py-2.5 px-2 text-center">ST3 (20)</th>
                  <th className="py-2.5 px-2 text-center">Final (80)</th>
                  <th className="py-2.5 px-2 text-center">Practical (20)</th>
                  <th className="py-2.5 px-3 text-center">Obt. Total</th>
                  <th className="py-2.5 px-2 text-center">Max</th>
                  <th className="py-2.5 px-2 text-center">Grade</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {(result.subjectResults || []).map((sub, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100">
                      {sub.subjectName}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono">{sub.st1Marks ?? '-'}</td>
                    <td className="py-2.5 px-2 text-center font-mono">{sub.st2Marks ?? '-'}</td>
                    <td className="py-2.5 px-2 text-center font-mono">{sub.st3Marks ?? '-'}</td>
                    <td className="py-2.5 px-2 text-center font-mono">{sub.finalTheoryMarks ?? '-'}</td>
                    <td className="py-2.5 px-2 text-center font-mono">{sub.practicalMarks ?? '-'}</td>
                    <td className="py-2.5 px-3 text-center font-bold text-slate-900 dark:text-white">
                      {sub.obtainedTotal}
                    </td>
                    <td className="py-2.5 px-2 text-center text-slate-500 font-mono">{sub.maxTotal}</td>
                    <td className="py-2.5 px-2 text-center font-bold text-indigo-600 dark:text-indigo-400">
                      {sub.grade}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                        sub.status === 'PASS'
                          ? 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-400'
                          : 'text-rose-700 bg-rose-50 dark:bg-rose-950/60 dark:text-rose-400'
                      }`}>
                        {sub.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Performance Summary Banner */}
          <div className="mt-6 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Grand Performance</p>
              <div className="flex items-baseline space-x-4 mt-1">
                <div>
                  <span className="text-lg font-black text-slate-900 dark:text-white">
                    {result.grandTotalObtained}
                  </span>
                  <span className="text-xs text-slate-500"> / {result.grandTotalMax}</span>
                </div>
                <div>
                  <span className="text-xs font-semibold text-slate-400">Percentage: </span>
                  <span className="text-base font-bold text-indigo-600 dark:text-indigo-400 font-mono">
                    {result.percentage}%
                  </span>
                </div>
                <div>
                  <span className="text-xs font-semibold text-slate-400">Grade: </span>
                  <span className="text-base font-bold text-indigo-600 dark:text-indigo-400">
                    {result.grade}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center space-x-4">
              {result.rank && (
                <div className="text-center px-3 py-1 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Rank</span>
                  <span className="text-sm font-bold text-slate-800 dark:text-slate-200">
                    #{result.rank}
                  </span>
                </div>
              )}
              <div className={`flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider ${
                isPass
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
              }`}>
                {isPass ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                <span>{isPass ? 'PASSED & PROMOTED' : 'NEEDS IMPROVEMENT (FAIL)'}</span>
              </div>
            </div>
          </div>

          {result.failedSubjects && result.failedSubjects.length > 0 && (
            <div className="mt-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
              <span className="font-bold">Failed in Subject(s): </span>
              {result.failedSubjects.join(', ')}
            </div>
          )}

          {/* Footer Remarks & Signature placeholders */}
          <div className="mt-12 pt-6 border-t border-slate-200 dark:border-slate-800 flex justify-between text-center text-xs text-slate-500">
            <div>
              <div className="w-36 border-b border-slate-300 dark:border-slate-700 pb-1 mb-1 font-semibold text-slate-700 dark:text-slate-300">
                Class Teacher
              </div>
              <span>Evaluated By</span>
            </div>
            <div>
              <div className="w-36 border-b border-slate-300 dark:border-slate-700 pb-1 mb-1 font-semibold text-slate-700 dark:text-slate-300">
                Examination Head
              </div>
              <span>Verified & Audited</span>
            </div>
            <div>
              <div className="w-36 border-b border-slate-300 dark:border-slate-700 pb-1 mb-1 font-semibold text-slate-700 dark:text-slate-300">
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
