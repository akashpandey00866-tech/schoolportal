import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import {
  GraduationCap,
  Users,
  Building2,
  Calendar,
  Clock,
  CheckCircle2,
  ArrowUpRight,
  ShieldCheck,
  TrendingUp,
  Award,
  AlertCircle,
  Wallet,
  Filter,
  History
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({
    sessionId: '',
    classId: '',
    sectionId: '',
    fromDate: '',
    toDate: '',
  });

  const fetchDashboardStats = async (activeFilters = filters) => {
    try {
      setLoading(true);
      setError('');
      const params = {};
      Object.entries(activeFilters).forEach(([k, v]) => {
        if (v) params[k] = v;
      });
      const res = await api.get('/dashboard/stats', { params });
      if (res.data.success) {
        setStats(res.data.data);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardStats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFilterChange = (e) => {
    const { name, value } = e.target;
    setFilters((prev) => ({
      ...prev,
      [name]: value,
      ...(name === 'classId' ? { sectionId: '' } : {}),
    }));
  };

  const resetFilters = () => {
    const cleared = { sessionId: '', classId: '', sectionId: '', fromDate: '', toDate: '' };
    setFilters(cleared);
    fetchDashboardStats(cleared);
  };

  if (loading && !stats) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  const statCards = [
    {
      title: 'Students (Active / Total)',
      value: `${stats?.activeStudents ?? 0} / ${stats?.totalStudents ?? 0}`,
      icon: GraduationCap,
      color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40',
      link: '/admin/students',
    },
    {
      title: 'Active Teachers',
      value: stats?.totalTeachers ?? 0,
      icon: Users,
      color: 'text-slate-700 bg-slate-100 dark:bg-slate-800 dark:text-slate-300',
      link: '/admin/teachers',
    },
    {
      title: 'Classes & Sections',
      value: `${stats?.totalClasses ?? 0} / ${stats?.totalSections ?? 0}`,
      icon: Building2,
      color: 'text-slate-700 bg-slate-100 dark:bg-slate-800 dark:text-slate-300',
      link: '/admin/classes',
    },
    {
      title: 'Active Session',
      value: stats?.activeAcademicSession || 'None',
      icon: Calendar,
      color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
      link: '/admin/sessions',
    },
    {
      title: 'Pending Verification',
      value: stats?.resultsPendingVerification ?? 0,
      icon: Clock,
      color: 'text-amber-600 bg-amber-50 dark:bg-amber-950/40',
      link: '/admin/publication',
    },
    {
      title: 'Verified Results',
      value: stats?.verifiedResults ?? 0,
      icon: CheckCircle2,
      color: 'text-blue-600 bg-blue-50 dark:bg-blue-950/40',
      link: '/admin/publication',
    },
    {
      title: 'Published Results',
      value: stats?.publishedResults ?? 0,
      icon: Award,
      color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
      link: '/admin/results',
    },
    {
      title: 'Pending Promotions',
      value: stats?.pendingPromotionRequests ?? 0,
      icon: ArrowUpRight,
      color: 'text-rose-600 bg-rose-50 dark:bg-rose-950/40',
      link: '/admin/promotions',
    },
  ];

  const chartData = [
    { name: 'Draft', count: stats?.draftResults ?? 0 },
    { name: 'Submitted', count: stats?.resultsPendingVerification ?? 0 },
    { name: 'Verified', count: stats?.verifiedResults ?? 0 },
    { name: 'Published', count: stats?.publishedResults ?? 0 },
    { name: 'Rejected', count: stats?.rejectedResults ?? 0 },
  ];

  const academic = stats?.academicAnalytics || {};
  const fin = stats?.financialSummary || {};
  const filterOpts = stats?.filterOptions || { sessions: [], classes: [], sections: [] };
  const availableSections = filters.classId
    ? (filterOpts.sections || []).filter((s) => String(s.classId) === String(filters.classId))
    : filterOpts.sections || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Admin Master Dashboard
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Live school overview, academic analytics, financial health, and operational activity
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/admin/publication"
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition"
          >
            <Award className="w-3.5 h-3.5" />
            <span>Result Publication</span>
          </Link>
          <Link
            to="/admin/students"
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 transition"
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Students</span>
          </Link>
          <Link
            to="/admin/accounts"
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 transition"
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>Accounts</span>
          </Link>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2.5 text-xs">
        <span className="inline-flex items-center gap-1 font-semibold text-slate-500">
          <Filter className="w-3.5 h-3.5" /> Filters:
        </span>
        <select
          name="sessionId"
          value={filters.sessionId}
          onChange={handleFilterChange}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        >
          <option value="">All Sessions</option>
          {(filterOpts.sessions || []).map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <select
          name="classId"
          value={filters.classId}
          onChange={handleFilterChange}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        >
          <option value="">All Classes</option>
          {(filterOpts.classes || []).map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select
          name="sectionId"
          value={filters.sectionId}
          onChange={handleFilterChange}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        >
          <option value="">All Sections</option>
          {availableSections.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <input
          type="date"
          name="fromDate"
          value={filters.fromDate}
          onChange={handleFilterChange}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
        <input
          type="date"
          name="toDate"
          value={filters.toDate}
          onChange={handleFilterChange}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
        <button
          onClick={() => fetchDashboardStats(filters)}
          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
        >
          Apply
        </button>
        <button
          onClick={resetFilters}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
        >
          Reset
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center space-x-2">
          <AlertCircle className="w-4 h-4" />
          <span>{error}</span>
        </div>
      )}

      {/* A. School Overview KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {statCards.map((card, index) => {
          const Icon = card.icon;
          return (
            <Link
              key={index}
              to={card.link}
              className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 transition group block"
            >
              <div className="flex items-center justify-between">
                <div className={`p-2 rounded-lg ${card.color}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <ArrowUpRight className="w-4 h-4 text-slate-300 group-hover:text-indigo-500 transition" />
              </div>
              <p className="mt-3 text-xs font-medium text-slate-500 dark:text-slate-400">{card.title}</p>
              <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">{card.value}</h3>
            </Link>
          );
        })}
      </div>

      {/* C. Financial Overview Strip */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Wallet className="w-4 h-4 text-teal-600" /> Financial Overview
            </h2>
            <p className="text-xs text-slate-400">Aggregated from Student Fees, Completed Payments, Expenses & Salaries</p>
          </div>
          <Link to="/admin/accounts/reports" className="text-xs font-medium text-indigo-600 hover:underline">
            Open Financial Reports &rarr;
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="p-3 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
            <p className="text-[11px] text-slate-500">Total Fee Demand</p>
            <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{fmt(fin.totalFeeDemand)}</p>
          </div>
          <div className="p-3 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
            <p className="text-[11px] text-slate-500">Collected ({fin.collectionPercentage ?? 0}%)</p>
            <p className="text-base font-bold text-emerald-600 mt-0.5">{fmt(fin.totalFeeCollected)}</p>
          </div>
          <div className="p-3 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
            <p className="text-[11px] text-slate-500">Outstanding Fees</p>
            <p className="text-base font-bold text-amber-600 mt-0.5">{fmt(fin.outstandingFees)}</p>
          </div>
          <div className="p-3 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
            <p className="text-[11px] text-slate-500">Overdue Fees</p>
            <p className="text-base font-bold text-rose-600 mt-0.5">{fmt(fin.overdueFees)}</p>
          </div>
          <div className="p-3 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
            <p className="text-[11px] text-slate-500">Expenses + Salaries</p>
            <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
              {fmt((fin.totalExpenses || 0) + (fin.totalSalariesPaid || 0))}
            </p>
          </div>
        </div>
      </div>

      {/* Charts Row: Result Workflow + Monthly Financial Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200/80 dark:border-slate-800">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-indigo-600" />
                <span>Result Workflow & Pass Rate</span>
              </h2>
              <p className="text-xs text-slate-400">
                Pass: <strong className="text-emerald-600">{academic.passPercentage ?? 0}%</strong> &bull; Fail:{' '}
                <strong className="text-rose-600">{academic.failPercentage ?? 0}%</strong> ({academic.evaluatedCount ?? 0} evaluated)
              </p>
            </div>
            <Link to="/admin/results" className="text-xs font-medium text-indigo-600 hover:underline">
              Results &rarr;
            </Link>
          </div>

          <div className="h-56 mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" name="Results" fill="#4f46e5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200/80 dark:border-slate-800">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Wallet className="w-4 h-4 text-teal-600" />
                <span>6-Month Collection vs Expense Trend</span>
              </h2>
              <p className="text-xs text-slate-400">Monthly cashflow from database transactions</p>
            </div>
            <Link to="/admin/accounts" className="text-xs font-medium text-indigo-600 hover:underline">
              Accounts &rarr;
            </Link>
          </div>

          <div className="h-56 mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={fin.monthlyFeeTrend || []} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} />
                <Tooltip formatter={(v) => fmt(v)} />
                <Legend />
                <Bar dataKey="collected" name="Fee Collected" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Operating Expenses" fill="#f43f5e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* B. Academic Performance Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-3">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Top-Performing Students</h2>
          {(academic.topPerformingStudents || []).length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No evaluated results available yet.</p>
          ) : (
            <table className="w-full text-xs">
              <thead className="text-slate-500 border-b border-slate-100 dark:border-slate-800 text-left">
                <tr>
                  <th className="py-2">Student</th>
                  <th className="py-2">Class</th>
                  <th className="py-2 text-right">Score %</th>
                  <th className="py-2 text-right">Grade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {academic.topPerformingStudents.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2 font-medium">{s.studentName} <span className="text-[10px] text-slate-400">({s.enrollmentNumber})</span></td>
                    <td className="py-2 text-slate-500">{s.className}</td>
                    <td className="py-2 text-right font-semibold text-emerald-600">{s.percentage}%</td>
                    <td className="py-2 text-right font-bold">{s.grade}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-3">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Students Requiring Attention</h2>
          {(academic.studentsRequiringAttention || []).length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No students flagged as failing or below threshold.</p>
          ) : (
            <table className="w-full text-xs">
              <thead className="text-slate-500 border-b border-slate-100 dark:border-slate-800 text-left">
                <tr>
                  <th className="py-2">Student</th>
                  <th className="py-2 text-right">Score %</th>
                  <th className="py-2 text-right">Failed Subjects</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {academic.studentsRequiringAttention.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2 font-medium">{s.studentName}</td>
                    <td className="py-2 text-right font-semibold text-rose-600">{s.percentage}%</td>
                    <td className="py-2 text-right">{s.failedSubjectCount}</td>
                    <td className="py-2 text-right font-bold text-rose-600">{s.overallStatus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* D. Operational Overview: Recent Payments, Recent Admissions & Audit Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Recent Admissions</h2>
            <Link to="/admin/students" className="text-xs text-indigo-600 hover:underline">All &rarr;</Link>
          </div>
          {(stats?.recentAdmissions || []).length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No admissions recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {stats.recentAdmissions.map((st) => (
                <div key={st.id} className="py-2 flex items-center justify-between">
                  <div>
                    <p className="font-medium text-slate-800 dark:text-slate-200">{st.fullName}</p>
                    <p className="text-[10px] text-slate-400">{st.enrollmentNumber} &bull; {st.className}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-semibold uppercase">{st.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Recent Fee Payments</h2>
            <Link to="/admin/accounts/receipts" className="text-xs text-indigo-600 hover:underline">Receipts &rarr;</Link>
          </div>
          {(fin.recentPayments || []).length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No recent payments.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {fin.recentPayments.map((p) => (
                <div key={p.id} className="py-2 flex items-center justify-between">
                  <div>
                    <p className="font-medium text-slate-800 dark:text-slate-200">{p.studentName}</p>
                    <p className="text-[10px] text-slate-400">{p.receiptNumber} &bull; {p.paymentDate}</p>
                  </div>
                  <span className="font-semibold text-emerald-600">{fmt(p.amount)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <History className="w-4 h-4 text-indigo-600" /> Recent Audit Activity
            </h2>
            <Link to="/admin/audit-logs" className="text-xs text-indigo-600 hover:underline">Audit Logs &rarr;</Link>
          </div>
          {(stats?.recentAuditActivity || []).length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No audit events logged yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {stats.recentAuditActivity.slice(0, 5).map((a) => (
                <div key={a.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-indigo-600 truncate">{a.action}</p>
                    <p className="text-[10px] text-slate-400 truncate">{a.actorName || a.actorEmail || 'System'} &bull; {a.module || a.resource}</p>
                  </div>
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {a.timestamp || a.createdAt ? new Date(a.timestamp || a.createdAt).toLocaleDateString('en-GB') : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Review Center Summary */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>
            <strong>{stats?.resultsPendingVerification || 0}</strong> result(s) awaiting verification &bull;{' '}
            <strong>{stats?.pendingPromotionRequests || 0}</strong> pending promotion request(s)
          </span>
        </div>
        <span className="text-[11px] text-slate-400 font-mono">Primary Owner: akashpandey00866@gmail.com</span>
      </div>
    </div>
  );
}
