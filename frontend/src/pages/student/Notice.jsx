import React,{useEffect,useState} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {useAuth} from '../../context/AuthContext';
import api from '../../services/api';
import {inboxTarget,validNotice} from '../../services/inbox.mjs';
import {queryClient} from '../../queryClient.mjs';

export default function Notice(){
  const {pathname,search,hash}=useLocation();
  const id=inboxTarget(pathname+search+hash);
  const {user}=useAuth();
  const account=user?.id || user?.uid || user?._id;
  const [state,setState]=useState({});
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    let active=true, controller, expiration;
    const show=result=>{if(active) setState({id,account,...result});};
    const unavailable=()=>{
      queryClient.setQueriesData({queryKey:['notifications','list']},rows=>Array.isArray(rows)?rows.filter(n=>n.id!==id):rows);
      queryClient.invalidateQueries({queryKey:['notifications'],refetchType:'none'});
      show({missing:true});
    };
    async function load(){
      controller?.abort();
      clearTimeout(expiration);
      show({});
      if(!id || !account) return unavailable();
      controller=new AbortController();
      const {signal}=controller;
      try {
        const {data}=await api.get('/notifications/'+id,{signal,timeout:12000});
        if(signal.aborted) return;
        if(data?.success!==true || !validNotice(data.data) || data.data.id!==id) return unavailable();
        show({notice:data.data});
        if(data.data.expiresAt) expiration=setTimeout(load,Math.min(2147483647,Math.max(0,Date.parse(data.data.expiresAt)-Date.now())));
      } catch(e) {
        if(signal.aborted) return;
        if([400,403,404,410].includes(e.response?.status)) unavailable();
        else show({failed:true});
      }
    }
    let timer;
    function suspend(){
      clearTimeout(timer);
      clearTimeout(expiration);
      controller?.abort();
      show({});
    }
    function resume(){
      suspend();
      if(!document.hidden) timer=setTimeout(load,0);
    }
    const restored=e=>{if(e.persisted) resume();};
    resume();
    document.addEventListener('visibilitychange',resume);
    document.addEventListener('freeze',suspend);
    document.addEventListener('resume',resume);
    window.addEventListener('focus',resume);
    window.addEventListener('pageshow',restored);
    window.addEventListener('online',resume);
    return ()=>{
      active=false;
      suspend();
      document.removeEventListener('visibilitychange',resume);
      document.removeEventListener('freeze',suspend);
      document.removeEventListener('resume',resume);
      window.removeEventListener('focus',resume);
      window.removeEventListener('pageshow',restored);
      window.removeEventListener('online',resume);
    };
  },[id,account,attempt]);
  const {notice,missing,failed}=state.id===id && state.account===account?state:{};
  return <section className="mx-auto max-w-xl space-y-4 break-words p-4">
    <Link className="underline" replace to="/student/notifications">Back to notifications</Link>
    {notice?<><h1 className="text-xl font-semibold">{notice.title}</h1><p>{notice.message}</p></>:
      missing?<p role="alert">This update is unavailable.</p>:
      failed?<div role="alert">Unable to reach the school service. <button className="underline" onClick={()=>retry(n=>n+1)}>Retry</button></div>:
      <p role="status">Checking access...</p>}
  </section>;
}
