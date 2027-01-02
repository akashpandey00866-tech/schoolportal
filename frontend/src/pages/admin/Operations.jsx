import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';

export default function Operations() {
  const [data,setData] = useState(null);
  const [error,setError] = useState(false);
  const [stamp,setStamp] = useState('');
  useEffect(()=>{
    let stopped = false, timer;
    const controller = new AbortController();
    async function refresh() {
      try {
        if (!document.hidden) {
          const result = await api.get('/operations',{signal:controller.signal, timeout:12000});
          if (stopped) return;
          setData(result.data.data);
          setStamp(new Date().toLocaleTimeString());
          setError(false);
        }
      } catch { if (!stopped) setError(true); }
      finally { if (!stopped) timer=setTimeout(refresh,15000); }
    }
    refresh();
    return ()=>{ stopped=true; clearTimeout(timer); controller.abort(); };
  },[]);
  const box = 'rounded-2xl border p-4';
  const style = {borderColor:'var(--e-rule)',background:'var(--e-surface)'};
  const stats = data && [
    ['CPU',data.cpu+'%','100% equals one core'],
    ['Server memory',data.ram+' MB','Heap in use '+data.heap+' MB'],
    ['API response',data.latency+' ms','95% of the last '+data.requests+' responses'],
    ['Server errors',data.errors,data.limited+' requests rate limited'],
    ['Database queries',data.queryTime+' ms','95% of the last '+data.queries+' completed reads and updates'],
    ['Slow queries',data.slow,'250 ms or longer'],
  ];
  const db = data?.storage;
  const usage = db && ((db.data+db.indexes)/512)*100;
  const threshold = [95,85,70].find(level=>usage>=level);
  const warnings = data ? [
    threshold && 'Storage at '+usage.toFixed(1)+'% of the 512 MB planning budget ('+threshold+'% warning). Verify actual usage in Atlas.',
    data.cpu>=90 && 'High CPU usage on this server.',
    data.errors>=5 && 'Repeated server errors detected.',
    data.latency>=3000 && 'API responses are taking longer than 3 seconds.',
    data.backup.mode==='Check failed' && 'Encrypted backup verification failed.',
  ].filter(Boolean) : [];
  return <section className="space-y-5" style={{color:'var(--e-ink)'}}>
    <header className="flex flex-wrap justify-between items-center gap-3">
      <div><h1 className="font-bold text-2xl">System health</h1>
        <p className="text-sm">This server / Refreshes every 15 seconds {stamp && '/ '+stamp}</p></div>
      <Link className="font-semibold underline" to="/admin/audit-logs">View audit logs</Link>
    </header>
    {warnings.length>0 && <div role="alert" className="rounded-xl p-4 bg-amber-50 text-amber-950">{warnings.map(msg=><p key={msg}>{msg}</p>)}</div>}
    {data?.slowest && <p className="text-sm">Slowest sampled database operation: {data.slowest.op} ({data.slowest.ms} ms)</p>}
    {error && <p role="alert">Update failed. Showing the last available readings. Retrying shortly.</p>}
    {!data && !error && <p role="status">Checking server status...</p>}
    {data && <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">{stats.map(([name,value,hint])=>
        <div key={name} className={box} style={style}><h2 className="text-sm font-semibold">{name}</h2>
          <strong className="block text-2xl my-1" style={{color:'var(--e-pine)'}}>{value}</strong><small>{hint}</small></div>)}</div>
      <div className={box} style={style}><h2 className="font-semibold">Heap history</h2>
        {data.memory.length>1 ? <><div className="flex gap-1 items-end h-20 my-3" aria-hidden="true">
          {data.memory.map((x,i)=><div key={i} className="flex-1 rounded-t" style={{height:100*x/Math.max(...data.memory,1)+'%',background:'var(--e-pine)'}}/>)}</div>
          <small>Last {data.memory.length} readings every 10 seconds / Range {Math.min(...data.memory)}?{Math.max(...data.memory)} MB</small></> : <p>Waiting for more readings?</p>}</div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className={box} style={style}><h2 className="font-semibold">MongoDB storage</h2>
          {db ? <><p className="my-2">{db.data} MB data / {db.indexes} MB indexes</p><small>{db.documents} documents in {db.collections} collections / Updates every minute</small></> : <p>Storage statistics unavailable.</p>}</div>
        <div className={box} style={style}><h2 className="font-semibold">Daily encrypted backup</h2>
          <p className="my-2">{data.backup.mode}</p><small>{data.backup.verified?'Last archive check '+new Date(data.backup.verified).toLocaleString():'No verified archive reported by this server.'}</small></div>
      </div>
    </>}
  </section>;
}
