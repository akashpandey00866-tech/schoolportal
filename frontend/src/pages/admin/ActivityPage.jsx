import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, MousePointerClick, ShieldAlert, RefreshCw } from 'lucide-react';
import api from '../../services/api';
import { PageHeader, Card, CardHeader, StatCard, EmptyState, InlineError, Spinner } from '../../components/erp/ErpUI';

const formatDate = date => date && !Number.isNaN(Date.parse(date)) ? new Date(date).toLocaleString('en-IN') : '—';
const contains = (value, term) => String(value ?? '').toLowerCase().includes(term.trim().toLowerCase());
const size = 20;
const views = [
  ['events', 'Recent activity'],
  ['ips', 'IP controls'],
  ['accounts', 'Accounts'],
  ['clicks', 'Click summary'],
];

function MoreRows({ shown, total, onMore }) {
  if (!total) return null;
  return <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-xs" style={{ borderColor: 'var(--e-rule)', color: 'var(--e-ink-muted)' }}>
    <span>Showing {Math.min(shown, total)} of {total} matching entries</span>
    {shown < total && <button type="button" className="erp-btn erp-btn-ghost erp-btn-sm" onClick={onMore}>Show more</button>}
  </div>;
}

export default function ActivityPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [view, setView] = useState('events');
  const [search, setSearch] = useState('');
  const [eventType, setEventType] = useState('all');
  const [role, setRole] = useState('all');
  const [device, setDevice] = useState('all');
  const [shown, setShown] = useState(size);
  const [shownBlocked, setShownBlocked] = useState(size);
  const [manualIp, setManualIp] = useState('');
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    try {
      setLoading(true); setError('');
      const response = await api.get('/activity/summary');
      setData(response.data.data);
    } catch (err) { setError(err.response?.data?.message || 'Activity load nahi ho saki. Dobara try karein.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    load();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  const changeBlock = async (ip, block, blockReason = '') => {
    if (!ip || !window.confirm(`${block ? 'Block' : 'Unblock'} ${ip}? Ek IP kai log share kar sakte hain. Ye sirf API access par lagu hoga.`)) return;
    try {
      setPending(true); setError(''); setNotice('');
      if (block) await api.post('/activity/blocks', { ip, reason: blockReason });
      else await api.delete('/activity/blocks', { data: { ip } });
      setManualIp(''); setReason(''); setNotice(`${ip} ka API access ${block ? 'block' : 'unblock'} ho gaya.`);
      await load();
    } catch (err) { setError(err.response?.data?.message || 'IP access update nahi ho saka.'); }
    finally { setPending(false); }
  };

  const blocked = useMemo(() => new Set((data?.blocked || []).map(row => row.ip)), [data]);
  const events = (data?.events || []).filter(row =>
    (!search || [row.ip, row.page, row.userName, row.userId].some(value => contains(value, search))) &&
    (eventType === 'all' || row.type === eventType) &&
    (role === 'all' || row.role === role) &&
    (device === 'all' || row.device === device));
  const ips = (data?.byIp || []).filter(row => contains(row.ip, search));
  const blockedIps = (data?.blocked || []).filter(row => contains(row.ip, search) || contains(row.reason, search));
  const accounts = (data?.byUser || []).filter(row =>
    (!search || [row.userName, row.userId, row.role, row.studentClassName].some(value => contains(value, search))) &&
    (role === 'all' || row.role === role));
  const clicks = (data?.byAction || []).filter(row => !search || contains(row.page, search) || contains(row.action, search));
  const roles = [...new Set([...(data?.events || []), ...(data?.byUser || [])].map(row => row.role).filter(Boolean))].sort();
  const devices = [...new Set((data?.events || []).map(row => row.device).filter(Boolean))].sort();
  const switchView = next => { setView(next); setSearch(''); setRole('all'); setDevice('all'); setEventType('all'); setShown(size); setShownBlocked(size); };
  const changeFilter = setter => event => { setter(event.target.value); setShown(size); setShownBlocked(size); };
  const resetFilters = () => { setSearch(''); setRole('all'); setDevice('all'); setEventType('all'); setShown(size); setShownBlocked(size); };
  const filtersActive = Boolean(search || role !== 'all' || device !== 'all' || eventType !== 'all');
  const searchLabel = { events: 'IP, page ya account se search', ips: 'IP ya block reason se search', accounts: 'Account, role ya class se search', clicks: 'Page ya action se search' }[view];

  return <div className="space-y-5">
    <PageHeader folio="Security · Activity" eyebrow="Owner controls" title="Activity & IP controls" description="Pichhle 7 din ki recorded activity dekhein aur zaroorat par IP access manage karein." actions={<button type="button" className="erp-btn erp-btn-ghost" onClick={load} disabled={loading}><RefreshCw className="h-4 w-4" /> Refresh</button>} />
    {data && !data.enabled && <div className="erp-note erp-note-warning" role="status">Backend activity tracking band hai. ACTIVITY_TRACKING_ENABLED enable karke backend restart karein. IP controls abhi bhi available hain.</div>}
    {data && import.meta.env.VITE_ACTIVITY_TRACKING_ENABLED !== 'true' && <div className="erp-note erp-note-warning" role="status">Browser activity tracking band hai. VITE_ACTIVITY_TRACKING_ENABLED enable karke frontend restart ya rebuild karein.</div>}
    {data?.enabled && data.retentionReady === false && <div className="erp-note erp-note-danger" role="alert">7 din ke liye activity safely rakhne wala retention index available nahi hai. Index verify hone tak events record nahi ho sakte.</div>}
    {data?.studentClassesAvailable === false && <div className="erp-note erp-note-warning" role="status">Student classes abhi load nahi ho sakin. Baaki activity available hai; refresh karke dobara dekhein.</div>}
    {notice && <div role="status" className="erp-note erp-note-info">{notice}</div>}
    {error && <InlineError>{error} <button type="button" onClick={load} className="font-semibold underline">Retry</button></InlineError>}
    {loading && !data ? <Spinner label="Loading activity" /> : data && <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard label="Page views · 7 days" value={data.totals?.views ?? 0} hint="Kitni baar pages khule" icon={Activity} />
        <StatCard label="Clicks · 7 days" value={data.totals?.clicks ?? 0} hint="Recorded button aur link actions" icon={MousePointerClick} />
        <StatCard label="Blocked IPs shown" value={data.blocked?.length ?? 0} hint="List mein maximum 200" icon={ShieldAlert} accent="negative" />
      </div>
      <div className="erp-note erp-note-info">Ye activity log hai, active login sessions ya hacking ka proof nahi. Device har recorded event ke browser ka estimate hai; clear na ho to unknown dikhega. Visitor entries alag-alag logon ki pehchaan nahi batati.</div>
      <nav aria-label="Activity sections" className="flex flex-wrap gap-2" data-activity-ignore>
        {views.map(([key, label]) => <button key={key} type="button" aria-pressed={view === key} onClick={() => switchView(key)} className={`erp-btn ${view === key ? 'erp-btn-primary' : 'erp-btn-ghost'}`}>{label}</button>)}
      </nav>
      <Card padded>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          <label className="min-w-0 flex-1 text-xs font-semibold" htmlFor="activity-search">{searchLabel}
            <input id="activity-search" className="erp-input mt-1 w-full" type="search" placeholder={searchLabel} value={search} onChange={changeFilter(setSearch)} />
          </label>
          {view === 'events' && <label className="text-xs font-semibold" htmlFor="activity-type">Activity type
            <select id="activity-type" className="erp-input mt-1 w-full" value={eventType} onChange={changeFilter(setEventType)}><option value="all">All activity</option><option value="page_view">Page views</option><option value="click">Clicks</option></select>
          </label>}
          {(view === 'events' || view === 'accounts') && <label className="text-xs font-semibold" htmlFor="activity-role">Role
            <select id="activity-role" className="erp-input mt-1 w-full" value={role} onChange={changeFilter(setRole)}><option value="all">All roles</option>{roles.map(value => <option key={value} value={value}>{value}</option>)}</select>
          </label>}
          {view === 'events' && <label className="text-xs font-semibold" htmlFor="activity-device">Device
            <select id="activity-device" className="erp-input mt-1 w-full" value={device} onChange={changeFilter(setDevice)}><option value="all">All devices</option>{devices.map(value => <option key={value} value={value}>{value}</option>)}</select>
          </label>}
          <button type="button" className="erp-btn erp-btn-ghost" onClick={resetFilters} disabled={!filtersActive}>Clear filters</button>
        </div>
        <p className="mt-3 text-xs" style={{ color: 'var(--e-ink-muted)' }}>Filters sirf is view ki loaded entries par lagte hain; upar ke 7-day totals nahi badalte.</p>
      </Card>

      {view === 'events' && <Card><CardHeader title="Recent activity" description="Latest 500 recorded events mein kaun sa page khula ya kis category ka click hua. Signed-in account hi naam ya ID ke saath dikhta hai." />
        <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>Time</th><th>Activity</th><th>Page</th><th>Account / role</th><th>Device</th><th>IP</th></tr></thead><tbody>
          {events.slice(0, shown).map((row, index) => <tr key={row.id || row._id || index}><td>{formatDate(row.createdAt)}</td><td>{row.type === 'click' ? `Click · ${row.action || 'other'}` : 'Page view'}</td><td>{row.page || '—'}</td><td>{row.userName || row.userId || 'Visitor'} · {row.role || 'unknown'}</td><td>{row.device || 'unknown'}</td><td className="font-mono">{row.ip || '—'}</td></tr>)}
        </tbody></table>{!events.length && <EmptyState title={filtersActive ? 'Koi matching activity nahi mili' : 'Abhi activity record nahi hui'}>{filtersActive ? 'Filters badal kar dobara dekhein.' : 'Tracking on hone ke baad accepted activity yahan dikhegi.'}</EmptyState>}</div>
        <MoreRows shown={shown} total={events.length} onMore={() => setShown(value => value + size)} />
      </Card>}

      {view === 'ips' && <div className="space-y-4">
        <div className="erp-note erp-note-warning">IP block sirf backend API requests rokta hai; public website ya network firewall ko block nahi karta. Ek IP kai log share kar sakte hain, isliye block karne se pehle verify karein.</div>
        <Card padded><h2 className="erp-section-title">Manually block IP</h2><p className="mt-1 text-xs" style={{ color: 'var(--e-ink-muted)' }}>IPv4 ya IPv6 address daalein. Apna current IP block nahi kar sakte.</p>
          <form className="mt-3 flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); changeBlock(manualIp.trim(), true, reason); }} data-activity-ignore>
            <label className="sr-only" htmlFor="block-ip">IP address</label><input id="block-ip" className="erp-input !w-auto" value={manualIp} onChange={event => setManualIp(event.target.value)} placeholder="IP address" required maxLength={45} />
            <label className="sr-only" htmlFor="block-reason">Reason, optional</label><input id="block-reason" className="erp-input !w-auto" value={reason} onChange={event => setReason(event.target.value)} placeholder="Reason (optional)" maxLength={160} />
            <button className="erp-btn erp-btn-primary" type="submit" disabled={pending}>Block IP</button>
          </form>
        </Card>
        <Card><CardHeader title="Blocked IPs" description="Maximum 200 active blocks. Unblock karne par us IP ki API access restriction hategi." /><div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>IP</th><th>Reason</th><th>Action</th></tr></thead><tbody>
          {blockedIps.slice(0, shownBlocked).map(row => <tr key={row.ip}><td className="font-mono">{row.ip}</td><td>{row.reason || '—'}</td><td><button type="button" className="erp-btn erp-btn-ghost erp-btn-sm" disabled={pending} onClick={() => changeBlock(row.ip, false)}>Unblock</button></td></tr>)}
        </tbody></table>{!blockedIps.length && <EmptyState title={search ? 'Koi matching blocked IP nahi mila' : 'Koi IP blocked nahi hai'} />}</div><MoreRows shown={shownBlocked} total={blockedIps.length} onMore={() => setShownBlocked(value => value + size)} /></Card>
        <Card><CardHeader title="Recent IPs" description="Latest 100 IP addresses jinse activity record hui; events pichhle 7 din ke hain." /><div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>IP</th><th>Events</th><th>Last seen</th><th>Action</th></tr></thead><tbody>
          {ips.slice(0, shown).map(row => <tr key={row.ip}><td className="font-mono">{row.ip}</td><td>{row.events}</td><td>{formatDate(row.lastSeen)}</td><td><button type="button" className="erp-btn erp-btn-ghost erp-btn-sm" disabled={pending} onClick={() => changeBlock(row.ip, !blocked.has(row.ip))}>{blocked.has(row.ip) ? 'Unblock' : 'Block'}</button></td></tr>)}
        </tbody></table>{!ips.length && <EmptyState title={search ? 'Koi matching IP nahi mila' : 'Abhi koi IP activity nahi hai'} />}</div><MoreRows shown={shown} total={ips.length} onMore={() => setShown(value => value + size)} /></Card>
      </div>}

      {view === 'accounts' && <Card><CardHeader title="Account activity" description="Latest 100 account groups. Student ki current profile class dikhti hai; purani activity ke waqt class alag ho sakti thi. Visitors combined hain." /><div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>Account</th><th>Role</th><th>Current class</th><th>Page views</th><th>Clicks</th><th>Last seen</th></tr></thead><tbody>
        {accounts.slice(0, shown).map((row, index) => <tr key={`${row.role}:${row.userId || index}`}><td>{row.userName || row.userId || 'Visitors (combined)'}{row.userName && row.userId && <div className="text-xs">{row.userId}</div>}</td><td>{row.role || 'unknown'}</td><td>{row.role === 'student' ? row.studentClassName || 'Not available' : '—'}</td><td>{row.views}</td><td>{row.clicks}</td><td>{formatDate(row.lastSeen)}</td></tr>)}
      </tbody></table>{!accounts.length && <EmptyState title={filtersActive ? 'Koi matching account nahi mila' : 'Abhi account activity nahi hai'} />}</div><MoreRows shown={shown} total={accounts.length} onMore={() => setShown(value => value + size)} /></Card>}

      {view === 'clicks' && <Card><CardHeader title="Clicks by page" description="Har page par kis type ki action kitni baar record hui. Button ka text aur form values save nahi hoti." /><div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>Page</th><th>Action category</th><th>Clicks</th></tr></thead><tbody>
        {clicks.slice(0, shown).map((row, index) => <tr key={`${row.page}:${row.action}:${index}`}><td>{row.page || '—'}</td><td>{row.action || 'other'}</td><td>{row.count}</td></tr>)}
      </tbody></table>{!clicks.length && <EmptyState title={search ? 'Koi matching click nahi mila' : 'Abhi clicks record nahi hue'} />}</div><MoreRows shown={shown} total={clicks.length} onMore={() => setShown(value => value + size)} /></Card>}
    </>}
  </div>;
}
