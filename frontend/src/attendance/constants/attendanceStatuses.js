// Attendance Status Constants
// Single source of truth for attendance statuses across the application

export const ATTENDANCE_STATUSES = [
  { 
    value: 'PRESENT', 
    label: 'Present', 
    shortLabel: 'P',
    color: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400',
    borderColor: 'border-emerald-300',
    icon: 'CheckCircle2',
    weight: 1.0, // Full day weight
    description: 'Student was present for the full session'
  },
  { 
    value: 'ABSENT', 
    label: 'Absent', 
    shortLabel: 'A',
    color: 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400',
    borderColor: 'border-rose-300',
    icon: 'XCircle',
    weight: 0.0,
    description: 'Student was absent for the full session'
  },
  { 
    value: 'LATE', 
    label: 'Late', 
    shortLabel: 'L',
    color: 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
    borderColor: 'border-amber-300',
    icon: 'Clock',
    weight: 0.5, // Half day weight
    description: 'Student arrived late'
  },
  { 
    value: 'HALF_DAY', 
    label: 'Half Day', 
    shortLabel: 'HD',
    color: 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400',
    borderColor: 'border-blue-300',
    icon: 'MinusCircle',
    weight: 0.5,
    description: 'Student attended half day'
  },
  { 
    value: 'LEAVE', 
    label: 'Leave', 
    shortLabel: 'L',
    color: 'bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400',
    borderColor: 'border-purple-300',
    icon: 'AlertTriangle',
    weight: 0.0,
    description: 'Student was on approved leave'
  },
  { 
    value: 'EXCUSED', 
    label: 'Excused', 
    shortLabel: 'E',
    color: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400',
    borderColor: 'border-slate-300',
    icon: 'MinusCircle',
    weight: 0.0,
    description: 'Absence was excused by administration'
  }
];

// Statuses that count as "present" for attendance percentage
export const PRESENT_STATUSES = ['PRESENT', 'LATE', 'HALF_DAY'];

// Statuses that count as "absent" for attendance percentage
export const ABSENT_STATUSES = ['ABSENT', 'LEAVE', 'EXCUSED'];

// Statuses that count as "partial" (partial day)
export const PARTIAL_STATUSES = ['LATE', 'HALF_DAY'];

// Status options for filters/selects
export const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'All Status' },
  ...ATTENDANCE_STATUSES.map(s => ({ value: s.value, label: s.label }))
];

// Helper functions
export const getStatusConfig = (status) => {
  return ATTENDANCE_STATUSES.find(s => s.value === status) || ATTENDANCE_STATUSES[0];
};

export const isPresentStatus = (status) => PRESENT_STATUSES.includes(status);
export const isAbsentStatus = (status) => ABSENT_STATUSES.includes(status);
export const isPartialStatus = (status) => PARTIAL_STATUSES.includes(status);

export const calculateAttendancePercentage = (records) => {
  if (!records || records.length === 0) return 0;
  
  let presentCount = 0;
  let totalWeight = 0;
  
  for (const record of records) {
    const config = getStatusConfig(record.status);
    const weight = config?.weight || 0;
    totalWeight += 1; // Each record counts as 1 session
    presentCount += weight;
  }
  
  return records.length > 0 ? ((presentCount / records.length) * 100).toFixed(1) : 0;
};

// Color mapping for badges and UI elements
export const STATUS_COLORS = {
  PRESENT: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400',
  ABSENT: 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400',
  LATE: 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
  HALF_DAY: 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400',
  LEAVE: 'bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400',
  EXCUSED: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400'
};

export const calculateAttendanceStats = (records) => {
  if (!records || records.length === 0) {
    return {
      total: 0,
      present: 0,
      absent: 0,
      late: 0,
      halfDay: 0,
      leave: 0,
      excused: 0,
      percentage: 0
    };
  }
  
  const stats = {
    total: records.length,
    present: 0,
    absent: 0,
    late: 0,
    halfDay: 0,
    leave: 0,
    excused: 0,
    percentage: 0
  };
  
  for (const record of records) {
    switch (record.status) {
      case 'PRESENT': stats.present++; break;
      case 'ABSENT': stats.absent++; break;
      case 'LATE': stats.late++; break;
      case 'HALF_DAY': stats.halfDay++; break;
      case 'LEAVE': stats.leave++; break;
      case 'EXCUSED': stats.excused++; break;
    }
  }
  
  const presentWeight = records.filter(r => ['PRESENT', 'LATE', 'HALF_DAY'].includes(r.status)).length;
  stats.percentage = records.length > 0 ? ((presentWeight / records.length) * 100).toFixed(1) : 0;
  
  return stats;
};