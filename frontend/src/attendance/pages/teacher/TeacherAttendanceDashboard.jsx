import { useNavigate } from 'react-router-dom';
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

const ref = value => String(value?._id || value?.id || value || '');
const label = (...values) => values.find(v=>typeof v==='string' && v.trim() && !/^[a-f0-9]{24}$/i.test(v.trim()));

function registerRow(row, assignments) {
  const cls = assignments.find(a=>ref(a.classId)===ref(row.classId));
  const section = assignments.find(a=>ref(a.classId)===ref(row.classId) && ref(a.sectionId)===ref(row.sectionId));
  return {
    ...row,
    className:label(row.className,row.classId?.name,cls?.className) || 'Class unavailable',
    sectionName:label(row.sectionName,row.sectionId?.name,section?.sectionName) ||
      (row.sectionId ? 'Section unavailable' : 'No section'),
  };
}

function DailyDashboard({page}) {
  const navigate=useNavigate();
  const [month,setMonth]=React.useState(()=>new Date());
  const { data: stats, isLoading, error, refetch } = useTeacherDashboardStats();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <Spinner label="Loading attendance dashboard..." />
      </div>
    );
  }

  const assigned = stats?.assignedClasses || [];
  const today = (stats?.todayAttendance || []).map(row=>registerRow(row, assigned));
  return <div className="att-page">
    {error && <div role="alert" className="att-banner">{error.message || 'Unable to load attendance dashboard.'}<button className="att-btn" onClick={() => refetch()}>Retry</button></div>}
    {page!=='classes' ?
    <Today sheets={today} groups={stats?.assignedClasses || []}/>
    : <>
    <section className="att-panel"><AttendanceSectionHeading eyebrow="Today's register" title="Your classes" description="Attendance recorded for your assigned classes and sections." action={<span className="att-badge">{today.length} marked</span>} />
      {today.length ? <div className="att-table-wrap"><table className="att-table"><thead><tr><th>Class / section</th><th>Students</th><th>Present</th><th>Absent</th><th>Late</th><th>Status</th></tr></thead><tbody>{today.map((att,idx) => <tr key={att.id || idx}><td><strong>{att.className}</strong> <small className="block">{att.sectionName}</small></td><td>{att.records?.length || 0}</td><td>{att.records?.filter(r => r.status === 'PRESENT').length || 0}</td><td>{att.records?.filter(r => r.status === 'ABSENT').length || 0}</td><td>{att.records?.filter(r => r.status === 'LATE').length || 0}</td><td><span className="att-badge">Submitted</span></td></tr>)}</tbody></table></div> : <div className="att-empty">No attendance marked for today's classes yet.</div>}
    </section>
    <div className="att-two-col">
      <section className="att-panel"><AttendanceSectionHeading eyebrow="Your teaching" title="Assigned classes" description="Classes and sections assigned to you." />{stats?.assignedClasses?.length ? <div className="att-table-wrap"><table className="att-table"><thead><tr><th>Class</th><th>Section</th><th>Subject</th></tr></thead><tbody>{stats.assignedClasses.map((ac,idx) => <tr key={idx}><td><strong>{label(ac.className,ac.classId?.name) || 'Class unavailable'}</strong></td><td>{label(ac.sectionName,ac.sectionId?.name) || (ac.sectionId?'Section unavailable':'All sections')}</td><td>{label(ac.subjectName,ac.subjectId?.name) || (ac.subjectId?'Subject unavailable':ac.isClassTeacher?'Full day':'No subject listed')}{ac.isClassTeacher && <span className="att-badge">Class teacher</span>}</td></tr>)}</tbody></table></div> : <div className="att-empty">No assigned classes found.</div>}</section>
      <section className="att-panel"><AttendanceSectionHeading eyebrow="History" title="Find a register" description="Select a date to view attendance records." />
        <AttendanceCalendar currentMonth={month} onMonthChange={setMonth} showLegend={false}
          onDateClick={date=>navigate('/teacher/attendance/history?date='+date)} /></section>
    </div>
      <AttendanceCharts documents={today}/>
    </>}
  </div>;
}
