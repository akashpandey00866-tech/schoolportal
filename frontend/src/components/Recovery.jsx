import React,{useEffect,useState} from 'react';
import {report} from '../services/reliability.mjs';

export class Recovery extends React.Component {
  state={failed:false,id:null};
  static getDerivedStateFromError(){return {failed:true};}
  componentDidCatch(){this.setState({id:report('render')});}
  render(){
    if(!this.state.failed) return this.props.children;
    return <section role="alert" className="mx-auto my-10 max-w-lg rounded-xl bg-white p-6 text-stone-900">
      <h1 className="text-xl font-bold">This screen could not open</h1>
      <p className="my-3">Try again. Check the status of any recent submission before repeating it.</p>
      <button type="button" className="mr-6 rounded-lg bg-emerald-900 p-3 text-white" onClick={()=>this.setState({failed:false,id:null})}>Try again</button>
      <a className="underline" href="/">School home</a>
      {this.state.id && <p className="mt-4 break-all text-xs">Reference {this.state.id}</p>}
    </section>;
  }
}

export function RuntimeNotice(){
  const [id,setId]=useState('');
  const [offline,setOffline]=useState(!navigator.onLine);
  useEffect(()=>{
    const sync=()=>setOffline(!navigator.onLine);
    const rejected=()=>setId(report('async'));
    const runtime=e=>{
      const img=e.target;
      if(img instanceof HTMLImageElement){
        if(img.dataset.recovered) return;
        const src=img.currentSrc || img.src;
        setTimeout(()=>{
          if(!img.isConnected || img.dataset.recovered || img.naturalWidth || (img.currentSrc || img.src)!==src) return;
          img.dataset.recovered='true';
          img.removeAttribute('srcset');
          img.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 60"><rect fill="#e7eee9" width="80" height="60"/><path fill="#608275" d="M8 50l20-25 12 13 10-8 22 20z"/><circle cx="54" cy="16" r="6" fill="#608275"/></svg>');
        },0);
      } else if(e instanceof ErrorEvent) setId(report('runtime'));
    };
    window.addEventListener('online',sync);
    window.addEventListener('offline',sync);
    window.addEventListener('error',runtime,true);
    window.addEventListener('unhandledrejection',rejected);
    return ()=>{
      window.removeEventListener('online',sync);
      window.removeEventListener('offline',sync);
      window.removeEventListener('error',runtime,true);
      window.removeEventListener('unhandledrejection',rejected);
    };
  },[]);
  if(!id && !offline) return null;
  return <aside role="status" className="fixed bottom-3 left-3 right-3 z-[9999] mx-auto max-w-md rounded-xl bg-stone-900 p-3 text-sm text-white shadow-lg">
    {offline && 'Offline. Keep this tab open until you reconnect. '}
    {id && <>An action was interrupted. Check its status before retrying. <span className="break-all">Reference {id}</span>
      <a className="mx-3 underline" href="/">School home</a><button onClick={()=>setId('')}>Dismiss</button></>}
  </aside>;
}
