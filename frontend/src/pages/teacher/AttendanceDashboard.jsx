import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  BookOpen,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Clock,
  ArrowRight,
  TrendingUp,
  Search,
  Filter,
  Download,
  RefreshCw,
  FileText,
  BarChart3,
} from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDateForDisplay, getPaymentMethodLabel } from '../../services/feeCalculation';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner.jsx';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

const STATUS_COLORS = {
  PRESENT: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400',
  ABSENT: 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400',
  LATE: 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
  HALF_DAY: 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400',
  LEAVE: 'bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400',
  EXCUSED: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400',
};

export default function AttendanceDashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function loadStats() {
      try {
        setLoading(true);
        setError('');
        const res = await api.get('/attendance/dashboard/stats');
        if (!cancelled && res.data?.success) {
          setStats(res.data.data);
        }
      } catch (err) {
        if (!cancelled) setError(err.response?.data?.message || 'Failed to load dashboard stats.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadStats();
    return () => { cancelled = true; };
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Calendar className="w-5 h-5 text-emerald-600" />
            <span>Attendance Dashboard</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Overview of attendance for your assigned classes and sections
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/teacher/attendance/history" className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium flex items-center gap-1">
            <FileText className="w-3.5 h-3.5" /> History
          </Link>
          <Link to="/teacher/attendance/reports" className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium flex items-center gap-1">
            <BarChart3 className="w-3.5 h-3.5" /> Reports
          </Link>
          <Link to="/teacher/attendance/mark" className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition">
            <Calendar className="w-3.5 h-3.5" />
            <span>Mark Attendance</span>
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <p className="text-[11px] text-slate-500">Assigned Classes</p>
          <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{stats?.assignedClasses?.length ?? 0}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <p className="text-[11px] text-slate-500">Total Students</p>
          <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{stats?.totalStudents ?? 0}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <p className="text-[11px] text-slate-500">Today's Attendance</p>
          <p className="text-base font-bold text-emerald-600 mt-0.5">{stats?.todayPresent ?? 0} / {stats?.totalStudents ?? 0}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <p className="text-[11px] text-slate-500">Present Today</p>
          <p className="text-base font-bold text-emerald-600 mt-0.5">{stats?.todayPresent ?? 0}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <p className="text-[11px] text-slate-500">Absent Today</p>
          <p className="text-base font-bold text-rose-600 mt-0.5">{stats?.todayAbsent ?? 0}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <p className="text-[11px] text-slate-500">Attendance %</p>
          <p className={`text-base font-bold mt-0.5 ${(stats?.attendancePercentage ?? 0) >= 75 ? 'text-emerald-600' : 'text-amber-600'}`}>
            {stats?.attendancePercentage ?? 0}%
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <p className="text-[11px] text-slate-500">Pending Classes</p>
          <p className="text-base font-bold text-amber-600 mt-0.5">{stats?.pendingAttendance ?? 0}</p>
        </div>
      </div>

      {/* Today's Classes Overview */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-white">Today's Classes & Attendance</h2>
          {stats?.todayAttendance?.length > 0 && (
            <span className="text-xs text-slate-500">{stats.todayAttendance.length} class(es) marked today</span>
          )}
        </div>
        {stats?.todayAttendance?.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 uppercase text-[10px] border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 text-left">Class / Section</th>
                  <th className="px-4 py-3 text-left">Total Students</th>
                  <th className="px-4 py-3 text-right">Present</th>
                  <th className="px-4 py-3 text-right">Absent</th>
                  <th className="px-4 py-3 text-right">Late</th>
                  <th className="px-4 py-3 text-left">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {stats.todayAttendance.map((att, idx) => (
                  <tr key={idx} className="border-b border-slate-50 dark:border-slate-800/50 hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-800 dark:text-slate-200">
                        {att.className || att.classId}
                        {att.sectionName && <span className="text-slate-400 ml-1">- {att.sectionName}</span>}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      {att.records?.length ?? 0}
                    </td>
                    <td className="px-4 py-3 text-right text-emerald-600 font-semibold">
                      {att.records?.filter(r => ['PRESENT', 'LATE', 'HALF_DAY'].includes(r.status)).length ?? 0}
                    </td>
                    <td className="px-4 py-3 text-right text-rose-600 font-semibold">
                      {att.records?.filter(r => r.status === 'ABSENT').length ?? 0}
                    </td>
                    <td className="px-4 py-3 text-right text-amber-600 font-semibold">
                      {att.records?.filter(r => r.status === 'LATE').length ?? 0}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${att.records?.some(r => r.status === 'ABSENT') ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>
                        {att.records?.some(r => r.status === 'ABSENT') ? 'Partial' : 'Complete'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-8 text-center text-xs text-slate-400">
            No attendance marked for today's classes yet.
          </div>
        )}
      </div>

      {/* Assigned Classes Quick View */}
      {stats?.assignedClasses?.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-white">Assigned Classes</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 uppercase text-[10px] border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 text-left">Class</th>
                  <th className="px-4 py-3 text-left">Section</th>
                  <th className="px-4 py-3 text-left">Subject</th>
                  <th className="px-4 py-3 text-left">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {stats.assignedClasses.slice(0, 10).map((ac, idx) => (
                  <tr key={idx} className="border-b border-slate-50 dark:border-slate-800/50 hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-200">{ac.className || ac.classId}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{ac.sectionName || ac.sectionId || '—'}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{ac.subjectName || ac.subjectId || '—'}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${ac.isClassTeacher ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                        {ac.isClassTeacher ? 'Class Teacher' : 'Subject Teacher'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}