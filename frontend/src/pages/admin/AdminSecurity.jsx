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
  const [recovery,setRecovery]=useState(false);
  const [canCheck,setCanCheck]=useState(false);
  const submitting=React.useRef(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    if (challenge) return;
    let active=true;
    api.get('/auth/admin-factor').then(({data})=>{
      if(active) setMode(data.enabled?'on':data.available?'off':'unavailable');
    }).catch(()=>{if(active) setMode('unavailable');});
    return ()=>{active=false;};
  },[challenge]);

  // A phone may lose the response while switching apps. Check the session
  // on the server without resending a single-use code.
  async function confirmed(){
    try {
      const {data}=await api.get('/auth/admin-factor',{timeout:8000});
      return data?.success===true && data.enabled===true;
    } catch { return false; }
  }
  async function checkSignIn(){
    if(submitting.current) return;
    submitting.current=true;
    setBusy(true);
    try {
      if(await confirmed()) return window.location.reload();
      setError('Sign-in is not confirmed. Check your connection, then try a fresh code.');
    } finally { submitting.current=false;setBusy(false); }
  }
  async function submit(e) {
    e.preventDefault();
    if(busy || submitting.current) return;
    const clean=code.normalize('NFKC').replace(/[\s-]/g,'').toUpperCase();
    if(mode!=='off' && !/^[0-9]{6}$/.test(clean) && (mode==='enable' || !/^[A-F0-9]{20}$/.test(clean))){
      setError('Enter a six-digit code or a valid recovery code.');
      return;
    }
    submitting.current=true;
    setCanCheck(false);
    setBusy(true);
    setError('');
    try {
      if(mode==='off'){
        const {data}=await api.post('/auth/admin-factor/setup');
        if(!data?.success || !data.qr || !data.secret) throw Error();
        setSetup(data);
        setMode('enable');
      } else {
        const {data}=await api.post('/auth/admin-factor/verify',{action:mode,code:clean});
        if(data?.success!==true) throw Error();
        if(mode==='verify') return window.location.reload();
        setSetup(null);
        setCodes(data.recoveryCodes || []);
        setMode(mode==='disable'?'off':'on');
      }
    } catch(err) {
      const status=err.response?.status;
      const cause=err.response?.data?.errorCode;
      const reference=err.reference?' Reference '+err.reference:'';
      if(cause==='ADMIN_FACTOR_KEY_UNAVAILABLE'){
        setError('This server cannot read your authenticator setup. Use an unused recovery code or contact your administrator.'+reference);
      } else if(mode==='verify' && (!status || status>=500)){
        if(await confirmed()) return window.location.reload();
        setCanCheck(true);
        setError('The server did not confirm your sign-in. Check your connection and sign-in status before using a new code.'+reference);
      } else if(status===400 && mode==='verify'){
        setError('Invalid, expired or already used code. Wait for the next code if you just signed in on another device.');
      } else {
        setError(err.response?.data?.message || 'Could not verify. Check your connection and try again.');
      }
    } finally { submitting.current=false; setBusy(false); setCode(''); }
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
          {mode!=='enable' && <p>{recovery?'Enter one unused 20-character recovery code.':'Use a fresh six-digit code from your authenticator app. Each code works once.'}</p>}
          <label className="block font-semibold">Verification code
            <input value={code} autoComplete="one-time-code" inputMode={recovery?'text':'numeric'} autoCapitalize="characters" spellCheck={false} disabled={busy} maxLength={32} required
              className="mt-2 block w-full rounded-xl border border-stone-400 bg-white p-3 font-mono text-base"
              onChange={e=>setCode(e.target.value)}/>
          </label>
        </>}
        {mode!=='off' && mode!=='enable' && <button disabled={busy} type="button" className="underline py-2" onClick={()=>{setRecovery(!recovery);setCode('');setError('');}}>{recovery?'Use authenticator code':'Use a recovery code'}</button>}
        {error && <p role="alert" className="break-words text-red-800">{error}</p>}
        {canCheck && challenge && <button type="button" disabled={busy} onClick={checkSignIn} className="underline py-2">Check sign-in status</button>}
        <button disabled={busy} className={button}>{busy?'Please wait...':{verify:'Verify and continue',off:'Set up authenticator',enable:'Enable verification',disable:'Confirm and turn off'}[mode]}</button>
        {['enable','disable'].includes(mode) && <button type="button" disabled={busy} onClick={()=>{setSetup(null);setCode('');setError('');setMode(mode==='disable'?'on':'off');}}>Cancel</button>}
      </form>}
      {challenge && <button className="underline" onClick={logout}>Sign out</button>}
    </section>
  </div>;
}
