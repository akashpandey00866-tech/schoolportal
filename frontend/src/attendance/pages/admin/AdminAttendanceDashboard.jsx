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
import { useAttendance, useStudents, useTeachers, useClasses, useSessions } from '../../../hooks/index.mjs';
import { AttendanceSummaryCards } from '../../components/AttendanceSummaryCards';
import AttendanceCharts from '../../components/AttendanceCharts';
import AdminAttendanceInsights from '../../components/AdminAttendanceInsights';
import { AttendanceHeader, AttendanceMetric, AttendanceSectionHeading } from '../../components/AttendanceUI';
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
  const sessionsQuery = useSessions();
  const { data: studentsRes } = studentsQuery;
  const { data: teachersRes } = teachersQuery;
  const { data: classesRes } = classesQuery;

  const attendanceData = attendanceQuery.data || [];
  const studentsData = studentsRes?.data || [];
  const teachersData = teachersRes?.data || [];
  const classesData = classesRes?.data || [];
  const sessionsData = sessionsQuery.data?.data || [];
  const identifier = value => String(value?._id || value?.id || value || '');
  const filteredAttendance = attendanceData.filter(item => (!analyticsFilters.fromDate || item.date >= analyticsFilters.fromDate) && (!analyticsFilters.toDate || item.date <= analyticsFilters.toDate) && (!analyticsFilters.classId || identifier(item.classId) === analyticsFilters.classId) && (!analyticsFilters.sectionId || identifier(item.sectionId) === analyticsFilters.sectionId) && (!analyticsFilters.sessionId || identifier(item.sessionId) === analyticsFilters.sessionId)).map(item => analyticsFilters.studentId ? { ...item, records: (item.records || []).filter(record => identifier(record.studentId) === analyticsFilters.studentId) } : item).filter(item => (item.records || []).length);
  const sectionOptions = [...new Map(attendanceData.filter(item => !analyticsFilters.classId || identifier(item.classId) === analyticsFilters.classId).filter(item => item.sectionId).map(item => [identifier(item.sectionId), item.sectionName || identifier(item.sectionId)])).entries()];
  const sessionOptions = sessionsData.map(session => [identifier(session), session.name]);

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

  const queries = [attendanceQuery, studentsQuery, teachersQuery, classesQuery, sessionsQuery];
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

  return <div className="att-page">
    <AttendanceHeader eyebrow="Administration / Attendance" title="Admin Attendance Dashboard" description="A complete view of attendance across your school." actions={<><Link className="att-btn" to="/admin/attendance/history"><FileText size={16} /> History</Link><Link className="att-btn att-btn-primary" to="/admin/attendance/reports"><BarChart3 size={16} /> View reports</Link></>} />
    <div className="att-metrics">
      <AttendanceMetric label="Active students" value={stats.totalStudents} detail="Across the school" icon={Users} />
      <AttendanceMetric label="Present today" value={todayPresent} detail="Students marked present" icon={CheckCircle2} tone="green" />
      <AttendanceMetric label="Absent today" value={todayAbsent} detail="Students marked absent" icon={AlertCircle} tone="red" />
      <AttendanceMetric label="Late today" value={todayLate} detail="Students arriving late" icon={Clock} tone="amber" />
    </div>
    <section className="att-panel">
      <AttendanceSectionHeading eyebrow="Explore your data" title="Attendance overview" description="Refine the analytics below by date, class, session or student." />
      <div className="att-filter-grid">
        <label className="att-field">From date<input aria-label="From date" type="date" value={analyticsFilters.fromDate} onChange={e => setAnalyticsFilters(f => ({ ...f, fromDate: e.target.value }))} /></label>
        <label className="att-field">To date<input aria-label="To date" type="date" value={analyticsFilters.toDate} onChange={e => setAnalyticsFilters(f => ({ ...f, toDate: e.target.value }))} /></label>
        <label className="att-field">Class<select value={analyticsFilters.classId} onChange={e => setAnalyticsFilters(f => ({ ...f, classId: e.target.value, sectionId: '' }))}><option value="">All classes</option>{classesData.map(c => <option key={identifier(c)} value={identifier(c)}>{c.name}</option>)}</select></label>
        <label className="att-field">Section<select value={analyticsFilters.sectionId} onChange={e => setAnalyticsFilters(f => ({ ...f, sectionId: e.target.value }))}><option value="">All sections</option>{sectionOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label className="att-field">Session<select value={analyticsFilters.sessionId} onChange={e => setAnalyticsFilters(f => ({ ...f, sessionId: e.target.value }))}><option value="">All sessions</option>{sessionOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label className="att-field">Student<select value={analyticsFilters.studentId} onChange={e => setAnalyticsFilters(f => ({ ...f, studentId: e.target.value }))}><option value="">All students</option>{studentsData.map(student => <option key={identifier(student)} value={identifier(student)}>{student.fullName} {student.rollNumber ? `(${student.rollNumber})` : ''}</option>)}</select></label>
      </div>
    </section>
    <AttendanceCharts documents={filteredAttendance} />
    <section className="att-panel">
      <AttendanceSectionHeading eyebrow="Live register" title="Today's class attendance" description={`${todayAttendance.length} class records submitted today`} action={<Link to="/admin/attendance/mark" className="att-btn"><Calendar size={15} /> Mark attendance</Link>} />
      <div className="att-table-wrap"><table className="att-table"><thead><tr><th>Class</th><th>Section</th><th>Present</th><th>Absent</th><th>Late</th><th>Status</th></tr></thead><tbody>{todayAttendance.map(att => <tr key={att.id || att._id}><td><strong>{att.className || String(att.classId || '—')}</strong></td><td>{att.sectionName || '—'}</td><td>{(att.records || []).filter(r => r.status === 'PRESENT').length}</td><td>{(att.records || []).filter(r => r.status === 'ABSENT').length}</td><td>{(att.records || []).filter(r => r.status === 'LATE').length}</td><td><span className="att-badge">Submitted</span></td></tr>)}</tbody></table>{!todayAttendance.length && <div className="att-empty">No attendance submitted today.</div>}</div>
    </section>
    <AdminAttendanceInsights documents={filteredAttendance} allDocuments={attendanceData} todayDocuments={todayAttendance} students={studentsData} teachers={teachersData} classes={classesData} />
    <div className="att-metrics">
      <AttendanceMetric label="Teachers" value={stats.totalTeachers} detail="Active staff" icon={Users} />
      <AttendanceMetric label="Classes" value={stats.totalClasses} detail="Active classes" icon={Building2} />
      <AttendanceMetric label="On leave today" value={todayLeave} detail="Approved leave" icon={Calendar} tone="purple" />
      <AttendanceMetric label="Half day today" value={todayHalfDay} detail="Partial attendance" icon={Clock} />
    </div>
  </div>;
}
