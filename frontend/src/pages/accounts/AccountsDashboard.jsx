import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  IndianRupee, TrendingUp, TrendingDown, AlertCircle, Users,
  Calendar, Wallet, BarChart3, Clock, ArrowRight
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import api from '../../services/api';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

function StatCard({ label, value, icon: Icon, color, subtext }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-start space-x-4">
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${color}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{label}</p>
        <p className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">{value}</p>
        {subtext && <p className="text-xs text-slate-400 mt-0.5">{subtext}</p>}
      </div>
    </div>
  );
}

export default function AccountsDashboard() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/accounts/dashboard/stats')
      .then(r => { if (r.data.success) setStats(r.data.data); else setError(r.data.message); })
      .catch(e => setError(e.response?.data?.message || e.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600" />
    </div>
  );
  if (error) return (
    <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 text-sm">
      {error}
    </div>
  );

  const paymentMethodColors = {
    cash: '#10b981', upi: '#6366f1', bank_transfer: '#3b82f6', cheque: '#f59e0b', other: '#8b5cf6'
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Accounts Dashboard</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Financial year: {stats?.financialYear} — Live data from database
        </p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Fee Collection" value={fmt(stats?.totalFeeCollection)} icon={IndianRupee}
          color="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400" />
        <StatCard label="Total Pending Fees" value={fmt(stats?.totalPendingFees)} icon={AlertCircle}
          color="bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400" />
        <StatCard label="Total Outstanding" value={fmt(stats?.totalOutstanding)} icon={TrendingUp}
          color="bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400" />
        <StatCard label="Total Expenses" value={fmt(stats?.totalExpenses)} icon={TrendingDown}
          color="bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Today's Collection" value={fmt(stats?.todayCollection)} icon={Clock}
          color="bg-teal-50 dark:bg-teal-950/40 text-teal-600 dark:text-teal-400" />
        <StatCard label="Monthly Collection" value={fmt(stats?.monthlyCollection)} icon={Calendar}
          color="bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400"
          subtext={`Expenses: ${fmt(stats?.monthlyExpenses)}`} />
        <StatCard label="FY Collection" value={fmt(stats?.financialYearCollection)} icon={Wallet}
          color="bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400" />
        <StatCard label="Students with Pending Fees" value={stats?.totalStudentsWithPendingFees ?? 0} icon={Users}
          color="bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400" />
      </div>

      {/* Chart + Recent */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Monthly Income vs Expense Chart */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-teal-600" />
              Monthly Income vs Expense
            </h2>
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={stats?.monthlyChart || []} margin={{ top: 5, right: 5, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="month" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} tickFormatter={v => `₹${(v / 1000).toFixed(0)}k`} />
              <Tooltip formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`} />
              <Legend />
              <Bar dataKey="income" name="Income" fill="#10b981" radius={[3, 3, 0, 0]} />
              <Bar dataKey="expense" name="Expense" fill="#f43f5e" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Recent Payments */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Recent Fee Payments</h2>
            <Link to="/accounts/fee-collection" className="text-xs text-teal-600 dark:text-teal-400 hover:underline flex items-center gap-1">
              View all <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="space-y-2">
            {(stats?.recentPayments || []).slice(0, 6).map((p) => (
              <div key={p.id} className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
                <div>
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200">{p.studentName}</p>
                  <p className="text-[10px] text-slate-400">{p.receiptNumber} • {p.paymentDate}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">{fmt(p.amount)}</p>
                  <p className="text-[10px] text-slate-400 capitalize">{p.paymentMethod?.replace('_', ' ')}</p>
                </div>
              </div>
            ))}
            {(!stats?.recentPayments || stats.recentPayments.length === 0) && (
              <p className="text-xs text-slate-400 text-center py-4">No payments recorded yet.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
