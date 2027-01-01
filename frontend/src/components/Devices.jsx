import React, { useEffect, useRef, useState } from 'react';
import api from '../services/api';

export default function Devices({close}) {
  const dialog = useRef(null);
  const [rows,setRows] = useState(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  useEffect(()=>{
    const controller = new AbortController();
    const node = dialog.current;
    node.showModal();
    api.get('/auth/devices',{signal:controller.signal}).then(r=>setRows(r.data.data))
      .catch(()=>{ if (!controller.signal.aborted) setError('Could not load sessions. Check your connection.'); });
    return ()=>{ controller.abort(); node.close(); };
  },[]);
  async function remove(id) {
    if (!window.confirm('Sign this session out? Access ends on its next server request.')) return;
    setBusy(true);
    setError('');
    try {
      await api.delete('/auth/devices/'+id);
      setRows(old=>old.filter(item=>item.id!==id));
    } catch { setError('Could not sign out. Reopen the list and try again.'); }
    finally { setBusy(false); }
  }
  return <dialog ref={dialog} onCancel={close} aria-labelledby="devices-title"
    className="rounded-2xl p-5 m-auto w-[min(92vw,28rem)] max-h-[80dvh] overflow-auto backdrop:bg-black/40"
    style={{background:'var(--e-surface,white)',color:'var(--e-ink)'}}>
    <div className="flex justify-between items-center"><h2 id="devices-title" className="font-bold text-xl">Signed-in devices</h2>
      <button type="button" onClick={close} className="p-2 underline">Close</button></div>
    <p className="text-sm my-2">Recent sessions on your account. Device labels are estimates. Use the main sign-out button for this device.</p>
    {error && <p role="alert">{error}</p>}
    {!rows && !error && <p role="status">Loading sessions?</p>}
    {rows?.map(row=><div key={row.id} className="border-t flex flex-wrap items-center gap-3 py-3 justify-between">
      <div><strong className="capitalize">{row.device}</strong>{row.current && ' ? This session'}
        <small className="block">Last active {new Date(row.lastSeen).toLocaleString()}</small></div>
      {!row.current && <button type="button" className="underline py-2" disabled={busy} onClick={()=>remove(row.id)}>Sign out</button>}
    </div>)}
  </dialog>;
}
