import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  IndianRupee,
  TrendingUp,
  TrendingDown,
  AlertCircle,
  Calendar,
  Wallet,
  BarChart3,
  Clock,
  ArrowRight,
  Filter,
  Users
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

function StatCard({ label, value, icon: Icon, color, subtext }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex items-start space-x-3">
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${color}`}>
        <Icon className="w-4 h-4" />
      </div>
      <div className="min-w-0">
        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{label}</p>
        <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{value}</p>
        {subtext && <p className="text-[10px] text-slate-400 mt-0.5">{subtext}</p>}
      </div>
    </div>
  );
}

export default function AccountsDashboard() {
  const { user } = useAuth();
  const isStaff = user?.role === 'accounts_staff';

  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({
    sessionId: '',
    classId: '',
    sectionId: '',
    fromDate: '',
    toDate: '',
    status: '',
    paymentMethod: '',
  });

  const loadStats = async (activeFilters = filters) => {
    try {
      setLoading(true);
      setError('');
      const params = {};
      Object.entries(activeFilters).forEach(([k, v]) => {
        if (v) params[k] = v;
      });
      const r = await api.get('/accounts/dashboard/stats', { params });
      if (r.data.success) setStats(r.data.data);
      else setError(r.data.message);
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFilterChange = (e) => {
    const { name, value } = e.target;
    setFilters((f) => ({
      ...f,
      [name]: value,
      ...(name === 'classId' ? { sectionId: '' } : {}),
    }));
  };

  const resetFilters = () => {
    const cleared = {
      sessionId: '',
      classId: '',
      sectionId: '',
      fromDate: '',
      toDate: '',
      status: '',
      paymentMethod: '',
    };
    setFilters(cleared);
    loadStats(cleared);
  };

  if (loading && !stats) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600" />
      </div>
    );
  }

  const filterOpts = stats?.filterOptions || { sessions: [], classes: [], sections: [] };
  const availableSections = filters.classId
    ? (filterOpts.sections || []).filter((s) => String(s.classId) === String(filters.classId))
    : filterOpts.sections || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Accounts & Finance Dashboard</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Financial Year {stats?.financialYear} &mdash; Live database aggregations
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <Link to="fee-collection" className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold">
            Collect Fee
          </Link>
          <Link to="reports" className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-medium">
            Reports
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1 font-semibold text-slate-500">
          <Filter className="w-3.5 h-3.5" /> Filters:
        </span>
        <select name="sessionId" value={filters.sessionId} onChange={handleFilterChange} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
          <option value="">All Sessions</option>
          {filterOpts.sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select name="classId" value={filters.classId} onChange={handleFilterChange} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
          <option value="">All Classes</option>
          {filterOpts.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select name="sectionId" value={filters.sectionId} onChange={handleFilterChange} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
          <option value="">All Sections</option>
          {availableSections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select name="status" value={filters.status} onChange={handleFilterChange} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
          <option value="">All Fee Status</option>
          {['PAID', 'PARTIAL', 'PENDING', 'OVERDUE'].map((st) => <option key={st} value={st}>{st}</option>)}
        </select>
        <select name="paymentMethod" value={filters.paymentMethod} onChange={handleFilterChange} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
          <option value="">All Payment Modes</option>
          {['cash', 'upi', 'bank_transfer', 'cheque', 'razorpay', 'other'].map((pm) => <option key={pm} value={pm}>{pm.replace('_', ' ')}</option>)}
        </select>
        <input type="date" name="fromDate" value={filters.fromDate} onChange={handleFilterChange} className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
        <input type="date" name="toDate" value={filters.toDate} onChange={handleFilterChange} className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
        <button onClick={() => loadStats(filters)} className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold">Apply</button>
        <button onClick={resetFilters} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">Reset</button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">{error}</div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <StatCard label="Total Fee Demand" value={fmt(stats?.totalFeeDemand)} icon={TrendingUp} color="bg-slate-100 text-slate-700" />
        <StatCard label="Total Fee Collected" value={fmt(stats?.totalFeeCollection)} icon={IndianRupee} color="bg-emerald-50 text-emerald-600" />
        <StatCard label="Outstanding Fees" value={fmt(stats?.totalPendingFees)} icon={AlertCircle} color="bg-amber-50 text-amber-600" subtext={`${stats?.totalStudentsWithPendingFees ?? 0} student(s)`} />
        <StatCard label="Overdue Fees" value={fmt(stats?.overdueFees)} icon={Clock} color="bg-rose-50 text-rose-600" />
        <StatCard label="Today's Collection" value={fmt(stats?.todayCollection)} icon={Calendar} color="bg-teal-50 text-teal-600" />
        <StatCard label="Monthly Collection" value={fmt(stats?.monthlyCollection)} icon={Calendar} color="bg-indigo-50 text-indigo-600" />
        <StatCard label="Total Expenses" value={fmt(stats?.totalExpenses)} icon={TrendingDown} color="bg-rose-50 text-rose-600" subtext={`This month: ${fmt(stats?.monthlyExpenses)}`} />
        {!isStaff && (
          <StatCard label="Salary Paid" value={fmt(stats?.totalSalariesPaid)} icon={Users} color="bg-purple-50 text-purple-600" subtext={`This month: ${fmt(stats?.monthlySalariesPaid)}`} />
        )}
        <StatCard label="Net Financial Position" value={fmt(stats?.netFinancialPosition)} icon={Wallet} color="bg-emerald-50 text-emerald-700" />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2 mb-4">
            <BarChart3 className="w-4 h-4 text-teal-600" />
            Monthly Collection vs Expense
          </h2>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={stats?.monthlyChart || []} margin={{ top: 5, right: 5, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="month" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip formatter={(v) => fmt(v)} />
              <Legend />
              <Bar dataKey="income" name="Collection" fill="#10b981" radius={[3, 3, 0, 0]} />
              <Bar dataKey="expense" name="Expenses" fill="#f43f5e" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-4">
            Collection vs Outstanding Breakdown
          </h2>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={stats?.collectionVsOutstanding || []} margin={{ top: 5, right: 5, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip formatter={(v) => fmt(v)} />
              <Bar dataKey="amount" name="Amount" fill="#0d9488" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Breakdowns: Class-wise, Payment Method, Expense Category */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Class-wise Fee Collection</h2>
          {(stats?.classWiseCollection || []).length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No class fee data.</p>
          ) : (
            <table className="w-full text-xs">
              <thead className="text-slate-500 border-b">
                <tr>
                  <th className="py-1.5 text-left">Class</th>
                  <th className="py-1.5 text-right">Collected</th>
                  <th className="py-1.5 text-right">Pending</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {stats.classWiseCollection.map((c) => (
                  <tr key={c.classId}>
                    <td className="py-1.5 font-medium">{c.className}</td>
                    <td className="py-1.5 text-right text-emerald-600 font-semibold">{fmt(c.collected)}</td>
                    <td className="py-1.5 text-right text-rose-600">{fmt(c.pending)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Payment Mode Breakdown</h2>
          {(stats?.paymentMethodBreakdown || []).length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No completed payments.</p>
          ) : (
            <table className="w-full text-xs">
              <thead className="text-slate-500 border-b">
                <tr>
                  <th className="py-1.5 text-left">Method</th>
                  <th className="py-1.5 text-right">Count</th>
                  <th className="py-1.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {stats.paymentMethodBreakdown.map((m) => (
                  <tr key={m.method}>
                    <td className="py-1.5 capitalize font-medium">{String(m.method).replace('_', ' ')}</td>
                    <td className="py-1.5 text-right">{m.count}</td>
                    <td className="py-1.5 text-right font-semibold">{fmt(m.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Expense Categories</h2>
          {(stats?.expenseCategoryBreakdown || []).length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No expenses recorded.</p>
          ) : (
            <table className="w-full text-xs">
              <thead className="text-slate-500 border-b">
                <tr>
                  <th className="py-1.5 text-left">Category</th>
                  <th className="py-1.5 text-right">Entries</th>
                  <th className="py-1.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {stats.expenseCategoryBreakdown.map((ec) => (
                  <tr key={ec.category}>
                    <td className="py-1.5 font-medium">{ec.category}</td>
                    <td className="py-1.5 text-right">{ec.count}</td>
                    <td className="py-1.5 text-right font-semibold text-rose-600">{fmt(ec.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Tables Row: Recent Payments, Pending Dues, Recent Expenses */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Recent Payments</h2>
            <Link to="fee-collection" className="text-xs text-teal-600 hover:underline flex items-center gap-1">
              Collect <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="space-y-2">
            {(stats?.recentPayments || []).slice(0, 6).map((p) => (
              <div key={p.id} className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0 text-xs">
                <div>
                  <p className="font-medium">{p.studentName}</p>
                  <p className="text-[10px] text-slate-400">{p.receiptNumber} &bull; {p.paymentDate}</p>
                </div>
                <span className="font-bold text-emerald-600">{fmt(p.amount)}</span>
              </div>
            ))}
            {(!stats?.recentPayments || stats.recentPayments.length === 0) && (
              <p className="text-xs text-slate-400 text-center py-4">No payments recorded yet.</p>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Pending Dues</h2>
            <Link to="student-fees" className="text-xs text-teal-600 hover:underline flex items-center gap-1">
              View all <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="space-y-2">
            {(stats?.pendingDues || []).slice(0, 6).map((f) => (
              <div key={f.id} className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0 text-xs">
                <div>
                  <p className="font-medium">{f.studentName}</p>
                  <p className="text-[10px] text-slate-400">{f.studentEnrollment} &bull; {f.status}</p>
                </div>
                <span className="font-bold text-rose-600">{fmt(f.pendingBalance)}</span>
              </div>
            ))}
            {(!stats?.pendingDues || stats.pendingDues.length === 0) && (
              <p className="text-xs text-slate-400 text-center py-4">No pending student dues.</p>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Recent Expenses</h2>
            <Link to="expenses" className="text-xs text-teal-600 hover:underline flex items-center gap-1">
              Manage <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="space-y-2">
            {(stats?.recentExpenses || []).slice(0, 6).map((ex) => (
              <div key={ex.id} className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0 text-xs">
                <div>
                  <p className="font-medium">{ex.title || ex.description || ex.category}</p>
                  <p className="text-[10px] text-slate-400">{ex.category} &bull; {ex.expenseDate}</p>
                </div>
                <span className="font-bold text-rose-600">{fmt(ex.amount)}</span>
              </div>
            ))}
            {(!stats?.recentExpenses || stats.recentExpenses.length === 0) && (
              <p className="text-xs text-slate-400 text-center py-4">No expenses recorded yet.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
