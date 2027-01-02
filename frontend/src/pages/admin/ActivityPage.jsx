import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Link} from 'react-router-dom';
import {Activity, Ban, Clock3, Eye, History, Monitor, MousePointerClick, RefreshCw, ShieldCheck, Users, Search, Smartphone, Tablet, Globe, Info} from 'lucide-react';
import api from '../../services/api';
import './ActivityPage.css';

const size=20;
const views=[
  ['events','Recent activity',Activity],
  ['ips','IP controls',ShieldCheck],
  ['accounts','Accounts',Users],
  ['clicks','Click summary',MousePointerClick],
];

const placeholders={events:'Search name, IP or page',ips:'Search address or reason',accounts:'Search name, role or class',clicks:'Search page or action'};
const clock=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'numeric',minute:'2-digit',hour12:true});
const time=value=>value && Number.isFinite(Date.parse(value))?clock.format(new Date(value)):'Unknown';
const title=value=>String(value || 'Unknown').replace(/[_-]/g,' ').replace(/\b[a-z]/g,c=>c.toUpperCase());
const number=value=>value.toLocaleString('en-IN');
const pageName=path=>path==='/'?'School home':title(path?.split('/').filter(Boolean).join(' / '));
const contains=(value,term)=>String(value??'').toLowerCase().includes(term.trim().toLowerCase());
const validCount=n=>Number.isSafeInteger(n) && n>=0;
function validSummary(d){
  return typeof d?.enabled==='boolean' && typeof d.retentionReady==='boolean' &&
    validCount(d.totals?.views) && validCount(d.totals?.clicks) &&
    ['events','byIp','blocked','byUser','byAction'].every(k=>Array.isArray(d[k]) && d[k].every(r=>r && typeof r==='object')) &&
    d.events.every(r=>['click','page_view'].includes(r.type) && typeof r.page==='string' && typeof r.ip==='string') &&
    d.byIp.every(r=>typeof r.ip==='string' && validCount(r.events)) &&
    d.blocked.every(r=>typeof r.ip==='string') && d.byUser.every(r=>validCount(r.views)&&validCount(r.clicks)) &&
    d.byAction.every(r=>validCount(r.count)&&typeof r.page==='string');
}
function Person({row}){
  const visitor=row.role==='visitor';
  return <><strong>{row.userName || (visitor?'Visitor':title(row.role))}</strong>
    {!visitor && row.userName && <small>{title(row.role)}</small>}
    {!visitor && row.userId && <details><summary>Account ID</summary><code>{row.userId}</code></details>}
  </>;
}
function Records({heading,hint,columns,rows,shown,more,empty,children}){
  return <section className="am-box">
    <header><h2>{heading}</h2><p>{hint}</p></header>
    {rows.length ? <>
      <table aria-label={heading} role="table">
        <thead role="rowgroup"><tr role="row">{columns.map(c=><th role="columnheader" scope="col" key={c}>{c}</th>)}</tr></thead>
        <tbody role="rowgroup">{rows.slice(0,shown).map((r,i)=><tr role="row" key={r._id||r.id||i}>
          {children(r).map((cell,j)=><td role="cell" key={columns[j]}><span className="am-key" aria-hidden="true">{columns[j]}</span><div>{cell}</div></td>)}
        </tr>)}</tbody>
      </table>
      <footer><span>Showing {Math.min(rows.length,shown)} of {rows.length} matching entries</span>
        {rows.length>shown && <button onClick={()=>more(n=>n+size)}>Show more</button>}</footer>
    </>:<div className="am-empty"><Search size={19}/>{empty}</div>}
  </section>;
}

export default function ActivityPage(){
  const [data,setData]=useState(null);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [loading,setLoading]=useState(true);
  const [updated,setUpdated]=useState('');
  const [pending,setPending]=useState(false);
  const [view,setView]=useState('events');
  const [search,setSearch]=useState('');
  const [eventType,setEventType]=useState('all');
  const [role,setRole]=useState('all');
  const [device,setDevice]=useState('all');
  const [expanded,setExpanded]=useState(false);
  const [shown,setShown]=useState(size);
  const [shownBlocked,setShownBlocked]=useState(size);
  const [manualIp,setManualIp]=useState('');
  const [reason,setReason]=useState('');
  const request=useRef(null);
  const writing=useRef(false);
  const blockPage=useRef(1);
  const panel=useRef(null);
  const load=useCallback(async(page=blockPage.current)=>{
    request.current?.abort();
    const controller=new AbortController();
    request.current=controller;
    setLoading(true);
    try{
      const response=await api.get('/activity/summary',{params:page===1?{}:{blockPage:page},signal:controller.signal,timeout:12000});
      if(controller.signal.aborted) return;
      const result=response.data?.data;
      if(response.data?.success!==true || !validSummary(result)) throw Error();
      blockPage.current=result.blockPage || 1;
      setData(result);
      setUpdated(new Date().toISOString());
      setError('');
    }catch(e){
      if(controller.signal.aborted) return;
      const forbidden=[401,403].includes(e.response?.status);
      if(forbidden) setData(null);
      setError(forbidden?'You do not have access to this screen.':'Refresh failed. Check your connection and retry.');
    }finally{
      if(!controller.signal.aborted){setLoading(false);request.current=null;}
    }
  },[]);
  useEffect(()=>{
    load();
    const refresh=()=>{if(!document.hidden && !request.current && !writing.current) load();};
    const timer=setInterval(refresh,15000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);request.current?.abort();};
  },[load]);
  const changeBlock=async(ip,block,manual=false)=>{
    if(writing.current || !ip || error) return;
    if(block && ip===data.currentIp){setNotice('You cannot block your own IP address.');return;}
    if(!window.confirm(block?'Block API access for '+ip+'? Everyone sharing this IP may lose portal access until you unblock it.':'Remove the block for '+ip+'? Normal sign-in rules will still apply.')) return;
    writing.current=true;
    request.current?.abort();
    setPending(true);
    setNotice('');
    try{
      const response=block?await api.post('/activity/blocks',{ip,reason:manual?reason.trim():''}):await api.delete('/activity/blocks',{data:{ip}});
      if(response.data?.success!==true) throw Error();
      if(manual){setManualIp('');setReason('');}
      setNotice(block?'API access blocked for '+ip+'.':'Block removed for '+ip+'.');
      setSearch('');
      setShownBlocked(size);
      await load(block?1:blockPage.current);
    }catch(e){
      const status=e.response?.status;
      setNotice(status===400?'Enter a valid IPv4 or IPv6 address different from your current IP.':status===403?'You cannot change IP access.':'Change not confirmed. Check active blocks before trying again.');
      await load();
    }finally{writing.current=false;setPending(false);}
  };
  const reset=()=>{
    setSearch('');setEventType('all');setRole('all');setDevice('all');setShown(size);setShownBlocked(size);
  };
  const selectView=(next,ip='')=>{
    reset();setExpanded(false);setView(next);setSearch(ip);setNotice('');
    if(ip) requestAnimationFrame(()=>panel.current?.focus());
  };
  const filter=setter=>e=>{setter(e.target.value);setShown(size);setShownBlocked(size);};
  const filtersActive=search || eventType!=='all' || role!=='all' || device!=='all';
  const matches=(...values)=>!search || values.some(v=>contains(v,search));
  const matchesRole=r=>role==='all' || role===r.role;
  const events=(data?.events||[]).filter(r=>matches(r.ip,r.page,pageName(r.page),r.userName,r.userId,r.action) && matchesRole(r) && (eventType==='all'||eventType===r.type) && (device==='all'||device===r.device));
  const ips=(data?.byIp||[]).filter(r=>matches(r.ip));
  const blocked=(data?.blocked||[]).filter(r=>matches(r.ip,r.reason));
  const accounts=(data?.byUser||[]).filter(r=>matches(r.userName,r.userId,r.role,title(r.role),r.studentClassName) && matchesRole(r));
  const clicks=(data?.byAction||[]).filter(r=>matches(r.page,pageName(r.page),r.action));
  const roles=[...new Set([...(data?.events||[]),...(data?.byUser||[])].map(r=>r.role).filter(Boolean))].sort();
  const devices=[...new Set((data?.events||[]).map(r=>r.device).filter(Boolean))].sort();
  const tracking=import.meta.env.VITE_ACTIVITY_TRACKING_ENABLED==='true';
  const recording=data?.enabled && tracking && data.retentionReady;
  const total=data?.blockedTotal??data?.blocked.length;
  const busy=pending || Boolean(error);
  const pagination={shown,more:setShown};
  const current=data?.blockPage || 1;
  const pages=data?.blockPages || 1;
  return <div className="am">
    <div className="am-heading">
      <div><span className="am-kicker"><ShieldCheck size={16}/> School security</span>
        <h1>Activity &amp; IP controls</h1>
        <p>Review portal use and manage access by IP address.</p></div>
      <div className="am-tools"><Link to="/admin/audit-logs"><History size={16}/> Audit logs</Link>
        <button disabled={loading||pending} onClick={()=>load()}><RefreshCw size={15}/> Refresh</button></div>
    </div>
    {error && <div role="alert" className="am-warning">{error} {data && 'Showing older data. IP changes are paused.'} <button onClick={()=>load()} disabled={loading}>Retry</button></div>}
    {!data && loading && <div role="status" className="am-empty">Loading activity...</div>}
    {data && <>
      <section className="am-box am-overview" aria-label="Activity overview">
        <div className="am-status">
          <b className={'am-chip '+(error || !recording?'am-warn':'')}><Activity size={15}/>{error?'Update delayed':recording?'Tracking enabled':'Tracking paused'}</b>
          <span><Clock3 size={14}/> Updated {new Date(updated).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"numeric",minute:"2-digit",second:"2-digit"})} IST</span>
          <small>Refreshes every 15 seconds</small>
        </div>
        {!recording && <div className="am-warning" role="status">
          {!tracking && 'Browser tracking is off. '}{!data.enabled && 'Server tracking is off. '}{!data.retentionReady && 'Automatic activity expiry is unavailable. '}
          New activity may be missing. You can still manage IP blocks.</div>}
        <div className="am-metrics">
          {[[Eye,'Page views',data.totals.views,'Last 7 days'],[MousePointerClick,'Clicks',data.totals.clicks,'Last 7 days'],[Ban,'Blocked IPs',total,'Active rules now']].map(([Icon,label,n,hint])=>
            <div key={label}><div className="am-symbol"><Icon size={20}/></div><div><span>{label}</span><strong>{number(n)}</strong><small>{hint}</small></div></div>)}
        </div>
      </section>
      <nav aria-label="Activity sections" ref={panel} tabIndex={-1}>
        {views.map(([key,label,Icon])=><button key={key} aria-pressed={key===view} onClick={()=>selectView(key)}><Icon size={17}/>{label}</button>)}
      </nav>
      {notice && <div className="am-notice" role="status">{notice}</div>}
      {view==='ips' && <section className="am-box am-form" data-activity-ignore>
        <header><h2>Block an IP address</h2>
          <p>Blocks portal API requests for everyone sharing the address. Public pages can still open. Rules stay active until removed.</p>
          {data.currentIp && <p>Your current IP <code>{data.currentIp}</code> cannot be blocked.</p>}
        </header>
        <form onSubmit={e=>{e.preventDefault();changeBlock(manualIp.trim(),true,true);}}>
          <label>IP address<input maxLength={45} value={manualIp} disabled={pending} onChange={e=>setManualIp(e.target.value)} placeholder="IPv4 or IPv6" required/></label>
          <label>Reason, optional<input maxLength={160} value={reason} disabled={pending} onChange={e=>setReason(e.target.value)} placeholder="Why is access restricted?"/></label>
          <button disabled={busy || !manualIp.trim() || manualIp.trim()===data.currentIp} className="am-danger"><Ban size={16}/>Block IP</button>
        </form>
      </section>}
      <section className="am-box am-filters" data-expanded={expanded || !['events','accounts'].includes(view)} aria-label="Filter records">
        <div className="am-fields">
          <label className="am-search">Search<input type="search" aria-label={placeholders[view]} value={search} onChange={filter(setSearch)} placeholder={placeholders[view]}/></label>
          {['events','accounts'].includes(view) && <button className="am-toggle" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?'Hide filters':'Filters'}{!expanded && (eventType!=='all'||role!=='all'||device!=='all')?' on':''}</button>}
          {view==='events' && <label>Activity type<select value={eventType} onChange={filter(setEventType)}><option value="all">All activity</option><option value="page_view">Page views</option><option value="click">Clicks</option></select></label>}
          {['events','accounts'].includes(view) && <label>Role<select id="activity-role" value={role} onChange={filter(setRole)}><option value="all">All roles</option>{roles.map(r=><option key={r} value={r}>{title(r)}</option>)}</select></label>}
          {view==='events' && <label>Device<select value={device} onChange={filter(setDevice)}><option value="all">All devices</option>{devices.map(d=><option key={d} value={d}>{title(d)}</option>)}</select></label>}
          <button onClick={reset} disabled={!filtersActive}>Clear filters</button>
        </div>
        <p>Filters apply to loaded rows only. Totals stay unchanged. All times are in IST.</p>
      </section>
      {view==='events' && <Records {...pagination} heading="Recent activity" rows={events}
        hint="Up to 500 events from the last 7 days. A click does not confirm a save. Check Audit logs for the result."
        columns={['Time','Account','Activity','Page','Device','IP address']} empty={filtersActive?'No activity matches these filters.':'No activity recorded in the last 7 days.'}>
        {r=>{
          const Device=({mobile:Smartphone,tablet:Tablet,desktop:Monitor})[r.device]||Globe;
          return [time(r.createdAt),<Person row={r}/>,r.type==='click'?<span className="am-chip am-warn">Click &middot; {title(r.action)}</span>:<span className="am-chip">Page view</span>,
            <span title={r.page}>{pageName(r.page)}</span>,<span className="am-device"><Device size={15}/>{title(r.device)}</span>,
            <button title="Review in IP controls" className="am-link" onClick={()=>selectView('ips',r.ip)}>{r.ip}</button>];
        }}
      </Records>}
      {view==='accounts' && <>
        {data.studentClassesAvailable===false && <div className="am-warning" role="status">Current student classes could not be loaded. Refresh to retry.</div>}
        <Records {...pagination} heading="Account activity" rows={accounts}
          hint="Latest 100 account and role groups in 7 days. Visitors are combined. Class reflects the current student profile."
          columns={['Account','Current class','Page views','Clicks','Last seen']} empty="No matching accounts.">
          {r=>[<Person row={r}/>,r.role==='student'?r.studentClassName||'Unavailable':'Not applicable',number(r.views),number(r.clicks),time(r.lastSeen)]}
        </Records>
      </>}
      {view==='clicks' && <Records {...pagination} heading="Clicks by page" rows={clicks}
        hint="Recorded button and link clicks in 7 days. Other includes actions without a category. Form values are not collected."
        columns={['Page','Action','Clicks']} empty="No matching clicks.">
        {r=>[r.page,title(r.action),<div className="am-count"><strong>{number(r.count)}</strong><meter aria-label="Clicks compared with most clicked action" min={0} max={Math.max(1,data.byAction[0]?.count||0)} value={r.count}/></div>]}
      </Records>}
      {view==='ips' && <>
        <Records heading="Active blocks" hint="Each row is one blocked address. Unblocking restores normal sign-in rules." rows={blocked}
          columns={['IP address','Reason','Blocked on','Action']} shown={shownBlocked} more={setShownBlocked}
          empty={search?'No matching block on this page.':'No IP addresses are blocked.'}>
          {r=>[<code>{r.ip}</code>,r.reason || 'No reason added',time(r.changedAt),<button disabled={busy} onClick={()=>changeBlock(r.ip,false)}>Unblock</button>]}
        </Records>
        {pages>1 && <div className="am-pages">
          <button disabled={loading||pending||current===1} onClick={()=>{setShownBlocked(size);load(current-1);}}>Previous</button>
          <span>Block page {current} of {pages}</span>
          <button disabled={loading||pending||current>=pages} onClick={()=>{setShownBlocked(size);load(current+1);}}>Next</button>
        </div>}
        <Records {...pagination} heading="Recent IP addresses" rows={ips} columns={['IP address','Events','Last seen','Current rule','Action']}
          hint="Latest 100 addresses with recorded views or clicks in 7 days. Event counts exclude rejected requests."
          empty="No matching recent addresses.">
          {r=>{
            const isBlocked=r.blocked ?? data.blocked.some(b=>b.ip===r.ip);
            const own=r.ip===data.currentIp;
            return [<code>{r.ip}</code>,number(r.events),time(r.lastSeen),
              <span className={'am-chip '+(isBlocked?'am-red':'')}>{isBlocked?'Blocked':'No block'}</span>,
              own?<strong>Your IP</strong>:<button disabled={busy} onClick={()=>changeBlock(r.ip,!isBlocked)}>{isBlocked?'Unblock':'Block'}</button>];
          }}
        </Records>
      </>}
      <details className="am-box am-help"><summary><Info size={16}/> What is tracked?</summary>
        <p>Only selected portal pages and click categories are recorded. A device label is an estimate. Several people can share one IP address.</p>
        <p>Activity covers the last 7 days. IP blocks work independently of tracking. The block count measures active rules, not denied visits.</p>
        <p>Browser tracking {tracking?'on':'off'} &middot; Server tracking {data.enabled?'on':'off'} &middot; Activity expiry {data.retentionReady?'ready':'unavailable'}</p>
      </details>
    </>}
  </div>;
}
