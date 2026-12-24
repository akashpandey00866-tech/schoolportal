import React, { useEffect, useState, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { 
  Calendar, Search, UserCheck, UserX, Clock, AlertCircle, CheckCircle2, 
  AlertTriangle, Save, RefreshCw, Filter, X, Download, BarChart3
} from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import { AttendanceTable } from '../../components/AttendanceTable';
import { AttendanceSummaryCards } from '../../components/AttendanceSummaryCards';
import { AttendanceExportButtons } from '../../components/AttendanceExportButtons';
import { formatCurrency, formatDateForDisplay, getPaymentMethodLabel } from '../../../services/feeCalculation';
import StatusBadge from '../../../components/StatusBadge';
import LoadingSpinner from '../../../components/LoadingSpinner.jsx';
import { ATTENDANCE_STATUSES, calculateAttendanceStats } from '../../constants/attendanceStatuses';

const STATUS_SHORTCUTS = [
  { key: 'p', value: 'PRESENT' },
  { key: 'a', value: 'ABSENT' },
  { key: 'l', value: 'LATE' },
  { key: 'h', value: 'HALF_DAY' },
  { key: 'v', value: 'LEAVE' },
  { key: 'e', value: 'EXCUSED' }
];

const fmt = (n) => `â‚¹${Number(n || 0).toLocaleString('en-IN')}`;

export default function TeacherAttendanceMark() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [classes, setClasses] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [sections, setSections] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [filters, setFilters] = useState({
    sessionId: '',
    classId: '',
    sectionId: '',
    subjectId: '',
    date: new Date().toLocaleDateString('en-CA'),
  });

  const [attendance, setAttendance] = useState({});
  const [remarks, setRemarks] = useState({});
  const [showExisting, setShowExisting] = useState(false);
  const [existingRecord, setExistingRecord] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const loadSequence = useRef(0);

  useEffect(() => {
    loadReferenceData();
  }, []);

  useEffect(() => {
    if (!success) return undefined;
    const timer = setTimeout(() => setSuccess(''), 5000);
    return () => clearTimeout(timer);
  }, [success]);

  useEffect(() => {
    if (filters.classId) {
      loadSections(filters.classId);
      loadSubjects(filters.classId);
    } else {
      setSections([]);
      setSubjects([]);
    }
  }, [filters.classId]);

  useEffect(() => {
    if (filters.classId && filters.sectionId) {
      loadStudents(filters.classId, filters.sectionId, filters.date);
    } else {
      loadSequence.current += 1;
      setLoading(false);
      setStudents([]);
      setAttendance({});
      setRemarks({});
    }
  }, [filters.classId, filters.sectionId, filters.date]);

  const loadReferenceData = async () => {
    try {
      const [clRes, seRes, suRes, assignmentsRes] = await Promise.all([
        api.get('/classes'),
        api.get('/sessions'),
        api.get('/subjects'),
        user?.role === 'teacher' && !user?.isOwner ? api.get('/attendance/assigned-classes') : Promise.resolve(null),
      ]);
      const assigned = assignmentsRes?.data?.data || [];
      setAssignments(assigned);
      setClasses((clRes.data.data || []).filter(item => !assignmentsRes || assigned.some(assignment => String(assignment.classId) === String(item.id))));
      setSessions(seRes.data.data || []);
      setSubjects(suRes.data.data || []);
      const activeSes = seRes.data.data?.find((s) => s.isActive) || seRes.data.data?.[0];
      if (activeSes) {
        setFilters(f => ({ ...f, sessionId: activeSes.id }));
      }
    } catch (e) {
      setError('Failed to load reference data.');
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

  const loadSubjects = async (classId) => {
    try {
      const res = await api.get('/subjects', { params: { classId, isActive: 'true' } });
      setSubjects(res.data.data || []);
    } catch (e) {
      setSubjects([]);
    }
  };

  const loadStudents = async (classId, sectionId, date) => {
    const sequence = ++loadSequence.current;
    setLoading(true);
    setError('');
    setStudents([]);
    try {
      const [res, existingRes] = await Promise.all([
        api.get('/attendance/students', { params: { classId, sectionId } }),
        api.get('/attendance', { params: { classId, sectionId, date } }),
      ]);
      if (sequence !== loadSequence.current) return;
      const students = res.data.data || [];
      const existing = existingRes.data.data?.[0] || null;
      setStudents(students);
      // Initialize attendance with PRESENT as default
      const initialAttendance = {};
      const initialRemarks = {};
      students.forEach(s => {
        initialAttendance[s.id] = 'PRESENT';
        initialRemarks[s.id] = '';
      });
      (existing?.records || []).forEach(r => {
        const id = String(r.studentId?._id || r.studentId?.id || r.studentId);
        initialAttendance[id] = r.status;
        initialRemarks[id] = r.remarks || '';
      });
      setAttendance(initialAttendance);
      setRemarks(initialRemarks);
      setExistingRecord(existing);
      setShowExisting(Boolean(existing));
    } catch (e) {
      if (sequence !== loadSequence.current) return;
      setStudents([]);
      setAttendance({});
      setRemarks({});
      setError(e.response?.data?.message || 'Failed to load students or existing attendance.');
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  };

  const checkExistingAttendance = async () => {
    if (!filters.classId || !filters.sectionId || !filters.date) {
      setExistingRecord(null);
      setShowExisting(false);
      return;
    }
    try {
      const res = await api.get('/attendance', {
        params: {
          classId: filters.classId,
          sectionId: filters.sectionId,
          date: filters.date,
        },
      });
      const record = res.data.data?.[0];
      if (res.data.success && record) {
        setExistingRecord(record);
        setShowExisting(true);
        // Pre-fill attendance and remarks from existing record
        const existingAttendance = {};
        const existingRemarks = {};
        record.records?.forEach(r => {
          const id = String(r.studentId?._id || r.studentId?.id || r.studentId);
          existingAttendance[id] = r.status;
          existingRemarks[id] = r.remarks || '';
        });
        setAttendance(existingAttendance);
        setRemarks(existingRemarks);
      } else {
        setExistingRecord(null);
        setShowExisting(false);
      }
    } catch (e) {
      setExistingRecord(null);
      setShowExisting(false);
    }
  };

  const handleAttendanceChange = (studentId, status) => {
    setAttendance(prev => ({ ...prev, [studentId]: status }));
    setHasUnsavedChanges(true);
  };

  const handleRemarkChange = (studentId, remark) => {
    setRemarks(prev => ({ ...prev, [studentId]: remark }));
    setHasUnsavedChanges(true);
  };

  const markAll = (status) => {
    const newAttendance = {};
    students.forEach(s => { newAttendance[s.id] = status; });
    setAttendance(newAttendance);
    setHasUnsavedChanges(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!filters.classId || !filters.sectionId || !filters.date) {
      setError('Please select class, section, and date.');
      return;
    }
    if (students.length === 0) {
      setError('No students found for this class/section.');
      return;
    }

    const records = students.map(s => ({
      studentId: s.id,
      status: attendance[s.id] || 'PRESENT',
      remarks: remarks[s.id] || '',
    })).filter(r => r.status);

    if (records.length === 0) {
      setError('No attendance records to save.');
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');

    try {
      const res = await api.post('/attendance', {
        classId: filters.classId,
        sectionId: filters.sectionId,
        sessionId: filters.sessionId || null,
        date: filters.date,
        subjectId: filters.subjectId || null,
        records,
      });
      if (res.data.success) {
        queryClient.invalidateQueries({ queryKey: ['attendance'] });
        setSuccess('Attendance saved successfully!');
        setHasUnsavedChanges(false);
        setShowExisting(true);
        setExistingRecord(res.data.data);
        // Refresh attendance for this class/section/date
        checkExistingAttendance();
      } else {
        setError(res.data.message || 'Failed to save attendance.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save attendance.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateAttendance = async (e) => {
    e.preventDefault();
    if (!filters.classId || !filters.sectionId || !filters.date) {
      setError('Please select class, section, and date.');
      return;
    }

    const records = students.map(s => ({
      studentId: s.id,
      status: attendance[s.id] || 'PRESENT',
      remarks: remarks[s.id] || '',
    })).filter(r => r.status);

    if (records.length === 0) {
      setError('No attendance records to update.');
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');

    try {
      const res = await api.post('/attendance', {
        classId: filters.classId,
        sectionId: filters.sectionId,
        sessionId: filters.sessionId || null,
        date: filters.date,
        subjectId: filters.subjectId || null,
        records,
      });
      if (res.data.success) {
        queryClient.invalidateQueries({ queryKey: ['attendance'] });
        setSuccess('Attendance updated successfully!');
        setHasUnsavedChanges(false);
        checkExistingAttendance();
      } else {
        setError(res.data.message || 'Failed to update attendance.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update attendance.');
    } finally {
      setSaving(false);
    }
  };

  const getStatusColor = (status) => {
    const s = ATTENDANCE_STATUSES.find(s => s.value === status);
    return s?.color || 'bg-slate-100 text-slate-700';
  };

  const getStudentAttendance = (studentId) => {
    return attendance[studentId] || 'PRESENT';
  };

  const presentCount = students.filter(s => getStudentAttendance(s.id) === 'PRESENT').length;
  const absentCount = students.filter(s => getStudentAttendance(s.id) === 'ABSENT').length;
  const lateCount = students.filter(s => getStudentAttendance(s.id) === 'LATE').length;
  const halfDayCount = students.filter(s => getStudentAttendance(s.id) === 'HALF_DAY').length;
  const leaveCount = students.filter(s => getStudentAttendance(s.id) === 'LEAVE').length;
  const excusedCount = students.filter(s => getStudentAttendance(s.id) === 'EXCUSED').length;

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
      
      const shortcut = STATUS_SHORTCUTS.find(s => s.key === e.key.toLowerCase());
      if (shortcut && students.length > 0) {
        // Apply to first student without explicit status or cycle through
        const firstStudent = students[0];
        if (firstStudent) {
          handleAttendanceChange(firstStudent.id, shortcut.value);
        }
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [students]);

  // Calculate stats for summary
  const stats = useMemo(() => {
    const present = students.filter(s => getStudentAttendance(s.id) === 'PRESENT').length;
    const late = students.filter(s => getStudentAttendance(s.id) === 'LATE').length;
    const halfDay = students.filter(s => getStudentAttendance(s.id) === 'HALF_DAY').length;
    const absent = students.filter(s => getStudentAttendance(s.id) === 'ABSENT').length;
    const leave = students.filter(s => getStudentAttendance(s.id) === 'LEAVE').length;
    const excused = students.filter(s => getStudentAttendance(s.id) === 'EXCUSED').length;
    const total = students.length;
    const presentWeight = present + late + halfDay;
    const percentage = total > 0 ? ((presentWeight / total) * 100).toFixed(1) : 0;
    
    return {
      totalStudents: total,
      presentDays: present,
      lateDays: late,
      halfDayDays: halfDay,
      absentDays: absent,
      leaveDays: leave,
      excusedDays: excused,
      attendancePercentage: percentage
    };
  }, [students, attendance]);

  if (loading) {
    return <div role="status" aria-label="Loading attendance" className="space-y-4"><div className="h-8 w-48 bg-slate-200 rounded animate-pulse" /><div className="h-24 bg-slate-200 rounded-xl animate-pulse" /><div className="h-64 bg-slate-200 rounded-xl animate-pulse" /></div>;
  }

  return (
    <div className="space-y-6 max-w-7xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Calendar className="w-5 h-5 text-emerald-600" />
            <span>Mark Attendance</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Select class, section, and date to mark attendance for your students
          </p>
        </div>
        <Link
          to={user?.role === 'admin' || user?.role === 'super_admin' || user?.isOwner ? '/admin/attendance' : '/teacher/attendance'}
          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium flex items-center gap-1"
        >
          <Calendar className="w-3.5 h-3.5" /> Dashboard
        </Link>
      </div>

      {error && (
        <div role="alert" className="attendance-toast p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div role="status" className="attendance-toast p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Filters */}
      <form id="attendance-form" onSubmit={showExisting ? handleUpdateAttendance : handleSubmit}>
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Academic Session *</label>
            <select
              value={filters.sessionId}
              onChange={e => setFilters(f => ({ ...f, sessionId: e.target.value }))}
              required
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Select Session</option>
              {filters.sessionId && !sessions.find(s => s.id === filters.sessionId) && (
                <option value={filters.sessionId}>Current Session</option>
              )}
              {sessions.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Date *</label>
            <input
              type="date"
              value={filters.date}
              onChange={e => setFilters(f => ({ ...f, date: e.target.value }))}
              required
              max={new Date().toLocaleDateString('en-CA')}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Class *</label>
            <select
              value={filters.classId}
              onChange={e => setFilters(f => ({ ...f, classId: e.target.value, sectionId: '' }))}
              required
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Select Class</option>
              {classes.map(c => (
                <option key={c.id} value={c.id}>{c.name} (Grade {c.gradeLevel})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Section *</label>
            <select
              value={filters.sectionId}
              onChange={e => setFilters(f => ({ ...f, sectionId: e.target.value }))}
              required
              disabled={!filters.classId}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Select Section</option>
              {sections.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Subject</label>
            <select
              value={filters.subjectId}
              onChange={e => setFilters(f => ({ ...f, subjectId: e.target.value }))}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">All Subjects (General)</option>
              {subjects.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Students Table */}
      {students.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {students.length} Students - {filters.classId && filters.sectionId ? 'Class/Section Selected' : 'Select Class & Section'}
              </h2>
              <div className="flex items-center gap-2 text-xs">
                <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                  Present: {students.filter(s => attendance[s.id] === 'PRESENT').length}
                </span>
                <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400">
                  Absent: {students.filter(s => attendance[s.id] === 'ABSENT').length}
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
                  Late: {students.filter(s => attendance[s.id] === 'LATE').length}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name or roll..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  markAll('PRESENT');
                  setHasUnsavedChanges(true);
                }}
                className="px-3 py-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium inline-flex items-center"
              >
                <UserCheck className="w-3.5 h-3.5 mr-1" /> All Present
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = { ...attendance };
                  students.forEach((s) => {
                    if (!next[s.id]) next[s.id] = 'ABSENT';
                  });
                  setAttendance(next);
                  setHasUnsavedChanges(true);
                }}
                className="px-3 py-1.5 text-xs bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-medium inline-flex items-center"
              >
                <UserX className="w-3.5 h-3.5 mr-1" /> Remaining Absent
              </button>
              <button
                type="button"
                onClick={() => markAll('LATE')}
                className="px-3 py-1.5 text-xs bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-medium"
              >
                <Clock className="w-3.5 h-3.5 mr-1" /> All Late
              </button>
              <button
                type="button"
                onClick={() => markAll('EXCUSED')}
                className="px-3 py-1.5 text-xs bg-slate-600 hover:bg-slate-700 text-white rounded-lg font-medium"
              >
                <AlertTriangle className="w-3.5 h-3.5 mr-1" /> All Excused
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 uppercase text-[10px] border-b border-slate-100 dark:border-slate-800 sticky top-0">
                <tr>
                  <th className="px-4 py-3 text-left w-10">Roll</th>
                  <th className="px-4 py-3 text-left">Student Name</th>
                  <th className="px-4 py-3 text-left">Enrollment</th>
                  <th className="px-4 py-3 text-left">Attendance</th>
                  <th className="px-4 py-3 text-left">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {students.filter(s => [s.fullName, s.rollNumber, s.enrollmentNumber].some(value => String(value || '').toLowerCase().includes(searchQuery.trim().toLowerCase()))).map((s) => {
                  const currentStatus = attendance[s.id] || 'PRESENT';
                  const statusButtons = ATTENDANCE_STATUSES.map(status => (
                    <button
                      key={status.value}
                      type="button"
                      onClick={() => handleAttendanceChange(s.id, status.value)}
                      className={`px-2.5 py-1 rounded text-[10px] font-medium transition ${attendance[s.id] === status.value ? status.color + ' ring-2 ring-offset-2 ring-offset-white dark:ring-offset-slate-900' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'}`}
                    >
                      {status.label}
                    </button>
                  ));
                  return (
                    <tr key={s.id} className="border-b border-slate-50 dark:border-slate-800/50 hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3">{s.rollNumber || 'â€”'}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800 dark:text-slate-200">{s.fullName}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400 text-[10px]">{s.enrollmentNumber}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {statusButtons}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="text"
                          placeholder="Remarks..."
                          value={remarks[s.id] || ''}
                          onChange={e => handleRemarkChange(s.id, e.target.value)}
                          className="w-full px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {students.length === 0 && !loading && filters.classId && filters.sectionId && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-400">
          No students found for this class/section combination.
        </div>
      )}

      </form>

      {/* Submit Actions (sticky on mobile) */}
      <div className="sticky bottom-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur flex flex-col sm:flex-row sm:items-center justify-end gap-3 py-3 px-4 -mx-4 sm:mx-0 sm:px-0 border-t border-slate-200 dark:border-slate-800">
        {hasUnsavedChanges && (
          <span className="text-xs font-medium text-amber-600 dark:text-amber-400 sm:mr-auto">
            Unsaved attendance changes
          </span>
        )}
        <button
          type="button"
          onClick={() => {
            if (filters.classId && filters.sectionId && filters.date) loadStudents(filters.classId, filters.sectionId, filters.date);
            setHasUnsavedChanges(false);
            setError('');
            setSuccess('');
          }}
          className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          Reset Form
        </button>
        <button
          type="submit"
          disabled={saving || !filters.classId || !filters.sectionId || !filters.date || students.length === 0}
          form="attendance-form"
          className="min-h-[44px] sm:min-h-0 px-5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving...' : (showExisting ? 'Update Attendance' : 'Save Attendance')}</span>
        </button>
      </div>
    </div>
  );
}
