import React from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../services/api';

const idOf = value => String(value?._id || value?.id || value || '');

export default function AdminAttendanceInsights({ documents, todayDocuments, students, teachers }) {
  const audit = useQuery({ queryKey: ['attendance', 'audit'], queryFn: async () => (await api.get('/audit-logs', { params: { module: 'attendance', limit: 50 } })).data.data });
  const totals = new Map();
  documents.forEach(document => (document.records || []).forEach(record => {
    const id = idOf(record.studentId);
    const row = totals.get(id) || { total: 0, attended: 0 };
    row.total++;
    if (['PRESENT', 'LATE', 'HALF_DAY'].includes(record.status)) row.attended++;
    totals.set(id, row);
  }));
  const low = [...totals].filter(([, value]) => value.total && value.attended / value.total < .75).map(([id, value]) => ({ id, name: students.find(student => idOf(student) === id)?.fullName || id, percentage: (value.attended * 100 / value.total).toFixed(1) }));
  const assignments = teachers.flatMap(teacher => (teacher.assignedClasses || []).map(assignment => ({ teacher, assignment })));
  const submissionStatus = ({ teacher, assignment }) => {
    const documents = todayDocuments.filter(document => idOf(document.classId) === idOf(assignment.classId) && (!assignment.sectionId || idOf(document.sectionId) === idOf(assignment.sectionId)));
    if (!documents.length) return 'Pending';
    const teacherUserId = idOf(teacher.userId);
    if (!teacherUserId) return 'Recorded; teacher unknown';
    return documents.some(document => [idOf(document.markedBy), idOf(document.updatedBy)].includes(teacherUserId)) ? 'Submitted' : 'Recorded by another user';
  };
  return <div className="grid gap-4 lg:grid-cols-2">
    <section className="erp-card p-4"><h2 className="font-semibold">Low attendance</h2><p className="text-xs text-slate-500 my-2">Below 75% across available attendance records.</p>{low.length ? <ul className="space-y-2 text-sm">{low.map(row => <li key={row.id} className="flex justify-between gap-3"><span>{row.name}</span><span>{row.percentage}%</span></li>)}</ul> : <p className="text-sm text-slate-500">No low attendance records found.</p>}</section>
    <section className="erp-card p-4"><h2 className="font-semibold">Today's class submissions</h2><p className="text-xs text-slate-500 my-2">Matched by assigned class, section and recorded teacher. Attendance recorded by someone else is shown separately.</p>{assignments.length ? <ul className="space-y-2 text-sm">{assignments.map((item, index) => <li key={`${idOf(item.teacher)}-${index}`} className="flex justify-between gap-3"><span>{item.teacher.fullName} · {idOf(item.assignment.classId)} {idOf(item.assignment.sectionId)}</span><span>{submissionStatus(item)}</span></li>)}</ul> : <p className="text-sm text-slate-500">No teacher assignments available.</p>}</section>
    <section className="erp-card p-4 lg:col-span-2"><h2 className="font-semibold">Attendance modification history</h2>{audit.isLoading ? <div className="h-20 mt-3 bg-slate-100 rounded animate-pulse" /> : audit.error ? <p role="alert" className="text-sm text-red-700 mt-2">Unable to load attendance history. <button onClick={() => audit.refetch()} className="underline">Retry</button></p> : !audit.data?.length ? <p className="text-sm text-slate-500 mt-2">No attendance audit entries found.</p> : <div className="overflow-x-auto"><table className="erp-table w-full"><thead><tr><th>Date</th><th>Action</th><th>Actor</th><th>Record</th><th>Changes</th></tr></thead><tbody>{audit.data.map(item => <tr key={item.id || item._id}><td>{item.createdAt ? new Date(item.createdAt).toLocaleString() : '—'}</td><td>{item.action}</td><td>{item.actorName || item.actorEmail || '—'}</td><td>{item.recordReference || item.entityId || '—'}</td><td><details><summary>View</summary><pre className="whitespace-pre-wrap text-xs">{JSON.stringify({ before: item.previousValues, after: item.newValues }, null, 2)}</pre></details></td></tr>)}</tbody></table></div>}</section>
  </div>;
}
