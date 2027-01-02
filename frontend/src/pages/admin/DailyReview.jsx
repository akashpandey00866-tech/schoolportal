import React, {useEffect,useState} from 'react';
import { Link } from 'react-router-dom';
import {validReview,report,messageFor} from '../../services/reliability.mjs';
import api from '../../services/api';

const money = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2});
const surface={color:'var(--e-ink)',background:'var(--e-surface)',borderColor:'var(--e-rule)'};
const date = day=>new Date(day+'T12:00:00+05:30').toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'Asia/Kolkata'});

export default function DailyReview() {
  const [data,setData]=useState(null);
  const [refresh,reload]=useState(0);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);
    setError('');
    api.get('/daily-review',{signal:controller.signal,timeout:15000})
      .then(r=>{
        if(controller.signal.aborted) return;
        if(r.data?.success!==true || !validReview(r.data.data)){
          const error=new Error('Invalid summary');
          error.reference=report('schema');
          throw error;
        }
        setData(r.data.data);
      })
      .catch(e=>{if(!controller.signal.aborted){
        setData(null);
        const status=e.response?.status;
        setError(messageFor(status || (e.reference && !e.config ? 502 : 0))+' Reference '+(e.reference || report('request',status)));
      }})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[refresh]);
  const cards=data && [
    ['New enquiries',data.inquiries,data.waiting+' waiting over 24 hours','/admin/public-website'],
    ['Promotion requests',data.promotions,'Awaiting review','/admin/promotions'],
    ['Fees collected',money.format(data.collected),data.completed+' completed payments','/admin/accounts/receipts'],
    ['Payment follow-up',data.failed+data.pending,data.failed+' failed, '+data.pending+' pending','/admin/accounts/fee-collection'],
  ];
  const peak=Math.max(1,...(data?.trend || []).map(row=>row.signIns));
  return <section className="space-y-5" style={{color:'var(--e-ink)'}}>
    <header className="flex justify-between items-center flex-wrap gap-3">
      <div><h1 className="text-2xl font-bold">Daily review</h1>
      <p className="text-sm">{data && date(data.today)+' IST / '}Open tasks and today's fee records</p></div>
      <button type="button" className="erp-btn erp-btn-ghost" disabled={loading} onClick={()=>reload(n=>n+1)}>{loading?'Loading...':'Refresh'}</button>
    </header>
    {loading && <p role="status">Loading school summary...</p>}
    {error && <p role="alert" className="break-words">{error}</p>}
    {data && <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(([label,number,note,path])=><Link key={label} to={path} style={surface} className="rounded-2xl p-4 border hover:shadow-sm">
          <h2 className="text-sm font-medium">{label} <span aria-hidden="true">&nearr;</span></h2>
          <strong className="block my-2 text-2xl break-words">{number}</strong>
          <span className="text-sm">{note}</span>
        </Link>)}
      </div>
      <section className="border rounded-2xl p-4 sm:p-6" style={surface}>
        <h2 className="font-semibold text-lg">Portal use over 7 days</h2>
        <p className="text-sm mb-4">Sign-ins count each account once per day. New accounts include those yet to sign in.</p>
        <table className="w-full text-sm"><thead><tr className="text-right"><th className="text-left">Day</th><th>Sign-ins</th><th>New accounts</th></tr></thead>
          <tbody>{data.trend.map(row=><tr key={row.date} className="border-t" style={{borderColor:'var(--e-rule)'}}>
            <th scope="row" className="text-left py-3 font-medium">{date(row.date)}</th>
            <td className="text-right"><div className="flex items-center justify-end gap-2"><div className="hidden sm:block w-32 rounded-full h-2 bg-stone-100"><div className="h-full bg-emerald-700 rounded-full" style={{width:row.signIns/peak*100+'%'}}/></div>{row.signIns}</div></td>
            <td className="text-right">{row.accounts}</td></tr>)}</tbody>
        </table>
        <div className="flex gap-4 flex-wrap text-sm font-semibold mt-4">
          <Link to="/admin/login-access" className="underline">Live users</Link>
          <Link to="/admin/audit-logs" className="underline">Audit logs</Link>
        </div>
      </section>
    </>}
  </section>;
}
