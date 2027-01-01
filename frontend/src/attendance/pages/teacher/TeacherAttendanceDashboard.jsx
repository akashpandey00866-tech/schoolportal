import React from 'react';
import { useTeacherDashboardStats } from '../../hooks/useAttendance';
import { Spinner } from '../../../components/erp/ErpUI';
import { Today } from '../../components/Today';
import { AttendanceSectionHeading } from '../../components/AttendanceUI';
import AttendanceCharts from '../../components/AttendanceCharts';
import { AttendanceCalendar } from '../../components/AttendanceCalendar';
import StaffAttendance from '../../components/StaffAttendance';

export default function TeacherAttendanceDashboard({page}) {
  return <StaffAttendance page={page}><DailyDashboard page={page}/></StaffAttendance>;
}

function DailyDashboard({page}) {
  const { data: stats, isLoading, error, refetch } = useTeacherDashboardStats();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <Spinner label="Loading attendance dashboard..." />
      </div>
    );
  }

  const today = stats?.todayAttendance || [];
  return <div className="att-page">
    {error && <div role="alert" className="att-banner">{error.message || 'Unable to load attendance dashboard.'}<button className="att-btn" onClick={() => refetch()}>Retry</button></div>}
    {page!=='classes' ?
    <Today sheets={today} groups={stats?.assignedClasses || []}/>
    : <>
    <section className="att-panel"><AttendanceSectionHeading eyebrow="Today's register" title="Your classes" description="Attendance recorded for your assigned classes and sections." action={<span className="att-badge">{today.length} marked</span>} />
      {today.length ? <div className="att-table-wrap"><table className="att-table"><thead><tr><th>Class / section</th><th>Students</th><th>Present</th><th>Absent</th><th>Late</th><th>Status</th></tr></thead><tbody>{today.map((att,idx) => <tr key={att.id || idx}><td><strong>{att.className || att.classId?.name || String(att.classId || 'Class')}</strong><small>{att.sectionName || att.sectionId?.name || 'General'}</small></td><td>{att.records?.length || 0}</td><td>{att.records?.filter(r => r.status === 'PRESENT').length || 0}</td><td>{att.records?.filter(r => r.status === 'ABSENT').length || 0}</td><td>{att.records?.filter(r => r.status === 'LATE').length || 0}</td><td><span className="att-badge">Submitted</span></td></tr>)}</tbody></table></div> : <div className="att-empty">No attendance marked for today's classes yet.</div>}
    </section>
    <div className="att-two-col">
      <section className="att-panel"><AttendanceSectionHeading eyebrow="Your teaching" title="Assigned classes" description="Classes and sections assigned to you." />{stats?.assignedClasses?.length ? <div className="att-table-wrap"><table className="att-table"><thead><tr><th>Class</th><th>Section</th><th>Subject</th></tr></thead><tbody>{stats.assignedClasses.map((ac,idx) => <tr key={idx}><td><strong>{ac.className || ac.classId}</strong></td><td>{ac.sectionName || ac.sectionId || '—'}</td><td>{ac.subjectName || ac.subjectId || 'General'}{ac.isClassTeacher && <span className="att-badge">Class teacher</span>}</td></tr>)}</tbody></table></div> : <div className="att-empty">No assigned classes found.</div>}</section>
      <section className="att-panel"><AttendanceSectionHeading eyebrow="This month" title="Attendance calendar" description="Your recent attendance activity." /><AttendanceCalendar attendance={today} mode="view" /></section>
    </div>
      <AttendanceCharts documents={today}/>
    </>}
  </div>;
}
