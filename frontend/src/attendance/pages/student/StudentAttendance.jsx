import React, { useEffect, useState, useMemo } from 'react';
import { Calendar, CheckCircle2, XCircle, AlertTriangle, MinusCircle, Download, ChevronLeft, ChevronRight } from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import { AttendanceCalendar } from '../../components/AttendanceCalendar';
import { AttendanceSummaryCards } from '../../components/AttendanceSummaryCards';
import { AttendanceExportButtons } from '../../components/AttendanceExportButtons';
import { formatCurrency, formatDateForDisplay } from '../../../services/feeCalculation';
import StatusBadge from '../../../components/StatusBadge';
import LoadingSpinner from '../../../components/LoadingSpinner.jsx';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend } from 'recharts';
import AttendanceReportResults from '../../components/AttendanceReportResults';
import AttendanceCharts from '../../components/AttendanceCharts';

const STATUS_COLORS = {
  PRESENT: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400',
  ABSENT: 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400',
  LATE: 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
  HALF_DAY: 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400',
  LEAVE: 'bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400',
  EXCUSED: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400',
};

const STATUS_ICONS = {
  PRESENT: 'CheckCircle2',
  ABSENT: 'XCircle',
  LATE: 'AlertTriangle',
  HALF_DAY: 'MinusCircle',
  LEAVE: 'AlertTriangle',
  EXCUSED: 'MinusCircle',
};

const fmt = (n) => `â‚¹${Number(n || 0).toLocaleString('en-IN')}`;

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
        const present = data.filter(a => a.status === 'PRESENT').length;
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
          attendancePercentage: total > 0 ? (((present + late + halfDay) / total) * 100).toFixed(1) : 0,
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
      fromDate: firstDay.toLocaleDateString('en-CA'),
      toDate: lastDay.toLocaleDateString('en-CA'),
    }));
    
  }, []);

  useEffect(() => {
    fetchAttendance();
  }, [filters]);

  const handleMonthChange = (delta) => {
    const next = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + delta, 1);
    const format = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    setCurrentMonth(next);
    setFilters(previous => ({ ...previous, fromDate: format(next), toDate: format(new Date(next.getFullYear(), next.getMonth() + 1, 0)) }));
  };

  const handleDateRangeChange = (preset) => {
    const today = new Date();
    let fromDate = '', toDate = '';
    
    switch (preset) {
      case 'month':
        fromDate = new Date(today.getFullYear(), today.getMonth(), 1).toLocaleDateString('en-CA');
        toDate = new Date(today.getFullYear(), today.getMonth() + 1, 0).toLocaleDateString('en-CA');
        break;
      case 'lastMonth':
        fromDate = new Date(today.getFullYear(), today.getMonth() - 1, 1).toLocaleDateString('en-CA');
        toDate = new Date(today.getFullYear(), today.getMonth(), 0).toLocaleDateString('en-CA');
        break;
      case 'week':
        const weekStart = new Date(today);
        weekStart.setDate(today.getDate() - today.getDay());
        fromDate = weekStart.toLocaleDateString('en-CA');
        toDate = today.toLocaleDateString('en-CA');
        break;
      case 'today':
        fromDate = toDate = today.toLocaleDateString('en-CA');
        break;
    }
    
    if (toDate) setCurrentMonth(new Date(`${toDate}T00:00:00`));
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
  const chartData = [
    { name: 'Present', value: summary.presentDays, color: '#16a34a' },
    { name: 'Absent', value: summary.absentDays, color: '#dc2626' },
    { name: 'Late', value: summary.lateDays, color: '#f59e0b' },
    { name: 'Leave', value: summary.leaveDays, color: '#7c3aed' },
    { name: 'Half day', value: summary.halfDayDays || 0, color: '#2563eb' },
    { name: 'Excused', value: summary.excusedDays, color: '#64748b' },
  ].filter(item => item.value > 0);

  if (loading) {
    return (
      <div className="space-y-4" role="status" aria-label="Loading attendance">
        <div className="h-8 w-48 rounded-lg bg-slate-200 animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map(item => <div key={item} className="h-24 rounded-xl bg-slate-200 animate-pulse" />)}
        </div>
        <div className="h-64 rounded-xl bg-slate-200 animate-pulse" />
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
          <button type="button" onClick={fetchAttendance} className="ml-auto font-semibold underline">Retry</button>
        </div>
      )}

      {/* Summary Cards */}
      <AttendanceSummaryCards 
        attendance={attendance}
        layout="grid"
        showPercentage={true}
      />
      {summary.totalDays > 0 && Number(summary.attendancePercentage) < 75 && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Your attendance is below 75% for the selected period.</div>}

      <section className="erp-card p-4" aria-label="Attendance breakdown">
        <h2 className="font-semibold text-slate-800">Attendance breakdown</h2>
        {chartData.length ? (
          <div className="h-64" role="img" aria-label={chartData.map(item => `${item.name}: ${item.value}`).join(', ')}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart><Pie data={chartData} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="78%">
                {chartData.map(item => <Cell key={item.name} fill={item.color} />)}
              </Pie><Tooltip /><Legend /></PieChart>
            </ResponsiveContainer>
          </div>
        ) : <p className="text-sm text-slate-500 mt-3">No attendance records for this period.</p>}
      </section>
      <AttendanceCharts documents={attendance.map(record => ({ date: record.date, records: [record] }))} />
      <AttendanceReportResults report={{ records: attendance.map(({ date, status, remarks }) => ({ date, status, remarks })) }} />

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
          <p className="text-xl font-bold text-blue-600 mt-1">{summary.halfDayDays}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500">Excused</p>
          <p className="text-xl font-bold text-slate-600 mt-1">{summary.excusedDays}</p>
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
              {currentMonth.toLocaleString('en-IN', { month: 'long', year: 'numeric' })}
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
                      case 'month': return new Date(today.getFullYear(), today.getMonth(), 1).toLocaleDateString('en-CA');
                      case 'lastMonth': return new Date(today.getFullYear(), today.getMonth() - 1, 1).toLocaleDateString('en-CA');
                      case 'week': return new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay()).toLocaleDateString('en-CA');
                      case 'today': return today.toLocaleDateString('en-CA');
                    }
                  })() && filters.toDate === (() => {
                    const today = new Date();
                    switch (preset) {
                      case 'month': return new Date(today.getFullYear(), today.getMonth() + 1, 0).toLocaleDateString('en-CA');
                      case 'lastMonth': return new Date(today.getFullYear(), today.getMonth(), 0).toLocaleDateString('en-CA');
                      case 'week': return today.toLocaleDateString('en-CA');
                      case 'today': return today.toLocaleDateString('en-CA');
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
                          {status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400 text-[11px] max-w-xs truncate">{a.remarks || 'â€”'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

      {/* Calendar View (Monthly) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
          <Calendar className="w-4 h-4 text-indigo-600" />
          <span>Attendance Calendar - {currentMonth.toLocaleString('en-IN', { month: 'long', year: 'numeric' })}</span>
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
            const todayStr = today.toLocaleDateString('en-CA');
            
            const cells = [];
            // Empty cells for days before 1st
            for (let i = 0; i < firstDay; i++) {
              cells.push(<div key={`empty-${i}`} className="aspect-square bg-slate-50 dark:bg-slate-800/50 rounded" />);
            }
            
            for (let day = 1; day <= daysInMonth; day++) {
              const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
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
                if (status === 'PRESENT') dotClass = 'bg-emerald-500';
                else if (status === 'LATE') dotClass = 'bg-amber-500';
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
    </div>
  );
}
