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
  if (!records.length) return <div className="erp-card p-4 text-sm text-slate-500">No attendance data available for these charts.</div>;
  return <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
    <section className="erp-card p-4"><h2 className="font-semibold">Attendance by status</h2>
      <div className="h-64" role="img" aria-label={distribution.map(item => `${item.name}: ${item.value}`).join(', ')}><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={distribution} dataKey="value" nameKey="name" innerRadius="50%" outerRadius="75%">{distribution.map(item => <Cell key={item.name} fill={item.color} />)}</Pie><Tooltip /><Legend /></PieChart></ResponsiveContainer></div>
    </section>
    <section className="erp-card p-4"><h2 className="font-semibold">Status comparison</h2>
      <div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={distribution}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="value" name="Students">{distribution.map(item => <Cell key={item.name} fill={item.color} />)}</Bar></BarChart></ResponsiveContainer></div>
    </section>
    {trend.length > 1 && <section className="erp-card p-4 lg:col-span-2"><h2 className="font-semibold">Attendance trend (%)</h2><div className="h-64"><ResponsiveContainer width="100%" height="100%"><LineChart data={trend}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="date" /><YAxis domain={[0, 100]} /><Tooltip /><Line type="monotone" dataKey="percentage" name="Attendance %" stroke="#2563eb" /></LineChart></ResponsiveContainer></div></section>}
    {comparison.length > 1 && <section className="erp-card p-4 lg:col-span-2"><h2 className="font-semibold">Class and section comparison (%)</h2><div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={comparison}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis domain={[0, 100]} /><Tooltip /><Bar dataKey="percentage" name="Attendance %" fill="#2563eb" /></BarChart></ResponsiveContainer></div></section>}
  </div>;
}
