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
import { AttendanceHeader, AttendanceMetric, AttendanceSectionHeading } from '../../components/AttendanceUI';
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

  const today = stats?.todayAttendance || [];
  return <div className="att-page">
    <AttendanceHeader eyebrow="Teacher workspace / Attendance" title="Attendance Dashboard" description="Your assigned classes and today's attendance, at a glance." actions={<><Link to="/teacher/attendance/history" className="att-btn"><FileText size={16} /> History</Link><Link to="/teacher/attendance/reports" className="att-btn"><BarChart3 size={16} /> Reports</Link><Link to="/teacher/attendance/mark" className="att-btn att-btn-primary"><Calendar size={16} /> Mark Attendance</Link></>} />
    {error && <div role="alert" className="att-banner">{error.message || 'Unable to load attendance dashboard.'}<button className="att-btn" onClick={() => refetch()}>Retry</button></div>}
    <div className="att-metrics">
      <AttendanceMetric label="Assigned classes" value={stats?.totalClasses ?? 0} detail="Your teaching schedule" icon={BookOpen} />
      <AttendanceMetric label="Present today" value={stats?.todayPresent ?? 0} detail="Present, late and half day" icon={CheckCircle2} tone="green" />
      <AttendanceMetric label="Absent today" value={stats?.todayAbsent ?? 0} detail="Marked absent" icon={AlertCircle} tone="red" />
      <AttendanceMetric label="Attendance" value={`${stats?.attendancePercentage ?? 0}%`} detail="Across marked records" icon={TrendingUp} />
    </div>
    <AttendanceCharts documents={today} />
    <section className="att-panel"><AttendanceSectionHeading eyebrow="Today's register" title="Your classes" description="Attendance recorded for your assigned classes and sections." action={<span className="att-badge">{today.length} marked</span>} />
      {today.length ? <div className="att-table-wrap"><table className="att-table"><thead><tr><th>Class / section</th><th>Students</th><th>Present</th><th>Absent</th><th>Late</th><th>Status</th></tr></thead><tbody>{today.map((att,idx) => <tr key={att.id || idx}><td><strong>{att.className || att.classId?.name || String(att.classId || 'Class')}</strong><small>{att.sectionName || att.sectionId?.name || 'General'}</small></td><td>{att.records?.length || 0}</td><td>{att.records?.filter(r => r.status === 'PRESENT').length || 0}</td><td>{att.records?.filter(r => r.status === 'ABSENT').length || 0}</td><td>{att.records?.filter(r => r.status === 'LATE').length || 0}</td><td><span className="att-badge">Submitted</span></td></tr>)}</tbody></table></div> : <div className="att-empty">No attendance marked for today's classes yet.</div>}
    </section>
    <div className="att-two-col">
      <section className="att-panel"><AttendanceSectionHeading eyebrow="Your teaching" title="Assigned classes" description="Classes and sections assigned to you." />{stats?.assignedClasses?.length ? <div className="att-table-wrap"><table className="att-table"><thead><tr><th>Class</th><th>Section</th><th>Subject</th></tr></thead><tbody>{stats.assignedClasses.map((ac,idx) => <tr key={idx}><td><strong>{ac.className || ac.classId}</strong></td><td>{ac.sectionName || ac.sectionId || '—'}</td><td>{ac.subjectName || ac.subjectId || 'General'}</td></tr>)}</tbody></table></div> : <div className="att-empty">No assigned classes found.</div>}</section>
      <section className="att-panel"><AttendanceSectionHeading eyebrow="This month" title="Attendance calendar" description="Your recent attendance activity." /><AttendanceCalendar attendance={today} mode="view" /></section>
    </div>
  </div>;
}
