import React from 'react';
import { academicName } from '../services/academicName';

const shown = value => value === null || value === undefined || value === '' ? '—' : String(value);
const populated = value => value && typeof value === 'object' ? value : null;

export default function StudentResultSheet({ result, schoolSettings = {} }) {
  if (!result) return null;
  const fields = [
    ['Student name', result.studentName], ['Enrollment no.', result.enrollmentNumber],
    ['Class', academicName(result.className, populated(result.classIdObj), populated(result.classId))], ['Section', academicName(result.sectionName, populated(result.sectionIdObj), populated(result.sectionId))],
    ['Roll number', result.rollNumber], ['Session', academicName(result.sessionName, populated(result.sessionIdObj), populated(result.sessionId))],
  ];
  const subjects = Array.isArray(result.subjectResults) ? result.subjectResults : [];
  return (
    <article aria-label="Academic marksheet" className="overflow-hidden rounded-2xl border border-neutral-400 bg-white text-black shadow-sm">
      <header className="border-b-2 border-black px-5 py-6 text-center sm:px-8">
        <p className="text-lg font-bold uppercase tracking-wide sm:text-xl">{schoolSettings.schoolName || 'Academic marksheet'}</p>
        {schoolSettings.address && <p className="mt-1 text-xs text-neutral-700">{schoolSettings.address}</p>}
        {(schoolSettings.affiliationCode || schoolSettings.schoolCode) && <p className="mt-1 text-xs text-neutral-700">{[schoolSettings.affiliationCode && `Affiliation: ${schoolSettings.affiliationCode}`, schoolSettings.schoolCode && `School code: ${schoolSettings.schoolCode}`].filter(Boolean).join(' · ')}</p>}
        <h2 className="mt-5 text-base font-bold uppercase tracking-wider">Academic Marksheet</h2>
        <p className="mt-1 text-xs text-neutral-600">{result.workflowStatus ? `Record status: ${result.workflowStatus}` : 'Published academic record'}</p>
      </header>
      <dl className="grid grid-cols-1 border-b border-neutral-400 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map(([label, value]) => <div key={label} className="border-b border-neutral-200 px-5 py-3 sm:border-r"><dt className="text-xs text-neutral-600">{label}</dt><dd className="mt-1 break-words text-sm font-semibold">{shown(value)}</dd></div>)}
      </dl>
      <div className="px-5 pt-6 sm:px-8">
        <h3 className="text-sm font-bold uppercase tracking-wide">Subject results</h3>
        <div className="mt-3 overflow-x-auto rounded-xl border border-neutral-400">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead><tr className="border-b-2 border-black">{['Subject', 'ST1 (20)', 'ST2 (20)', 'ST3 (20)', 'Final (80)', 'Practical (20)', 'Total', 'Max', 'Grade', 'Status'].map(label => <th key={label} scope="col" className="px-2 py-3 font-semibold">{label}</th>)}</tr></thead>
            <tbody>{subjects.length ? subjects.map((subject, index) => <tr key={`${shown(subject.subjectId?._id || subject.subjectId || subject.subjectName)}-${index}`} className="border-b border-neutral-300">
              <th scope="row" className="px-2 py-3 font-semibold">{shown(subject.subjectName || subject.name)}</th>
              {[subject.st1Marks, subject.st2Marks, subject.st3Marks, subject.finalTheoryMarks ?? subject.theoryMarks, subject.practicalMarks, subject.obtainedTotal, subject.maxTotal, subject.grade, subject.status].map((value, column) => <td key={column} className="px-2 py-3 tabular-nums">{shown(value)}</td>)}
            </tr>) : <tr><td colSpan="10" className="px-2 py-4 text-neutral-600">No subject results available.</td></tr>}</tbody>
          </table>
        </div>
      </div>
      <section aria-label="Result summary" className="px-5 py-6 sm:px-8">
        <h3 className="border-b-2 border-black pb-2 text-sm font-bold uppercase tracking-wide">Result summary</h3>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 rounded-xl border border-neutral-300 px-4 sm:grid-cols-5">
          {[
            ['Grand total', `${shown(result.grandTotalObtained)} / ${shown(result.grandTotalMax)}`],
            ['Percentage', result.percentage == null ? '—' : `${result.percentage}%`],
            ['Grade', shown(result.grade)], ['Result', shown(result.overallStatus)], ['Rank', result.rank == null ? '—' : `#${result.rank}`],
          ].map(([label, value]) => <div key={label} className="border-b border-neutral-200 py-3"><dt className="text-xs text-neutral-600">{label}</dt><dd className="mt-1 text-sm font-semibold tabular-nums">{value}</dd></div>)}
        </dl>
        {result.remarks && <p className="mt-4 border-b border-neutral-200 pb-3 text-xs"><strong>Remarks:</strong> {result.remarks}</p>}
        {Array.isArray(result.failedSubjects) && result.failedSubjects.length > 0 && <p className="mt-3 border-b border-neutral-200 pb-3 text-xs"><strong>Failed subjects:</strong> {result.failedSubjects.join(', ')}</p>}
      </section>
      <footer className="grid grid-cols-1 gap-8 px-8 pb-7 pt-8 text-center text-xs text-neutral-700 sm:grid-cols-3">
        {['Class Teacher', 'Examination Head', schoolSettings.principalName || 'Principal'].map(label => <div key={label} className="border-t border-neutral-500 pt-2">{label}</div>)}
      </footer>
    </article>
  );
}
