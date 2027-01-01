import { useRegisterWarning } from './AttendanceMobileNav';
import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import {TrendingUp, BarChart3, ChevronRight, NotebookPen, Users} from 'lucide-react';
import LecturePlan from './LecturePlan';
import { project, percent, statuses } from './lectureMath.mjs';

function useRegister(sectionId) {
  const {user}=useAuth();
  return useQuery({
    queryKey:['attendance','lectures',user.id || user._id || user.teacherId,user.role,sectionId || 'options'],
    queryFn:async ()=>(await api.get('/attendance/lectures',{params:{sectionId}})).data.data,
    retry:false,refetchOnWindowFocus:false,staleTime:0,gcTime:0,
  });
}

function Pending({query}) {
  if (query.isError) return <div role="alert">{query.error.response?.data?.message || 'Register unavailable.'} <button className="att-btn" onClick={()=>query.refetch()}>Retry</button></div>;
  return <p role="status">Loading register...</p>;
}

const titles={overview:'Attendance',lectures:'Lecture register',progress:'Student progress',analytics:'Attendance analytics',classes:'Class attendance'};

export default function StaffAttendance({admin,children,page='overview'}) {
  const [dirty,setDirty]=useState(false);
  useRegisterWarning(dirty);
  function canLeave(){
    if (dirty && !window.confirm('Discard unsaved lecture marks?')) return false;
    setDirty(false);
    return true;
  }
  const base=admin?'/admin/attendance':'/teacher/attendance';
  const register=page==='lectures' || page==='progress';
  const tasks=[
    [NotebookPen,'lectures','Lecture register','Mark or review a period'],
    [TrendingUp,'progress','Student progress','Subject totals and targets'],
    [BarChart3,admin?'analytics':'classes',admin?'School analytics':'My classes',admin?'Compare dates and classes':'Assignments and charts'],
  ];
  return <div className="att-page lec-page reg-page">
    <header className="reg-head">
      <div><div className="reg-label">{admin?'School':'Teacher'} / {new Date().toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'long',timeZone:'Asia/Kolkata'})}</div>
        <h1>{titles[page]}</h1></div>
      <div className="reg-actions">
        {admin && <Link className="reg-btn" to="/admin/classes"><Users size={16}/>Class teachers</Link>}
        <Link className="reg-btn solid" to={base+'/mark'}><NotebookPen size={16}/>Mark day</Link>
      </div>
    </header>
    {register ? <Register key={page} progress={page==='progress'} canLeave={canLeave} setDirty={setDirty} base={base}/> : children}
    {page==='overview' && <div className="att-next">{tasks.map(([Icon,path,title,hint])=>
      <Link key={path} to={base+'/'+path}><span className="reg-initial"><Icon size={19}/></span><div><b>{title}</b><small>{hint}</small></div><ChevronRight size={18}/></Link>
    )}</div>}
  </div>;
}

function Register({canLeave,setDirty,progress,base}) {
  const query=useRegister();
  const [params,setParams]=useSearchParams();
  const section=params.get('section');
  if (!query.data || query.isError) return <Pending query={query}/>;
  const {options,sessionName}=query.data;
  const active=options.find(o=>o.sectionId===section) || options[0];
  return <>
    <div className="lec-row">
      <div><small>{sessionName}</small><h2>{progress?'Compare students':'Subject attendance'}</h2></div>
      {active && <select aria-label="Class and section" value={active.sectionId} onChange={e=>canLeave() && setParams({section:e.target.value},{replace:true})}>
        {options.map(o=><option key={o.sectionId} value={o.sectionId}>{o.label}</option>)}
      </select>}
      {active && <Link className="reg-btn" to={base+(progress?'/lectures':'/progress')+'?section='+active.sectionId}>{progress?'Mark lectures':'View progress'}<ChevronRight size={15}/></Link>}
    </div>
    {active ? <Section progress={progress} key={active.sectionId} id={active.sectionId} canLeave={canLeave} setDirty={setDirty}/> :
      <p>No subjects are assigned for this session. Check with your admin.</p>}
  </>;
}

function Section({progress,id,canLeave,setDirty}) {
  const query=useRegister(id);
  const [slot,setSlot]=useState({});
  const [message,setMessage]=useState('');
  const [saving,setSaving]=useState(false);
  const [reset,setReset]=useState(0);
  if (!query.data || query.isError) return <Pending query={query}/>;
  const {today,start,end,sessionId,option,roster,sheets}=query.data;
  const {subjects,classId}=option;
  if(progress) return <Insights {...{sheets,subjects,roster}}/>;
  const max=end && end<today ? end : today;
  const {date=max,period=1}=slot;
  const sheet=sheets.find(s=>s.date===date && s.period===period);
  const subjectId=sheet?.subjectId || slot.subjectId || subjects[0].id;
  const change=value=>{
    if (canLeave()) {
      setMessage('');
      setSlot({...slot,...value});
    }
  };
  async function save(records){
    setSaving(true);
    setMessage('');
    try {
      await api.post('/attendance/lectures',{sessionId,classId,sectionId:id,subjectId,date,period,revision:sheet?.revision || 0,records});
      setDirty(false);
      setMessage('Saved period '+period+' for '+date+'.');
      await query.refetch();
    } catch(error){
      setMessage(error.response?.data?.message || 'Save failed. Check your connection and retry.');
    } finally {setSaving(false);}
  }
  return <>
    <section className="reg-card lec-stack">
      <div className="lec-row"><h2>{sheet?'Review period':'Mark a period'}</h2>
        <button className="att-btn" disabled={saving} onClick={()=>{if(canLeave()){setMessage('');setReset(v=>v+1);query.refetch();}}}>Refresh</button>
      </div>
      <div className="lec-row">
        <label>Date<input type="date" min={start || undefined} max={max} value={date} disabled={saving} onChange={e=>change({date:e.target.value})}/></label>
        <label>Period<select value={period} disabled={saving} onChange={e=>change({period:+e.target.value})}>
          {Array.from({length:20},(_,i)=><option key={i}>{i+1}</option>)}
        </select></label>
        <label>Subject<select value={subjectId} disabled={!!sheet || saving} onChange={e=>change({subjectId:e.target.value})}>
          {subjects.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}
        </select></label>
      </div>
      <small>One subject per period. Choose a different period for another lecture. A period replaces the general mark for that subject in attendance totals.</small>
      {!roster.length ? <p>No active students in this section.</p> :
        !date || date>max || (start && date<start) ? <p>Choose a session date up to today.</p> :
        <Marks key={[date,period,subjectId,sheet?.revision,reset].join('/')} {...{sheet,roster,save,saving,setDirty}}/>}
      {message && <div className="lec-result" role="status">{message}</div>}
    </section>
    <details className="reg-card"><summary>Subject records ({sheets.length})</summary>
      <div className="lec-list">{sheets.map(s=><div className="lec-row lec-line" key={s._id}>
        {s.date} / {s.general?'General':'P'+s.period} / {subjects.find(item=>item.id===s.subjectId)?.name}
        {s.general ? <small>Day locked</small> : <button className="att-btn" disabled={saving} onClick={e=>{
          change({date:s.date,period:s.period,subjectId:s.subjectId});
          e.currentTarget.closest('details').previousElementSibling.scrollIntoView();
        }}>Review</button>}
      </div>)}</div>
    </details>
  </>;
}

function Marks({sheet,roster,save,saving,setDirty}) {
  const [marks,setMarks]=useState(()=>Object.fromEntries((sheet?.records || []).map(r=>[r.studentId,r.status])));
  const [search,setSearch]=useState('');
  const remaining=roster.filter(s=>!marks[s.id]);
  function update(values){setDirty(true);setMarks(values);}
  return <>
    <div className="lec-row">
      <input aria-label="Find student" placeholder="Name or roll number" value={search} onChange={e=>setSearch(e.target.value)}/>
      <button className="att-btn" disabled={saving || !remaining.length} onClick={()=>update({...marks,...Object.fromEntries(remaining.map(s=>[s.id,'PRESENT']))})}>All unmarked present ({remaining.length})</button>
    </div>
    <div className="lec-list">
      {roster.filter(s=>(s.name+' '+s.roll).toLowerCase().includes(search.trim().toLowerCase())).map(s=>
        <div className="lec-line lec-row" key={s.id}>
          <div><small>{s.roll}</small> <b>{s.name}</b></div>
          <select aria-label={'Status for '+s.name} disabled={saving} value={marks[s.id] || ''} onChange={e=>update({...marks,[s.id]:e.target.value})}>
            <option value="">Unmarked</option>{statuses.map(v=><option key={v} value={v}>{v.replace('_',' ')}</option>)}
          </select>
        </div>)}
    </div>
    <div className="lec-row"><b>{roster.length-remaining.length}/{roster.length} marked</b>
      <button className="att-btn att-btn-primary" disabled={saving || !!remaining.length}
        onClick={()=>save(roster.map(s=>({studentId:s.id,status:marks[s.id]})))}>{saving?'Saving...':sheet?'Update lecture':'Save lecture'}</button>
    </div>
  </>;
}

function Insights({sheets,subjects,roster}) {
  const [params,setParams]=useSearchParams();
  const student=params.get('student');
  function selectStudent(id){
    const next=new URLSearchParams(params);
    if(id) next.set('student',id);
    else next.delete('student');
    setParams(next);
  }
  const [filter,setFilter]=useState('');
  const rows=sheets.flatMap(s=>s.records.map(r=>({...r,date:s.date,period:s.period,general:s.general,subjectId:s.subjectId,subjectName:subjects.find(v=>v.id===s.subjectId)?.name})));
  const visible=rows.filter(r=>!filter || filter===r.subjectId);
  const stats=project(visible);
  const grouped=new Map(roster.map(s=>[s.id,[]]));
  visible.forEach(row=>grouped.get(row.studentId)?.push(row));
  const list=roster.map(s=>({...s,...project(grouped.get(s.id))})).sort((a,b)=>(a.rate??101)-(b.rate??101));
  const active=list.find(s=>s.id===student);
  return <>
    {active && <>
      <div className="reg-head"><h2>{active.name}</h2><button className="reg-btn" onClick={()=>selectStudent('')}>All students</button></div>
      <LecturePlan key={active.id} title="Available subjects" rows={rows.filter(r=>r.studentId===student)}/>
    </>}
    <div hidden={!!active}>
    <section className="reg-card lec-stack">
      <div className="lec-row"><h2>Section overview</h2>
        <select value={filter} aria-label="Filter overview by subject" onChange={e=>setFilter(e.target.value)}>
          <option value="">All available subjects</option>{subjects.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}
        </select>
      </div>
      <div className="lec-result"><strong>{percent(stats.rate)}</strong> &middot; {stats.count}/{stats.total} student marks attended &middot; {list.filter(s=>s.total && s.need).length} below 75%</div>
      <div className="lec-list">{list.map(s=><div className="lec-row lec-line" key={s.id}>
        <div><b>{s.roll} {s.name}</b><p>{percent(s.rate)} ({s.count}/{s.total})</p>
          <small>{!s.total?'No marks':s.need?s.need+' consecutive lectures to 75%':'At or above 75%'}</small>
        </div>
        <button className="att-btn" aria-pressed={s===active} onClick={()=>selectStudent(s.id)}>{s===active?'Close':'Plan'}</button>
      </div>)}</div>
    </section>
    </div>
  </>;
}
