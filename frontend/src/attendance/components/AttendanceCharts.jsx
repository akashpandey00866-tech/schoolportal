import React from 'react';
import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';

const statuses = [
  ['PRESENT', 'Present', '#16a34a'], ['ABSENT', 'Absent', '#dc2626'],
  ['LATE', 'Late', '#f59e0b'], ['LEAVE', 'Leave', '#7c3aed'],
  ['HALF_DAY', 'Half day', '#2563eb'], ['EXCUSED', 'Excused', '#64748b'],
];

function Ring({ label, value, detail, color = '#2563eb' }) {
  return <div className="att-ring-item" title={`${label}: ${value}% (${detail})`}>
    <div className="att-ring" role="img" aria-label={`${label}: ${value} percent, ${detail}`}>
      <svg viewBox="0 0 100 100" aria-hidden="true"><circle className="att-ring-track" cx="50" cy="50" r="42"/><circle cx="50" cy="50" r="42" fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" pathLength="100" strokeDasharray={`${value} 100`} transform="rotate(-90 50 50)"/></svg>
      <strong>{value}%</strong>
    </div><strong className="att-ring-label">{label}</strong><small>{detail}</small>
  </div>;
}

export default function AttendanceCharts({ documents = [] }) {
  const records = documents.flatMap(document => document.records || []);
  const distribution = statuses.map(([status, name, color]) => ({ name, color, value: records.filter(record => record.status === status).length })).filter(item => item.value);
  const byDate = {};
  const classGroups = {};
  documents.forEach(document => {
    const classId = String(document.classId?._id || document.classId?.id || document.classId || '');
    const sectionId = String(document.sectionId?._id || document.sectionId?.id || document.sectionId || '');
    const key = `${classId}:${sectionId}`;
    const group = classGroups[key] ||= { name: `${document.className || document.classId?.name || 'Class unavailable'}${document.sectionName ? ` / ${document.sectionName}` : sectionId ? ' / Section unavailable' : ''}`, total: 0, attended: 0 };
    const date = document.date ? (byDate[document.date] ||= { date: document.date, total: 0, attended: 0 }) : null;
    (document.records || []).forEach(record => {
      const attended = ['PRESENT', 'LATE', 'HALF_DAY'].includes(record.status);
      group.total++; if (attended) group.attended++;
      if (date) { date.total++; if (attended) date.attended++; }
    });
  });
  const percentage = (value, total) => total ? Math.round(value * 1000 / total) / 10 : 0;
  const trend = Object.values(byDate).filter(row => row.total).sort((a, b) => a.date.localeCompare(b.date));
  const comparison = Object.values(classGroups).filter(row => row.name && row.total);
  if (!records.length) return <section className="att-panel"><h2 style={{fontWeight:700}}>Attendance analytics</h2><p className="att-empty">No attendance data available for these charts.</p></section>;
  return <div className="att-chart-grid">
    <section className="att-panel"><div className="att-section-heading"><div><span className="att-section-eyebrow">Performance</span><h2>Attendance trend</h2><p>Attendance percentage across the selected period</p></div><span className="att-badge">By date</span></div>
      {trend.length ? <div className="att-rings">{trend.map(row => <Ring key={row.date} label={row.date} value={percentage(row.attended, row.total)} detail={`${row.attended} of ${row.total} records`}/>)}</div> : <div className="att-empty">No trend data for this period.</div>}
    </section>
    <section className="att-panel"><div className="att-section-heading"><div><span className="att-section-eyebrow">Breakdown</span><h2>Attendance by status</h2><p>Distribution across the selected records</p></div><span className="att-badge">{records.length} records</span></div>
      <div className="att-chart" role="img" aria-label={distribution.map(item => `${item.name}: ${item.value}`).join(', ')}><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={distribution} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="82%" paddingAngle={3} isAnimationActive={false}>{distribution.map(item => <Cell key={item.name} fill={item.color} stroke="none" />)}</Pie><Tooltip /><Legend iconType="circle" wrapperStyle={{fontSize:11}} /></PieChart></ResponsiveContainer></div>
    </section>
    <section className="att-panel"><div className="att-section-heading"><div><span className="att-section-eyebrow">Comparison</span><h2>Status comparison</h2><p>Share of recorded attendance statuses</p></div></div><div className="att-rings">{distribution.map(item => <Ring key={item.name} label={item.name} value={percentage(item.value, records.length)} detail={`${item.value} of ${records.length} records`} color={item.color}/>)}</div></section>
    {comparison.length > 0 && <section className="att-panel"><div className="att-section-heading"><div><span className="att-section-eyebrow">Class insights</span><h2>Class &amp; section comparison</h2><p>Attendance percentage by class</p></div></div><div className="att-rings">{comparison.map(row => <Ring key={row.name} label={row.name} value={percentage(row.attended, row.total)} detail={`${row.attended} of ${row.total} records`}/>)}</div></section>}
  </div>;
}
