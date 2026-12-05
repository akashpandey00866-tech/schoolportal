import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, XCircle, AlertTriangle, MinusCircle, Download, ChevronLeft, ChevronRight } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDateForDisplay } from '../../services/feeCalculation';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner.jsx';

const STATUS_COLORS = {
  PRESENT: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400',
  ABSENT: 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400',
  LATE: 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
  HALF_DAY: 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400',
  LEAVE: 'bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400',
  EXCUSED: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400',
};

const STATUS_ICONS = {
  PRESENT: CheckCircle2,
  ABSENT: XCircle,
  LATE: AlertTriangle,
  HALF_DAY: MinusCircle,
  LEAVE: AlertTriangle,
  EXCUSED: MinusCircle,
};

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export default function StudentAttendance() {
  const { user } = useAuth();
  const [attendance, setAttendance] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({
    fromDate: '',
    toDate: '',
    status: '',
    month: '',
  });
  const [summary, setSummary] = useState({
    totalDays: 0,
    presentDays: 0,
    absentDays: 0,
    lateDays: 0,
    leaveDays: 0,
    excusedDays: 0,
    attendancePercentage: 0,
  });
  const [currentMonth, setCurrentMonth] = useState(new Date());

  const fetchAttendance = async () => {
    try {
      setLoading(true);
      setError('');
      
      const params = new URLSearchParams();
      if (filters.fromDate) params.append('fromDate', filters.fromDate);
      if (filters.toDate) params.append('toDate', filters.toDate);
      if (filters.status) params.append('status', filters.status);
      
      const res = await api.get(`/attendance?${params.toString()}`);
      
      if (res.data?.success) {
        const data = res.data.data || [];
        setAttendance(data);
        
        // Calculate summary
        const present = data.filter(a => a.status === 'PRESENT' || a.status === 'LATE').length;
        const late = data.filter(a => a.status === 'LATE').length;
        const absent = data.filter(a => a.status === 'ABSENT').length;
        const leave = data.filter(a => a.status === 'LEAVE').length;
        const excused = data.filter(a => a.status === 'EXCUSED').length;
        const halfDay = data.filter(a => a.status === 'HALF_DAY').length;
        const total = data.length;
        
        setSummary({
          totalDays: total,
          presentDays: present,
          absentDays: absent,
          lateDays: late,
          leaveDays: leave,
          excusedDays: excused,
          halfDayDays: halfDay,
          attendancePercentage: total > 0 ? ((present / total) * 100).toFixed(1) : 0,
        });
      } else {
        setError(res.data?.message || 'Failed to load attendance records.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load attendance records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Set default date range to current month
    const today = new Date();
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    
    setFilters(f => ({
      ...f,
      fromDate: firstDay.toISOString().split('T')[0],
      toDate: lastDay.toISOString().split('T')[0],
    }));
    
    fetchAttendance();
  }, []);

  useEffect(() => {
    fetchAttendance();
  }, [filters]);

  const handleMonthChange = (delta) => {
    setCurrentMonth(prev => {
      const newMonth = new Date(prev);
      newMonth.setMonth(newMonth.getMonth() + delta);
      return newMonth;
    });
  };

  const handleDateRangeChange = (preset) => {
    const today = new Date();
    let fromDate = '', toDate = '';
    
    switch (preset) {
      case 'month':
        fromDate = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().split('T')[0];
        toDate = new Date(today.getFullYear(), today.getMonth() + 1, 0).toISOString().split('T')[0];
        break;
      case 'lastMonth':
        fromDate = new Date(today.getFullYear(), today.getMonth() - 1, 1).toISOString().split('T')[0];
        toDate = new Date(today.getFullYear(), today.getMonth(), 0).toISOString().split('T')[0];
        break;
      case 'week':
        const weekStart = new Date(today);
        weekStart.setDate(today.getDate() - today.getDay());
        fromDate = weekStart.toISOString().split('T')[0];
        toDate = today.toISOString().split('T')[0];
        break;
      case 'today':
        fromDate = toDate = today.toISOString().split('T')[0];
        break;
    }
    
    setFilters(f => ({ ...f, fromDate, toDate }));
  };

  const handleExport = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (filters.fromDate) params.append('fromDate', filters.fromDate);
      if (filters.toDate) params.append('toDate', filters.toDate);
      if (filters.status) params.append('status', filters.status);
      
      const res = await api.get(`/attendance/export/excel?${params.toString()}`, {
        responseType: 'blob',
      });
      
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `attendance_${filters.fromDate || 'all'}_to_${filters.toDate || 'all'}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to export attendance.');
    } finally {
      setLoading(false);
    }
  };

  const monthLabel = currentMonth.toLocaleString('en-IN', { month: 'long', year: 'numeric' });

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Calendar className="w-5 h-5 text-indigo-600" />
            <span>My Attendance</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            View your attendance records, summaries, and calendar
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleExport}
            disabled={loading || attendance.length === 0}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Download className="w-3.5 h-3.5" /> Export Excel
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500">Total Days</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{summary.totalDays}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500">Present</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">{summary.presentDays}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500">Absent</p>
          <p className="text-2xl font-bold text-rose-600 mt-1">{summary.absentDays}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500">Attendance %</p>
          <p className={`text-2xl font-bold mt-1 ${summary.attendancePercentage >= 75 ? 'text-emerald-600' : 'text-rose-600'}`}>
            {summary.attendancePercentage}%
          </p>
        </div>
      </div>

      {/* Additional Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500">Late</p>
          <p className="text-xl font-bold text-amber-600 mt-1">{summary.lateDays}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500">Leave</p>
          <p className="text-xl font-bold text-purple-600 mt-1">{summary.leaveDays}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500">Half Day</p>
          <p className="text-xl font-bold text-blue-600 mt-1">{summary.halfDayDays || 0}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500">Excused</p>
          <p className="text-xl font-bold text-slate-600 mt-1">{summary.excusedDays || 0}</p>
        </div>
      </div>

      {/* Month Navigation */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => handleMonthChange(-1)}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white min-w-[180px] text-center">
              {monthLabel}
            </h2>
            <button
              onClick={() => handleMonthChange(1)}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {['month', 'lastMonth', 'week', 'today'].map(preset => (
              <button
                key={preset}
                onClick={() => handleDateRangeChange(preset)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  filters.fromDate === (() => {
                    const today = new Date();
                    switch (preset) {
                      case 'month': return new Date(today.getFullYear(), today.getMonth(), 1).toISOString().split('T')[0];
                      case 'lastMonth': return new Date(today.getFullYear(), today.getMonth() - 1, 1).toISOString().split('T')[0];
                      case 'week': return new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay()).toISOString().split('T')[0];
                      case 'today': return today.toISOString().split('T')[0];
                    }
                  })() && filters.toDate === (() => {
                    const today = new Date();
                    switch (preset) {
                      case 'month': return new Date(today.getFullYear(), today.getMonth() + 1, 0).toISOString().split('T')[0];
                      case 'lastMonth': return new Date(today.getFullYear(), today.getMonth(), 0).toISOString().split('T')[0];
                      case 'week': return today.toISOString().split('T')[0];
                      case 'today': return today.toISOString().split('T')[0];
                    }
                  })() ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                } border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700`
                }
              >
                {preset.charAt(0).toUpperCase() + preset.slice(1)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Attendance Records */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {attendance.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">
            No attendance records found for the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 uppercase text-[10px] border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-left">Day</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-left">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {attendance.map((a, idx) => {
                  const status = a.status || 'UNKNOWN';
                  const Icon = STATUS_ICONS[status] || MinusCircle;
                  const dateObj = new Date(a.date + 'T00:00:00');
                  const dayName = dateObj.toLocaleDateString('en-IN', { weekday: 'short' });
                  const formattedDate = dateObj.toLocaleDateString('en-IN', {
                    year: 'numeric', month: 'short', day: 'numeric'
                  });
                  return (
                    <tr key={a.id || idx} className="border-b border-slate-50 dark:border-slate-800/50 hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{formattedDate}</td>
                      <td className="px-4 py-3 text-slate-500 dark:text-slate-400">{dayName}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium ${STATUS_COLORS[status] || 'bg-slate-100 text-slate-600'}`}>
                          <Icon className="w-3 h-3" />
                          {status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400 text-[11px] max-w-xs truncate">{a.remarks || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Calendar View (Monthly) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
          <Calendar className="w-4 h-4 text-indigo-600" />
          Attendance Calendar - {monthLabel}
        </h3>
        <div className="grid grid-cols-7 gap-0.5 text-center text-[10px]">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
            <div key={day} className="py-2 font-medium text-slate-500 bg-slate-50 dark:bg-slate-800 rounded">{day}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-0.5 mt-1">
          {(() => {
            const year = currentMonth.getFullYear();
            const month = currentMonth.getMonth();
            const firstDay = new Date(year, month, 1).getDay();
            const daysInMonth = new Date(year, month + 1, 0).getDate();
            const today = new Date();
            const todayStr = today.toISOString().split('T')[0];
            
            const cells = [];
            // Empty cells for days before 1st
            for (let i = 0; i < firstDay; i++) {
              cells.push(<div key={`empty-${i}`} className="aspect-square bg-slate-50 dark:bg-slate-800/50 rounded" />);
            }
            
            for (let day = 1; day <= daysInMonth; day++) {
              const dateStr = new Date(year, month, day).toISOString().split('T')[0];
              const dayAttendance = attendance.find(a => a.date === dateStr);
              const isToday = dateStr === todayStr;
              const status = dayAttendance?.status;
              
              let bgClass = 'bg-white dark:bg-slate-800';
              let textClass = 'text-slate-900 dark:text-white';
              let dotClass = '';
              
              if (isToday) {
                bgClass = 'bg-indigo-100 dark:bg-indigo-900/30';
                textClass = 'text-indigo-700 dark:text-indigo-300';
              }
              
              if (status) {
                if (status === 'PRESENT' || status === 'LATE') dotClass = 'bg-emerald-500';
                else if (status === 'ABSENT') dotClass = 'bg-rose-500';
                else if (status === 'LEAVE') dotClass = 'bg-purple-500';
                else if (status === 'HALF_DAY') dotClass = 'bg-blue-500';
                else if (status === 'EXCUSED') dotClass = 'bg-slate-500';
              }
              
              cells.push(
                <div key={day} className={`relative aspect-square p-1 rounded ${bgClass} ${isToday ? 'ring-2 ring-indigo-500' : ''} border border-slate-200 dark:border-slate-700`}>
                  <span className={textClass}>{day}</span>
                  {dotClass && <div className={`w-1.5 h-1.5 rounded-full mt-1 mx-auto ${dotClass}`} />}
                </div>
              );
            }
            
            return cells;
          })()}
        </div>
      </div>
    </div>
  );
}