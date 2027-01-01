import React, {useState} from 'react';
import { Link } from 'react-router-dom';
import { CheckCheck, ChevronRight, Search, ClipboardList } from 'lucide-react';
import { project, percent } from './lectureMath.mjs';
import './register.css';

const key = value => String(value?._id || value?.id || value || '');
const pair = row => key(row.classId)+'/'+key(row.sectionId);

export function Today({sheets, groups, admin=false}) {
  const [search,setSearch]=useState('');
  const [filter,setFilter]=useState('All');
  const records=sheets.flatMap(s=>s.records || []);
  const stats=project(records);
  const sections=new Map();
  for (const g of groups) {
    if (!g.sectionId) continue;
    sections.set(pair(g),{...g,isClassTeacher:g.isClassTeacher || sections.get(pair(g))?.isClassTeacher});
  }
  for (const sheet of sheets) {
    const prev=sections.get(pair(sheet));
    sections.set(pair(sheet),{...prev,...sheet,
      className:sheet.className || sheet.classId?.name || prev?.className,
      sectionName:sheet.sectionName || sheet.sectionId?.name || prev?.sectionName,
      marked:true});
  }
  const all=[...sections.values()];
  const pending=all.filter(g=>!g.marked);
  const visible=all.filter(g=>(filter==='All' || Boolean(g.marked)===(filter==='Submitted')) &&
    (g.className+' '+g.sectionName).toLowerCase().includes(search.trim().toLowerCase()));
  const counts=['PRESENT','ABSENT','LATE','LEAVE','HALF_DAY','EXCUSED'].map(s=>records.filter(r=>r.status===s).length);
  return <>
    <div className="reg-overview">
      <div className="reg-hero">
        <div className="reg-label">Attendance today</div>
        <div className="reg-number">{percent(stats.rate)}</div>
        <p>{stats.total ? stats.count+' of '+stats.total+' attended' : 'No marks submitted yet'}</p>
        <div className="reg-track">{counts.map((n,i)=><i key={i} style={{width:(stats.total?100*n/stats.total:0)+'%',background:['#96e2be','#fc9689','#ffcf74','#d3baee','#d4e5b1','#ddd'][i]}}/>)}</div>
      </div>
      <section className="reg-card reg-counts" aria-label="Status breakdown">
        {['Present','Absent','Late','Leave','Half day','Excused'].map((s,i)=><div key={s}>
          <small><i/>{s}</small><b>{counts[i]}</b>
        </div>)}
      </section>
    </div>
    <section className="reg-card">
      <div className="reg-head"><h2>{admin?'School register':'My sections'}</h2>
        <span className="reg-pill"><CheckCheck size={16}/>{all.length-pending.length} of {all.length} submitted</span>
      </div>
      <div className="reg-head reg-tools">
        <div className="reg-tabs">{['All','Pending','Submitted'].map(item=>
          <button key={item} aria-pressed={item===filter} onClick={()=>setFilter(item)}>{item}{item==='Pending'?' '+pending.length:''}</button>)}</div>
        <label className="reg-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Find a class" aria-label="Find a class"/></label>
      </div>
      {visible.map(g=>{
        const summary=project(g.records || []);
        return <div key={pair(g)} className="reg-group">
          <span className="reg-initial">{g.sectionName || <ClipboardList size={18}/>}</span>
          <div><strong>{g.className || 'Class'} {g.sectionName}</strong><small>{g.marked?summary.count+' / '+summary.total+' attended':'Awaiting attendance'}</small></div>
          {g.marked ? <div className="reg-rate"><b>{percent(summary.rate)}</b><div className="lec-track"><span style={{width:(summary.rate||0)+'%',background:'var(--e-accent-text)'}}/></div></div> :
            (admin || g.isClassTeacher) ? <Link className="reg-btn" to={(admin?'/admin':'/teacher')+'/attendance/mark?section='+key(g.sectionId)}>Mark <ChevronRight size={15}/></Link> : <span className="reg-pill pending">Pending</span>}
        </div>;
      })}
      {!visible.length && <div className="reg-empty">{search?'No matching classes.':filter==='Pending' && all.length?'All sections submitted.':'No sections to show.'}</div>}
    </section>
  </>;
}
