import React from 'react';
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
  AlertTriangle,
  Target,
  Award,
  TrendingDown,
} from 'lucide-react';
import { useTeacherDashboardStats, useTeacherAssignedClasses } from '../../hooks/useAttendance';
import { useAuth } from '../../../context/AuthContext';
import { AttendanceSummaryCards } from '../../components/AttendanceSummaryCards';
import AttendanceCharts from '../../components/AttendanceCharts';
import { AttendanceCalendar } from '../../components/AttendanceCalendar';
import { AttendanceTable } from '../../components/AttendanceTable';
import { AttendanceExportButtons } from '../../components/AttendanceExportButtons';
import { formatCurrency, formatDateForDisplay, getPaymentMethodLabel, getPaymentStatusLabel, formatPaymentTimestamp, formatOrderCreatedTimestamp, getPaymentStatusStyles } from '../../../services/feeCalculation';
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

export default function TeacherAttendanceDashboard() {
  const { user } = useAuth();
  const { data: stats, isLoading, error, refetch } = useTeacherDashboardStats();
  const { data: assignedClasses } = useTeacherAssignedClasses();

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
        eyebrow="Teaching desk"
        title="Attendance Dashboard"
        description="Overview of attendance for your assigned classes and sections"
        actions={
          <>
            <Link to="/teacher/attendance/history" className="erp-btn erp-btn-ghost">
              <FileText className="w-3.5 h-3.5" />
              <span>History</span>
            </Link>
            <Link to="/teacher/attendance/reports" className="erp-btn erp-btn-primary">
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Reports</span>
            </Link>
            <Link to="/teacher/attendance/mark" className="erp-btn erp-btn-primary">
              <Calendar className="w-3.5 h-3.5" />
              <span>Mark Attendance</span>
            </Link>
          </>
        }
      />

      {error && <InlineError>{error.message || 'Unable to load attendance dashboard.'}</InlineError>}

      {/* Summary KPIs */}
      <AttendanceSummaryCards attendance={(stats?.todayAttendance || []).flatMap(item => item.records || [])} layout="grid" showPercentage={true} />
      <AttendanceCharts documents={stats?.todayAttendance || []} />

      {/* Today's Classes Overview */}
      <Card>
        <CardHeader
          title="Today's Classes &amp; Attendance"
          actions={
            stats?.todayAttendance?.length > 0 && (
              <span className="erp-stat-label">{stats.todayAttendance.length} class(es) marked today</span>
            )
          }
        />
        {stats?.todayAttendance?.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="erp-table w-full">
              <thead>
                <tr>
                  <th>Class / Section</th>
                  <th>Subject</th>
                  <th>Total Students</th>
                  <th className="text-right">Present</th>
                  <th className="text-right">Absent</th>
                  <th className="text-right">Late</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {stats.todayAttendance.map((att, idx) => (
                  <tr key={idx}>
                    <td>
                      <p className="font-medium" style={{ color: 'var(--e-ink)' }}>
                        {att.className || att.classId}
                        {att.sectionName && <span className="text-slate-400 ml-1">- {att.sectionName}</span>}
                      </p>
                      <p className="text-xs" style={{ color: 'var(--e-ink-muted)' }}>{att.subjectName || att.subjectId || 'General'}</p>
                    </td>
                    <td>{att.subjectName || 'General'}</td>
                    <td style={{ color: 'var(--e-ink-soft)' }}>{att.records?.length ?? 0}</td>
                    <td className="text-right font-semibold" style={{ color: 'var(--e-positive)' }}>
                      {att.records?.filter((r) => ['PRESENT', 'LATE', 'HALF_DAY'].includes(r.status)).length ?? 0}
                    </td>
                    <td className="text-right font-semibold" style={{ color: 'var(--e-negative)' }}>
                      {att.records?.filter((r) => r.status === 'ABSENT').length ?? 0}
                    </td>
                    <td className="text-right font-semibold" style={{ color: 'var(--e-warning)' }}>
                      {att.records?.filter((r) => r.status === 'LATE').length ?? 0}
                    </td>
                    <td>
                      <Badge tone={att.records?.some((r) => r.status === 'ABSENT') ? 'warning' : 'positive'}>
                        {att.records?.some((r) => r.status === 'ABSENT') ? 'Partial' : 'Complete'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-8 text-center text-xs" style={{ color: 'var(--e-ink-muted)' }}>
            <Calendar className="w-12 h-12 mx-auto mb-2" style={{ color: 'var(--e-ink-muted)' }} />
            <p>No attendance marked for today's classes yet.</p>
            <p className="text-xs mt-1">Click "Mark Attendance" to get started</p>
          </div>
        )}
      </Card>

      {/* Attendance Trends & Alerts */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="erp-icon-btn" style={{ background: 'var(--e-positive-soft)', color: 'var(--e-positive)' }}>
              <TrendingUp className="w-6 h-6" />
            </div>
            <div>
              <p className="erp-stat-label">Avg Attendance</p>
              <p className="erp-stat-value" style={{ color: 'var(--e-positive)' }}>{stats?.attendancePercentage ?? 0}%</p>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="erp-icon-btn" style={{ background: 'var(--e-warning-soft)', color: 'var(--e-warning)' }}>
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <p className="erp-stat-label">Pending Classes</p>
              <p className="erp-stat-value" style={{ color: 'var(--e-warning)' }}>{stats?.pendingAttendance ?? 0}</p>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="erp-icon-btn" style={{ background: 'var(--e-negative-soft)', color: 'var(--e-negative)' }}>
              <AlertCircle className="w-6 h-6" />
            </div>
            <div>
              <p className="erp-stat-label">Absent Today</p>
              <p className="erp-stat-value" style={{ color: 'var(--e-negative)' }}>{stats?.todayAbsent ?? 0}</p>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="erp-icon-btn" style={{ background: 'var(--e-positive-soft)', color: 'var(--e-positive)' }}>
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <p className="erp-stat-label">Present Today</p>
              <p className="erp-stat-value" style={{ color: 'var(--e-positive)' }}>{stats?.todayPresent ?? 0}</p>
            </div>
          </div>
        </Card>
      </div>

      {/* Quick Actions */}
      <Card className="p-4">
        <h3 className="erp-section-title flex items-center gap-2 mb-3">
          <Target className="w-4 h-4" style={{ color: 'var(--e-pine)' }} />
          Quick Actions
        </h3>
        <div className="flex flex-wrap gap-2">
          <Link to="/teacher/attendance/mark" className="erp-btn erp-btn-primary">
            <Calendar className="w-3.5 h-3.5" />
            <span>Mark Attendance</span>
          </Link>
          <Link to="/teacher/attendance/history" className="erp-btn erp-btn-ghost">
            <FileText className="w-3.5 h-3.5" />
            <span>History</span>
          </Link>
          <Link to="/teacher/attendance/reports" className="erp-btn erp-btn-primary">
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Reports</span>
          </Link>
        </div>
      </Card>

      {/* Assigned Classes Quick View */}
      {stats?.assignedClasses?.length > 0 && (
        <Card>
          <CardHeader title="Assigned Classes" />
          <div className="overflow-x-auto">
            <table className="erp-table w-full">
              <thead>
                <tr>
                  <th>Class</th>
                  <th>Section</th>
                  <th>Subject</th>
                  <th>Role</th>
                </tr>
              </thead>
              <tbody>
                {stats.assignedClasses.slice(0, 10).map((ac, idx) => (
                  <tr key={idx}>
                    <td className="font-medium" style={{ color: 'var(--e-ink)' }}>{ac.className || ac.classId}</td>
                    <td style={{ color: 'var(--e-ink-soft)' }}>{ac.sectionName || ac.sectionId || '&mdash;'}</td>
                    <td style={{ color: 'var(--e-ink-soft)' }}>{ac.subjectName || ac.subjectId || '&mdash;'}</td>
                    <td>
                      <Badge tone={ac.isClassTeacher ? 'positive' : 'neutral'}>
                        {ac.isClassTeacher ? 'Class Teacher' : 'Subject Teacher'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Attendance Calendar */}
      <Card className="p-4">
        <h3 className="erp-section-title flex items-center gap-2 mb-4">
          <Calendar className="w-4 h-4" style={{ color: 'var(--e-pine)' }} />
          <span>Attendance Calendar - {new Date().toLocaleString('en-IN', { month: 'long', year: 'numeric' })}</span>
        </h3>
        <AttendanceCalendar attendance={stats?.todayAttendance || []} mode="view" />
      </Card>
    </div>
  );
}
