export function report(kind,status=0,reference) {
  const id=typeof reference==='string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(reference)?reference:
    globalThis.crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  const category=['request','render','async','runtime','schema'].includes(kind)?kind:'runtime';
  console.warn('Portal diagnostic',{id,category,status:Number.isInteger(status) && status>=400 && status<=599?status:0});
  return id;
}
export function messageFor(status) {
  if(status===401) return 'Sign in again to continue.';
  if(status===403) return 'You do not have access to this screen.';
  if(status===429) return 'Too many requests. Wait a moment and retry.';
  if(!status) return 'Connection interrupted. Check your connection and retry.';
  return 'Service temporarily unavailable. Please retry.';
}
export function validReview(data) {
  const count=x=>Number.isFinite(x) && x>=0;
  return data && ['completed','collected','pending','failed','promotions','inquiries','waiting'].every(k=>count(data[k])) &&
    Array.isArray(data.trend) && data.trend.every(row=>row && count(row.signIns) && count(row.accounts) &&
    /^\d{4}-\d{2}-\d{2}$/.test(row.date) && Number.isFinite(Date.parse(row.date)));
}
export function currentRequest(config,token) {
  return Boolean(token && config?.headers?.Authorization==='Bearer '+token);
}
