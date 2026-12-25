import React, { useEffect, useState } from 'react';
import AttendanceReportResults from '../../components/AttendanceReportResults';
import { 
  Calendar, Download, Filter, X, BarChart3, Users, Building2, BookOpen, AlertTriangle, CheckCircle2, Clock, ArrowRight 
} from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import { AttendanceExportButtons } from '../../components/AttendanceExportButtons';
import LoadingSpinner from '../../../components/LoadingSpinner.jsx';

const REPORT_TYPES = [
  { value: 'daily', label: 'Daily Attendance', icon: Calendar },
  { value: 'weekly', label: 'Weekly Attendance', icon: Calendar },
  { value: 'monthly', label: 'Monthly Attendance', icon: Calendar },
  { value: 'yearly', label: 'Yearly Attendance', icon: Calendar },
  { value: 'student_wise', label: 'Student-wise Attendance', icon: Users },
  { value: 'class_wise', label: 'Class-wise Attendance', icon: Building2 },
  { value: 'section_wise', label: 'Section-wise Attendance', icon: Building2 },
  { value: 'absent_list', label: 'Absent Students List', icon: AlertTriangle },
  { value: 'subject_wise', label: 'Subject-wise Attendance', icon: BookOpen },
];

const DATE_RANGE_OPTIONS = [
  { value: '', label: 'Custom range' },
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'month', label: 'This month' },
];

const fmt = (n) => `â‚¹${Number(n || 0).toLocaleString('en-IN')}`;

export default function TeacherAttendanceReports() {
  const { user } = useAuth();
  const [reportType, setReportType] = useState('daily');
  const [loading, setLoading] = useState(false);
  const [reportData, setReportData] = useState(null);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  const [filters, setFilters] = useState({
    fromDate: '',
    toDate: '',
    sessionId: '',
    classId: '',
    sectionId: '',
    subjectId: '',
    dateRange: '',
  });

  const [sessions, setSessions] = useState([]);
  const [classes, setClasses] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [sections, setSections] = useState([]);
  const [subjects, setSubjects] = useState([]);

  useEffect(() => {
    loadReferenceData();
  }, []);

  useEffect(() => {
    if (filters.classId) {
      loadSections(filters.classId);
    } else {
      setSections([]);
    }
  }, [filters.classId]);

  useEffect(() => {
    // Set default date range to current month
    if (!filters.fromDate && !filters.toDate) {
      const today = new Date();
      const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
      const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      setFilters(f => ({
        ...f,
        fromDate: firstDay.toLocaleDateString('en-CA'),
        toDate: lastDay.toLocaleDateString('en-CA'),
      }));
    }
  }, []);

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
        setFilters(f => ({ ...f, sessionId: activeSes.id }));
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

  const handleFilterChange = (e) => {
    const { name, value } = e.target;
    setFilters(f => ({ ...f, [name]: value }));
  };

  const handleDateRangeChange = (range) => {
    setFilters(f => ({ ...f, dateRange: range, fromDate: '', toDate: '' }));
    if (range === 'custom') return;
    
    const today = new Date();
    let from = '', to = today.toLocaleDateString('en-CA');
    
    if (range === 'today') {
      from = today.toLocaleDateString('en-CA');
    } else if (range === '7d') {
      from = new Date(Date.now() - 7 * 86400000).toLocaleDateString('en-CA');
    } else if (range === '30d') {
      from = new Date(Date.now() - 30 * 86400000).toLocaleDateString('en-CA');
    } else if (range === 'month') {
      from = new Date(today.getFullYear(), today.getMonth(), 1).toLocaleDateString('en-CA');
    }
    
    setFilters(f => ({ ...f, dateRange: range, fromDate: from, toDate: to }));
  };

  const handleReportTypeChange = (type) => {
    setReportType(type);
    setFilters(f => ({ ...f, type }));
    if (filters.fromDate && filters.toDate) {
      loadReport({ ...filters, type });
    }
  };

  const handleExport = async (format) => {
    setExporting(true);
    setError('');
    try {
      const params = buildQueryParams();
      const res = await api.get(`/attendance/reports/export/${format}`, {
        params,
        responseType: 'blob',
      });
      const ext = format === 'excel' ? 'xlsx' : 'pdf';
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `attendance_${Date.now()}.${ext}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (e) {
      setError(e.response?.data?.message || 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const buildQueryParams = () => ({
    type: filters.type || reportType,
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    sessionId: filters.sessionId,
    classId: filters.classId,
    sectionId: filters.sectionId,
    subjectId: filters.subjectId,
    dateRange: filters.dateRange,
  });

  const loadReport = async (overrideFilters = filters) => {
    setLoading(true);
    setReportData(null);
    setError('');
    try {
      const params = {
        type: overrideFilters.type || reportType,
        fromDate: overrideFilters.fromDate,
        toDate: overrideFilters.toDate,
        sessionId: overrideFilters.sessionId,
        classId: overrideFilters.classId,
        sectionId: overrideFilters.sectionId,
        subjectId: overrideFilters.subjectId,
      };
      const res = await api.get('/attendance/reports', { params });
      if (res.data.success) {
        setReportData(res.data.data);
      } else {
        setError(res.data.message || 'Failed to generate report.');
      }
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Failed to generate report.');
    } finally {
      setLoading(false);
    }
  };

  const resetFilters = () => {
    const today = new Date();
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    
    setFilters({
      fromDate: firstDay.toLocaleDateString('en-CA'),
      toDate: lastDay.toLocaleDateString('en-CA'),
      sessionId: '',
      classId: '',
      sectionId: '',
      subjectId: '',
      dateRange: '',
    });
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

  // Render report content
  const renderReportContent = () => {
    if (loading) {
      return <LoadingSpinner />;
    }
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-emerald-600" />
              <span>Attendance Reports</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Generate comprehensive attendance reports with filters and export options
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 text-red-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Filter bar */}
        <div className="flex flex-wrap items-center gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="flex items-center space-x-2">
          <Calendar className="w-4 h-4 text-slate-600" />
          <label className="text-xs">From</label>
          <input
            type="date"
            name="fromDate"
            value={filters.fromDate}
            onChange={handleFilterChange}
            className="border px-2 py-1 rounded text-xs bg-white dark:bg-slate-800"
          />
        </div>
        <div className="flex items-center space-x-2">
          <Calendar className="w-4 h-4 text-slate-600" />
          <label className="text-xs">To</label>
          <input
            type="date"
            name="toDate"
            value={filters.toDate}
            onChange={handleFilterChange}
            className="border px-2 py-1 rounded text-xs bg-white dark:bg-slate-800"
          />
        </div>
        <select
          name="dateRange"
          value={filters.dateRange}
          onChange={(e) => handleDateRangeChange(e.target.value)}
          className="border px-2 py-1 rounded text-xs bg-white dark:bg-slate-800"
        >
          {DATE_RANGE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <select
          name="type"
          value={reportType}
          onChange={(e) => handleReportTypeChange(e.target.value)}
          className="border px-2 py-1 rounded text-xs bg-white dark:bg-slate-800 min-w-[180px]"
        >
          {REPORT_TYPES.map((rt) => (
            <option key={rt.value} value={rt.value}>
              {rt.label}
            </option>
          ))}
        </select>
        <select
          name="sessionId"
          value={filters.sessionId}
          onChange={handleFilterChange}
          className="border px-2 py-1 rounded text-xs bg-white dark:bg-slate-800"
        >
          <option value="">All Sessions</option>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <select
          name="classId"
          value={filters.classId}
          onChange={(e) => handleClassChange(e.target.value)}
          className="border px-2 py-1 rounded text-xs bg-white dark:bg-slate-800"
        >
          <option value="">All Classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select
          name="sectionId"
          value={filters.sectionId}
          onChange={handleFilterChange}
          className="border px-2 py-1 rounded text-xs bg-white dark:bg-slate-800"
        >
          <option value="">All Sections</option>
          {sections.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <select
          name="subjectId"
          value={filters.subjectId}
          onChange={handleFilterChange}
          className="border px-2 py-1 rounded text-xs bg-white dark:bg-slate-800"
        >
          <option value="">All Subjects</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <button
          onClick={() => loadReport()}
          disabled={loading}
          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-medium"
        >
          {loading ? 'Generating...' : 'Generate'}
        </button>
        <button
          onClick={resetFilters}
          className="px-3 py-1.5 bg-slate-600 hover:bg-slate-700 text-white rounded text-xs font-medium"
        >
          Reset
        </button>
        </div>
        <AttendanceReportResults report={reportData} />
      </div>
  );
  };

  return renderReportContent();
}
