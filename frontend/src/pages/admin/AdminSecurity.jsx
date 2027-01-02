import React, {useEffect, useState} from 'react';
import {ShieldCheck} from 'lucide-react';
import api from '../../services/api';
import {useAuth} from '../../context/AuthContext';

export default function AdminSecurity({challenge=false}) {
  const {logout,user}=useAuth();
  const [mode,setMode]=useState(challenge?'verify':'loading');
  const [setup,setSetup]=useState(null);
  const [codes,setCodes]=useState([]);
  const [code,setCode]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    if (challenge) return;
    let active=true;
    api.get('/auth/admin-factor').then(({data})=>{
      if(active) setMode(data.enabled?'on':data.available?'off':'unavailable');
    }).catch(()=>{if(active) setMode('unavailable');});
    return ()=>{active=false;};
  },[challenge]);

  async function submit(e) {
    e.preventDefault();
    if(busy) return;
    setBusy(true);
    setError('');
    try {
      if(mode==='off'){
        const {data}=await api.post('/auth/admin-factor/setup');
        setSetup(data);
        setMode('enable');
      } else {
        const {data}=await api.post('/auth/admin-factor/verify',{action:mode,code:code.trim()});
        if(mode==='verify') return window.location.reload();
        setSetup(null);
        setCodes(data.recoveryCodes || []);
        setMode(mode==='disable'?'off':'on');
      }
    } catch(err) {
      setError(err.response?.data?.message || 'Could not verify. Check your connection and try again.');
    } finally { setBusy(false); setCode(''); }
  }

  const button='w-full rounded-xl bg-emerald-900 px-4 py-3 font-semibold text-white disabled:opacity-60';
  return <div className={challenge?'erp grid min-h-screen place-items-center bg-stone-100 p-4':'p-3 sm:p-6'}>
    <section className="mx-auto w-full max-w-lg space-y-4 rounded-2xl border border-stone-200 bg-white p-5 text-stone-900 shadow-sm sm:p-8">
      <ShieldCheck size={34} className="text-emerald-800"/>
      <h1 className="text-2xl font-bold">{challenge?'Verify your admin sign-in':'Two-step verification'}</h1>
      <p className="break-all text-sm text-stone-600">{user?.email}</p>
      {mode==='loading' && <p role="status">Checking your account...</p>}
      {mode==='unavailable' && <p role="alert">Security settings are unavailable. Contact the school administrator.</p>}
      {codes.length>0 ? <>
        <h2 className="font-bold">Save your recovery codes now</h2>
        <p>Keep these codes offline in a safe place. Each works once if you lose your phone. They will only appear here once.</p>
        <div className="grid gap-2 rounded-lg bg-stone-100 p-3 text-center font-mono text-sm sm:grid-cols-2">{codes.map(c=><span key={c}>{c}</span>)}</div>
        <button className={button} onClick={()=>setCodes([])}>I saved my codes</button>
      </> : mode==='on' ? <>
        <p role="status" className="font-semibold text-emerald-800">Two-step verification is on</p>
        <p>New sign-ins require a code from your authenticator app.</p>
        <button className="font-semibold text-red-800 underline" onClick={()=>setMode('disable')}>Turn off verification</button>
      </> : ['off','enable','verify','disable'].includes(mode) && <form className="space-y-4" onSubmit={submit}>
        {mode==='off' ? <p>Protect your admin account with an authenticator app. Sign in within 10 minutes before starting setup.</p> : <>
          {mode==='enable' && <>
            <p>Scan this QR code with your authenticator app. Enter the six-digit code within 10 minutes.</p>
            <img className="mx-auto max-w-full" src={setup.qr} alt="Authenticator setup QR code"/>
            <details><summary>Enter a setup key instead</summary><code className="break-all">{setup.secret}</code></details>
          </>}
          {mode==='disable' && <p>Turning this off removes your extra sign-in protection and cancels all recovery codes.</p>}
          {mode!=='enable' && <p>Enter a fresh six-digit code from your authenticator app or a recovery code.</p>}
          <label className="block font-semibold">Verification code
            <input value={code} autoComplete="one-time-code" inputMode={mode==='enable'?'numeric':'text'} maxLength={32} required
              className="mt-2 block w-full rounded-xl border border-stone-400 bg-white p-3 font-mono text-base"
              onChange={e=>setCode(e.target.value)}/>
          </label>
        </>}
        {error && <p role="alert" className="text-red-800">{error}</p>}
        <button disabled={busy} className={button}>{busy?'Please wait...':{verify:'Verify and continue',off:'Set up authenticator',enable:'Enable verification',disable:'Confirm and turn off'}[mode]}</button>
        {['enable','disable'].includes(mode) && <button type="button" disabled={busy} onClick={()=>{setSetup(null);setCode('');setError('');setMode(mode==='disable'?'on':'off');}}>Cancel</button>}
      </form>}
      {challenge && <button className="underline" onClick={logout}>Sign out</button>}
    </section>
  </div>;
}
