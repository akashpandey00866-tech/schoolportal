import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { 
  Calendar, Search, Download, Filter, X, ChevronDown, ChevronUp, 
  FileText, Users, Clock, AlertCircle, CheckCircle2, BarChart3
} from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import { AttendanceTable } from '../../components/AttendanceTable';
import { AttendanceExportButtons } from '../../components/AttendanceExportButtons';
import { formatCurrency, formatDateForDisplay, getPaymentMethodLabel } from '../../../services/feeCalculation';
import StatusBadge from '../../../components/StatusBadge';
import LoadingSpinner from '../../../components/LoadingSpinner.jsx';

const fmt = (n) => `â‚¹${Number(n || 0).toLocaleString('en-IN')}`;

const STATUS_COLORS = {
  PRESENT: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400',
  ABSENT: 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400',
  LATE: 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
  HALF_DAY: 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400',
  LEAVE: 'bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400',
  EXCUSED: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400',
};

const REPORT_TYPES = [
  { value: 'daily', label: 'Daily Attendance' },
  { value: 'weekly', label: 'Weekly Attendance' },
  { value: 'monthly', label: 'Monthly Attendance' },
  { value: 'student_wise', label: 'Student-wise' },
  { value: 'class_wise', label: 'Class-wise' },
  { value: 'section_wise', label: 'Section-wise' },
  { value: 'absent_list', label: 'Absent Students List' },
  { value: 'subject_wise', label: 'Subject-wise' },
];

const DATE_RANGE_OPTIONS = [
  { value: '', label: 'All Dates' },
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: 'month', label: 'This Month' },
  { value: 'custom', label: 'Custom Range' },
];

const STATUS_OPTIONS = [
  { value: '', label: 'All Status' },
  { value: 'PRESENT', label: 'Present' },
  { value: 'ABSENT', label: 'Absent' },
  { value: 'LATE', label: 'Late' },
  { value: 'HALF_DAY', label: 'Half Day' },
  { value: 'LEAVE', label: 'Leave' },
  { value: 'EXCUSED', label: 'Excused' },
];

export default function TeacherAttendanceHistory() {
  const { user } = useAuth();
  const [attendance, setAttendance] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sessions, setSessions] = useState([]);
  const [classes, setClasses] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [sections, setSections] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [selected, setSelected] = useState(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportType, setReportType] = useState('daily');

  // Filters
  const [filters, setFilters] = useState({
    sessionId: '',
    classId: '',
    sectionId: '',
    subjectId: '',
    status: '',
    dateRange: '',
    fromDate: '',
    toDate: '',
    search: '',
    page: 1,
    limit: 20,
  });

  // Reports
  const [reportData, setReportData] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);

  useEffect(() => {
    loadReferenceData();
  }, []);

  useEffect(() => {
    loadAttendance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.sessionId, filters.classId, filters.sectionId, filters.subjectId, filters.status, filters.fromDate, filters.toDate, filters.search, filters.page]);

  const loadReferenceData = async () => {
    try {
      const [seRes, clRes, suRes, assignedRes] = await Promise.all([
        api.get('/sessions'),
        api.get('/classes'),
        api.get('/subjects'),
        user?.role === 'teacher' && !user?.isOwner ? api.get('/attendance/assigned-classes') : Promise.resolve(null),
      ]);
      const assigned = assignedRes?.data?.data || [];
      setAssignments(assigned);
      setSessions(seRes.data.data || []);
      setClasses((clRes.data.data || []).filter(item => !assignedRes || assigned.some(assignment => String(assignment.classId) === String(item.id))));
      setSubjects(suRes.data.data || []);
      const activeSessions = (seRes.data.data || []).filter(s => s.isActive);
      const activeSes = activeSessions.length === 1 ? activeSessions[0] : null;
      if (activeSes) {
        setFilters(f => ({ ...f, sessionId: f.sessionId || activeSes.id }));
      }
    } catch (e) {
      console.error('Failed to load reference data:', e);
    }
  };

  const loadSections = async (classId) => {
    try {
      const res = await api.get('/sections', { params: { classId, isActive: 'true' } });
      const matching = assignments.filter(assignment => String(assignment.classId) === String(classId));
      setSections((res.data.data || []).filter(section => user?.role !== 'teacher' || user?.isOwner || matching.some(assignment => !assignment.sectionId || String(assignment.sectionId) === String(section.id))));
    } catch (e) {
      setSections([]);
    }
  };

  const handleClassChange = (classId) => {
    setFilters(f => ({ ...f, classId, sectionId: '' }));
    if (classId) loadSections(classId);
    else setSections([]);
  };

  const handleSearch = (e) => {
    e.preventDefault();
    setFilters(f => ({ ...f, search: f.search, page: 1 }));
    loadAttendance();
  };

  const loadAttendance = async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      params.set('format', 'rows');
      if (filters.sessionId) params.set('sessionId', filters.sessionId);
      if (filters.classId) params.set('classId', filters.classId);
      if (filters.sectionId) params.set('sectionId', filters.sectionId);
      if (filters.subjectId) params.set('subjectId', filters.subjectId);
      if (filters.status) params.set('status', filters.status);
      if (filters.fromDate) params.set('fromDate', filters.fromDate);
      if (filters.toDate) params.set('toDate', filters.toDate);
      if (filters.search) params.set('search', filters.search);
      params.set('page', filters.page);
      params.set('limit', filters.limit);
      params.set('page', filters.page);

      const res = await api.get(`/attendance?${params}`);
      if (res.data.success) {
        setAttendance(res.data.data || []);
        if (res.data.pagination) {
          setTotalRecords(res.data.pagination.total);
          setTotalPages(res.data.pagination.totalPages);
        }
      }
    } catch (e) {
      setError(e.response?.data?.message || 'Failed to load attendance.');
    } finally {
      setLoading(false);
    }
  };

  const handleReportExport = async (format) => {
    if (!reportData) return;
    try {
      setReportLoading(true);
      const params = {
        type: reportType,
        fromDate: filters.fromDate,
        toDate: filters.toDate,
        sessionId: filters.sessionId,
        classId: filters.classId,
        sectionId: filters.sectionId,
        subjectId: filters.subjectId,
      };
      const res = await api.get(`/attendance/reports/export/${format}`, {
        params,
        responseType: 'blob',
      });
      const ext = format === 'excel' ? 'xlsx' : 'pdf';
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `attendance_${reportType}_${Date.now()}.${ext}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (e) {
      setError(e.response?.data?.message || 'Export failed.');
    } finally {
      setReportLoading(false);
    }
  };

  const handleReportGenerate = async () => {
    if (!filters.fromDate || !filters.toDate) {
      setError('Please select a date range for the report.');
      return;
    }
    if (!filters.classId) {
      setError('Please select a class for the report.');
      return;
    }
    setReportLoading(true);
    setError('');
    try {
      const res = await api.get('/attendance/reports', {
        params: {
          type: reportType,
          fromDate: filters.fromDate,
          toDate: filters.toDate,
          sessionId: filters.sessionId,
          classId: filters.classId,
          sectionId: filters.sectionId,
          subjectId: filters.subjectId,
        },
      });
      if (res.data.success) {
        setReportData(res.data.data);
        setShowReportModal(true);
      } else {
        setError(res.data.message || 'Failed to generate report.');
      }
    } catch (e) {
      setError(e.response?.data?.message || 'Failed to generate report.');
    } finally {
      setReportLoading(false);
    }
  };

  const resetFilters = () => {
    setFilters({
      sessionId: '',
      classId: '',
      sectionId: '',
      subjectId: '',
      status: '',
      dateRange: '',
      fromDate: '',
      toDate: '',
      search: '',
      page: 1,
      limit: 20,
    });
    loadAttendance();
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return 'â€”';
    try {
      return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric', month: 'short', day: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  const formatDateTime = (dateStr) => {
    if (!dateStr) return 'â€”';
    try {
      return new Date(dateStr).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric', month: 'short', day: 'numeric',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
        hour12: true,
      });
    } catch {
      return dateStr;
    }
  };

  // Render table content
  const tableContent = attendance.length === 0 ? (
    <div className="p-8 text-center text-xs text-slate-400">No attendance records found matching the filters.</div>
  ) : (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 uppercase text-[10px] border-b border-slate-100 dark:border-slate-800">
            <tr>
              <th className="px-4 py-3 text-left">Date</th>
              <th className="px-4 py-3 text-left">Class / Section</th>
              <th className="px-4 py-3 text-left">Student</th>
              <th className="px-4 py-3 text-left">Enrollment</th>
              <th className="px-4 py-3 text-left">Status</th>
              <th className="px-4 py-3 text-left">Remarks</th>
              <th className="px-4 py-3 text-left">Marked By</th>
              <th className="px-4 py-3 text-left">Date Marked</th>
              <th className="px-4 py-3 text-left">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {attendance.map((a, idx) => (
              <tr key={a.id} className="border-b border-slate-50 dark:border-slate-800/50 hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{formatDate(a.date)}</td>
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-800 dark:text-slate-200">{a.className || a.classId}</p>
                  <p className="text-[10px] text-slate-400">{a.sectionName || a.sectionId || 'â€”'}</p>
                </td>
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-800 dark:text-slate-200">{a.studentName || 'Unknown'}</p>
                  <p className="text-[10px] text-slate-400">{a.enrollmentNumber || a.studentEnrollment || a.studentId}</p>
                </td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{a.enrollmentNumber || a.studentEnrollment || 'â€”'}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${STATUS_COLORS[a.status] || 'bg-slate-100 text-slate-600'}`}>
                    {a.status}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-400 text-[10px] max-w-xs truncate">{a.remarks || 'â€”'}</td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-400 text-[10px]">{a.markedByName || a.markedByEmail || 'â€”'}</td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-400 text-[10px]">{a.createdAt ? formatDateTime(a.createdAt) : 'â€”'}</td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => {
                      // View details
                    }}
                    className="text-indigo-600 hover:underline font-medium text-xs"
                  >
                    View
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 dark:border-slate-800">
            <p className="text-xs text-slate-500">
              Showing {((filters.page - 1) * filters.limit) + 1} to {Math.min(filters.page * filters.limit, totalRecords)} of {totalRecords} records
            </p>
            <div className="flex items-center gap-2">
              <select
                value={filters.limit}
                onChange={e => setFilters(f => ({ ...f, limit: Number(e.target.value), page: 1 }))}
                className="px-2 py-1 text-xs border rounded"
              >
                <option value={10}>10 per page</option>
                <option value={20}>20 per page</option>
                <option value={50}>50 per page</option>
                <option value={100}>100 per page</option>
              </select>
              <button
                onClick={() => setFilters(f => ({ ...f, page: Math.max(1, f.page - 1) }))}
                disabled={filters.page === 1}
                className="px-3 py-1 text-xs border rounded disabled:opacity-50"
              >
                Previous
              </button>
              <span className="px-2 text-xs text-slate-600">
                Page {filters.page} of {totalPages}
              </span>
              <button
                onClick={() => setFilters(f => ({ ...f, page: Math.min(totalPages, f.page + 1) }))}
                disabled={filters.page >= totalPages}
                className="px-3 py-1 text-xs border rounded disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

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
            <span>Attendance History</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            View and analyze attendance records for your assigned classes
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/teacher/attendance"
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium flex items-center gap-1"
          >
            <Calendar className="w-3.5 h-3.5" /> Dashboard
          </Link>
          <Link to="/teacher/attendance/mark" className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" />
            <span>Mark Attendance</span>
          </Link>
          <Link to="/teacher/attendance/reports" className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium flex items-center gap-1">
            <BarChart3 className="w-3.5 h-3.5" /> Reports
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
        <div className="flex flex-wrap gap-3 items-end">
          <form onSubmit={handleSearch} className="flex gap-2">
            <input
              type="text"
              value={filters.search}
              onChange={e => setFilters(f => ({ ...f, search: e.target.value }))}
              placeholder="Search student name, enrollment..."
              className="w-48 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button type="submit" className="p-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg">
              <Search className="w-4 h-4" />
            </button>
          </form>
          <select
            value={filters.sessionId}
            onChange={e => setFilters(f => ({ ...f, sessionId: e.target.value }))}
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
          >
            <option value="">All Sessions</option>
            {sessions.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select
            value={filters.classId}
            onChange={e => handleClassChange(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
          >
            <option value="">All Classes</option>
            {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select
            value={filters.sectionId}
            onChange={e => setFilters(f => ({ ...f, sectionId: e.target.value }))}
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
          >
            <option value="">All Sections</option>
            {sections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select
            value={filters.subjectId}
            onChange={e => setFilters(f => ({ ...f, subjectId: e.target.value }))}
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
          >
            <option value="">All Subjects</option>
            {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select
            value={filters.status}
            onChange={e => setFilters(f => ({ ...f, status: e.target.value }))}
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
          >
            {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <select
            value={filters.dateRange}
            onChange={e => {
              const val = e.target.value;
              let from = '', to = '';
              if (val === 'today') { from = to = new Date().toLocaleDateString('en-CA'); }
              else if (val === '7d') { from = new Date(Date.now() - 7*86400000).toLocaleDateString('en-CA'); to = new Date().toLocaleDateString('en-CA'); }
              else if (val === '30d') { from = new Date(Date.now() - 30*86400000).toLocaleDateString('en-CA'); to = new Date().toLocaleDateString('en-CA'); }
              else if (val === 'month') { from = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toLocaleDateString('en-CA'); to = new Date().toLocaleDateString('en-CA'); }
              setFilters(f => ({ ...f, dateRange: val, fromDate: from, toDate: to, page: 1 }));
            }}
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
          >
            {DATE_RANGE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          {filters.dateRange === 'custom' && (
            <div className="flex items-center gap-2">
              <input type="date" id="attendance-from-date" name="fromDate" value={filters.fromDate} onChange={e => setFilters(f => ({ ...f, fromDate: e.target.value }))}
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
              <span className="text-xs text-slate-400">to</span>
              <input type="date" id="attendance-to-date" name="toDate" value={filters.toDate} onChange={e => setFilters(f => ({ ...f, toDate: e.target.value }))}
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
            </div>
          )}
          <button
            onClick={() => loadAttendance()}
            className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium"
          >
            Apply
          </button>
          <button
            onClick={resetFilters}
            className="px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <X className="w-3.5 h-3.5 mr-1" /> Reset
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {tableContent}
      </div>

      {showReportModal && reportData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[85vh] overflow-y-auto border border-slate-200 dark:border-slate-800">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between sticky top-0 bg-white dark:bg-slate-900 z-10 rounded-t-2xl">
              <h2 className="text-sm font-bold">Attendance Report - {reportType.charAt(0).toUpperCase() + reportType.slice(1)}</h2>
              <button onClick={() => setShowReportModal(false)} className="p-1 text-slate-400 hover:text-slate-600" aria-label="Close report modal"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 space-y-4 max-h-[60vh] overflow-y-auto">
              {reportType === 'daily' && reportData.dailyData && (
                <div>
                  <p className="text-xs font-bold text-teal-700 dark:text-teal-400 mb-2">Daily Collection Summary</p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 dark:bg-slate-800/50 text-slate-500 uppercase text-[10px]">
                        <tr>
                          <th className="px-3 py-2 text-left">Date</th>
                          <th className="px-3 py-2 text-right">Total</th>
                          <th className="px-3 py-2 text-right">Present</th>
                          <th className="px-3 py-2 text-right">Absent</th>
                          <th className="px-3 py-2 text-right">Late</th>
                          <th className="px-3 py-2 text-right">Half Day</th>
                          <th className="px-3 py-2 text-right">Leave</th>
                          <th className="px-3 py-2 text-right">Excused</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {reportData.dailyData.map((d, i) => (
                          <tr key={i} className="border-b border-slate-100 dark:border-slate-800">
                            <td className="px-3 py-2 text-slate-600">{d.date}</td>
                            <td className="px-3 py-2 text-right">{d.total}</td>
                            <td className="px-3 py-2 text-right text-emerald-600">{d.present}</td>
                            <td className="px-3 py-2 text-right text-rose-600">{d.absent}</td>
                            <td className="px-3 py-2 text-right text-amber-600">{d.late}</td>
                            <td className="px-3 py-2 text-right text-blue-600">{d.halfDay}</td>
                            <td className="px-3 py-2 text-right text-purple-600">{d.leave}</td>
                            <td className="px-3 py-2 text-right text-slate-600">{d.excused}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {reportType === 'monthly' && reportData.monthly && (
                <div>
                  <p className="text-xs font-bold text-teal-700 dark:text-teal-400 mb-2">Monthly Summary</p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 dark:bg-slate-800/50 text-slate-500 uppercase text-[10px]">
                        <tr>
                          <th className="px-3 py-2 text-left">Month</th>
                          <th className="px-3 py-2 text-right">Total</th>
                          <th className="px-3 py-2 text-right">Present</th>
                          <th className="px-3 py-2 text-right">Absent</th>
                          <th className="px-3 py-2 text-right">Late</th>
                          <th className="px-3 py-2 text-right">Half Day</th>
                          <th className="px-3 py-2 text-right">Leave</th>
                          <th className="px-3 py-2 text-right">Excused</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {reportData.monthly.map((m, i) => (
                          <tr key={i} className="border-b border-slate-100 dark:border-slate-800">
                            <td className="px-3 py-2">{m.month}</td>
                            <td className="px-3 py-2 text-right">{m.total}</td>
                            <td className="px-3 py-2 text-right text-emerald-600">{m.present}</td>
                            <td className="px-3 py-2 text-right text-rose-600">{m.absent}</td>
                            <td className="px-3 py-2 text-right text-amber-600">{m.late}</td>
                            <td className="px-3 py-2 text-right text-blue-600">{m.halfDay}</td>
                            <td className="px-3 py-2 text-right text-purple-600">{m.leave}</td>
                            <td className="px-3 py-2 text-right text-slate-600">{m.excused}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {reportType === 'student_wise' && reportData.students && (
                <div>
                  <p className="text-xs font-bold text-teal-700 dark:text-teal-400 mb-2">Student-wise Attendance</p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 dark:bg-slate-800/50 text-slate-500 uppercase text-[10px]">
                        <tr>
                          <th className="px-3 py-2 text-left">Student</th>
                          <th className="px-3 py-2 text-left">Enrollment</th>
                          <th className="px-3 py-2 text-right">Total</th>
                          <th className="px-3 py-2 text-right">Present</th>
                          <th className="px-3 py-2 text-right">Absent</th>
                          <th className="px-3 py-2 text-right">Late</th>
                          <th className="px-3 py-2 text-right">Half Day</th>
                          <th className="px-3 py-2 text-right">Leave</th>
                          <th className="px-3 py-2 text-right">Excused</th>
                          <th className="px-3 py-2 text-right">%</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {reportData.students.map((s, i) => (
                          <tr key={i} className="border-b border-slate-100 dark:border-slate-800">
                            <td className="px-3 py-2">{s.studentName}</td>
                            <td className="px-3 py-2 text-slate-400">{s.studentEnrollment}</td>
                            <td className="px-3 py-2 text-right">{s.total}</td>
                            <td className="px-3 py-2 text-right text-emerald-600">{s.present}</td>
                            <td className="px-3 py-2 text-right text-rose-600">{s.absent}</td>
                            <td className="px-3 py-2 text-right text-amber-600">{s.late}</td>
                            <td className="px-3 py-2 text-right text-blue-600">{s.halfDay}</td>
                            <td className="px-3 py-2 text-right text-purple-600">{s.leave}</td>
                            <td className="px-3 py-2 text-right text-slate-600">{s.excused}</td>
                            <td className="px-3 py-2 text-right font-bold">{s.attendancePct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {reportType === 'class_wise' && reportData.classes && (
                <div>
                  <p className="text-xs font-bold text-teal-700 dark:text-teal-400 mb-2">Class-wise Attendance</p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 dark:bg-slate-800/50 text-slate-500 uppercase text-[10px]">
                        <tr>
                          <th className="px-3 py-2 text-left">Class</th>
                          <th className="px-3 py-2 text-right">Students</th>
                          <th className="px-3 py-2 text-right">Total</th>
                          <th className="px-3 py-2 text-right">Present</th>
                          <th className="px-3 py-2 text-right">Absent</th>
                          <th className="px-3 py-2 text-right">Pending</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {reportData.classes.map((c, i) => (
                          <tr key={i} className="border-b border-slate-100 dark:border-slate-800">
                            <td className="px-3 py-2">{c.classId}</td>
                            <td className="px-3 py-2 text-right">{c.students}</td>
                            <td className="px-3 py-2 text-right">{c.netPayable || c.total}</td>
                            <td className="px-3 py-2 text-right text-emerald-600">{c.collected || c.present}</td>
                            <td className="px-3 py-2 text-right text-rose-600">{c.pending || c.absent}</td>
                            <td className="px-3 py-2 text-right text-amber-600">{c.pending || 0}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {reportType === 'absent_list' && reportData.absentList && (
                <div>
                  <p className="text-xs font-bold text-teal-700 dark:text-teal-400 mb-2">Absent Students List</p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 dark:bg-slate-800/50 text-slate-500 uppercase text-[10px]">
                        <tr>
                          <th className="px-3 py-2 text-left">Date</th>
                          <th className="px-3 py-2 text-left">Student</th>
                          <th className="px-3 py-2 text-left">Enrollment</th>
                          <th className="px-3 py-2 text-left">Class / Section</th>
                          <th className="px-3 py-2 text-left">Remarks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {reportData.absentList.map((a, i) => (
                          <tr key={i} className="border-b border-slate-100 dark:border-slate-800">
                            <td className="px-3 py-2">{a.date}</td>
                            <td className="px-3 py-2">{a.studentName}</td>
                            <td className="px-3 py-2 text-slate-400">{a.studentEnrollment}</td>
                            <td className="px-3 py-2">{a.className || a.classId} / {a.sectionName || a.sectionId}</td>
                            <td className="px-3 py-2 text-slate-400 text-[10px]">{a.remarks || 'â€”'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
            <div className="px-5 pb-5 flex gap-2 justify-end border-t border-slate-200 dark:border-slate-800 sticky bottom-0 bg-white dark:bg-slate-900 rounded-b-2xl">
              <button
                onClick={() => handleExport('pdf')}
                disabled={reportLoading}
                className="inline-flex items-center gap-1 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-medium disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" /> PDF
              </button>
              <button
                onClick={() => handleExport('excel')}
                disabled={reportLoading}
                className="inline-flex items-center gap-1 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-medium disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" /> Excel
              </button>
              <button
                onClick={() => setShowReportModal(false)}
                className="px-4 py-2 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-lg text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
