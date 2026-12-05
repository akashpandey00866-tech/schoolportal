import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { History, RefreshCw, Download, Search, Calendar, X, Filter, Eye, Shield, AlertTriangle } from 'lucide-react';

export default function AuditLogsPage() {
  const { isSuperAdmin } = useAuth();
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [dateFilterMode, setDateFilterMode] = useState('none'); // 'none', 'single', 'range'
  const [singleDate, setSingleDate] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedLog, setSelectedLog] = useState(null);

  const fetchLogs = async () => {
    try {
      setLoading(true);
      setError('');
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (moduleFilter) params.module = moduleFilter;
      if (dateFilterMode === 'single' && singleDate) params.fromDate = singleDate;
      if (dateFilterMode === 'range') {
        if (startDate) params.fromDate = startDate;
        if (endDate) params.toDate = endDate;
      }
      const res = await api.get('/audit-logs', { params });
      if (res.data.success) setLogs(res.data.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to fetch audit logs.');
    } finally {
      setLoading(false);
    }
  };

  const clearFilters = () => {
    setSearch('');
    setModuleFilter('');
    setDateFilterMode('none');
    setSingleDate('');
    setStartDate('');
    setEndDate('');
  };

  useEffect(() => {
    fetchLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleFilter, dateFilterMode, singleDate, startDate, endDate, search]);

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

  // Build modal content conditionally to avoid JSX parsing issues
  let modalContent = null;
  if (selectedLog) {
    modalContent = (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-hidden">
          <div className="bg-slate-800 dark:bg-slate-900 px-6 py-4 border-b border-slate-700 flex items-center justify-between">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Shield className="w-5 h-5 text-indigo-400" />
              <span>Audit Log Details</span>
            </h2>
            <button
              onClick={() => setSelectedLog(null)}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="p-6 overflow-y-auto max-h-[70vh]">
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">Timestamp</label>
                  <p className="text-sm font-mono text-slate-900 dark:text-white mt-1">
                    {selectedLog.timestamp || selectedLog.createdAt ? new Date(selectedLog.timestamp || selectedLog.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }) : '—'}
                  </p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">Action</label>
                  <p className="text-sm font-mono text-indigo-600 dark:text-indigo-400 mt-1">{selectedLog.action}</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">Status</label>
                  <p className="mt-1">
                    <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold ${selectedLog.status && selectedLog.status !== 'SUCCESS' ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'}`}>
                      {selectedLog.status || 'SUCCESS'}
                    </span>
                  </p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">Module</label>
                  <p className="text-sm font-semibold text-slate-600 dark:text-slate-400 mt-1">{selectedLog.module || selectedLog.resource || 'system'}</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">Actor</label>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white mt-1">{selectedLog.actorName || selectedLog.performedBy?.name || selectedLog.actorEmail || selectedLog.performedBy?.email || 'System'}</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">Role</label>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{selectedLog.actorRole || selectedLog.performedBy?.role || 'system'}</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">Entity ID</label>
                  <p className="text-sm font-mono text-sm text-slate-600 dark:text-slate-400 mt-1">{selectedLog.entityId || '—'}</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">Record Reference</label>
                  <p className="text-sm font-mono text-sm text-slate-600 dark:text-slate-400 mt-1">{selectedLog.recordReference || '—'}</p>
                </div>
              </div>

              {selectedLog.reason && (
                <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-xl p-4">
                  <label className="text-xs font-semibold text-rose-700 dark:text-rose-300">Failure Reason</label>
                  <p className="text-sm text-rose-800 dark:text-rose-200 mt-1">{selectedLog.reason}</p>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">Full Details</label>
                <div className="mt-2 p-4 bg-slate-100 dark:bg-slate-800 rounded-lg max-h-64 overflow-auto">
                  <pre className="text-[10px] text-slate-700 dark:text-slate-300 font-mono whitespace-pre-wrap break-words">
                    {JSON.stringify({
                      previousValues: selectedLog.previousValues,
                      newValues: selectedLog.newValues,
                      changedFields: selectedLog.changedFields,
                      reason: selectedLog.reason,
                      details: selectedLog.details,
                      requestId: selectedLog.requestId,
                      ipAddress: selectedLog.ipAddress,
                      userAgent: selectedLog.userAgent,
                    }, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          </div>
          <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-700 flex justify-end">
            <button
              onClick={() => setSelectedLog(null)}
              className="px-4 py-2 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center space-x-2">
            <History className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            <span>System Audit &amp; Activity Logs</span>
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
          className="flex gap-2 flex-wrap items-center"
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

        {/* Date Filter Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={dateFilterMode}
            onChange={(e) => setDateFilterMode(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="none">No Date Filter</option>
            <option value="single">Select Date</option>
            <option value="range">Date Range</option>
          </select>

          {dateFilterMode === 'single' && (
            <div className="flex items-center gap-1">
              <input
                type="date"
                value={singleDate}
                onChange={(e) => setSingleDate(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
          )}

          {dateFilterMode === 'range' && (
            <div className="flex items-center gap-1">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                placeholder="Start Date"
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 w-36"
              />
              <span className="text-slate-400 text-xs">to</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                placeholder="End Date"
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 w-36"
              />
            </div>
          )}

          {(dateFilterMode !== 'none' || search || moduleFilter) && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>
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
                <th className="py-3 px-3 text-center">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan="6" className="text-center py-8 text-slate-400">Loading audit history...</td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan="6" className="text-center py-8 text-slate-400">No audit events recorded yet.</td>
                </tr>
              ) : (
                logs.map((log) => {
                  const ts = log.timestamp || log.createdAt;
                  const actorName = log.actorName || log.performedBy?.name || log.actorEmail || log.performedBy?.email || 'System';
                  const actorRole = log.actorRole || log.performedBy?.role || 'system';
                  const mod = log.module || log.resource || 'system';
                  const detailPayload = log.newValues || log.details || {};
                  const formattedTimestamp = ts 
                    ? new Date(ts).toLocaleString('en-IN', { 
                        timeZone: 'Asia/Kolkata',
                        year: 'numeric', month: 'short', day: 'numeric',
                        hour: '2-digit', minute: '2-digit', second: '2-digit',
                        hour12: true
                      })
                    : '—';
                  const isFailure = log.status && log.status !== 'SUCCESS';
                  const failureReason = log.reason || detailPayload.reason || 'Unknown failure';
                  
                  return (
                    <tr key={log.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                      <td className="py-3 px-4 text-slate-500 font-mono text-[11px] whitespace-nowrap">
                        {formattedTimestamp}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-bold text-indigo-600 dark:text-indigo-400 font-mono text-[11px] block">
                          {log.action}
                        </span>
                        {isFailure && (
                          <span className="text-[10px] font-semibold text-rose-600 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            {log.status}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-slate-800 dark:text-white mt-1">{actorName}</p>
                        <span className="text-[10px] text-slate-400 uppercase tracking-wider">
                          {actorRole} {log.ipAddress ? `• ${log.ipAddress}` : ''}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-600 dark:text-slate-400">
                        {mod}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400 font-mono text-[11px] max-w-md truncate">
                        {isFailure ? (
                          <span className="text-rose-600 font-medium">{failureReason}</span>
                        ) : (
                          <>
                            {log.reason ? `${log.reason} | ` : ''}
                            {JSON.stringify(detailPayload)}
                          </>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <button
                          onClick={() => setSelectedLog(log)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-400 hover:bg-indigo-200 dark:hover:bg-indigo-950/50 transition"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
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