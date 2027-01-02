import React, { useLayoutEffect, useRef, useState } from 'react';

// Preserve native table markup. Measure rendered rows for wrapped names
// instead of assuming all rows are the same height on small screens.
export function useRosterWindow(rows) {
  const ref=useRef(null);
  const sizes=useRef(new Map());
  const [view,setView]=useState({top:0,height:600,revision:0});
  const enabled=rows.length>100;
  useLayoutEffect(()=>{
    sizes.current.clear();
    if (ref.current) ref.current.scrollTop=0;
    if (enabled) setView(old=>({...old,top:0,revision:old.revision+1}));
  },[rows,enabled]);
  useLayoutEffect(()=>{
    if (!enabled) return;
    const node=ref.current;
    let frame;
    const sync=()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        let changed=false;
        node.querySelectorAll('[data-row-index]').forEach(row=>{
          const key=Number(row.dataset.rowIndex);
          if (sizes.current.get(key)!==row.offsetHeight) {
            sizes.current.set(key,row.offsetHeight);
            changed=true;
          }
        });
        const top=node.scrollTop, height=node.clientHeight;
        setView(old=>!changed && top===old.top && height===old.height ? old : {top,height,revision:old.revision+1});
      });
    };
    node.addEventListener('scroll',sync,{passive:true});
    const observer=new ResizeObserver(sync);
    observer.observe(node);
    node.querySelectorAll('[data-row-index]').forEach(row=>observer.observe(row));
    sync();
    return ()=>{cancelAnimationFrame(frame);observer.disconnect();node.removeEventListener('scroll',sync);};
  });
  let start=0,end=rows.length,before=0,after=0;
  if(enabled){
    let sum=0;
    for(let i=0;i<rows.length;i++){
      const size=sizes.current.get(i) || 80;
      if(sum+size<view.top-520){start=i+1;before+=size;}
      if(sum>view.top+view.height+520){end=Math.min(end,i);after+=size;}
      sum+=size;
    }
  }
  return {ref,enabled,start,before,after,visible:rows.slice(start,end)};
}
export function Spacer({height}) {
  return height ? <tr aria-hidden="true"><td colSpan={6} style={{height,padding:0,border:0}}/></tr> : null;
}
