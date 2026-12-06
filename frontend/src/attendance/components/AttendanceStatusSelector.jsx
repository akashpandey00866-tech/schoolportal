import React from 'react';
import { ATTENDANCE_STATUSES, STATUS_COLORS } from '../constants/attendanceStatuses';

/**
 * AttendanceStatusSelector - Reusable status selector component
 * Used for marking attendance with visual status buttons
 */
export function AttendanceStatusSelector({
  studentId,
  currentStatus,
  onChange,
  disabled = false,
  size = 'default', // 'default' | 'compact' | 'large'
  showLabels = true,
  variant = 'buttons' // 'buttons' | 'dropdown' | 'radio'
}) {
  const configs = {
    default: { btnClass: 'px-2.5 py-1 rounded text-[10px] font-medium transition', iconSize: 'w-3 h-3' },
    compact: { btnClass: 'px-2 py-0.5 rounded text-[9px] font-medium transition', iconSize: 'w-2.5 h-2.5' },
    large: { btnClass: 'px-3 py-1.5 rounded text-xs font-medium transition', iconSize: 'w-3.5 h-3.5' }
  };
  
  const config = configs[size] || configs.default;
  
  if (variant === 'dropdown') {
    return (
      <select
        value={currentStatus}
        onChange={(e) => !disabled && onChange(e.target.value)}
        disabled={disabled}
        className={`w-full px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
      >
        {ATTENDANCE_STATUSES.map(status => (
          <option key={status.value} value={status.value}>
            {status.label}
          </option>
        ))}
      </select>
    );
  }
  
  return (
    <div className={`flex flex-wrap gap-1 ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
      {ATTENDANCE_STATUSES.map((status) => (
        <button
          key={status.value}
          type="button"
          onClick={() => !disabled && onChange(status.value)}
          disabled={disabled}
          className={`
            ${config.btnClass} font-medium transition-all duration-150
            ${currentStatus === status.value 
              ? `${status.color} ring-2 ring-offset-2 ring-offset-white dark:ring-offset-slate-900 shadow-sm`
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
            }
          `}
          title={status.description}
        >
          {showLabels && status.label}
        </button>
      ))}
    </div>
  );
}

export const ATTENDANCE_STATUS_LABELS = {
  PRESENT: 'Present',
  ABSENT: 'Absent',
  LATE: 'Late',
  HALF_DAY: 'Half Day',
  LEAVE: 'Leave',
  EXCUSED: 'Excused'
};

export const STATUS_ICONS = {
  PRESENT: 'CheckCircle2',
  ABSENT: 'XCircle',
  LATE: 'Clock',
  HALF_DAY: 'MinusCircle',
  LEAVE: 'AlertTriangle',
  EXCUSED: 'MinusCircle'
};