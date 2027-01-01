import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronRight, CalendarDays, BookOpen, Calculator, History } from 'lucide-react';
import React, { useState } from 'react';
import { bySubject, percent, project } from './lectureMath.mjs';
import './lectures.css';

function guidance(need, goal) {
  if (!need) return 'Target reached';
  if (!Number.isFinite(need)) return '100% is out of reach after a missed lecture';
  return 'Attend '+need+' in a row to reach '+goal+'%';
}

export default function LecturePlan({rows, title = 'Overall lectures', page='combined'}) {
  const [target,setTarget] = useState('75');
  const [next,setNext] = useState('2');
  const navigate=useNavigate();
  const [params,setParams]=useSearchParams();
  const [localSubject,setLocalSubject]=useState('');
  const selected=page==='planner'?params.get('subject'):page==='combined'?localSubject:'';
  const setSelected=value=>{
    if(page==='planner') setParams(value?{subject:value}:{},{replace:true});
    else setLocalSubject(value);
  };
  const groups = bySubject(rows);
  const group = groups.find(g=>g.id===selected);
  const scope = group?.rows || rows;
  const valid = /^\d+$/.test(target) && +target>=1 && +target<=100 && /^\d+$/.test(next) && +next<=500;
  const goal = valid ? +target : 75;
  const {count,total,rate,after,need} = project(scope,goal,valid ? +next : 0);
  return <div className="att-page reg-plan">
    {page!=='subjects' &&
    <div className="lec-columns">
      <section className="lec-score">
        <div className="lec-ring" style={{'--score':(rate || 0)+'%'}}><b>{percent(rate)}</b></div>
        <div><small>{title}</small><h2>{group?.name || 'All subjects'}</h2>
          <p>{count} of {total} attended</p>
          <p>{total ? (total-count)+' missed' : 'No marked lectures yet'}</p>
          {!!total && <div className="reg-recent" aria-label="Last six marks, oldest first">
            {scope.slice(0,6).reverse().map((r,i)=><span key={i} title={r.date+' '+r.status} aria-label={r.date+' '+r.status}
              data-missed={!project([r]).count}>{r.status==='LEAVE'?'Lv':r.status[0]}</span>)}
          </div>}
        </div>
      </section>
      {page==='overview' ?
        <div className="reg-card lec-stack">
          <div className="reg-label">Your next step</div>
          <h2>{total ? guidance(need,goal) : 'Waiting for your first lecture'}</h2>
          <p>{total ? groups.filter(g=>project(g.rows,goal).need>0).length+' of '+groups.length+' subjects below '+goal+'%' : 'Your progress will appear when a teacher submits marks.'}</p>
          <Link className="reg-btn solid" to="/student/attendance/planner">Plan next lectures <ChevronRight size={16}/></Link>
        </div> :
      <section className="att-panel lec-stack">
        <div className="lec-row"><h2>Attendance planner</h2>
          <select aria-label="Plan for subject" value={group?.id || ''} onChange={e=>setSelected(e.target.value)}>
            <option value="">All subjects</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </div>
        <div className="lec-row">
          <label>Target (%)<input type="number" min="1" max="100" value={target} onChange={e=>setTarget(e.target.value)}/></label>
          <label>Attend next<input type="number" min="0" max="500" value={next} onChange={e=>setNext(e.target.value)}/></label>
        </div>
        <div className="lec-result" aria-live="polite">{valid ? <>
          <strong>{percent(rate)} &rarr; {percent(after)}</strong>
          {rate != null && <span> +{Number((after-rate).toFixed(2))} percentage points</span>}
          <p>{guidance(need,goal)}</p>
        </> : 'Use whole numbers. Target 1-100%, lectures 0-500.'}</div>
      </section>
      }
    </div>
    }
    {page==='overview' && <div className="att-next">{[
      [BookOpen,'subjects','Subjects','Check each subject'],
      [Calculator,'planner','Planner','Try a target percentage'],
      [CalendarDays,'calendar','Calendar','View daily marks'],
      [History,'history','History','Filter and export records'],
    ].map(([Icon,path,label,description])=><Link key={path} to={'/student/attendance/'+path}>
      <span className="reg-initial"><Icon size={19}/></span><div><b>{label}</b><small>{description}</small></div><ChevronRight size={18}/>
    </Link>)}</div>}
    {(page==='subjects' || page==='combined') &&
    <section className="att-panel lec-stack" id="subject-wise-attendance">
      <div className="lec-row"><h2>Subject attendance</h2><small>Select a subject to plan</small></div>
      <div className="lec-subjects">{groups.map(g=>{
        const stats = project(g.rows,goal);
        return <button key={g.id} aria-pressed={group===g} onClick={e=>{
          if(page==='subjects') return navigate('/student/attendance/planner?subject='+encodeURIComponent(g.id));
          setSelected(group===g?'':g.id);
          e.currentTarget.closest('.att-page').scrollIntoView({block:'start'});
        }}>
          <span className="lec-row"><b>{g.name}</b><strong>{percent(stats.rate)}</strong></span>
          <span className="lec-track"><span style={{width:stats.rate+'%',background:stats.need?'#be842f':'var(--e-accent-text)'}}/>{valid && <em style={{left:goal+'%'}}/>}</span>
          {stats.count}/{stats.total} attended &middot; {stats.total-stats.count} missed
          {valid && <small>{guidance(stats.need,goal)}</small>}
        </button>;
      })}</div>
      {!groups.length && <p>Subjects appear here after the first lecture is marked.</p>}
      <small>The line marks your target. Present, late and half day count as attended. Absence, leave and excused count as missed. General marks count once per subject unless specific periods are recorded.</small>
      {!!total && <details><summary>Lecture history ({total})</summary>
        {scope.map(row=><div className="lec-row lec-line" key={row.date+'-'+row.period+'-'+row.subjectId}>
          <span>{row.date} &middot; {row.general?'General':'P'+row.period}</span><b>{row.subjectName}</b><span>{row.status.replace('_',' ')}</span>
        </div>)}
      </details>}
    </section>
    }
    {page==='planner' && <Link to="/student/attendance/subjects" className="reg-btn">View all subjects</Link>}
  </div>;
}
