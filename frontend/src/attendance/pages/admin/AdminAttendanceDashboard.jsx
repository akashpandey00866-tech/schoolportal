import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { 
  Users, Calendar, CheckCircle2, AlertCircle, Clock, ArrowRight, TrendingUp, 
  Search, Filter, Download, RefreshCw, FileText, BarChart3, AlertTriangle, 
  Target, Award, TrendingDown, Building2, BookOpen
} from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import { AttendanceSummaryCards } from '../../components/AttendanceSummaryCards';
import { AttendanceCalendar } from '../../components/AttendanceCalendar';
import { AttendanceTable } from '../../components/AttendanceTable';
import { AttendanceExportButtons } from '../../components/AttendanceExportButtons';
import { formatCurrency, formatDateForDisplay, getPaymentMethodLabel } from '../../../services/feeCalculation';
import StatusBadge from '../../../components/StatusBadge';
import LoadingSpinner from '../../../components/LoadingSpinner.jsx';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export default function AdminAttendanceDashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    loadStats();
  }, []);

  const loadStats = async () => {
    try {
      setLoading(true);
      setError('');
      // We'll fetch data from multiple endpoints to build the admin dashboard
      const [attendanceRes, studentsRes, teachersRes, classesRes] = await Promise.allSettled([
        api.get('/attendance', { params: { limit: 1000 } }),
        api.get('/students', { params: { status: 'active', limit: 1000 } }),
        api.get('/teachers', { params: { status: 'active', limit: 1000 } }),
        api.get('/classes', { params: { isActive: 'true' } }),
      ]);

      const attendanceData = attendanceRes.status === 'fulfilled' && attendanceRes.value.data?.success 
        ? attendanceRes.value.data.data || [] : [];
      const studentsData = studentsRes.status === 'fulfilled' && studentsRes.value.data?.success 
        ? studentsRes.value.data.data || [] : [];
      const teachersData = teachersRes.status === 'fulfilled' && teachersRes.value.data?.success 
        ? teachersRes.value.data.data || [] : [];
      const classesData = classesRes.status === 'fulfilled' && classesRes.value.data?.success 
        ? classesRes.value.data.data || [] : [];

      // Calculate today's attendance
      const today = new Date().toISOString().split('T')[0];
      const todayAttendance = attendanceData.filter(a => a.date === today);
      
      let totalStudents = 0;
      let todayPresent = 0;
      let todayAbsent = 0;
      let todayLate = 0;
      let pendingAttendance = 0;

      if (todayAttendance.length > 0) {
        for (const att of todayAttendance) {
          for (const rec of att.records || []) {
            if (['PRESENT', 'LATE', 'HALF_DAY'].includes(rec.status)) todayPresent++;
            else if (rec.status === 'ABSENT') todayAbsent++;
            else if (rec.status === 'LATE') todayLate++;
          }
        }
      }

      // Count pending attendance (classes without attendance marked today)
      const classSections = new Set();
      attendanceData.forEach(a => {
        if (a.date === today) {
          classSections.add(`${a.classId}-${a.sectionId || 'none'}`);
        }
      });
      
      // Count total active students
      totalStudents = studentsData.filter(s => s.status === 'active').length;

      setStats({
        totalStudents: studentsData.filter(s => s.status === 'active').length,
        totalTeachers: teachersData.filter(t => t.status === 'active').length,
        totalClasses: classesData.filter(c => c.isActive).length,
        todayPresent,
        todayAbsent,
        todayLate,
        pendingAttendance: 0, // Would need class-section mapping to calculate properly
        attendancePercentage: 0,
        attendanceData: attendanceData,
        studentsData: studentsData,
        teachersData: teachersData,
        classesData: classesData,
      });
    } catch (error) {
      console.error('[AdminAttendanceDashboard] Error:', error);
      setError('Failed to load dashboard stats.');
    } finally {
      setLoading(false);
    }
  };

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
            <span>Admin Attendance Dashboard</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            System-wide attendance monitoring and analytics
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/teacher/attendance/reports" className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium flex items-center gap-1">
            <BarChart3 className="w-3.5 h-3.5" /> Reports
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
          <p className="text-[11px] text-slate-500">Total Students</p>
          <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{stats?.totalStudents ?? 0}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <p className="text-[11px] text-slate-500">Total Teachers</p>
          <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{stats?.totalTeachers ?? 0}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <p className="text-[11px] text-slate-500">Total Classes</p>
          <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{stats?.totalClasses ?? 0}</p>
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
          <p className="text-[11px] text-slate-500">Late Today</p>
          <p className="text-base font-bold text-amber-600 mt-0.5">{stats?.todayLate ?? 0}</p>
        </div>
      </div>

      {/* Today's Attendance Overview */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-white">Today's Attendance Overview</h2>
        </div>
        <div className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
            <div className="bg-emerald-50 dark:bg-emerald-950/40 rounded-xl p-4">
              <p className="text-xs text-emerald-700 dark:text-emerald-400">Present Today</p>
              <p className="text-2xl font-bold text-emerald-600">{stats?.todayPresent ?? 0}</p>
            </div>
            <div className="bg-rose-50 dark:bg-rose-950/40 rounded-xl p-4">
              <p className="text-xs text-rose-700 dark:text-rose-400">Absent Today</p>
              <p className="text-2xl font-bold text-rose-600">{stats?.todayAbsent ?? 0}</p>
            </div>
            <div className="bg-amber-50 dark:bg-amber-950/40 rounded-xl p-4">
              <p className="text-xs text-amber-700 dark:text-amber-400">Late Today</p>
              <p className="text-2xl font-bold text-amber-600">{stats?.todayLate ?? 0}</p>
            </div>
          </div>
          
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-white mb-3">Attendance by Class (Today)</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 uppercase text-[10px] border-b border-slate-100 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3 text-left">Class</th>
                    <th className="px-4 py-3 text-left">Section</th>
                    <th className="px-4 py-3 text-right">Present</th>
                    <th className="px-4 py-3 text-right">Absent</th>
                    <th className="px-4 py-3 text-right">Late</th>
                    <th className="px-4 py-3 text-left">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {/* Would need to fetch today's class attendance */}
                  <tr>
                    <td className="px-4 py-4 text-center text-slate-400" colSpan="6">
                      Select a date to view class-wise attendance
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-emerald-100 dark:bg-emerald-950/40 rounded-xl">
              <TrendingUp className="w-6 h-6 text-emerald-600" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Total Students</p>
              <p className="text-xl font-bold text-slate-900 dark:text-white">{stats?.totalStudents ?? 0}</p>
            </div>
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-amber-100 dark:bg-amber-950/40 rounded-xl">
              <AlertTriangle className="w-6 h-6 text-amber-600" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Teachers Needing Attendance</p>
              <p className="text-xl font-bold text-amber-600">--</p>
            </div>
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-emerald-100 dark:bg-emerald-950/40 rounded-xl">
              <CheckCircle2 className="w-6 h-6 text-emerald-600" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Teachers On Track</p>
              <p className="text-xl font-bold text-emerald-600">--</p>
            </div>
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-rose-100 dark:bg-rose-950/40 rounded-xl">
              <AlertCircle className="w-6 h-6 text-rose-600" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Missing Submissions</p>
              <p className="text-xl font-bold text-rose-600">--</p>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Links */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-white mb-3 flex items-center gap-2">
          <Target className="w-4 h-4 text-emerald-600" />
          Quick Actions
        </h3>
        <div className="flex flex-wrap gap-2">
          <Link to="/teacher/attendance/reports" className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition">
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Attendance Reports</span>
          </Link>
          <Link to="/teacher/attendance/history" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800">
            <FileText className="w-3.5 h-3.5" /> History
          </Link>
          <Link to="/teacher/attendance/mark" className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition">
            <Calendar className="w-3.5 h-3.5" />
            <span>Mark Attendance</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

