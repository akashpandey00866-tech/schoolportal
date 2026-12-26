import React, { useMemo } from 'react';
import { CheckCircle2, XCircle, Clock, MinusCircle, AlertTriangle, MinusCircle as MinusCircleIcon } from 'lucide-react';
import { ATTENDANCE_STATUSES, calculateAttendanceStats } from '../constants/attendanceStatuses';

const STATUS_ICONS = {
  PRESENT: CheckCircle2,
  ABSENT: XCircle,
  LATE: Clock,
  HALF_DAY: MinusCircle,
  LEAVE: AlertTriangle,
  EXCUSED: MinusCircleIcon
};

const SUMMARY_CARDS = [
  { key: 'totalDays', label: 'Total Days', color: 'text-slate-900 dark:text-white', icon: null },
  { key: 'presentDays', label: 'Present', color: 'text-emerald-600', icon: CheckCircle2 },
  { key: 'absentDays', label: 'Absent', color: 'text-rose-600', icon: XCircle },
  { key: 'lateDays', label: 'Late', color: 'text-amber-600', icon: Clock },
  { key: 'halfDayDays', label: 'Half Day', color: 'text-blue-600', icon: MinusCircle },
  { key: 'leaveDays', label: 'Leave', color: 'text-purple-600', icon: AlertTriangle },
  { key: 'excusedDays', label: 'Excused', color: 'text-slate-600', icon: MinusCircleIcon }
];

const toSummary = (stats) => ({
  totalDays: stats.total,
  presentDays: stats.present,
  absentDays: stats.absent,
  lateDays: stats.late,
  halfDayDays: stats.halfDay,
  leaveDays: stats.leave,
  excusedDays: stats.excused,
  attendancePercentage: stats.percentage,
});

/**
 * AttendanceSummaryCards - Summary cards component for attendance overview
 */
export function AttendanceSummaryCards({
  // Data
  attendance = [],
  records = [],
  students = [],
  
  // Configuration
  layout = 'grid', // 'grid' | 'row' | 'compact'
  showPercentage = true,
  showIcons = true,
  clickable = false,
  onCardClick,
  
  // Customization
  className = '',
  cardClassName = '',
  
  // Data source
  dataSource = 'attendance' // 'attendance' | 'records' | 'summary'
} = {}) {
  // Calculate stats based on data source
  const getStats = () => {
    if (dataSource === 'summary' && attendance) {
      return attendance; // Already a summary object
    }
    
    if (dataSource === 'records' && records.length > 0) {
      return toSummary(calculateAttendanceStats(records));
    }
    
    if (attendance.length > 0) {
      return toSummary(calculateAttendanceStats(attendance));
    }
    
    // Default empty stats
    return {
      totalDays: 0,
      presentDays: 0,
      absentDays: 0,
      lateDays: 0,
      halfDayDays: 0,
      leaveDays: 0,
      excusedDays: 0,
      attendancePercentage: 0
    };
  };
  
  const stats = useMemo(() => getStats(), [attendance, records, students, dataSource]);
  
  const cards = SUMMARY_CARDS.map(card => {
    const value = stats[card.key] || 0;
    const Icon = card.icon;
    
    return (
      <div
        key={card.key}
        className={`bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 ${cardClassName} ${
          clickable ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors' : ''
        }`}
        onClick={() => clickable && onCardClick?.(card.key)}
      >
        <div className="flex items-center gap-2 mb-1">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{card.label}</p>
          {showIcons && card.icon && <Icon className={`w-4 h-4 ${card.color}`} />}
        </div>
        <p className={`text-2xl font-bold ${layout === 'compact' ? 'text-lg' : 'text-2xl'} ${card.color} mt-0.5`}>
          {value}
        </p>
      </div>
    );
  });
  
  // Main percentage card (larger, prominent)
  const percentageCard = (
    <div
      className={`bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 ${cardClassName} relative overflow-hidden`}
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Attendance %</p>
          <p className={`text-3xl font-bold ${stats.attendancePercentage >= 75 ? 'text-emerald-600' : 'text-rose-600'} mt-1`}>
            {stats.attendancePercentage}%
          </p>
        </div>
        <div className="text-5xl font-bold text-emerald-600/20 dark:text-emerald-400/20">
          {'%'}
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2 text-xs">
        <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
          Present: {stats.presentDays || 0}
        </span>
        <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400">
          Absent: {stats.absentDays || 0}
        </span>
        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
          Late: {stats.lateDays || 0}
        </span>
      </div>
    </div>
  );
  
  // Layout configurations
  const layouts = {
    grid: () => (
      <div className={`grid grid-cols-3 sm:grid-cols-4 gap-2 sm:gap-3 ${className}`}>
        {percentageCard}
        {cards}
      </div>
    ),
    row: () => (
      <div className={`flex flex-wrap gap-3 ${className}`}>
        {percentageCard}
        {cards}
      </div>
    ),
    compact: () => (
      <div className={`flex flex-wrap gap-2 ${className}`}>
        <div className={`flex-1 min-w-[140px] bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3`}>
          <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Attendance</p>
          <p className={`text-xl font-bold ${stats.attendancePercentage >= 75 ? 'text-emerald-600' : 'text-rose-600'} mt-0.5`}>
            {stats.attendancePercentage}%
          </p>
        </div>
        {SUMMARY_CARDS.slice(1, 4).map(card => (
          <div key={card.key} className="flex-1 min-w-[100px] bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-2">
            <p className="text-[9px] font-semibold text-slate-500 dark:text-slate-400">{card.label}</p>
            <p className={`text-lg font-bold mt-0.5 ${card.color}`}>{stats[card.key] || 0}</p>
          </div>
        ))}
      </div>
    )
  };
  
  return (
    <div className={className}>
      {layouts[layout] ? layouts[layout]() : layouts.grid()}
    </div>
  );
}

export default AttendanceSummaryCards;
