import React, { useEffect, useState, useMemo } from 'react';
import { Calendar, CheckCircle2, XCircle, AlertTriangle, MinusCircle, Download, ChevronLeft, ChevronRight, Clock, UserCheck } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import { AttendanceCalendar } from '../../components/AttendanceCalendar';
import { AttendanceSummaryCards } from '../../components/AttendanceSummaryCards';
import { AttendanceExportButtons } from '../../components/AttendanceExportButtons';
import { formatCurrency, formatDateForDisplay } from '../../../services/feeCalculation';
import StatusBadge from '../../../components/StatusBadge';
import LoadingSpinner from '../../../components/LoadingSpinner.jsx';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import { AttendanceHeader, AttendanceMetric, AttendanceSectionHeading } from '../../components/AttendanceUI';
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
  const profile = useQuery({
    queryKey: ['attendance', 'student-profile', user?.studentId || user?.id],
    queryFn: async () => (await api.get('/students/me')).data.data,
    enabled: user?.role === 'student',
  });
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

  const statusColors = { PRESENT:'#16a34a', ABSENT:'#dc2626', LATE:'#f59e0b', LEAVE:'#7c3aed', HALF_DAY:'#2563eb', EXCUSED:'#64748b' };
  const chartRecords = [...attendance].sort((a,b) => a.date.localeCompare(b.date)).map(item => ({ date: item.date.slice(8), value: 1, status: item.status }));
  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayDate = new Date().toLocaleDateString('en-CA');

  return <div className="att-page">
    <AttendanceHeader eyebrow="Student workspace / Attendance" title="My Attendance" description={`Your attendance at a glance, ${user?.fullName || 'student'}.`} actions={<button className="att-btn" onClick={handleExport} disabled={!attendance.length}><Download size={16} /> Export Excel</button>} />
    {user?.role === 'student' && <section className="att-profile-strip" aria-label="Student enrollment details">{profile.isLoading ? <span>Loading enrollment details…</span> : profile.isError ? <span role="alert">Enrollment details could not be loaded. <button type="button" onClick={() => profile.refetch()}>Retry</button></span> : <>{[['Class', profile.data?.className], ['Section', profile.data?.sectionName], ['Session', profile.data?.sessionName], ['Enrollment', profile.data?.enrollmentNumber]].map(([label,value]) => <div key={label}><small>{label}</small><strong>{value || 'Not available'}</strong></div>)}</>}</section>}
    {error && <div role="alert" className="att-banner">{error}<button className="att-btn" type="button" onClick={fetchAttendance}>Retry</button></div>}
    <div className="att-toolbar"><div className="att-actions"><button className="att-btn" onClick={() => handleMonthChange(-1)} aria-label="Previous month"><ChevronLeft size={16}/></button><strong style={{fontSize:14,minWidth:130,textAlign:'center'}}>{monthLabel}</strong><button className="att-btn" onClick={() => handleMonthChange(1)} aria-label="Next month"><ChevronRight size={16}/></button></div><div className="att-actions">{[['month','Month'],['lastMonth','Last month'],['week','Week'],['today','Today']].map(([preset,label]) => <button key={preset} className="att-btn" onClick={() => handleDateRangeChange(preset)}>{label}</button>)}</div></div>
    {summary.totalDays > 0 && Number(summary.attendancePercentage) < 75 && <div role="status" className="att-banner"><AlertTriangle size={17}/>Your attendance is below 75% for the selected period.</div>}
    <div className="att-student-hero">
      <section className="att-score"><div><p>YOUR ATTENDANCE</p><h2>Showing up makes a difference.</h2></div><div><strong>{summary.attendancePercentage}%</strong><div className="att-score-bar"><span style={{width:`${Math.min(100, Number(summary.attendancePercentage))}%`}} /></div><small>{summary.totalDays} recorded days in the selected period</small></div></section>
      <section className="att-panel"><AttendanceSectionHeading eyebrow="Your breakdown" title="Attendance at a glance" description="A snapshot of your recorded statuses." />{chartData.length ? <div className="att-chart" role="img" aria-label={chartData.map(item => `${item.name}: ${item.value}`).join(', ')}><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={chartData} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="82%" paddingAngle={3} isAnimationActive={false}>{chartData.map(item => <Cell key={item.name} fill={item.color} stroke="none" />)}</Pie><Tooltip/><Legend iconType="circle" wrapperStyle={{fontSize:11}}/></PieChart></ResponsiveContainer></div> : <div className="att-empty">No attendance records for this period.</div>}</section>
    </div>
    <div className="att-metrics">
      <AttendanceMetric label="Present" value={summary.presentDays} detail="Days present" icon={UserCheck} tone="green"/>
      <AttendanceMetric label="Absent" value={summary.absentDays} detail="Days absent" icon={XCircle} tone="red"/>
      <AttendanceMetric label="Late" value={summary.lateDays} detail="Late arrivals" icon={Clock} tone="amber"/>
      <AttendanceMetric label="Leave" value={summary.leaveDays} detail="Days on leave" icon={Calendar} tone="purple"/>
      <AttendanceMetric label="Half day" value={summary.halfDayDays || 0} detail="Partial days" icon={MinusCircle}/>
      <AttendanceMetric label="Excused" value={summary.excusedDays} detail="Excused absences" icon={CheckCircle2}/>
    </div>
    <div className="att-two-col">
      <section className="att-panel"><AttendanceSectionHeading eyebrow="Your activity" title="Monthly attendance" description="Recorded attendance by day in your selected period."/><div className="att-chart">{chartRecords.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={chartRecords} margin={{left:-22,right:8}}><CartesianGrid vertical={false} stroke="#f1f5f9"/><XAxis dataKey="date" tick={{fontSize:10,fill:'#94a3b8'}} axisLine={false} tickLine={false}/><YAxis domain={[0,1]} ticks={[0,1]} tick={{fontSize:10,fill:'#94a3b8'}} axisLine={false} tickLine={false}/><Tooltip formatter={(_,__,item) => [item.payload.status,'Status']}/><Bar dataKey="value" radius={[5,5,0,0]} isAnimationActive={false}>{chartRecords.map((item,index) => <Cell key={index} fill={statusColors[item.status] || '#94a3b8'}/>)}</Bar></BarChart></ResponsiveContainer> : <div className="att-empty">No attendance records for the selected filters.</div>}</div></section>
      <section id="attendance-calendar" className="att-panel"><AttendanceSectionHeading eyebrow="Your calendar" title={monthLabel} description="A day-by-day view of your attendance."/><div className="att-calendar">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(day => <div className="att-calendar-head" key={day}>{day}</div>)}{Array.from({length:firstDay},(_,i) => <div key={`empty-${i}`}/>)}{Array.from({length:daysInMonth},(_,i) => { const day=i+1; const date=`${year}-${String(month+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`; const record=attendance.find(item => item.date===date); return <div key={day} className={`att-calendar-day ${date===todayDate?'is-today':''}`} title={record?.status || 'No record'}><span>{day}</span>{record && <span className="att-calendar-dot" style={{background:statusColors[record.status] || '#64748b'}}/>}</div>; })}</div><p className="att-chart-caption" style={{marginTop:14}}>Green · Present &nbsp; Red · Absent &nbsp; Amber · Late &nbsp; Purple · Leave</p></section>
    </div>
    <section id="attendance-history" className="att-panel"><AttendanceSectionHeading eyebrow="Your records" title="Attendance history" description="Review your day-wise attendance and remarks."/><div className="att-table-wrap att-history"><table className="att-table"><thead><tr><th>Date</th><th>Day</th><th>Status</th><th>Remarks</th></tr></thead><tbody>{attendance.map((a,index) => { const date=new Date(a.date+'T00:00:00'); return <tr key={a.id || index}><td data-label="Date"><strong>{date.toLocaleDateString('en-IN',{year:'numeric',month:'short',day:'numeric'})}</strong></td><td data-label="Day">{date.toLocaleDateString('en-IN',{weekday:'short'})}</td><td data-label="Status"><span className="att-badge" data-status={a.status} style={{color:statusColors[a.status] || '#64748b',background:(statusColors[a.status] || '#64748b')+'18'}}>{a.status}</span></td><td data-label="Remarks">{a.remarks || '—'}</td></tr>; })}</tbody></table>{!attendance.length && <div className="att-empty">No attendance records found for the selected filters.</div>}</div></section>
    <AttendanceReportResults report={{ records: attendance.map(({ date, status, remarks }) => ({ date, status, remarks })) }} />
  </div>;
}
