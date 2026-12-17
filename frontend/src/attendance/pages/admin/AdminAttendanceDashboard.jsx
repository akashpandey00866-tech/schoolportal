import React, { useState } from 'react';
import { Link } from 'react-router-dom';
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

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export default function AdminAttendanceDashboard() {
  const { user } = useAuth();
  const [error, setError] = useState('');

  // Fetch data using React Query hooks
  const { data: attendanceRes } = useAttendance({ limit: 1000 });
  const { data: studentsRes } = useStudents({ status: 'active', limit: 1000 });
  const { data: teachersRes } = useTeachers({ status: 'active', limit: 1000 });
  const { data: classesRes } = useClasses({ isActive: 'true' });

  const attendanceData = attendanceRes?.data || [];
  const studentsData = studentsRes?.data || [];
  const teachersData = teachersRes?.data || [];
  const classesData = classesRes?.data || [];

  // Calculate today's attendance
  const today = new Date().toISOString().split('T')[0];
  const todayAttendance = attendanceData.filter((a) => a.date === today);

  let todayPresent = 0;
  let todayAbsent = 0;
  let todayLate = 0;

  if (todayAttendance.length > 0) {
    for (const att of todayAttendance) {
      for (const rec of att.records || []) {
        if (['PRESENT', 'LATE', 'HALF_DAY'].includes(rec.status)) todayPresent++;
        else if (rec.status === 'ABSENT') todayAbsent++;
        else if (rec.status === 'LATE') todayLate++;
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

  const isLoading = !attendanceRes || !studentsRes || !teachersRes || !classesRes;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <Spinner label="Loading attendance dashboard..." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        folio="01"
        eyebrow="Administration"
        title="Admin Attendance Dashboard"
        description="System-wide attendance monitoring and analytics"
        actions={
          <Link to="/teacher/attendance/reports" className="erp-btn erp-btn-primary">
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Reports</span>
          </Link>
        }
      />

      {error && <InlineError>{error}</InlineError>}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard label="Total Students" value={stats?.totalStudents ?? 0} accent="pine" />
        <StatCard label="Total Teachers" value={stats?.totalTeachers ?? 0} accent="pine" />
        <StatCard label="Total Classes" value={stats?.totalClasses ?? 0} accent="pine" />
        <StatCard label="Present Today" value={stats?.todayPresent ?? 0} accent="positive" icon={CheckCircle2} />
        <StatCard label="Absent Today" value={stats?.todayAbsent ?? 0} accent="negative" icon={AlertCircle} />
        <StatCard label="Late Today" value={stats?.todayLate ?? 0} accent="warning" icon={Clock} />
      </div>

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
                  <tr>
                    <td colSpan="6" className="text-center py-4">
                      <EmptyState title="Select a date to view class-wise attendance" icon={Calendar} />
                    </td>
                  </tr>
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
          <Link to="/teacher/attendance/reports" className="erp-btn erp-btn-primary">
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Attendance Reports</span>
          </Link>
          <Link to="/teacher/attendance/history" className="erp-btn erp-btn-ghost">
            <FileText className="w-3.5 h-3.5" />
            <span>History</span>
          </Link>
          <Link to="/teacher/attendance/mark" className="erp-btn erp-btn-primary">
            <Calendar className="w-3.5 h-3.5" />
            <span>Mark Attendance</span>
          </Link>
        </div>
      </Card>
    </div>
  );
}