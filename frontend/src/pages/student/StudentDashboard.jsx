import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import StatusBadge from '../../components/StatusBadge';
import { generateMarksheetPDF } from '../../services/pdfService';
import MarksheetModal from '../../components/MarksheetModal';
import {
  GraduationCap,
  Award,
  Download,
  Printer,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Eye,
  FileText
} from 'lucide-react';

export default function StudentDashboard() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [results, setResults] = useState([]);
  const [schoolSettings, setSchoolSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [previewResult, setPreviewResult] = useState(null);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        // Student can only see their own published results
        const [resRes, setRes, meRes] = await Promise.all([
          api.get('/results'),
          api.get('/settings'),
          api.get('/auth/me')
        ]);

        if (resRes.data.success) setResults(resRes.data.data);
        if (setRes.data.success) setSchoolSettings(setRes.data.data);
        if (meRes.data.success && meRes.data.user.linkedProfile) {
          setProfile(meRes.data.user.linkedProfile);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const latestResult = results[0] || null;
  const isPass = latestResult?.overallStatus === 'PASS';

  if (loading) {
    return <div className="p-8 text-center text-slate-400">Loading your student dashboard...</div>;
  }

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Student Profile Card Header */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center space-x-4">
          <div className="w-14 h-14 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-bold text-xl shadow-md">
            <GraduationCap className="w-8 h-8" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                {profile?.fullName || user?.name || 'Enrolled Student'}
              </h1>
              <StatusBadge status="ACTIVE" />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mt-1">
              <span>Enrollment: <strong className="font-mono text-slate-700 dark:text-slate-300">{profile?.enrollmentNumber || 'ENR-2025'}</strong></span>
              <span>&bull;</span>
              <span>Roll No: <strong className="text-slate-700 dark:text-slate-300">{profile?.rollNumber || '1'}</strong></span>
              <span>&bull;</span>
              <span>Class: <strong className="text-slate-700 dark:text-slate-300">{profile?.currentClassId?.replace('class_', 'Class ') || 'Class 10'}</strong></span>
              <span>&bull;</span>
              <span>Section: <strong className="text-slate-700 dark:text-slate-300">{profile?.currentSectionId?.replace(/.*_/, '') || 'A'}</strong></span>
            </div>
          </div>
        </div>

        {latestResult && (
          <div className="flex items-center space-x-2">
            <button
              onClick={() => generateMarksheetPDF(latestResult, schoolSettings, false)}
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF Marksheet</span>
            </button>
            <button
              onClick={() => generateMarksheetPDF(latestResult, schoolSettings, true)}
              className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          </div>
        )}
      </div>

      {/* Latest Published Performance Highlights */}
      {latestResult ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center space-x-2">
                <Award className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <span>Published Academic Marksheet</span>
              </h2>
              <p className="text-xs text-slate-400">
                Official statement published on {new Date(latestResult.publishedAt || Date.now()).toLocaleDateString('en-GB')}
              </p>
            </div>

            <div className="flex items-center space-x-3">
              <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                isPass
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
              }`}>
                {isPass ? 'QUALIFIED / PASSED' : 'FAILED / NEEDS IMPROVEMENT'}
              </span>
            </div>
          </div>

          {/* Metric cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              <span className="text-xs text-slate-400 font-medium">Grand Score</span>
              <p className="text-xl font-black text-slate-900 dark:text-white mt-1">
                {latestResult.grandTotalObtained}
                <span className="text-xs font-normal text-slate-500"> / {latestResult.grandTotalMax}</span>
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              <span className="text-xs text-slate-400 font-medium">Percentage</span>
              <p className="text-xl font-black font-mono text-indigo-600 dark:text-indigo-400 mt-1">
                {latestResult.percentage}%
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              <span className="text-xs text-slate-400 font-medium">Overall Grade</span>
              <p className="text-xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
                {latestResult.grade}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              <span className="text-xs text-slate-400 font-medium">Class Rank</span>
              <p className="text-xl font-black text-slate-900 dark:text-white mt-1">
                {latestResult.rank ? `#${latestResult.rank}` : 'N/A'}
              </p>
            </div>
          </div>

          {/* Subject Breakdown */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-semibold uppercase">
                <tr>
                  <th className="py-2.5 px-3">Subject Name</th>
                  <th className="py-2.5 px-2 text-center">ST1 (20)</th>
                  <th className="py-2.5 px-2 text-center">ST2 (20)</th>
                  <th className="py-2.5 px-2 text-center">ST3 (20)</th>
                  <th className="py-2.5 px-2 text-center">Final (80)</th>
                  <th className="py-2.5 px-2 text-center">Practical (20)</th>
                  <th className="py-2.5 px-3 text-center">Total Marks</th>
                  <th className="py-2.5 px-2 text-center">Grade</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(latestResult.subjectResults || []).map((sub, i) => (
                  <tr key={i} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
                      {sub.subjectName}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono">{sub.st1Marks ?? '-'}</td>
                    <td className="py-2.5 px-2 text-center font-mono">{sub.st2Marks ?? '-'}</td>
                    <td className="py-2.5 px-2 text-center font-mono">{sub.st3Marks ?? '-'}</td>
                    <td className="py-2.5 px-2 text-center font-mono">{sub.finalTheoryMarks ?? '-'}</td>
                    <td className="py-2.5 px-2 text-center font-mono">{sub.practicalMarks ?? '-'}</td>
                    <td className="py-2.5 px-3 text-center font-bold text-slate-900 dark:text-white">
                      {sub.obtainedTotal} <span className="text-[10px] text-slate-400 font-normal">/ {sub.maxTotal}</span>
                    </td>
                    <td className="py-2.5 px-2 text-center font-bold text-indigo-600 dark:text-indigo-400">
                      {sub.grade}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        sub.status === 'PASS'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-400'
                      }`}>
                        {sub.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              onClick={() => setPreviewResult(latestResult)}
              className="inline-flex items-center space-x-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              <Eye className="w-4 h-4" />
              <span>Open Marksheet Modal & Verified View</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center space-y-3">
          <Award className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto" />
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
            No Published Results Yet
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Your assessments are currently being compiled or reviewed by the faculty. Once officially published by the administration, your marksheet will appear here for download.
          </p>
        </div>
      )}

      {/* Marksheet Modal Preview */}
      <MarksheetModal
        isOpen={Boolean(previewResult)}
        result={previewResult}
        schoolSettings={schoolSettings}
        onClose={() => setPreviewResult(null)}
      />
    </div>
  );
}
