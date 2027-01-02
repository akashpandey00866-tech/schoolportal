import React, { useEffect, useState } from 'react';
import api from '../../services/api';

const panel = 'rounded-2xl border p-4 sm:p-5';
const style = {borderColor:'var(--e-rule)',background:'var(--e-surface)'};
const clock = date => new Date(date).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
export default function LoginAccess() {
  const [data,setData] = useState(null);
  const [at,setAt] = useState('');
  const [draft,setDraft] = useState(null);
  const [saving,setSaving] = useState(false);
  const [info,setInfo] = useState('');
  const [error,setError] = useState('');
  const [revision,refresh] = useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    let timer;
    async function read() {
      try {
        if (!document.hidden) {
          const response=await api.get('/presence',{params:at?{at:new Date(at).toISOString()}:{},signal:controller.signal,timeout:12000});
          if (!controller.signal.aborted) {
            setData(response.data.data);
            setError('');
          }
        }
      } catch(e) {
        if (!controller.signal.aborted) setError(e.response?.data?.message || 'Live counts unavailable. Retrying shortly.');
      } finally {
        if (!controller.signal.aborted) timer=setTimeout(read,15000);
      }
    }
    read();
    return ()=>{controller.abort();clearTimeout(timer);};
  },[at,revision]);
  async function save(event) {
    event.preventDefault();
    if (saving || draft===null || draft==='') return;
    setSaving(true);
    try {
      const limit=Number(draft);
      await api.put('/presence',{limit});
      setInfo(limit ? 'Login limit saved.' : 'Login limit turned off.');
      setDraft(null);
      setData(old=>({...old,limit}));
      refresh(x=>x+1);
    } catch(e) {setInfo(e.response?.data?.message || 'Could not save the limit. Try again.');}
    finally {setSaving(false);}
  }
  const selected=data?.past.find(row=>row._id===data.minute);
  const max=Math.max(1,...(data?.past || []).map(x=>x.signedIn));
  const counts = data && [
    ['Active now',data.active,'Activity in the last 5 minutes'],
    ['Inactive',data.inactive,'Signed in, idle for 5 to 30 minutes'],
    ['Signed out',Math.max(0,data.total-data.signedIn),'Other enabled accounts'],
    ['Seats used',data.used+' / '+(data.limit || 'No limit'),'One seat per account, across devices'],
  ];
  return <section className="space-y-4" style={{color:'var(--e-ink)'}}>
    <header><h1 className="font-bold text-2xl">Login access</h1>
      <p className="text-sm">Live counts refresh every 15 seconds. Activity can take a minute to appear.</p></header>
    {error && <p role="alert" className="p-3 rounded-lg bg-amber-50 text-amber-950">{error}</p>}
    {!data && !error && <p role="status">Loading login activity...</p>}
    {data && <>
      {data.failed>=5 && <p role="alert" className="rounded-lg p-3 bg-amber-50 text-amber-950">{data.failed} failed login attempts recorded in 10 minutes. Review the audit logs.</p>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{counts.map(([name,value,hint])=>
        <div key={name} className={panel} style={style}><h2 className="text-sm font-semibold">{name}</h2>
        <strong className="block text-2xl my-1">{value}</strong><small>{hint}</small></div>)}</div>
      <form onSubmit={save} style={style} className={panel}>
        <h2 className="font-semibold text-lg">Simultaneous logins</h2>
        <p className="text-sm my-2">Set 0 for unlimited access. Current users stay signed in if you lower the limit. The owner keeps emergency access.</p>
        <div className="flex gap-2 flex-wrap items-end">
          <label className="text-sm">Maximum users<input className="block rounded-lg p-2 border bg-transparent w-36 mt-1" type="number" required min="0" max="10000"
            value={draft ?? data.limit} onChange={e=>{setDraft(e.target.value);setInfo('');}}/></label>
          <button className="rounded-lg px-4 py-2 font-semibold text-white bg-emerald-900 disabled:opacity-60" disabled={saving || draft===null}>{saving?'Saving...':'Save limit'}</button>
        </div>
        <p role="status" className="my-2 text-sm">{info}</p>
        {data.limit>0 && data.used>=data.limit && <strong>All seats are in use.</strong>}
        <p className="text-sm">When full, new users see "Website is under maintenance. Please try again in a few minutes."</p>
      </form>
      <section className={panel} style={style}>
        <h2 className="text-lg font-semibold">Activity by time</h2>
        <p className="text-sm my-2">Select a minute in the last 7 days. Times use your device clock.</p>
        <div className="flex flex-wrap items-center gap-3">
          <input aria-label="Activity date and time" className="rounded-lg border p-2 max-w-full bg-transparent" type="datetime-local" value={at}
            onChange={e=>{setAt(e.target.value);setData(old=>({...old,past:[]}));}}/>
          <button className="underline text-sm" onClick={()=>{setAt('');refresh(x=>x+1);}}>Latest hour</button>
        </div>
        <p className="my-3 font-semibold" role="status">{selected ? clock(selected.at)+' / '+selected.active+' active / '+selected.inactive+' inactive' : 'No snapshot recorded for this minute.'}</p>
        <div className="flex h-28 gap-px items-end border-b" aria-hidden="true">
          {Array.from({length:60},(_,i)=>{const x=data.past.find(row=>row._id===data.minute-59+i);
            return <div key={i} className="flex-1 h-full flex flex-col justify-end" title={x?clock(x.at)+' - '+x.active+' active, '+x.inactive+' inactive':'No reading'}>
              {x && <><div className="bg-amber-400" style={{height:x.inactive/max*100+'%'}}/><div className="bg-emerald-700" style={{height:x.active/max*100+'%'}}/></>}
            </div>})}
        </div>
        <p className="text-xs mt-2">Last 60 minutes ending at selected time. Green = active, gold = inactive. Gaps can mean no reading.</p>
      </section>
    </>}
  </section>;
}
