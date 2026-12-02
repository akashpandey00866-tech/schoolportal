import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import {
  BookOpen,
  ClipboardList,
  FileCheck2,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Award
} from 'lucide-react';

export default function TeacherDashboard() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadStats() {
      try {
        setLoading(true);
        const res = await api.get('/dashboard/stats');
        if (res.data.success) setStats(res.data.data);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    loadStats();
  }, []);

  if (loading) {
    return <div className="p-8 text-center text-slate-400">Loading teacher dashboard...</div>;
  }

  const statCards = [
    { title: 'Assigned Classes', value: stats?.assignedClassesCount ?? 0, icon: BookOpen, color: 'text-indigo-600', bg: 'bg-indigo-50 dark:bg-indigo-950/40', link: '/teacher/marks-entry' },
    { title: 'Assigned Students', value: stats?.assignedStudentsCount ?? 0, icon: FileCheck2, color: 'text-emerald-600', bg: 'bg-emerald-50 dark:bg-emerald-950/40', link: '/teacher/marks-entry' },
    { title: 'Submitted to Admin', value: stats?.submittedResults ?? 0, icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50 dark:bg-amber-950/40', link: '/teacher/results' },
    { title: 'Rejected / Needs Fix', value: stats?.rejectedResults ?? 0, icon: AlertTriangle, color: 'text-rose-600', bg: 'bg-rose-50 dark:bg-rose-950/40', link: '/teacher/results' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center space-x-2">
            <BookOpen className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
            <span>Faculty Desk & Evaluation Portal</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Enter assessments for assigned classes, calculate term results, submit to administration, and propose student promotions
          </p>
        </div>

        <Link
          to="/teacher/marks-entry"
          className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs transition"
        >
          <ClipboardList className="w-4 h-4" />
          <span>Open Marks Entry Sheet</span>
        </Link>
      </div>

      {/* Rejection Alert Banner if rejected results exist */}
      {stats?.rejectedResults > 0 && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 flex items-start space-x-3">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-xs font-bold text-rose-800 dark:text-rose-200">
              Action Required: {stats.rejectedResults} Student Result(s) Rejected by Admin
            </h3>
            <p className="text-xs text-rose-700 dark:text-rose-300 mt-0.5">
              The administration requested corrections on submitted evaluation records. Review feedback, correct marks, and resubmit.
            </p>
            <Link
              to="/teacher/results"
              className="inline-block mt-2 text-xs font-bold text-rose-800 dark:text-rose-200 underline"
            >
              View Rejected Results & Feedback &rarr;
            </Link>
          </div>
        </div>
      )}

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((c, i) => {
          const Icon = c.icon;
          return (
            <Link
              key={i}
              to={c.link}
              className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-xs hover:border-emerald-300 dark:hover:border-emerald-700 transition block"
            >
              <div className="flex items-center justify-between">
                <div className={`p-2.5 rounded-lg ${c.bg} ${c.color}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <ArrowUpRight className="w-4 h-4 text-slate-300" />
              </div>
              <p className="mt-3 text-xs font-medium text-slate-500 dark:text-slate-400">
                {c.title}
              </p>
              <h3 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
                {c.value}
              </h3>
            </Link>
          );
        })}
      </div>

      {/* Quick Action Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <div>
            <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-3">
              <ClipboardList className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">
              Tabular Marks Entry
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Select class cohort, enter periodic tests (ST1, ST2, ST3), practical marks, or absent status in a high-speed matrix.
            </p>
          </div>
          <Link
            to="/teacher/marks-entry"
            className="mt-4 inline-flex items-center text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
          >
            Enter Marks &rarr;
          </Link>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <div>
            <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-3">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">
              Submission & Review Desk
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Run automatic result calculations, review subject pass/fail ratios, and submit results to the principal for verification.
            </p>
          </div>
          <Link
            to="/teacher/results"
            className="mt-4 inline-flex items-center text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline"
          >
            Review Class Results &rarr;
          </Link>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <div>
            <div className="w-9 h-9 rounded-lg bg-purple-50 dark:bg-purple-950 text-purple-600 dark:text-purple-400 flex items-center justify-center mb-3">
              <ArrowUpRight className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">
              Student Promotion Requests
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Submit batch promotion requests for students who cleared annual academic examinations into subsequent grade levels.
            </p>
          </div>
          <Link
            to="/teacher/promotions"
            className="mt-4 inline-flex items-center text-xs font-bold text-purple-600 dark:text-purple-400 hover:underline"
          >
            Request Promotions &rarr;
          </Link>
        </div>
      </div>
    </div>
  );
}
