import React, { useEffect, useState } from 'react';
import { Search, Eye, IndianRupee, AlertCircle } from 'lucide-react';
import api from '../../services/api';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

const STATUS_STYLES = {
  PAID: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400',
  PARTIAL: 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
  PENDING: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
  OVERDUE: 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
};

export default function StudentFees() {
  const [fees, setFees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sessions, setSessions] = useState([]);
  const [classes, setClasses] = useState([]);
  const [sessionFilter, setSessionFilter] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (sessionFilter) params.set('sessionId', sessionFilter);
      if (classFilter) params.set('classId', classFilter);
      if (statusFilter) params.set('status', statusFilter);
      if (search) params.set('search', search);
      const [sfRes, seRes, clRes] = await Promise.all([
        api.get(`/accounts/student-fees?${params}`),
        api.get('/sessions'),
        api.get('/classes')
      ]);
      setFees(sfRes.data.data || []);
      setSessions(seRes.data.data || []);
      setClasses(clRes.data.data || []);
    } catch (e) { setError(e.response?.data?.message || e.message); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [sessionFilter, classFilter, statusFilter]);

  const handleSearch = (e) => { e.preventDefault(); load(); };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Student Fee Management</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">View and manage student fee records</p>
        </div>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 text-red-700 text-xs">{error}</div>}

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
        <div className="flex flex-wrap gap-3 items-end">
          <form onSubmit={handleSearch} className="flex gap-2">
            <input type="text" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search by name or enrollment..."
              className="w-48 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
            <button type="submit" className="p-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg">
              <Search className="w-4 h-4" />
            </button>
          </form>
          <select value={sessionFilter} onChange={e => setSessionFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none">
            <option value="">All Sessions</option>
            {sessions.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select value={classFilter} onChange={e => setClassFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none">
            <option value="">All Classes</option>
            {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none">
            <option value="">All Status</option>
            {['PAID', 'PARTIAL', 'PENDING', 'OVERDUE'].map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading ? <div className="p-8 text-center text-sm text-slate-400">Loading...</div> :
          fees.length === 0 ? <div className="p-8 text-center text-sm text-slate-400">No student fee records found.</div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                  {['Student', 'Class / Section', 'Gross Total', 'Discount', 'Net Payable', 'Paid', 'Pending', 'Status', 'Actions'].map(h => (
                    <th key={h} className="px-4 py-3 text-left font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {fees.map(f => (
                  <tr key={f.id} className="border-b border-slate-50 dark:border-slate-800/50 hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-800 dark:text-slate-200">{f.studentName}</p>
                      <p className="text-[10px] text-slate-400">{f.studentEnrollment}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{f.classId} / {f.sectionId || '—'}</td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{fmt(f.grossTotal)}</td>
                    <td className="px-4 py-3 text-amber-700 dark:text-amber-400">{f.discountAmount + f.scholarshipAmount > 0 ? fmt(f.discountAmount + f.scholarshipAmount) : '—'}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{fmt(f.netPayable)}</td>
                    <td className="px-4 py-3 text-emerald-700 dark:text-emerald-400 font-semibold">{fmt(f.paidAmount)}</td>
                    <td className="px-4 py-3">
                      <span className={f.pendingBalance > 0 ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-400'}>
                        {fmt(f.pendingBalance)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${STATUS_STYLES[f.status] || ''}`}>{f.status}</span>
                    </td>
                    <td className="px-4 py-3">
                      <button onClick={() => setSelected(f)} className="p-1 rounded text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40">
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="bg-teal-600 px-5 py-4">
              <h2 className="text-sm font-bold text-white">Fee Details</h2>
              <p className="text-xs text-teal-100 mt-0.5">{selected.studentName} — {selected.studentEnrollment}</p>
            </div>
            <div className="p-5 space-y-3">
              {[
                ['Academic Year', selected.academicYear],
                ['Fee Structure', selected.feeStructureId],
                ['Tuition Fee', fmt(selected.tuitionFee)],
                ['Admission Fee', fmt(selected.admissionFee)],
                ['Examination Fee', fmt(selected.examinationFee)],
                ['Transport Fee', fmt(selected.transportFee)],
                ['Library Fee', fmt(selected.libraryFee)],
                ['Miscellaneous', fmt(selected.miscellaneousFee)],
                ['Gross Total', fmt(selected.grossTotal)],
                ['Discount', fmt(selected.discountAmount)],
                ['Scholarship', fmt(selected.scholarshipAmount)],
                ['Net Payable', fmt(selected.netPayable)],
                ['Amount Paid', fmt(selected.paidAmount)],
                ['Pending Balance', fmt(selected.pendingBalance)],
                ['Status', selected.status],
                ['Due Date', selected.dueDate || '—'],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                  <span className="text-xs text-slate-500 dark:text-slate-400">{label}</span>
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200">{value}</span>
                </div>
              ))}
            </div>
            <div className="px-5 pb-5">
              <button onClick={() => setSelected(null)}
                className="w-full py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
