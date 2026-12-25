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
import { AttendanceHeader, AttendanceMetric, AttendanceSectionHeading } from '../../components/AttendanceUI';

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
  const [sessionConflict, setSessionConflict] = useState(false);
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
    if (filters.classId && filters.sectionId && filters.sessionId) {
      loadStudents(filters.classId, filters.sectionId, filters.date, filters.sessionId);
    } else {
      loadSequence.current += 1;
      setLoading(false);
      setStudents([]);
      setAttendance({});
      setRemarks({});
      setSessionConflict(false);
      setShowExisting(false);
    }
  }, [filters.classId, filters.sectionId, filters.date, filters.sessionId]);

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
      const activeSessions = (seRes.data.data || []).filter(s => s.isActive);
      const activeSes = activeSessions.length === 1 ? activeSessions[0] : null;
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

  const loadStudents = async (classId, sectionId, date, sessionId) => {
    const sequence = ++loadSequence.current;
    setLoading(true);
    setError('');
    setStudents([]);
    setSessionConflict(false);
    try {
      const [res, existingRes] = await Promise.all([
        api.get('/attendance/students', { params: { classId, sectionId, sessionId } }),
        api.get('/attendance', { params: { classId, sectionId, date } }),
      ]);
      if (sequence !== loadSequence.current) return;
      const students = res.data.data || [];
      const existingRecords = existingRes.data.data || [];
      const duplicateRecords = existingRecords.length > 1 || Number(existingRes.data.pagination?.total || 0) > 1;
      const existing = existingRecords[0] || null;
      const existingSessionId = String(existing?.sessionId?._id || existing?.sessionId?.id || existing?.sessionId || '');
      const sessionMismatch = Boolean(existing && existingSessionId !== String(sessionId));
      const rosterIds = new Set(students.map(student => String(student.id)));
      const missingRecordedStudents = Boolean(existing && (existing.records || []).some(record => !rosterIds.has(String(record.studentId?._id || record.studentId?.id || record.studentId))));
      const conflict = duplicateRecords || sessionMismatch || missingRecordedStudents;
      setStudents(students);
      // Initialize attendance with PRESENT as default
      const initialAttendance = {};
      const initialRemarks = {};
      students.forEach(s => {
        initialAttendance[s.id] = 'PRESENT';
        initialRemarks[s.id] = '';
      });
      (conflict ? [] : existing?.records || []).forEach(r => {
        const id = String(r.studentId?._id || r.studentId?.id || r.studentId);
        initialAttendance[id] = r.status;
        initialRemarks[id] = r.remarks || '';
      });
      setAttendance(initialAttendance);
      setRemarks(initialRemarks);
      setExistingRecord(existing);
      setShowExisting(Boolean(existing));
      setSessionConflict(conflict);
      if (duplicateRecords) setError('Multiple attendance records exist for this class, section and date. Saving is disabled; please contact an administrator.');
      else if (sessionMismatch) setError('Attendance already exists for this class and date under a different or unspecified session. Please contact an administrator before saving.');
      else if (missingRecordedStudents) setError('The existing attendance includes students missing from the current roster. Saving is disabled to protect their records; please contact an administrator.');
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
    if (sessionConflict || !filters.sessionId) return;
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
    if (sessionConflict || !filters.sessionId) return;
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

  const statusStyle = {
    PRESENT: ['#16a34a', '#dcfce7'], ABSENT: ['#dc2626', '#fee2e2'],
    LATE: ['#d97706', '#fef3c7'], LEAVE: ['#7c3aed', '#ede9fe'],
    HALF_DAY: ['#2563eb', '#dbeafe'], EXCUSED: ['#64748b', '#f1f5f9'],
  };
  const visibleStudents = students.filter(s => [s.fullName, s.rollNumber, s.enrollmentNumber].some(value => String(value || '').toLowerCase().includes(searchQuery.trim().toLowerCase())));

  return <div className="att-page">
    <AttendanceHeader eyebrow="Teacher workspace / Attendance" title="Mark Attendance" description="A clear view of your class, all in one place." actions={<Link className="att-btn" to={user?.role === 'admin' || user?.role === 'super_admin' || user?.isOwner ? '/admin/attendance' : '/teacher/attendance'}><Calendar size={16} /> Dashboard</Link>} />
    {error && <div role="alert" className="attendance-toast p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">{error}</div>}
    {success && <div role="status" className="attendance-toast p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">{success}</div>}
    <div className="att-metrics">
      <AttendanceMetric label="Students" value={students.length} detail="In selected class" icon={UserCheck} />
      <AttendanceMetric label="Present" value={sessionConflict ? '—' : stats.presentDays} detail="Marked present" icon={CheckCircle2} tone="green" />
      <AttendanceMetric label="Absent" value={sessionConflict ? '—' : stats.absentDays} detail="Marked absent" icon={UserX} tone="red" />
      <AttendanceMetric label="Late / Leave" value={sessionConflict ? '—' : stats.lateDays + stats.leaveDays} detail="Need attention" icon={Clock} tone="amber" />
    </div>
    <form id="attendance-form" onSubmit={showExisting ? handleUpdateAttendance : handleSubmit} className="att-page">
      <section className="att-panel att-roster-filters">
        <AttendanceSectionHeading eyebrow="01 / Class selection" title="Choose your class" description="Select the session and date to load your student roster." />
        <div className="att-filter-grid">
          <label className="att-field">Academic session<select value={filters.sessionId} onChange={e => setFilters(f => ({ ...f, sessionId: e.target.value }))} required><option value="">Select Session</option>{filters.sessionId && !sessions.find(s => s.id === filters.sessionId) && <option value={filters.sessionId}>Current Session</option>}{sessions.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="att-field">Class<select value={filters.classId} onChange={e => setFilters(f => ({ ...f, classId: e.target.value, sectionId: '' }))} required><option value="">Select Class</option>{classes.map(c => <option key={c.id} value={c.id}>{c.name} (Grade {c.gradeLevel})</option>)}</select></label>
          <label className="att-field">Section<select value={filters.sectionId} onChange={e => setFilters(f => ({ ...f, sectionId: e.target.value }))} required disabled={!filters.classId}><option value="">Select Section</option>{sections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="att-field">Date<input type="date" value={filters.date} onChange={e => setFilters(f => ({ ...f, date: e.target.value }))} required max={new Date().toLocaleDateString('en-CA')} /></label>
          <label className="att-field">Subject<select value={filters.subjectId} onChange={e => setFilters(f => ({ ...f, subjectId: e.target.value }))}><option value="">All Subjects (General)</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        </div>
        {filters.sessionId && sessions.some(session => session.id === filters.sessionId && !session.isActive) && <p className="att-banner" style={{marginTop:14}}>This roster uses students' current class, section and session. Students promoted since this session may not appear.</p>}
      </section>
      <section className="att-panel">
        <AttendanceSectionHeading eyebrow="02 / Student roster" title="Attendance register" description={students.length ? `${students.length} students in this class · Select a status for each student.` : 'Choose a class and section to get started.'} action={<span className="att-badge">{showExisting ? 'Editing existing record' : 'New attendance'}</span>} />
        {students.length > 0 && !showExisting && <p className="att-banner">New students are initially marked Present. Review each status before saving.</p>}
        {students.length > 0 ? <>
          <div className="att-toolbar" style={{marginBottom:16}}>
            <div className="att-search"><Search size={16} /><input className="att-input" type="text" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search name or roll..." /></div>
            <div className="att-actions"><button type="button" className="att-btn" disabled={sessionConflict} onClick={() => markAll('PRESENT')}><UserCheck size={15} /> All Present</button><button type="button" className="att-btn" disabled={sessionConflict} onClick={() => { const next = { ...attendance }; students.forEach(s => { if (!next[s.id]) next[s.id] = 'ABSENT'; }); setAttendance(next); setHasUnsavedChanges(true); }}>Remaining Absent</button><button type="button" className="att-btn" disabled={sessionConflict} onClick={() => markAll('LATE')}><Clock size={15} /> All Late</button><button type="button" className="att-btn" disabled={sessionConflict} onClick={() => markAll('EXCUSED')}>All Excused</button></div>
          </div>
          <div className="att-table-wrap att-roster"><table className="att-table"><thead><tr><th>Roll</th><th>Student</th><th>Attendance</th><th>Remarks</th></tr></thead><tbody>{visibleStudents.map(s => <tr key={s.id}>
            <td>{s.rollNumber || '—'}</td><td><div className="att-student"><span className="att-avatar">{(s.fullName || 'S').split(' ').map(part => part[0]).slice(0,2).join('').toUpperCase()}</span><span><strong>{s.fullName}</strong><small>{s.enrollmentNumber}</small></span></div></td>
            <td><div className="att-statuses">{sessionConflict ? <span className="att-chart-caption">Status unavailable until the data conflict is resolved.</span> : ATTENDANCE_STATUSES.map(status => <button key={status.value} type="button" className="att-status" aria-pressed={(attendance[s.id] || 'PRESENT') === status.value} style={{'--status-color': statusStyle[status.value][0], '--status-bg': statusStyle[status.value][1]}} onClick={() => handleAttendanceChange(s.id, status.value)}>{status.label}</button>)}</div></td>
            <td><input className="att-input" aria-label={`Remarks for ${s.fullName}`} placeholder="Add a note" value={remarks[s.id] || ''} disabled={sessionConflict} onChange={e => handleRemarkChange(s.id, e.target.value)} /></td>
          </tr>)}</tbody></table></div>
          {!visibleStudents.length && <div className="att-empty">No students match your search.</div>}
        </> : <div className="att-empty"><Calendar size={25} style={{margin:'0 auto 10px',color:'#93c5fd'}} />{filters.classId && filters.sectionId ? 'No students found for this class and section.' : 'Your student roster will appear here.'}</div>}
      </section>
    </form>
    <div className="att-savebar"><p>{sessionConflict ? 'Saving is disabled until the attendance data conflict is resolved.' : hasUnsavedChanges ? 'You have unsaved changes.' : 'Review the register before saving.'}</p><div className="att-actions"><button type="button" className="att-btn" onClick={() => { if (filters.classId && filters.sectionId && filters.date && filters.sessionId) loadStudents(filters.classId, filters.sectionId, filters.date, filters.sessionId); setHasUnsavedChanges(false); setError(''); setSuccess(''); }}>Reset Form</button><button type="submit" form="attendance-form" className="att-btn att-btn-primary" disabled={saving || sessionConflict || !filters.sessionId || !filters.classId || !filters.sectionId || !filters.date || !students.length}><Save size={16} />{saving ? 'Saving...' : showExisting ? 'Update Attendance' : 'Save Attendance'}</button></div></div>
  </div>;
}
