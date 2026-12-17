import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Download,
  Filter,
  X,
  BarChart3,
  Users,
  Building2,
  BookOpen,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ArrowRight,
} from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import { AttendanceExportButtons } from '../../components/AttendanceExportButtons';
import LoadingSpinner from '../../../components/LoadingSpinner.jsx';
import {
  PageHeader,
  Card,
  CardHeader,
  InlineError,
  Spinner,
} from '../../../components/erp/ErpUI';

const REPORT_TYPES = [
  { value: 'daily', label: 'Daily Attendance', icon: Calendar },
  { value: 'weekly', label: 'Weekly Attendance', icon: Calendar },
  { value: 'monthly', label: 'Monthly Attendance', icon: Calendar },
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

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export default function AdminAttendanceReports() {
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
      setFilters((f) => ({
        ...f,
        fromDate: firstDay.toISOString().split('T')[0],
        toDate: lastDay.toISOString().split('T')[0],
      }));
    }
  }, []);

  const loadReferenceData = async () => {
    try {
      const [seRes, clRes, suRes] = await Promise.all([
        api.get('/sessions'),
        api.get('/classes'),
        api.get('/subjects'),
      ]);
      setSessions(seRes.data.data || []);
      setClasses(clRes.data.data || []);
      setSubjects(suRes.data.data || []);
      const activeSes = seRes.data.data?.find((s) => s.isActive) || seRes.data.data?.[0];
      if (activeSes) {
        setFilters((f) => ({ ...f, sessionId: activeSes.id }));
      }
    } catch (e) {
      console.error('Failed to load reference data:', e);
    }
  };

  const loadSections = async (classId) => {
    try {
      const res = await api.get('/sections', { params: { classId, isActive: 'true' } });
      setSections(res.data.data || []);
    } catch (e) {
      setSections([]);
    }
  };

  const handleClassChange = (classId) => {
    setFilters((f) => ({ ...f, classId, sectionId: '' }));
    if (classId) loadSections(classId);
    else setSections([]);
  };

  const handleFilterChange = (e) => {
    const { name, value } = e.target;
    setFilters((f) => ({ ...f, [name]: value }));
  };

  const handleDateRangeChange = (range) => {
    setFilters((f) => ({ ...f, dateRange: range, fromDate: '', toDate: '' }));
    if (range === 'custom') return;

    const today = new Date();
    let from = '',
      to = today.toISOString().split('T')[0];

    if (range === 'today') {
      from = today.toISOString().split('T')[0];
    } else if (range === '7d') {
      from = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];
    } else if (range === '30d') {
      from = new Date(Date.now() - 30 * 86400000).toISOString().split('T')[0];
    } else if (range === 'month') {
      from = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().split('T')[0];
    }

    setFilters((f) => ({ ...f, dateRange: range, fromDate: from, toDate: to }));
  };

  const handleReportTypeChange = (type) => {
    setReportType(type);
    setFilters((f) => ({ ...f, type }));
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
      link.setAttribute('download', `attendance_${reportType}_${Date.now()}.${ext}`);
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
        type: reportType,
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
      fromDate: firstDay.toISOString().split('T')[0],
      toDate: lastDay.toISOString().split('T')[0],
      sessionId: '',
      classId: '',
      sectionId: '',
      subjectId: '',
      dateRange: '',
    });
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '&mdash;';
    try {
      return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  // Render report content
  const renderReportContent = () => {
    if (loading) {
      return <Spinner label="Generating report..." />;
    }
    return (
      <div className="space-y-6">
        <PageHeader
          folio="01"
          eyebrow="Administration"
          title="Admin Attendance Reports"
          description="Generate comprehensive attendance reports with filters and export options"
        />

        {error && <InlineError>{error}</InlineError>}

        {/* Filter bar */}
        <Card className="p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center space-x-2">
              <Calendar className="w-4 h-4" style={{ color: 'var(--e-ink-muted)' }} />
              <label className="text-xs">From</label>
              <input
                type="date"
                name="fromDate"
                value={filters.fromDate}
                onChange={handleFilterChange}
                className="erp-input w-auto"
              />
            </div>
            <div className="flex items-center space-x-2">
              <Calendar className="w-4 h-4" style={{ color: 'var(--e-ink-muted)' }} />
              <label className="text-xs">To</label>
              <input
                type="date"
                name="toDate"
                value={filters.toDate}
                onChange={handleFilterChange}
                className="erp-input w-auto"
              />
            </div>
            <select
              name="dateRange"
              value={filters.dateRange}
              onChange={(e) => handleDateRangeChange(e.target.value)}
              className="erp-input w-auto"
            >
              {DATE_RANGE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <select
              name="type"
              value={reportType}
              onChange={(e) => handleReportTypeChange(e.target.value)}
              className="erp-input w-auto min-w-[180px]"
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
              className="erp-input w-auto"
            >
              <option value="">All Sessions</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              name="classId"
              value={filters.classId}
              onChange={(e) => handleClassChange(e.target.value)}
              className="erp-input w-auto"
            >
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              name="sectionId"
              value={filters.sectionId}
              onChange={handleFilterChange}
              className="erp-input w-auto"
            >
              <option value="">All Sections</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              name="subjectId"
              value={filters.subjectId}
              onChange={handleFilterChange}
              className="erp-input w-auto"
            >
              <option value="">All Subjects</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button onClick={() => loadReport()} disabled={loading} className="erp-btn erp-btn-primary">
              {loading ? 'Generating...' : 'Generate'}
            </button>
            <button onClick={() => handleExport('pdf')} disabled={exporting || !reportData} className="erp-btn erp-btn-ghost">
              <Download className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
            <button onClick={() => handleExport('excel')} disabled={exporting || !reportData} className="erp-btn erp-btn-ghost">
              <Download className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
            <button onClick={resetFilters} className="erp-btn erp-btn-ghost">
              Reset
            </button>
          </div>
        </Card>
      </div>
    );
  };

  return renderReportContent();
}