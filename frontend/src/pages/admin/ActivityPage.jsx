import React, { useCallback, useEffect, useState } from 'react';
import { Activity, MousePointerClick, ShieldAlert, RefreshCw } from 'lucide-react';
import api from '../../services/api';
import { PageHeader, Card, CardHeader, StatCard, EmptyState, InlineError, Spinner } from '../../components/erp/ErpUI';

const formatDate = (date) => date && !Number.isNaN(Date.parse(date)) ? new Date(date).toLocaleString('en-IN') : '—';

export default function ActivityPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [search, setSearch] = useState('');
  const [manualIp, setManualIp] = useState('');
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    try {
      setLoading(true); setError('');
      const response = await api.get('/activity/summary');
      setData(response.data.data);
    } catch (err) { setError(err.response?.data?.message || 'Could not load activity.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    load();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  const changeBlock = async (ip, block) => {
    if (!ip || !window.confirm(`${block ? 'Block' : 'Unblock'} ${ip}? An IP can be shared by many people. This controls API access only.`)) return;
    try {
      setPending(true); setError(''); setNotice('');
      if (block) await api.post('/activity/blocks', { ip, reason });
      else await api.delete('/activity/blocks', { data: { ip } });
      setManualIp(''); setReason(''); setNotice(`IP ${block ? 'blocked' : 'unblocked'} for API requests.`);
      await load();
    } catch (err) { setError(err.response?.data?.message || 'Could not update IP access.'); }
    finally { setPending(false); }
  };

  const filtered = (data?.events || []).filter((item) => !search || String(item.ip).toLowerCase().includes(search.trim().toLowerCase()));
  const blocked = new Set((data?.blocked || []).map((entry) => entry.ip));

  return (
    <div className="space-y-6">
      <PageHeader folio="Security · Activity" eyebrow="Owner controls" title="Activity & IP controls" description="Review accepted page views and click categories for the last seven days. Refreshes every 15 seconds while open." actions={<button type="button" className="erp-btn erp-btn-ghost" onClick={load} disabled={loading}><RefreshCw className="h-4 w-4" /> Refresh</button>} />
      <div className="erp-note erp-note-info" role="status">IP blocking applies to backend API requests, not the public static website or a network firewall. Shared IPs may belong to many users. Counts are approximate and do not identify anonymous people.</div>
      {data && !data.enabled && <div className="erp-note erp-note-warning" role="status">Backend activity tracking is off. Enable ACTIVITY_TRACKING_ENABLED and restart the backend. Existing IP controls remain available.</div>}
      {data && import.meta.env.VITE_ACTIVITY_TRACKING_ENABLED !== 'true' && <div className="erp-note erp-note-warning" role="status">Browser activity tracking is off. Enable VITE_ACTIVITY_TRACKING_ENABLED and restart or rebuild the frontend.</div>}
      {data?.enabled && data.retentionReady === false && <div className="erp-note erp-note-danger" role="alert">Seven-day retention index is not available yet. Activity events cannot be safely retained until the index is verified.</div>}
      {notice && <div role="status" className="erp-note erp-note-info">{notice}</div>}
      {error && <InlineError>{error} <button type="button" onClick={load}>Retry</button></InlineError>}
      {loading && !data ? <Spinner label="Loading activity" /> : data && <>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatCard label="Page views · 7 days" value={data.totals?.views ?? 0} icon={Activity} />
          <StatCard label="Button & link clicks · 7 days" value={data.totals?.clicks ?? 0} icon={MousePointerClick} />
          <StatCard label="Blocked IPs shown" value={data.blocked?.length ?? 0} hint="Up to 200 entries" icon={ShieldAlert} accent="negative" />
        </div>

        <Card padded><h2 className="erp-section-title">Block an IP address</h2><p className="mt-1 text-xs" style={{ color: 'var(--e-ink-muted)' }}>Your current IP cannot be blocked. Verify proxy settings and the address before proceeding.</p>
          <form className="mt-3 flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); changeBlock(manualIp.trim(), true); }} data-activity-ignore>
            <label className="sr-only" htmlFor="block-ip">IP address</label><input id="block-ip" className="erp-input !w-auto" value={manualIp} onChange={(e) => setManualIp(e.target.value)} placeholder="IPv4 or IPv6 address" required maxLength={45} />
            <label className="sr-only" htmlFor="block-reason">Reason, optional</label><input id="block-reason" className="erp-input !w-auto" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional)" maxLength={160} />
            <button className="erp-btn erp-btn-primary" type="submit" disabled={pending}>Block IP</button>
          </form>
        </Card>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card><CardHeader title="Recent IP addresses" description="Latest 100 IPs with accepted activity; totals cover seven days." /><div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>IP</th><th>Events</th><th>Last seen</th><th>Action</th></tr></thead><tbody>
            {(data.byIp || []).map((row) => <tr key={row.ip}><td className="font-mono">{row.ip}</td><td>{row.events}</td><td>{formatDate(row.lastSeen)}</td><td><button type="button" className="erp-btn erp-btn-ghost erp-btn-sm" disabled={pending} onClick={() => changeBlock(row.ip, !blocked.has(row.ip))}>{blocked.has(row.ip) ? 'Unblock' : 'Block'}</button></td></tr>)}
          </tbody></table>{!data.byIp?.length && <EmptyState title="No recorded activity" />}</div></Card>
          <Card><CardHeader title="Blocked IP addresses" description="Showing up to 200 active blocks." /><div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>IP</th><th>Reason</th><th>Action</th></tr></thead><tbody>
            {(data.blocked || []).map((row) => <tr key={row.ip}><td className="font-mono">{row.ip}</td><td>{row.reason || '—'}</td><td><button type="button" className="erp-btn erp-btn-ghost erp-btn-sm" disabled={pending} onClick={() => changeBlock(row.ip, false)}>Unblock</button></td></tr>)}
          </tbody></table>{!data.blocked?.length && <EmptyState title="No IP addresses blocked" />}</div></Card>
        </div>

        <Card><CardHeader title="Account activity" description="Latest 100 accounts by activity; visitors are combined and are not unique people." /><div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>Account</th><th>Role</th><th>Page views</th><th>Clicks</th><th>Last seen</th></tr></thead><tbody>
          {(data.byUser || []).map((row) => <tr key={`${row.role}:${row.userId}`}><td>{row.userName || row.userId || 'Visitors (combined)'}{row.userName && <div className="text-xs">{row.userId}</div>}</td><td>{row.role}</td><td>{row.views}</td><td>{row.clicks}</td><td>{formatDate(row.lastSeen)}</td></tr>)}
        </tbody></table>{!data.byUser?.length && <EmptyState title="No account activity" />}</div></Card>

        <Card><CardHeader title="Click categories by page" description="Counts of accepted button and link action categories per page; no button text or form values are saved." /><div className="flex flex-wrap gap-2 p-4">{(data.byAction || []).map((row) => <span key={`${row.page}:${row.action}`} className="erp-note erp-note-info">{row.page || 'Page'} · {row.action}: {row.count}</span>)}{!data.byAction?.length && <span className="text-sm">No clicks recorded.</span>}</div></Card>
        <Card><CardHeader title="Recent events" description="Latest 500 accepted events. Account IDs are shown only for verified signed-in users." actions={<><label className="sr-only" htmlFor="activity-search">Filter events by IP</label><input id="activity-search" className="erp-input !w-auto" placeholder="Filter by IP" value={search} onChange={(e) => setSearch(e.target.value)} /></>} />
          <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>Time</th><th>Event</th><th>Page</th><th>Account / role</th><th>Device</th><th>IP</th></tr></thead><tbody>
            {filtered.map((row) => <tr key={row.id || row._id}><td>{formatDate(row.createdAt)}</td><td>{row.type === 'click' ? `Click · ${row.action}` : 'Page view'}</td><td>{row.page}</td><td>{row.userName || row.userId || 'Visitor'} · {row.role}</td><td>{row.device}</td><td className="font-mono">{row.ip}</td></tr>)}
          </tbody></table>{!filtered.length && <EmptyState title="No matching events" />}</div>
        </Card>
      </>}
    </div>
  );
}
