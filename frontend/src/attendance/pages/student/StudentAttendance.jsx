import { Link } from 'react-router-dom';
import '../../components/register.css';
import React, { useState } from 'react';
import { Download, ChevronLeft, ChevronRight } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import { AttendanceSectionHeading } from '../../components/AttendanceUI';
import LecturePlan from '../../components/LecturePlan';
import { project, percent, bySubject, statuses } from '../../components/lectureMath.mjs';

function useRecords(user,path,enabled=true) {
  return useQuery({
    queryKey:['attendance',user?.studentId || user?.id,path],
    queryFn:async ()=>(await api.get(path)).data.data,
    enabled:enabled && user?.role==='student', retry:1,
  });
}

const headings={overview:'My attendance',subjects:'Subject attendance',planner:'Lecture planner',calendar:'Daily calendar',history:'Daily history'};
export default function StudentAttendance({page='overview'}) {
  const dailyPage=page==='calendar'||page==='history';
  const {user}=useAuth();
  const profile=useRecords(user,'/students/me');
  const daily=useRecords(user,'/attendance');
  const lectures=useRecords(user,'/attendance/lectures',!dailyPage);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [currentMonth,setCurrentMonth]=useState(new Date());
  const [filters,setFilters]=useState(()=>({
    fromDate:new Date(currentMonth.getFullYear(),currentMonth.getMonth(),1).toLocaleDateString('en-CA'),
    toDate:new Date(currentMonth.getFullYear(),currentMonth.getMonth()+1,0).toLocaleDateString('en-CA'),status:''
  }));
  const attendance=(daily.data || []).filter(r=>(!filters.fromDate || r.date>=filters.fromDate) &&
    (!filters.toDate || r.date<=filters.toDate) && (!filters.status || filters.status===r.status));
  const stats=project(attendance);
  const tags=bySubject(attendance);
  const info=profile.data;
  const overall=project(daily.data || []);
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
  const statusColors = { PRESENT:'#16a34a', ABSENT:'#dc2626', LATE:'#f59e0b', LEAVE:'#7c3aed', HALF_DAY:'#647b39', EXCUSED:'#64748b' };

  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayDate = new Date().toLocaleDateString('en-CA');
  return <div className="att-page lec-page reg-page reg-student-page">
    <header className="reg-head">
      <div><div className="reg-label">{[info?.className,info?.sectionName,lectures.data?.sessionName || info?.sessionName,info?.enrollmentNumber].filter(Boolean).join(' / ')}</div>
        <h1 className="text-2xl font-bold">{headings[page]}</h1>
      </div>
      <Link className="reg-pill" style={{minHeight:44}} to="/student/attendance/calendar">Daily {percent(overall.rate)}</Link>
    </header>
    {!dailyPage && <>
    {lectures.isLoading && <p role="status">Loading lectures...</p>}
    {lectures.isError ? <div role="alert">{lectures.error.response?.data?.message || 'Lecture records unavailable.'} <button className="att-btn" onClick={()=>lectures.refetch()}>Retry</button></div>
      : lectures.data && <LecturePlan page={page} rows={lectures.data.rows} title="Session lectures"/>}
    </>}
    {dailyPage && <>
    <section id="attendance-daily" className="att-panel lec-stack">
      <div className="lec-row"><div><small>Daily register / All dates</small><h2>{percent(overall.rate)} &middot; {overall.count} of {overall.total} {overall.total===1?'day':'days'} attended</h2></div>
        {page==='calendar' ? <Link className="reg-btn" to="/student/attendance/history">History &amp; export</Link> :
        <button className="att-btn" onClick={handleExport} disabled={!attendance.length || loading}><Download size={16}/> Export filtered days</button>}</div>
      {error && <p role="alert">{error}</p>}
      {daily.isError && <button className="att-btn" onClick={()=>daily.refetch()}>Could not load days. Retry</button>}
      {daily.isLoading && <p>Loading days...</p>}
    <div className="att-toolbar"><div className="att-actions"><button className="att-btn" onClick={() => handleMonthChange(-1)} aria-label="Previous month"><ChevronLeft size={16}/></button><strong style={{fontSize:14,minWidth:130,textAlign:'center'}}>{monthLabel}</strong><button className="att-btn" onClick={() => handleMonthChange(1)} aria-label="Next month"><ChevronRight size={16}/></button></div>{page==='history' && <div className="att-actions">{[['month','Month'],['lastMonth','Last month'],['week','Week'],['today','Today']].map(([preset,label]) => <button key={preset} className="att-btn" onClick={() => handleDateRangeChange(preset)}>{label}</button>)}</div>}</div>
      {page==='history' && <>
      <div className="lec-row">
        {['fromDate','toDate'].map(key=><label key={key}>{key==='fromDate'?'From':'To'}
          <input type="date" value={filters[key]} onChange={e=>{
            setFilters({...filters,[key]:e.target.value});
            if(e.target.value) setCurrentMonth(new Date(e.target.value+'T00:00:00'));
          }}/></label>)}
        <label>Status<select value={filters.status} onChange={e=>setFilters({...filters,status:e.target.value})}>
          <option value="">All statuses</option>{statuses.map(s=><option key={s}>{s}</option>)}
        </select></label>
      </div>
      <b>Filtered days &middot; {stats.count}/{stats.total} attended {percent(stats.rate)}</b>
      <div className="lec-row">{statuses.map(s=><small key={s}>{s.replace('_',' ')} {attendance.filter(a=>a.status===s).length}</small>)}</div>
      {!!tags.length && <details><summary>Daily subject tags</summary>{tags.map(g=><p key={g.id}>{g.name} &middot; {percent(project(g.rows).rate)} ({g.rows.length} days)</p>)}</details>}
      </>}
    </section>
    {page==='calendar' ?
      <section id="daily-grid" className="att-panel"><AttendanceSectionHeading eyebrow="Your calendar" title={monthLabel} description="A day-by-day view of your attendance."/><div className="att-calendar">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(day => <div className="att-calendar-head" key={day}>{day}</div>)}{Array.from({length:firstDay},(_,i) => <div key={`empty-${i}`}/>)}{Array.from({length:daysInMonth},(_,i) => { const day=i+1; const date=`${year}-${String(month+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`; const record=(daily.data || []).find(item => item.date===date); return <div key={day} className={`att-calendar-day ${date===todayDate?'is-today':''}`} title={record?.status || 'No record'}><span>{day}</span>{record && <span className="att-calendar-dot" style={{background:statusColors[record.status] || '#64748b'}}/>}</div>; })}</div><p className="att-chart-caption" style={{marginTop:14}}>Green · Present &nbsp; Red · Absent &nbsp; Amber · Late &nbsp; Purple · Leave</p></section>
    :
    <section id="daily-records" className="att-panel"><AttendanceSectionHeading eyebrow="Your records" title="Attendance history" description="Review your day-wise attendance and remarks."/><div className="att-table-wrap att-history"><table className="att-table"><thead><tr><th>Date</th><th>Day</th><th>Subject</th><th>Status</th><th>Remarks</th></tr></thead><tbody>{attendance.map((a,index) => { const date=new Date(a.date+'T00:00:00'); const subjectLabel = (a.subjectId && typeof a.subjectId === 'object' ? a.subjectId.name : null) || a.subjectName || 'General'; return <tr key={a.id || index}><td data-label="Date"><strong>{date.toLocaleDateString('en-IN',{year:'numeric',month:'short',day:'numeric'})}</strong></td><td data-label="Day">{date.toLocaleDateString('en-IN',{weekday:'short'})}</td><td data-label="Subject">{subjectLabel}</td><td data-label="Status"><span className="att-badge" data-status={a.status} style={{color:statusColors[a.status] || '#64748b',background:(statusColors[a.status] || '#64748b')+'18'}}>{a.status}</span></td><td data-label="Remarks">{a.remarks || '—'}</td></tr>; })}</tbody></table>{!attendance.length && <div className="att-empty">No attendance records found for the selected filters.</div>}</div></section>
    }</>}
  </div>;
}
