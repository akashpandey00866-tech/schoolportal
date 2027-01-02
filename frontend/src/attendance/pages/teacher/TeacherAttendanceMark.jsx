import { useRegisterWarning } from '../../components/AttendanceMobileNav';
﻿import React, { useEffect, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Search, Check, X, MessageSquare, Lock, RotateCcw, ArrowLeft, NotebookPen } from 'lucide-react';
import '../../components/register.css';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import { ATTENDANCE_STATUSES } from '../../constants/attendanceStatuses';
import { dayScope, readDayDraft, saveDayDraft, clearDayDraft } from '../../utils/dayDraft.mjs';
const STATUS_SHORTCUTS = [
  { key: 'p', value: 'PRESENT' },
  { key: 'a', value: 'ABSENT' },
  { key: 'l', value: 'LATE' },
  { key: 'h', value: 'HALF_DAY' },
  { key: 'v', value: 'LEAVE' },
  { key: 'e', value: 'EXCUSED' }
];

export default function TeacherAttendanceMark() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const admin=Boolean(user?.isOwner || ['admin','super_admin'].includes(user?.role));
  const base=admin?'/admin/attendance':'/teacher/attendance';
  const [register,setRegister]=useState(null);
  const options=register?.options.filter(o=>admin || o.isClassTeacher) || [];
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [filters, setFilters] = useState({
    sessionId: '',
    classId: '',
    sectionId: '',
    date: new Date().toLocaleDateString('en-CA'),
  });

  const [attendance, setAttendance] = useState({});
  const [remarks, setRemarks] = useState({});
  const [showExisting, setShowExisting] = useState(false);
  const [sessionConflict, setSessionConflict] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter,setStatusFilter]=useState('');
  const [note,setNote]=useState(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  useRegisterWarning(hasUnsavedChanges && !saving && !showExisting);
  const loadSequence = useRef(0);
  const [queued,setQueued] = useState(null);
  const sending = useRef(false);
  const [offline,setOffline] = useState(!navigator.onLine);
  const [draftState,setDraftState] = useState('');
  const scope = dayScope(user,filters);
  const loadedScope = useRef(null);
  useEffect(()=>{
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener('online',update);
    window.addEventListener('offline',update);
    return ()=>{
      window.removeEventListener('online',update);
      window.removeEventListener('offline',update);
    };
  },[]);
  useEffect(()=>{
    if (!hasUnsavedChanges || !scope || loadedScope.current!==scope || !students.length || showExisting || sessionConflict) return;
    setDraftState(saveDayDraft(scope,attendance)
      ? 'Marks saved in this tab for up to 8 hours. Notes stay on this page. Review your marks before submitting.'
      : 'Keep this page open. Your browser could not save a draft.');
  },[scope,hasUnsavedChanges,attendance,students,showExisting,sessionConflict]);

  useEffect(() => {
    loadReferenceData();
  }, []);

  useEffect(() => {
    if (!success) return undefined;
    const timer = setTimeout(() => setSuccess(''), 5000);
    return () => clearTimeout(timer);
  }, [success]);

  useEffect(() => {
    if (filters.classId && filters.sectionId && filters.date && filters.sessionId) {
      loadStudents(filters.classId, filters.sectionId, filters.date, filters.sessionId);
    } else {
      loadSequence.current += 1;
      setLoading(false);
      setStudents([]);
      setAttendance({});
      setRemarks({});
      setSessionConflict(false);
      setShowExisting(false);
    }
  }, [filters.classId, filters.sectionId, filters.date, filters.sessionId]);

  const selected=options.find(o=>o.sectionId===filters.sectionId);
  const loadReferenceData = async () => {
    if (!admin && user?.role !== 'teacher') return;
    try {
      const {data:{data}}=await api.get('/attendance/lectures',{params:{mode:'day'}});
      const mine=data.options.filter(o=>admin || o.isClassTeacher);
      const requested=new URLSearchParams(window.location.search).get('section');
      const first=requested ? mine.find(o=>o.sectionId===requested) : mine[0];
      if (requested && !first) setError('This section is unavailable. Select another section.');
      setRegister(data);
      if (first) setFilters({sessionId:data.sessionId,classId:first.classId,sectionId:first.sectionId,
        date:data.end && data.end<data.today ? data.end : data.today});
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load assigned sections.');
    }
  };
  const loadStudents = async (classId, sectionId, date, sessionId) => {
    const sequence = ++loadSequence.current;
    loadedScope.current = null;
    setDraftState('');
    setLoading(true);
    setNote(null);
    setShowExisting(false);
    setSearchQuery('');
    setStatusFilter('');
    setHasUnsavedChanges(false);
    setSuccess('');
    setError('');
    setStudents([]);
    setSessionConflict(false);
    try {
      const [res, existingRes] = await Promise.all([
        api.get('/attendance/students', { params: { classId, sectionId, sessionId } }),
        api.get('/attendance', { params: { classId, sectionId, date } }),
      ]);
      if (sequence !== loadSequence.current) return;
      const students = res.data.data || [];
      const existingRecords = existingRes.data.data || [];
      const duplicateRecords = existingRecords.length > 1 || Number(existingRes.data.pagination?.total || 0) > 1;
      const existing = existingRecords[0] || null;
      const existingSessionId = String(existing?.sessionId?._id || existing?.sessionId?.id || existing?.sessionId || '');
      const sessionMismatch = Boolean(existing && existingSessionId !== String(sessionId));
      const rosterIds = new Set(students.map(student => String(student.id)));
      const missingRecordedStudents = Boolean(existing && (existing.records || []).some(record => !rosterIds.has(String(record.studentId?._id || record.studentId?.id || record.studentId))));
      const conflict = duplicateRecords || sessionMismatch || missingRecordedStudents;
      setStudents(students);
      // Initialize attendance with PRESENT as default
      const initialAttendance = {};
      const initialRemarks = {};
      students.forEach(s => {
        initialAttendance[s.id] = 'PRESENT';
        initialRemarks[s.id] = '';
      });
      (conflict ? [] : existing?.records || []).forEach(r => {
        const id = String(r.studentId?._id || r.studentId?.id || r.studentId);
        initialAttendance[id] = r.status;
        initialRemarks[id] = r.remarks || '';
      });
      loadedScope.current = scope;
      if (existing) clearDayDraft(scope);
      const draft = !existing && readDayDraft(scope,students,ATTENDANCE_STATUSES.map(s=>s.value));
      if (draft && window.confirm('Restore unsent marks for this section and date? Review all marks before submitting.')) {
        setAttendance(draft);
        setHasUnsavedChanges(true);
      } else {
        if (draft) clearDayDraft(scope);
        setAttendance(initialAttendance);
      }
      setRemarks(initialRemarks);
      setShowExisting(Boolean(existing));
      setSessionConflict(conflict);
      if (duplicateRecords) setError('Multiple attendance records exist for this class, section and date. Saving is disabled; please contact an administrator.');
      else if (sessionMismatch) setError('Attendance already exists for this class and date under a different or unspecified session. Please contact an administrator before saving.');
      else if (missingRecordedStudents) setError('The existing attendance includes students missing from the current roster. Saving is disabled to protect their records; please contact an administrator.');
    } catch (e) {
      if (sequence !== loadSequence.current) return;
      setStudents([]);
      setAttendance({});
      setRemarks({});
      setError(e.response?.data?.message || 'Failed to load students or existing attendance.');
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  };

  const handleAttendanceChange = (studentId, status) => {
    setAttendance(prev => ({ ...prev, [studentId]: status }));
    setHasUnsavedChanges(true);
  };

  const handleRemarkChange = (studentId, remark) => {
    setRemarks(prev => ({ ...prev, [studentId]: remark }));
    setHasUnsavedChanges(true);
  };

  const markAll = (status) => {
    const newAttendance = {};
    students.forEach(s => { newAttendance[s.id] = status; });
    setAttendance(newAttendance);
    setHasUnsavedChanges(true);
  };

  const uncertain=React.useRef(new Set());
  async function checkRegister(){
    try {
      const {classId,sectionId,date,sessionId}=filters;
      const {data}=await api.get('/attendance',{params:{classId,sectionId,date}});
      if(data?.success!==true || !Array.isArray(data.data)) throw Error();
      if(!data.data.length){
        uncertain.current.delete(scope);
        setError('No saved register was found. Review your marks before submitting again.');
        return;
      }
      const row=data.data[0];
      const session=String(row.sessionId?._id || row.sessionId?.id || row.sessionId || '');
      const saved=new Map((row.records || []).map(r=>[String(r.studentId?._id || r.studentId?.id || r.studentId),r]));
      const same=data.data.length===1 && session===String(sessionId) && saved.size===students.length &&
        students.every(s=>{
          const r=saved.get(String(s.id));
          return r && r.status===attendance[s.id] && (r.remarks || '')===(remarks[s.id] || '');
        });
      if(!same){
        setSessionConflict(true);
        setError('A different register exists. Keep this draft open and ask an administrator to compare the marks.');
        return;
      }
      uncertain.current.delete(scope);
      setHasUnsavedChanges(false);
      setShowExisting(true);
      setDraftState('');
      clearDayDraft(scope);
      queryClient.invalidateQueries({queryKey:['attendance']});
      setSuccess('Saved attendance confirmed. The register is locked.');
    } catch {
      setError('Save not confirmed. Keep this tab open and use Submit to check the register before retrying.');
    }
  }

  const handleSubmit = async (e, confirmed = false) => {
    e?.preventDefault();
    if (sending.current) return;
    if (showExisting || saving || sessionConflict || !filters.sessionId) return;
    if (!filters.classId || !filters.sectionId || !filters.date) {
      setError('Please select class, section, and date.');
      return;
    }
    if (students.length === 0) {
      setError('No students found for this class/section.');
      return;
    }

    const records = students.map(s => ({
      studentId: s.id,
      status: attendance[s.id] || 'PRESENT',
      remarks: remarks[s.id] || '',
    })).filter(r => r.status);

    if (records.length === 0) {
      setError('No attendance records to save.');
      return;
    }

    if (!navigator.onLine) {
      if (!confirmed && window.confirm('Submit '+selected.label+' for '+filters.date+' automatically when this tab reconnects? This will lock the day.')) {
        setQueued(scope);
        setHasUnsavedChanges(true);
      }
      return;
    }
    if (!confirmed && !window.confirm('Submit '+selected.label+' for '+filters.date+'? This locks the day for all '+selected.subjects.length+' subject(s).')) return;
    sending.current=true;
    setQueued(null);
    setSaving(true);
    setError('');
    setSuccess('');

    try {
      if(uncertain.current.has(scope)) return await checkRegister();
      const res = await api.post('/attendance', {
        classId: filters.classId,
        sectionId: filters.sectionId,
        sessionId: filters.sessionId || null,
        date: filters.date,
        records,
      });
      if (res.data.success===true) {
        queryClient.invalidateQueries({ queryKey: ['attendance'] });
        clearDayDraft(scope);
        setDraftState('');
        setSuccess('General attendance saved. The register is now locked.');
        setHasUnsavedChanges(false);
        setShowExisting(true);
      } else {
        if(res.data.success!==false) throw Error();
        setError('The register could not be saved. Check the marks and retry.');
      }
    } catch (err) {
      const status=err.response?.status;
      if(!status || status===409 || status>=500){
        uncertain.current.add(scope);
        await checkRegister();
      } else setError(status===403?'You no longer have permission to save this register.':'Attendance was not saved. Check your entries.');
    } finally {
      sending.current=false;
      setSaving(false);
    }
  };

  useEffect(()=>{
    if (offline || !queued || queued!==scope || sending.current || loading) return;
    // Recheck the current register and permissions on the server. Never replay
    // a write after a network error that could have hidden a successful save.
    handleSubmit(null,true);
  },[offline,queued,scope,loading]);

  const getStudentAttendance = (studentId) => {
    return attendance[studentId] || 'PRESENT';
  };


  if (loading) {
    return <div role="status" aria-label="Loading attendance" className="space-y-4"><div className="h-8 w-48 bg-slate-200 rounded animate-pulse" /><div className="h-24 bg-slate-200 rounded-xl animate-pulse" /><div className="h-64 bg-slate-200 rounded-xl animate-pulse" /></div>;
  }
  if ((!admin && user?.role!=='teacher') || (register && !options.length)) return <section className="att-panel">
    <h1 className="text-xl font-bold">Full-day attendance</h1>
    <p className="my-4">{admin?'No sections with active subjects in this session.':'Only class teachers and admins can mark a full day. Use Lectures for your assigned subjects.'}</p>
        <Link className="att-btn" to={base+'/lectures'}>Mark subject lectures</Link>
  </section>;
  const locked=showExisting || saving || sessionConflict || Boolean(queued);
  const visible=students.filter(s=>(!statusFilter || getStudentAttendance(s.id)===statusFilter) &&
    [s.fullName,s.rollNumber,s.enrollmentNumber].some(v=>String(v || '').toLowerCase().includes(searchQuery.trim().toLowerCase())));
  const count=status=>students.filter(s=>getStudentAttendance(s.id)===status).length;
  const discard=()=>{ if(hasUnsavedChanges && !window.confirm('Discard changes to this register?')) return false; clearDayDraft(scope); return true; };
  return <div className="reg-page att-page reg-mark-page">
    <header className="reg-head">
      <div><div className="reg-label">{admin?'Admin':'Class teacher'} / {register?.sessionName}</div><h1>Full-day attendance</h1></div>
      <div className="reg-actions">
        <Link className="reg-btn reg-back" to={base}><ArrowLeft size={16}/>Overview</Link>
        <Link className="reg-btn" to={base+'/lectures'}><NotebookPen size={16}/>Lectures</Link>
      </div>
    </header>
    {(offline || draftState) && <div className="att-banner" role="status">{offline && 'Offline. Keep this register open. '} {draftState}</div>}
    {queued && <div className="att-banner" role="status">Waiting to submit. Keep this tab open. <button type="button" className="underline" onClick={()=>setQueued(null)}>Cancel sync</button></div>}
    {error && <div className="att-banner" role="alert">{error}</div>}
    {success && <div className="att-banner" role="status">{success}</div>}
    <form className="att-page" onSubmit={handleSubmit}>
      <section className="reg-card reg-setup">
        <div className="reg-fields">
          <label className="att-field">Class and section<select disabled={saving || offline || Boolean(queued)} value={filters.sectionId} onChange={e=>{
            if (!discard()) return;
            setError('');
            const option=options.find(o=>o.sectionId===e.target.value);
            setFilters(f=>({...f,sessionId:register.sessionId,classId:option.classId,sectionId:option.sectionId}));
          }}>{!selected && <option value="" disabled>Select section</option>}{options.map(o=><option key={o.sectionId} value={o.sectionId}>{o.label}</option>)}</select></label>
          <label className="att-field">Date<input type="date" disabled={saving || offline || Boolean(queued)} value={filters.date} onChange={e=>discard() && setFilters(f=>({...f,date:e.target.value}))}
            min={register?.start || undefined} max={register?.end && register.end<register.today ? register.end : register?.today} required/></label>
        </div>
        {selected && <details><summary>{selected.subjects.length} {selected.subjects.length===1?'subject':'subjects'} &middot; {showExisting?'Day locked':'One submission only'}</summary>
          <p>{selected.subjects.map(s=>s.name).join(', ')}</p>
          <small>If a period is already marked, its marks are kept.</small></details>}
      </section>
      <section className="reg-card reg-roster">
        <div className="reg-head">
          <h2>Class list ({students.length})</h2>
          {!locked && <select aria-label="Set status for the whole class" value="" onChange={e=>{
            if (e.target.value && (!hasUnsavedChanges || window.confirm('Replace all statuses, including hidden students?'))) markAll(e.target.value);
          }}><option disabled value="">Mark all...</option>{ATTENDANCE_STATUSES.map(s=><option key={s.value} value={s.value}>{s.label}</option>)}</select>}
        </div>
        {!locked && <small>Everyone starts present. Mark exceptions before submitting.</small>}
        <div className="reg-head reg-tools">
          <label className="reg-search"><Search size={16}/><input placeholder="Name or roll number" aria-label="Find student" value={searchQuery} onChange={e=>setSearchQuery(e.target.value)}/></label>
          <select aria-label="Filter by status" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}>
            <option value="">All statuses</option>{ATTENDANCE_STATUSES.map(s=><option key={s.value} value={s.value}>{s.label} ({count(s.value)})</option>)}
          </select>
        </div>
        {!sessionConflict && <div className="reg-summary" aria-live="polite">{ATTENDANCE_STATUSES.filter(s=>count(s.value)).map(s=>
          <span key={s.value} data-mark={s.value}>{count(s.value)} {s.label}</span>)}</div>}
        {visible.map(s=>{
          const active=getStudentAttendance(s.id);
          const more=!['PRESENT','ABSENT'].includes(active);
          return <article className="reg-student" key={s.id}>
            <div className="reg-head">
              <div className="reg-name"><span className="reg-initial">{s.rollNumber || s.fullName?.[0]}</span>
                <div><strong>{s.fullName}</strong><small>{s.enrollmentNumber}</small></div>
              </div>
              <button type="button" aria-label={'Remarks for '+s.fullName} aria-expanded={note===s.id} className="reg-btn" onClick={()=>setNote(note===s.id?null:s.id)}>
                <MessageSquare size={16} fill={remarks[s.id]?'currentColor':'none'}/></button>
            </div>
            {sessionConflict ? 'Status unavailable' : <div className="reg-choices" role="group" aria-label={s.fullName}
              onKeyDown={e=>{
                if(locked || e.target.tagName!=='BUTTON' || e.ctrlKey || e.altKey || e.metaKey) return;
                const shortcut=STATUS_SHORTCUTS.find(k=>k.key===e.key.toLowerCase());
                if(shortcut) handleAttendanceChange(s.id,shortcut.value);
              }}>
              {[[Check,'PRESENT','Present'],[X,'ABSENT','Absent']].map(([Icon,value,label])=>
                <button key={value} type="button" data-mark={value} disabled={locked} aria-pressed={active===value} onClick={()=>handleAttendanceChange(s.id,value)}><Icon size={15}/>{label}</button>)}
              <select aria-label={'Other status for '+s.fullName} data-mark={more?active:undefined} disabled={locked} value={more?active:''} onChange={e=>handleAttendanceChange(s.id,e.target.value)}>
                <option disabled value="">More</option>{ATTENDANCE_STATUSES.filter(s=>!['PRESENT','ABSENT'].includes(s.value)).map(status=><option value={status.value} key={status.value}>{status.label}</option>)}
              </select>
            </div>}
            {note===s.id && <input className="reg-note" aria-label={'Note for '+s.fullName} disabled={locked} value={remarks[s.id] || ''} placeholder="Add a remark" onChange={e=>handleRemarkChange(s.id,e.target.value)}/>}
          </article>;
        })}
        {!visible.length && <p className="reg-empty">{students.length?'No students match these filters.':'No students available.'}</p>}
      </section>
      <footer className="reg-card reg-footer">
        <span>{selected?.label} &middot; {students.length} students</span>
        <div className="reg-actions">
          {!showExisting && <button type="button" className="reg-btn" disabled={offline || saving || !selected || !filters.date} onClick={()=>{if(discard()){clearDayDraft(scope);loadStudents(filters.classId,filters.sectionId,filters.date,filters.sessionId);}}}><RotateCcw size={15}/>Reset</button>}
          <button className="reg-btn solid" disabled={locked || !selected || !filters.date || !students.length} type="submit">
            {showExisting ? <><Lock size={16}/>Day locked</> : queued?'Waiting for connection':offline?'Submit on reconnect':saving?'Saving...':'Submit full day'}
          </button>
        </div>
      </footer>
    </form>
  </div>;
}
