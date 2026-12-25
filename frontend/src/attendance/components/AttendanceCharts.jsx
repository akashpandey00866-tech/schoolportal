import React from 'react';
import { BarChart, Bar, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const statuses = [
  ['PRESENT', 'Present', '#16a34a'], ['ABSENT', 'Absent', '#dc2626'],
  ['LATE', 'Late', '#f59e0b'], ['LEAVE', 'Leave', '#7c3aed'],
  ['HALF_DAY', 'Half day', '#2563eb'], ['EXCUSED', 'Excused', '#64748b'],
];

export default function AttendanceCharts({ documents = [] }) {
  const records = documents.flatMap(document => document.records || []);
  const distribution = statuses.map(([status, name, color]) => ({ name, color, value: records.filter(record => record.status === status).length })).filter(item => item.value);
  const byDate = {};
  documents.forEach(document => {
    if (!document.date) return;
    const row = byDate[document.date] ||= { date: document.date, total: 0, attended: 0 };
    (document.records || []).forEach(record => {
      row.total += 1;
      if (['PRESENT', 'LATE', 'HALF_DAY'].includes(record.status)) row.attended += 1;
    });
  });
  const trend = Object.values(byDate).sort ( (a, b) => a.date.localeCompare(b.date)).map(row => ({ ...row, percentage: row.total ? Math.round(row.attended * 1000 / row.total) / 10 : 0 }));
  const classGroups = {};
  documents.forEach(document => {
    const classId = String(document.classId?._id || document.classId?.id || document.classId || '');
    const sectionId = String(document.sectionId?._id || document.sectionId?.id || document.sectionId || '');
    const key = `${classId}:${sectionId}`;
    const row = classGroups[key] ||= { name: `${document.className || classId}${document.sectionName ? ` / ${document.sectionName}` : sectionId ? ` / ${sectionId}` : ''}`, total: 0, attended: 0 };
    (document.records || []).forEach(record => { row.total++; if (['PRESENT', 'LATE', 'HALF_DAY'].includes(record.status)) row.attended++; });
  });
  const comparison = Object.values(classGroups).filter(row => row.name && row.total).map(row => ({ ...row, percentage: Math.round(row.attended * 1000 / row.total) / 10 }));
  if (!records.length) return <section className="att-panel"><h2 style={{fontWeight:700}}>Attendance analytics</h2><p className="att-empty">No attendance data available for these charts.</p></section>;
  return <div className="att-chart-grid">
    <section className="att-panel"><div className="att-section-heading"><div><span className="att-section-eyebrow">Performance</span><h2>Attendance trend</h2><p>Attendance percentage across the selected period</p></div><span className="att-badge">By date</span></div>
      {trend.length ? <div className="att-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={trend} margin={{left:-18,right:12,top:8,bottom:0}}><CartesianGrid vertical={false} stroke="#f1f5f9" /><XAxis dataKey="date" tick={{fontSize:10,fill:'#94a3b8'}} axisLine={false} tickLine={false} /><YAxis domain={[0,100]} tick={{fontSize:10,fill:'#94a3b8'}} axisLine={false} tickLine={false} /><Tooltip /><Line type="monotone" dataKey="percentage" name="Attendance %" stroke="#2563eb" strokeWidth={3} dot={{r:3,fill:'#2563eb'}} /></LineChart></ResponsiveContainer></div> : <div className="att-empty">No trend data for this period.</div>}
    </section>
    <section className="att-panel"><div className="att-section-heading"><div><span className="att-section-eyebrow">Breakdown</span><h2>Attendance by status</h2><p>Distribution across the selected records</p></div><span className="att-badge">{records.length} records</span></div>
      <div className="att-chart" role="img" aria-label={distribution.map(item => `${item.name}: ${item.value}`).join(', ')}><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={distribution} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="82%" paddingAngle={3}>{distribution.map(item => <Cell key={item.name} fill={item.color} stroke="none" />)}</Pie><Tooltip /><Legend iconType="circle" wrapperStyle={{fontSize:11}} /></PieChart></ResponsiveContainer></div>
    </section>
    <section className="att-panel"><div className="att-section-heading"><div><span className="att-section-eyebrow">Comparison</span><h2>Status comparison</h2><p>Count of recorded attendance statuses</p></div></div><div className="att-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={distribution} margin={{left:-18,right:8}}><CartesianGrid vertical={false} stroke="#f1f5f9" /><XAxis dataKey="name" tick={{fontSize:10,fill:'#94a3b8'}} axisLine={false} tickLine={false} /><YAxis allowDecimals={false} tick={{fontSize:10,fill:'#94a3b8'}} axisLine={false} tickLine={false} /><Tooltip /><Bar dataKey="value" name="Records" radius={[6,6,0,0]}>{distribution.map(item => <Cell key={item.name} fill={item.color} />)}</Bar></BarChart></ResponsiveContainer></div></section>
    {comparison.length > 0 && <section className="att-panel"><div className="att-section-heading"><div><span className="att-section-eyebrow">Class insights</span><h2>Class & section comparison</h2><p>Attendance percentage by class</p></div></div><div className="att-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={comparison} margin={{left:-18,right:8}}><CartesianGrid vertical={false} stroke="#f1f5f9" /><XAxis dataKey="name" tick={{fontSize:10,fill:'#94a3b8'}} axisLine={false} tickLine={false} /><YAxis domain={[0,100]} tick={{fontSize:10,fill:'#94a3b8'}} axisLine={false} tickLine={false} /><Tooltip /><Bar dataKey="percentage" name="Attendance %" fill="#2563eb" radius={[6,6,0,0]} /></BarChart></ResponsiveContainer></div></section>}
  </div>;
}
