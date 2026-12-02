import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { History, RefreshCw, Download, Search } from 'lucide-react';

export default function AuditLogsPage() {
  const { isSuperAdmin } = useAuth();
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');

  const fetchLogs = async () => {
    try {
      setLoading(true);
      setError('');
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (moduleFilter) params.module = moduleFilter;
      const res = await api.get('/audit-logs', { params });
      if (res.data.success) setLogs(res.data.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to fetch audit logs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleFilter]);

  const handleExportCsv = async () => {
    try {
      const res = await api.get('/audit-logs/export', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `audit_logs_${Date.now()}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.message || 'CSV export failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center space-x-2">
            <History className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            <span>System Audit & Activity Logs</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Append-only chronological record of authentication, academic, financial, and administrative actions
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isSuperAdmin && (
            <button
              onClick={handleExportCsv}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          )}
          <button
            onClick={fetchLogs}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 shadow-xs transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-3 items-center bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchLogs();
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search action, user, entity..."
            className="w-56 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
          <button type="submit" className="p-1.5 bg-indigo-600 text-white rounded-lg">
            <Search className="w-4 h-4" />
          </button>
        </form>
        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
        >
          <option value="">All Modules</option>
          {['auth', 'rbac', 'users', 'students', 'teachers', 'classes', 'marks', 'results', 'feePayments', 'studentFees', 'expenses', 'salaries', 'discounts', 'razorpay', 'schoolSettings'].map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 text-xs text-rose-700">{error}</div>}

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-3">Action / Status</th>
                <th className="py-3 px-3">Actor</th>
                <th className="py-3 px-3">Module</th>
                <th className="py-3 px-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan="5" className="text-center py-8 text-slate-400">Loading audit history...</td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan="5" className="text-center py-8 text-slate-400">No audit events recorded yet.</td>
                </tr>
              ) : (
                logs.map((log) => {
                  const ts = log.timestamp || log.createdAt;
                  const actorName = log.actorName || log.performedBy?.name || log.actorEmail || log.performedBy?.email || 'System';
                  const actorRole = log.actorRole || log.performedBy?.role || 'system';
                  const mod = log.module || log.resource || 'system';
                  const detailPayload = log.newValues || log.details || {};
                  return (
                    <tr key={log.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                      <td className="py-3 px-4 text-slate-500 font-mono text-[11px] whitespace-nowrap">
                        {ts ? new Date(ts).toLocaleString('en-GB') : '—'}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-bold text-indigo-600 dark:text-indigo-400 font-mono text-[11px] block">
                          {log.action}
                        </span>
                        {log.status && log.status !== 'SUCCESS' && (
                          <span className="text-[10px] font-semibold text-rose-600">{log.status}</span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{actorName}</p>
                        <span className="text-[10px] text-slate-400 uppercase tracking-wider">
                          {actorRole} {log.ipAddress ? `• ${log.ipAddress}` : ''}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-600 dark:text-slate-400">
                        {mod}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400 font-mono text-[11px] max-w-md truncate">
                        {log.reason ? `${log.reason} | ` : ''}
                        {JSON.stringify(detailPayload)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
