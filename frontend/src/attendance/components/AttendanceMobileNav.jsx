import React, {useEffect, useRef} from 'react';
import {NavLink, Navigate, Outlet, useLocation} from 'react-router-dom';
import {LayoutGrid, CalendarDays, ClipboardCheck, BarChart3, History, BookOpen, Calculator,
  Users, NotebookPen, TrendingUp, Ellipsis, X} from 'lucide-react';
import {useQuery} from '@tanstack/react-query';
import {useAuth} from '../../context/AuthContext';
import api from '../../services/api';
import './register.css';
import './attendance-pages.css';

const overview=['','Overview',LayoutGrid];
const history=['history','History',History];
const subjects=['subjects','Subjects',BookOpen];
const lectures=['lectures','Lectures',NotebookPen];
const progress=['progress','Progress',TrendingUp];
const reports=['reports','Reports',BarChart3];
const pages={
  student:[overview,subjects,['planner','Planner',Calculator],['calendar','Calendar',CalendarDays],history],
  teacher:[overview,['mark','Mark day',ClipboardCheck],lectures,progress,['classes','My classes',Users],history,reports],
  admin:[overview,lectures,['analytics','Analytics',BarChart3],progress,['classes','Classes',Users],history,reports],
};

export default function AttendanceLayout({role}) {
  const {pathname,search,hash}=useLocation();
  const dialog=useRef(null);
  const base='/'+role+'/attendance';
  const current=pathname.slice(base.length+1).replace(/\/$/,'');
  const {user}=useAuth();
  const dayAccess=useQuery({
    queryKey:['attendance','day-access',user?.id || user?._id || user?.teacherId],
    enabled:role==='teacher',
    queryFn:async()=> (await api.get('/attendance/lectures',{params:{mode:'day'}})).data.data.options.some(o=>o.isClassTeacher),
    retry:false,
  });
  const subjectOnly=role==='teacher' && dayAccess.data===false;
  const items=subjectOnly ? pages.teacher.filter(([path])=>path!=='mark') : pages[role];
  const extra=items.slice(3);
  const active=extra.find(([path])=>path===current);
  useEffect(()=>{
    dialog.current?.close();
    document.getElementById('workspace')?.scrollTo(0,0);
    const main=document.querySelector('.attendance-content');
    main?.focus({preventScroll:true});
  },[pathname]);

  if(!current){
    const legacy=role==='student'
      ? {'#attendance-calendar':'calendar','#attendance-daily':'calendar','#attendance-history':'history','#subject-wise-attendance':'subjects'}[hash]
      : new URLSearchParams(search).get('view')==='lectures'?'lectures':null;
    if(legacy) return <Navigate to={base+'/'+legacy} replace/>;
  }

  function item([path,label,Icon]){
    return <NavLink key={path} end to={base+(path?'/'+path:'')} onClick={()=>dialog.current?.close()}>
      <Icon size={17} aria-hidden="true"/><span>{label}</span>
    </NavLink>;
  }
  return <div className="attendance-module att-routes" data-subject-only={subjectOnly}>
    <nav className="att-route-bar" aria-label="Attendance pages">{items.map(item)}</nav>
    <div className="attendance-content" tabIndex={-1}><Outlet/></div>
    <nav className="att-mobile-nav" aria-label="Attendance navigation">
      {items.slice(0,3).map(item)}
      <button type="button" aria-label="More attendance pages" aria-haspopup="dialog"
        aria-current={active?'page':undefined} onClick={()=>dialog.current.showModal()}>
        <Ellipsis size={19}/><span>More</span>
      </button>
    </nav>
    <dialog className="att-route-menu" ref={dialog} aria-label="Attendance pages"
      onClick={e=>{if(e.target===dialog.current) dialog.current.close();}}>
      <div><header>Attendance<button type="button" aria-label="Close menu" onClick={()=>dialog.current.close()}><X size={20}/></button></header>
        {extra.map(item)}
      </div>
    </dialog>
  </div>;
}

// Only intercept ordinary same-tab navigation while a register has unsaved changes.
export function useRegisterWarning(dirty) {
  useEffect(()=>{
    if(!dirty) return;
    function warn(e){e.preventDefault();e.returnValue=true;}
    function confirmLink(e){
      const link=e.target.closest?.('a[href]');
      if(!link || link.target==='_blank' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.button!==0) return;
      if(!window.confirm('Leave this page and discard unsaved attendance marks?')){
        e.preventDefault();
        e.stopPropagation();
      }
    }
    window.addEventListener('beforeunload',warn);
    document.addEventListener('click',confirmLink,true);
    return ()=>{
      window.removeEventListener('beforeunload',warn);
      document.removeEventListener('click',confirmLink,true);
    };
  },[dirty]);
}
