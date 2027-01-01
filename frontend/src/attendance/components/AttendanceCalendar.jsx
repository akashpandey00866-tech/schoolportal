import React, { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { STATUS_COLORS, ATTENDANCE_STATUSES, calculateAttendanceStats } from '../constants/attendanceStatuses';

const DOT_COLORS = {
  PRESENT: 'bg-emerald-500',
  LATE: 'bg-amber-500',
  HALF_DAY: 'bg-blue-500',
  ABSENT: 'bg-rose-500',
  LEAVE: 'bg-purple-500',
  EXCUSED: 'bg-slate-500'
};

const STATUS_BG = {
  PRESENT: 'bg-emerald-50 dark:bg-emerald-900/20',
  LATE: 'bg-amber-50 dark:bg-amber-900/20',
  HALF_DAY: 'bg-blue-50 dark:bg-blue-900/20',
  ABSENT: 'bg-rose-50 dark:bg-rose-900/20',
  LEAVE: 'bg-purple-50 dark:bg-purple-900/20',
  EXCUSED: 'bg-slate-50 dark:bg-slate-800'
};

/**
 * AttendanceCalendar - Monthly calendar view for attendance
 * Supports both student view (read-only) and teacher view (with status indicators)
 */
export function AttendanceCalendar({
  // Data
  attendance = [],
  currentMonth = new Date(),
  
  // Configuration
  mode = 'view', // 'view' | 'mark'
  showLegend = true,
  showToday = true,
  showMonthNavigation = true,
  
  // Callbacks
  onDateClick,
  onMonthChange,
  
  // Styling
  className = '',
  compact = false
} = {}) {
  const today = new Date();
  const todayStr = today.toLocaleDateString('en-CA');
  
  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  
  // Create attendance map for quick lookup
  const attendanceMap = useMemo(() => {
    const map = {};
    attendance.forEach(a => {
      map[a.date] = a;
    });
    return map;
  }, [attendance]);
  
  const handleMonthChange = (delta) => {
    const newMonth = new Date(year, month, 1);
    newMonth.setMonth(newMonth.getMonth() + delta);
    onMonthChange?.(newMonth);
  };
  
  const getStatusDot = (status) => {
    if (!status) return null;
    return (
      <div className={`w-1.5 h-1.5 rounded-full mt-1 mx-auto ${DOT_COLORS[status] || 'bg-slate-400'}`} />
    );
  };
  
  const getCellBgClass = (status) => {
    return STATUS_BG[status] || '';
  };
  
  return (
    <div className={`bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 ${className}`}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
        <div className="flex items-center justify-between gap-1 sm:gap-3">
          {showMonthNavigation && (
            <button
              onClick={() => handleMonthChange(-1)}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              aria-label="Previous month"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
          )}
          <h3 className="text-sm font-bold text-slate-900 dark:text-white min-w-0 flex-1 sm:min-w-[140px] text-center">
            {currentMonth.toLocaleString('en-IN', { month: 'long', year: 'numeric' })}
          </h3>
          {showMonthNavigation && (
            <button
              onClick={() => handleMonthChange(1)}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              aria-label="Next month"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          )}
        </div>
        
        {showToday && (
          <button
            onClick={() => onMonthChange?.(new Date())}
            className="px-3 py-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition-colors"
          >
            This Month
          </button>
        )}
      </div>
      
      {/* Calendar Grid */}
      <div className="grid grid-cols-7 gap-0.5 text-center text-[10px]">
        {/* Day Headers */}
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
          <div key={day} className="py-2 font-medium text-slate-500 bg-slate-50 dark:bg-slate-800 rounded">
            {day}
          </div>
        ))}
        
        {/* Empty cells for days before 1st */}
          {[...Array(firstDay)].map((_, i) => (
            <div key={`empty-${i}`} className="aspect-square bg-slate-50 dark:bg-slate-800/50 rounded" />
          ))}
          
          {/* Days of the month */}
          {[...Array(daysInMonth)].map((_, i) => {
            const day = i + 1;
            const dateStr = new Date(year, month, day).toLocaleDateString('en-CA');
            const dayAttendance = attendanceMap[dateStr];
            const isToday = dateStr === todayStr;
            const status = dayAttendance?.status;
            
            let ringClass = '';
            let dotClass = '';
            
            if (isToday) {
              ringClass = 'ring-2 ring-indigo-500';
            }
            
            if (status) {
              dotClass = DOT_COLORS[status] || 'bg-slate-400';
            }
            
            const bgClass = status ? STATUS_BG[status] : 'bg-white dark:bg-slate-800';
            
            return (
              <button type="button"
                aria-label={dateStr}
                disabled={!onDateClick}
                key={day}
                className={`relative aspect-square p-1 rounded ${ringClass} border border-slate-200 dark:border-slate-700 ${bgClass}`}
                onClick={() => onDateClick?.(dateStr)}
              >
                <span className={`text-slate-900 dark:text-white ${isToday ? 'text-indigo-700 dark:text-indigo-300 font-bold' : ''}`}>{day}</span>
                {dotClass && <div className={`w-1.5 h-1.5 rounded-full mt-1 mx-auto ${dotClass}`} />}
              </button>
            );
          })}
        
        {/* Legend */}
        {showLegend && (
          <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 col-span-7">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">Legend</p>
            <div className="flex flex-wrap gap-3 text-xs">
              {ATTENDANCE_STATUSES.map(status => (
                <span key={status.value} className="flex items-center gap-1.5">
                  <span className={`w-2.5 h-2.5 rounded-full ${DOT_COLORS[status.value] || 'bg-slate-400'}`} />
                  <span className="text-slate-600 dark:text-slate-400">{status.label}</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default AttendanceCalendar;
