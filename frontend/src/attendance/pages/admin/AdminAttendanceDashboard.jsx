import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import api from '../../../services/api';
import {
  Users,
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
  AlertTriangle,
  Target,
  Award,
  TrendingDown,
  Building2,
  BookOpen,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useAttendance, useStudents, useTeachers, useClasses } from '../../../hooks/index.mjs';
import { AttendanceSummaryCards } from '../../components/AttendanceSummaryCards';
import AttendanceCharts from '../../components/AttendanceCharts';
import AdminAttendanceInsights from '../../components/AdminAttendanceInsights';
import { AttendanceCalendar } from '../../components/AttendanceCalendar';
import { AttendanceTable } from '../../components/AttendanceTable';
import { AttendanceExportButtons } from '../../components/AttendanceExportButtons';
import { formatCurrency, formatDateForDisplay, getPaymentMethodLabel } from '../../../services/feeCalculation';
import StatusBadge from '../../../components/StatusBadge';
import LoadingSpinner from '../../../components/LoadingSpinner.jsx';
import {
  PageHeader,
  Card,
  CardHeader,
  StatCard,
  EmptyState,
  InlineError,
  Spinner,
  Badge,
} from '../../../components/erp/ErpUI';

const fmt = (n) => `â‚¹${Number(n || 0).toLocaleString('en-IN')}`;

export default function AdminAttendanceDashboard() {
  const { user } = useAuth();
  const [error, setError] = useState('');
  const [analyticsFilters, setAnalyticsFilters] = useState({ fromDate: '', toDate: '', classId: '', sectionId: '', sessionId: '', studentId: '' });

  // Fetch data using React Query hooks
  const attendanceQuery = useQuery({
    queryKey: ['attendance', 'admin', 'dashboard', 'all'],
    queryFn: async () => {
      const data = [];
      let page = 1;
      let totalPages = 1;
      do {
        const response = await api.get('/attendance', { params: { page, limit: 100 } });
        data.push(...(response.data.data || []));
        totalPages = response.data.pagination?.totalPages || 1;
        page += 1;
      } while (page <= totalPages);
      return data;
    },
  });
  const studentsQuery = useStudents({ status: 'active', limit: 1000 });
  const teachersQuery = useTeachers({ status: 'active', limit: 1000 });
  const classesQuery = useClasses({ isActive: 'true' });
  const { data: studentsRes } = studentsQuery;
  const { data: teachersRes } = teachersQuery;
  const { data: classesRes } = classesQuery;

  const attendanceData = attendanceQuery.data || [];
  const studentsData = studentsRes?.data || [];
  const teachersData = teachersRes?.data || [];
  const classesData = classesRes?.data || [];
  const identifier = value => String(value?._id || value?.id || value || '');
  const filteredAttendance = attendanceData.filter(item => (!analyticsFilters.fromDate || item.date >= analyticsFilters.fromDate) && (!analyticsFilters.toDate || item.date <= analyticsFilters.toDate) && (!analyticsFilters.classId || identifier(item.classId) === analyticsFilters.classId) && (!analyticsFilters.sectionId || identifier(item.sectionId) === analyticsFilters.sectionId) && (!analyticsFilters.sessionId || identifier(item.sessionId) === analyticsFilters.sessionId)).map(item => analyticsFilters.studentId ? { ...item, records: (item.records || []).filter(record => identifier(record.studentId) === analyticsFilters.studentId) } : item).filter(item => (item.records || []).length);
  const sectionOptions = [...new Map(attendanceData.filter(item => !analyticsFilters.classId || identifier(item.classId) === analyticsFilters.classId).filter(item => item.sectionId).map(item => [identifier(item.sectionId), item.sectionName || identifier(item.sectionId)])).entries()];
  const sessionOptions = [...new Map(attendanceData.filter(item => item.sessionId).map(item => [identifier(item.sessionId), item.sessionId?.name || identifier(item.sessionId)])).entries()];

  // Calculate today's attendance
  const today = new Date().toLocaleDateString('en-CA');
  const todayAttendance = attendanceData.filter((a) => a.date === today);

  let todayPresent = 0;
  let todayAbsent = 0;
  let todayLate = 0;
  let todayLeave = 0;
  let todayHalfDay = 0;

  if (todayAttendance.length > 0) {
    for (const att of todayAttendance) {
      for (const rec of att.records || []) {
        if (rec.status === 'PRESENT') todayPresent++;
        else if (rec.status === 'ABSENT') todayAbsent++;
        else if (rec.status === 'LATE') todayLate++;
        else if (rec.status === 'LEAVE') todayLeave++;
        else if (rec.status === 'HALF_DAY') todayHalfDay++;
      }
    }
  }

  // Count total active students
  const totalStudents = studentsData.filter((s) => s.status === 'active').length;

  const stats = {
    totalStudents: totalStudents,
    totalTeachers: teachersData.filter((t) => t.status === 'active').length,
    totalClasses: classesData.filter((c) => c.isActive).length,
    todayPresent,
    todayAbsent,
    todayLate,
    pendingAttendance: 0,
    attendancePercentage: 0,
    attendanceData: attendanceData,
    studentsData: studentsData,
    teachersData: teachersData,
    classesData: classesData,
  };

  const queries = [attendanceQuery, studentsQuery, teachersQuery, classesQuery];
  const isLoading = queries.some(query => query.isLoading);
  const queryError = queries.find(query => query.isError)?.error;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <Spinner label="Loading attendance dashboard..." />
      </div>
    );
  }

  if (queryError) return <div role="alert" className="erp-card p-4"><p>Unable to load the attendance dashboard: {queryError.message}</p><button className="erp-btn erp-btn-primary mt-3" onClick={() => queries.forEach(query => query.refetch())}>Retry</button></div>;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        folio="01"
        eyebrow="Administration"
        title="Admin Attendance Dashboard"
        description="System-wide attendance monitoring and analytics"
        actions={
          <Link to="/admin/attendance/reports" className="erp-btn erp-btn-primary">
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Reports</span>
          </Link>
        }
      />

      {error && <InlineError>{error}</InlineError>}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        <StatCard label="Total Students" value={stats?.totalStudents ?? 0} accent="pine" />
        <StatCard label="Total Teachers" value={stats?.totalTeachers ?? 0} accent="pine" />
        <StatCard label="Total Classes" value={stats?.totalClasses ?? 0} accent="pine" />
        <StatCard label="Present Today" value={stats?.todayPresent ?? 0} accent="positive" icon={CheckCircle2} />
        <StatCard label="Absent Today" value={stats?.todayAbsent ?? 0} accent="negative" icon={AlertCircle} />
        <StatCard label="Late Today" value={stats?.todayLate ?? 0} accent="warning" icon={Clock} />
        <StatCard label="Leave Today" value={todayLeave} accent="pine" />
        <StatCard label="Half Day Today" value={todayHalfDay} accent="pine" />
      </div>

      <div className="erp-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <label className="text-sm">From date<input aria-label="From date" className="erp-input w-full mt-1" type="date" value={analyticsFilters.fromDate} onChange={e => setAnalyticsFilters(f => ({ ...f, fromDate: e.target.value }))} /></label>
        <label className="text-sm">To date<input aria-label="To date" className="erp-input w-full mt-1" type="date" value={analyticsFilters.toDate} onChange={e => setAnalyticsFilters(f => ({ ...f, toDate: e.target.value }))} /></label>
        <label className="text-sm">Class<select className="erp-input w-full mt-1" value={analyticsFilters.classId} onChange={e => setAnalyticsFilters(f => ({ ...f, classId: e.target.value, sectionId: '' }))}><option value="">All classes</option>{classesData.map(c => <option key={identifier(c)} value={identifier(c)}>{c.name}</option>)}</select></label>
        <label className="text-sm">Section<select className="erp-input w-full mt-1" value={analyticsFilters.sectionId} onChange={e => setAnalyticsFilters(f => ({ ...f, sectionId: e.target.value }))}><option value="">All sections</option>{sectionOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label className="text-sm">Session<select className="erp-input w-full mt-1" value={analyticsFilters.sessionId} onChange={e => setAnalyticsFilters(f => ({ ...f, sessionId: e.target.value }))}><option value="">All sessions</option>{sessionOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label className="text-sm">Student<select className="erp-input w-full mt-1" value={analyticsFilters.studentId} onChange={e => setAnalyticsFilters(f => ({ ...f, studentId: e.target.value }))}><option value="">All students</option>{studentsData.map(student => <option key={identifier(student)} value={identifier(student)}>{student.fullName} {student.rollNumber ? `(${student.rollNumber})` : ''}</option>)}</select></label>
      </div>
      <AttendanceCharts documents={filteredAttendance} />
      <AdminAttendanceInsights documents={filteredAttendance} todayDocuments={todayAttendance} students={studentsData} teachers={teachersData} />

      {/* Today's Attendance Overview */}
      <Card>
        <CardHeader title="Today's Attendance Overview" />
        <div className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
            <div className="erp-card" style={{ background: 'var(--e-positive-soft)', borderColor: 'var(--e-positive)' }}>
              <p className="erp-stat-label">Present Today</p>
              <p className="erp-stat-value" style={{ color: 'var(--e-positive)' }}>{stats?.todayPresent ?? 0}</p>
            </div>
            <div className="erp-card" style={{ background: 'var(--e-negative-soft)', borderColor: 'var(--e-negative)' }}>
              <p className="erp-stat-label">Absent Today</p>
              <p className="erp-stat-value" style={{ color: 'var(--e-negative)' }}>{stats?.todayAbsent ?? 0}</p>
            </div>
            <div className="erp-card" style={{ background: 'var(--e-warning-soft)', borderColor: 'var(--e-warning)' }}>
              <p className="erp-stat-label">Late Today</p>
              <p className="erp-stat-value" style={{ color: 'var(--e-warning)' }}>{stats?.todayLate ?? 0}</p>
            </div>
          </div>

          <div className="erp-card" style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }}>
            <h3 className="erp-section-title mb-3">Attendance by Class (Today)</h3>
            <div className="overflow-x-auto">
              <table className="erp-table w-full">
                <thead>
                  <tr>
                    <th>Class</th>
                    <th>Section</th>
                    <th className="text-right">Present</th>
                    <th className="text-right">Absent</th>
                    <th className="text-right">Late</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {todayAttendance.length ? todayAttendance.map(att => <tr key={att.id || att._id}>
                    <td>{att.className || String(att.classId || 'â€”')}</td>
                    <td>{att.sectionName || 'â€”'}</td>
                    <td className="text-right">{(att.records || []).filter(r => r.status === 'PRESENT').length}</td>
                    <td className="text-right">{(att.records || []).filter(r => r.status === 'ABSENT').length}</td>
                    <td className="text-right">{(att.records || []).filter(r => r.status === 'LATE').length}</td>
                    <td>Submitted</td>
                  </tr>) : <tr><td colSpan="6" className="text-center py-4"><EmptyState title="No attendance submitted today" icon={Calendar} /></td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </Card>

      {/* Quick Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="erp-icon-btn" style={{ background: 'var(--e-positive-soft)', color: 'var(--e-positive)' }}>
              <TrendingUp className="w-6 h-6" />
            </div>
            <div>
              <p className="erp-stat-label">Total Students</p>
              <p className="erp-stat-value">{stats?.totalStudents ?? 0}</p>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="erp-icon-btn" style={{ background: 'var(--e-warning-soft)', color: 'var(--e-warning)' }}>
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <p className="erp-stat-label">Teachers Needing Attendance</p>
              <p className="erp-stat-value" style={{ color: 'var(--e-warning)' }}>--</p>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="erp-icon-btn" style={{ background: 'var(--e-positive-soft)', color: 'var(--e-positive)' }}>
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <p className="erp-stat-label">Teachers On Track</p>
              <p className="erp-stat-value" style={{ color: 'var(--e-positive)' }}>--</p>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="erp-icon-btn" style={{ background: 'var(--e-negative-soft)', color: 'var(--e-negative)' }}>
              <AlertCircle className="w-6 h-6" />
            </div>
            <div>
              <p className="erp-stat-label">Missing Submissions</p>
              <p className="erp-stat-value" style={{ color: 'var(--e-negative)' }}>--</p>
            </div>
          </div>
        </Card>
      </div>

      {/* Quick Links */}
      <Card className="p-4">
        <h3 className="erp-section-title flex items-center gap-2 mb-3">
          <Target className="w-4 h-4" style={{ color: 'var(--e-pine)' }} />
          Quick Actions
        </h3>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/attendance/reports" className="erp-btn erp-btn-primary">
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Attendance Reports</span>
          </Link>
          <Link to="/admin/attendance/history" className="erp-btn erp-btn-ghost">
            <FileText className="w-3.5 h-3.5" />
            <span>History</span>
          </Link>
          <Link to="/admin/attendance/mark" className="erp-btn erp-btn-primary">
            <Calendar className="w-3.5 h-3.5" />
            <span>Mark Attendance</span>
          </Link>
        </div>
      </Card>
    </div>
  );
}
