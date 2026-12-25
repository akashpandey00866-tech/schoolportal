import React from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../services/api';
import { AttendanceSectionHeading } from './AttendanceUI';

const idOf = value => String(value?._id || value?.id || value || '');

export default function AdminAttendanceInsights({ documents, allDocuments = documents, todayDocuments, students, teachers, classes = [] }) {
  const audit = useQuery({ queryKey: ['attendance', 'audit'], queryFn: async () => (await api.get('/audit-logs', { params: { module: 'attendance', limit: 50 } })).data.data });
  const recordLabel = item => {
    const match = String(item.recordReference || '').match(/^(.+):(\d{4}-\d{2}-\d{2})$/);
    const values = item.newValues || {};
    const doc = allDocuments.find(entry => idOf(entry) === String(item.entityId || ''));
    const classId = idOf(values.classId || doc?.classId || match?.[1]);
    const sectionId = idOf(values.sectionId || doc?.sectionId);
    const classEntry = classes.find(entry => idOf(entry) === classId);
    const className = classEntry?.name || doc?.className || 'Class unavailable';
    const sectionName = sectionId ? ((classEntry?.sectionsList || []).find(entry => idOf(entry) === sectionId)?.name || (idOf(doc?.sectionId) === sectionId ? doc?.sectionName : '') || 'Section unavailable') : '';
    const date = values.date || doc?.date || match?.[2];
    const formattedDate = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Date unavailable';
    return `${className}${sectionName ? ` / ${sectionName}` : ''} · ${formattedDate}`;
  };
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
  return <div className="att-chart-grid">
    <section className="att-panel"><AttendanceSectionHeading eyebrow="Needs attention" title="Low attendance" description="Below 75% across the selected records." />{low.length ? <ul className="att-insight-list">{low.map(row => <li key={row.id}><span className="att-student"><span className="att-avatar">{row.name.slice(0,1).toUpperCase()}</span><strong>{row.name}</strong></span><span className="att-badge" style={{color:'#dc2626',background:'#fee2e2'}}>{row.percentage}%</span></li>)}</ul> : <p className="att-empty">No low attendance records found.</p>}</section>
    <section className="att-panel"><AttendanceSectionHeading eyebrow="Submission monitor" title="Today's class submissions" description="Matched by assigned class, section and recorded teacher." />{assignments.length ? <ul className="att-insight-list">{assignments.map((item, index) => { const cls = classes.find(c => idOf(c) === idOf(item.assignment.classId)); const section = (cls?.sectionsList || []).find(s => idOf(s) === idOf(item.assignment.sectionId)); return <li key={`${idOf(item.teacher)}-${index}`}><span className="att-student"><span className="att-avatar">{item.teacher.fullName?.slice(0,1) || 'T'}</span><span><strong>{item.teacher.fullName}</strong><small>{cls?.name || item.assignment.classId?.name || 'Class'} {section?.name || item.assignment.sectionId?.name || ''}</small></span></span><span className="att-badge">{submissionStatus(item)}</span></li>; })}</ul> : <p className="att-empty">No teacher assignments available.</p>}</section>
    <section className="att-panel att-span-two"><AttendanceSectionHeading eyebrow="Accountability" title="Attendance modification history" description="Recent changes to attendance records." />{audit.isLoading ? <div className="h-20 mt-3 bg-slate-100 rounded animate-pulse" /> : audit.error ? <p role="alert" className="text-sm text-red-700 mt-2">Unable to load attendance history. <button onClick={() => audit.refetch()} className="underline">Retry</button></p> : !audit.data?.length ? <p className="att-empty">No attendance audit entries found.</p> : <div className="att-table-wrap"><table className="att-table"><thead><tr><th>Date</th><th>Action</th><th>Actor</th><th>Record</th><th>Changes</th></tr></thead><tbody>{audit.data.map(item => <tr key={item.id || item._id}><td>{item.createdAt ? new Date(item.createdAt).toLocaleString() : '—'}</td><td>{item.action === 'MARK_ATTENDANCE' ? 'Attendance saved' : item.action?.replaceAll('_', ' ')}</td><td>{item.actorName || item.actorEmail || '—'}</td><td>{recordLabel(item)}</td><td><details><summary>View</summary><pre className="whitespace-pre-wrap text-xs">{JSON.stringify({ before: item.previousValues, after: item.newValues }, null, 2)}</pre></details></td></tr>)}</tbody></table></div>}</section>
  </div>;
}
