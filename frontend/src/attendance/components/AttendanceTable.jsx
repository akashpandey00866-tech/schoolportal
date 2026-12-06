import React from 'react';
import { AttendanceStatusSelector } from './AttendanceStatusSelector';
import { STATUS_COLORS, ATTENDANCE_STATUSES, getStatusConfig } from '../constants/attendanceStatuses';
import { CheckCircle2, XCircle, Clock, MinusCircle, AlertTriangle, UserCheck, UserX } from 'lucide-react';

const STATUS_ICONS = {
  PRESENT: CheckCircle2,
  ABSENT: XCircle,
  LATE: Clock,
  HALF_DAY: MinusCircle,
  LEAVE: AlertTriangle,
  EXCUSED: MinusCircle
};

/**
 * AttendanceTable - Reusable attendance table component
 * Supports both teacher marking and student/admin viewing modes
 */
export function AttendanceTable({
  // Data
  students = [],
  attendance = {},
  records = [],
  
  // Mode
  mode = 'view', // 'mark' | 'view' | 'edit'
  
  // Configuration
  columns = [],
  showRollNumber = true,
  showEnrollment = true,
  showRemarks = false,
  showStatus = true,
  showActions = false,
  
  // Callbacks
  onAttendanceChange,
  onRemarkChange,
  onRowClick,
  onBulkAction,
  
  // State
  loading = false,
  error = null,
  
  // Customization
  showSummary = true,
  compact = false,
  stickyHeader = true,
  
  // Styling
  className = '',
  striped = true,
  hoverable = true
} = {}) {
  // Default columns based on mode
  const defaultColumns = mode === 'mark' ? [
    { key: 'roll', label: 'Roll', width: 'w-10' },
    { key: 'name', label: 'Student Name', width: '' },
    { key: 'enrollment', label: 'Enrollment', width: '' },
    { key: 'attendance', label: 'Attendance', width: '' },
    { key: 'remarks', label: 'Remarks', width: '' }
  ] : [
    { key: 'date', label: 'Date', width: '' },
    { key: 'class', label: 'Class / Section', width: '' },
    { key: 'student', label: 'Student', width: '' },
    { key: 'enrollment', label: 'Enrollment', width: '' },
    { key: 'status', label: 'Status', width: '' },
    { key: 'remarks', label: 'Remarks', width: '' },
    { key: 'markedBy', label: 'Marked By', width: '' },
    { key: 'markedAt', label: 'Date Marked', width: '' }
  ];
  
  const cols = columns.length > 0 ? columns : defaultColumns;
  
  // Get status color classes
  const getStatusColor = (status) => {
    return STATUS_COLORS[status] || 'bg-slate-100 text-slate-700';
  };
  
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600" />
      </div>
    );
  }
  
  if (error) {
    return (
      <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 text-red-700 text-xs flex items-center gap-2">
        <span className="w-4 h-4 shrink-0">⚠</span>
        <span>{error}</span>
      </div>
    );
  }
  
  // Calculate summary for mark mode
  const presentCount = mode === 'mark' ? Object.values(attendance).filter(s => s === 'PRESENT').length : 0;
  const absentCount = mode === 'mark' ? Object.values(attendance).filter(s => s === 'ABSENT').length : 0;
  const lateCount = mode === 'mark' ? Object.values(attendance).filter(s => s === 'LATE').length : 0;
  const leaveCount = mode === 'mark' ? Object.values(attendance).filter(s => s === 'LEAVE').length : 0;
  const excusedCount = mode === 'mark' ? Object.values(attendance).filter(s => s === 'EXCUSED').length : 0;
  
  const renderStatusBadge = (status, small = false) => {
    const config = ATTENDANCE_STATUSES.find(s => s.value === status) || { label: status, color: 'bg-slate-100 text-slate-700' };
    return (
      <span className={`inline-flex items-center gap-1 px-2 py-${small ? '0.5' : '1'} rounded-full text-[10px] font-medium ${config.color}`}>
        {status}
      </span>
    );
  };
  
  const renderStatusButtons = (studentId, disabled = false) => {
    if (!onAttendanceChange) return null;
    
    return (
      <div className="flex flex-wrap gap-1">
        {ATTENDANCE_STATUSES.map(status => (
          <button
            key={status.value}
            type="button"
            onClick={() => !disabled && onAttendanceChange(studentId, status.value)}
            disabled={disabled}
            className={`
              px-2.5 py-1 rounded text-[10px] font-medium transition ${attendance[studentId] === status.value 
                ? `${ATTENDANCE_STATUSES.find(s => s.value === status)?.color || ''} ring-2 ring-offset-2 ring-offset-white dark:ring-offset-slate-900`
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`
            }
          >
            {status.label}
          </button>
        ))}
      </div>
    );
  };
  
  // Render table body
  const renderBody = () => {
    if (mode === 'mark') {
      if (students.length === 0) {
        return (
          <tbody>
            <tr>
              <td colSpan={cols.length} className="px-4 py-8 text-center text-xs text-slate-400">
                No students found for this class/section combination.
              </td>
            </tr>
          </tbody>
        );
      }
      
      return (
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {students.map((s, idx) => {
            return (
              <tr key={s.id} className="border-b border-slate-50 dark:border-slate-800/50 hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-800 dark:text-slate-200">{s.fullName}</p>
                </td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-400 text-[10px]">{s.enrollmentNumber}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    {ATTENDANCE_STATUSES.map(status => (
                      <button
                        key={status.value}
                        type="button"
                        onClick={() => onAttendanceChange?.(s.id, status.value)}
                        className={`px-2.5 py-1 rounded text-[10px] font-medium transition ${attendance[s.id] === status.value 
                          ? status.color + ' ring-2 ring-offset-2 ring-offset-white dark:ring-offset-slate-900' 
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'}`}
                      >
                        {status.label}
                      </button>
                    ))}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <input
                    type="text"
                    placeholder="Remarks..."
                    className="w-full px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    onChange={e => onRemarkChange?.(students[idx].id, e.target.value)}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      );
    }
    
    // View/Edit mode - render records
    if (records.length === 0) {
      return (
        <tbody>
          <tr>
            <td colSpan={cols.length} className="px-4 py-8 text-center text-xs text-slate-400">
              No attendance records found matching the filters.
            </td>
          </tr>
        </tbody>
      );
    }
    
    return (
      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
        {records.map((a, idx) => {
          return (
            <tr key={a.id || idx} className="border-b border-slate-50 dark:border-slate-800/50 hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
              <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{a.date}</td>
              <td className="px-4 py-3">
                <p className="font-medium text-slate-800 dark:text-slate-200">{a.className || a.classId}</p>
                <p className="text-slate-400 ml-1">{a.sectionName || a.sectionId || '—'}</p>
              </td>
              <td className="px-4 py-3">
                <p className="font-medium text-slate-800 dark:text-slate-200">{a.studentName || 'Unknown'}</p>
                <p className="text-[10px] text-slate-400">{a.enrollmentNumber || a.studentEnrollment || a.studentId}</p>
              </td>
              <td className="px-4 py-3 text-slate-600 dark:text-slate-400 text-[10px]">{a.enrollmentNumber || a.studentEnrollment || '—'}</td>
              <td className="px-4 py-3">
                <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-medium ${STATUS_COLORS[a.status] || 'bg-slate-100 text-slate-600'}`}>
                  {a.status}
                </span>
              </td>
              <td className="px-4 py-3 text-slate-600 dark:text-slate-400 text-[11px] max-w-xs truncate">{a.remarks || '—'}</td>
              <td className="px-4 py-3 text-slate-600 dark:text-slate-400 text-[10px]">{a.markedByName || a.markedByEmail || '—'}</td>
              <td className="px-4 py-3 text-slate-600 dark:text-slate-400 text-[10px]">{a.createdAt ? new Date(a.createdAt).toLocaleString() : '—'}</td>
              <td className="px-4 py-3">
                {onRowClick && (
                  <button
                    onClick={() => onRowClick(a)}
                    className="text-indigo-600 hover:underline font-medium text-xs"
                  >
                    View
                  </button>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    );
  };
  
  const tableCols = mode === 'mark' ? [
    { key: 'name', label: 'Student Name', width: '' },
    { key: 'enrollment', label: 'Enrollment', width: '' },
    { key: 'attendance', label: 'Attendance', width: '' },
    { key: 'remarks', label: 'Remarks', width: '' }
  ] : [
    { key: 'date', label: 'Date', width: '' },
    { key: 'class', label: 'Class / Section', width: '' },
    { key: 'student', label: 'Student', width: '' },
    { key: 'enrollment', label: 'Enrollment', width: '' },
    { key: 'status', label: 'Status', width: '' },
    { key: 'remarks', label: 'Remarks', width: '' },
    { key: 'markedBy', label: 'Marked By', width: '' },
    { key: 'markedAt', label: 'Date Marked', width: '' }
  ];
  
  const tableClassName = `
    w-full text-xs 
    ${striped ? '' : ''}
    ${hoverable ? '' : ''}
    ${className}
  `;
  
  return (
    <div className={`bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden ${className}`}>
      {/* Summary Bar for Mark Mode */}
      {mode === 'mark' && students.length > 0 && showSummary && (
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-white">
              {students.length} Students
            </h2>
            <div className="flex items-center gap-2 text-xs">
              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                Present: {Object.values(attendance).filter(s => s === 'PRESENT').length}
              </span>
              <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400">
                Absent: {Object.values(attendance).filter(s => s === 'ABSENT').length}
              </span>
              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
                Late: {Object.values(attendance).filter(s => s === 'LATE').length}
              </span>
              <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400">
                Leave: {Object.values(attendance).filter(s => s === 'LEAVE').length}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onBulkAction?.('PRESENT')}
              className="px-3 py-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium"
            >
              <UserCheck className="w-3.5 h-3.5 mr-1 inline" /> All Present
            </button>
            <button
              type="button"
              onClick={() => onBulkAction?.('ABSENT')}
              className="px-3 py-1.5 text-xs bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-medium"
            >
              <UserX className="w-3.5 h-3.5 mr-1 inline" /> All Absent
            </button>
            <button
              type="button"
              onClick={() => onBulkAction?.('LATE')}
              className="px-3 py-1.5 text-xs bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-medium"
            >
              <Clock className="w-3.5 h-3.5 mr-1 inline" /> All Late
            </button>
          </div>
        </div>
      )}
      
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 uppercase text-[10px] border-b border-slate-100 dark:border-slate-800 sticky top-0">
            <tr>
              {tableCols.map((col, idx) => (
                <th key={col.key || idx} className={`px-4 py-3 text-left ${col.width || ''}`}>
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {renderBody()}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default AttendanceTable;