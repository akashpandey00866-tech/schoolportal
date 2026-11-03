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
  FileCheck2,
  Award,
  AlertCircle
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchDashboardStats = async () => {
    try {
      setLoading(true);
      const res = await api.get('/dashboard/stats');
      if (res.data.success) {
        setStats(res.data.data);
      }
    } catch (err) {
      setError('Failed to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardStats();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  const statCards = [
    { title: 'Total Students', value: stats?.totalStudents ?? 0, icon: GraduationCap, color: 'text-blue-600', bg: 'bg-blue-50 dark:bg-blue-950/40', link: '/admin/students' },
    { title: 'Total Teachers', value: stats?.totalTeachers ?? 0, icon: Users, color: 'text-indigo-600', bg: 'bg-indigo-50 dark:bg-indigo-950/40', link: '/admin/teachers' },
    { title: 'Classes & Sections', value: `${stats?.totalClasses ?? 0} / ${stats?.totalSections ?? 0}`, icon: Building2, color: 'text-purple-600', bg: 'bg-purple-50 dark:bg-purple-950/40', link: '/admin/classes' },
    { title: 'Active Session', value: stats?.activeAcademicSession || 'None', icon: Calendar, color: 'text-emerald-600', bg: 'bg-emerald-50 dark:bg-emerald-950/40', link: '/admin/sessions' },
    { title: 'Pending Verification', value: stats?.resultsPendingVerification ?? 0, icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50 dark:bg-amber-950/40', link: '/admin/publication' },
    { title: 'Verified (Ready)', value: stats?.verifiedResults ?? 0, icon: CheckCircle2, color: 'text-cyan-600', bg: 'bg-cyan-50 dark:bg-cyan-950/40', link: '/admin/publication' },
    { title: 'Published Results', value: stats?.publishedResults ?? 0, icon: Award, color: 'text-emerald-600', bg: 'bg-emerald-50 dark:bg-emerald-950/40', link: '/admin/results' },
    { title: 'Pending Promotions', value: stats?.pendingPromotionRequests ?? 0, icon: ArrowUpRight, color: 'text-rose-600', bg: 'bg-rose-50 dark:bg-rose-950/40', link: '/admin/promotions' },
  ];

  // Distribution chart data
  const chartData = [
    { name: 'Draft', count: stats?.resultsPendingVerification ? Math.max(stats.resultsPendingVerification - 2, 0) : 1 },
    { name: 'Submitted', count: stats?.resultsPendingVerification ?? 0 },
    { name: 'Verified', count: stats?.verifiedResults ?? 0 },
    { name: 'Published', count: stats?.publishedResults ?? 0 },
    { name: 'Rejected', count: stats?.rejectedResults ?? 0 },
  ];

  return (
    <div className="space-y-6">
      {/* Page Title & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Admin Master Dashboard
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Real-time school performance, examination records, and verification overview
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/admin/publication"
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition"
          >
            <Award className="w-3.5 h-3.5" />
            <span>Result Publication Hub</span>
          </Link>
          <Link
            to="/admin/students"
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-750 transition"
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Manage Students</span>
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center space-x-2">
          <AlertCircle className="w-4 h-4" />
          <span>{error}</span>
        </div>
      )}

      {/* Dynamic 8 Metric Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((card, index) => {
          const Icon = card.icon;
          return (
            <Link
              key={index}
              to={card.link}
              className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-xs hover:border-indigo-300 dark:hover:border-indigo-700 transition group block"
            >
              <div className="flex items-center justify-between">
                <div className={`p-2.5 rounded-lg ${card.bg} ${card.color}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <ArrowUpRight className="w-4 h-4 text-slate-300 group-hover:text-indigo-500 transition" />
              </div>
              <p className="mt-3 text-xs font-medium text-slate-500 dark:text-slate-400">
                {card.title}
              </p>
              <h3 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
                {card.value}
              </h3>
            </Link>
          );
        })}
      </div>

      {/* Analytics Chart & Workflow Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center space-x-2">
                <TrendingUp className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>Result Workflow Distribution</span>
              </h2>
              <p className="text-xs text-slate-400">Class results by verification stage</p>
            </div>
            <Link to="/admin/results" className="text-xs font-medium text-indigo-600 hover:underline">
              View Detailed Table &rarr;
            </Link>
          </div>

          <div className="h-64 mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', color: '#f8fafc', fontSize: '12px' }}
                />
                <Bar dataKey="count" fill="#6366f1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Quick Review Center */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center space-x-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Administrative Review Center</span>
            </h2>

            <div className="space-y-3 mt-4 text-xs">
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/60">
                <p className="font-semibold text-amber-800 dark:text-amber-300">
                  {stats?.resultsPendingVerification || 0} Results Awaiting Verification
                </p>
                <p className="text-[11px] text-amber-700/80 dark:text-amber-400 mt-0.5">
                  Submitted by teachers and ready for verification review.
                </p>
                <Link
                  to="/admin/publication"
                  className="inline-block mt-2 font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Open Verification Queue &rarr;
                </Link>
              </div>

              <div className="p-3 rounded-lg bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200/60 dark:border-indigo-900/60">
                <p className="font-semibold text-indigo-800 dark:text-indigo-300">
                  {stats?.pendingPromotionRequests || 0} Pending Student Promotions
                </p>
                <p className="text-[11px] text-indigo-700/80 dark:text-indigo-400 mt-0.5">
                  Academic promotions requested by class teachers.
                </p>
                <Link
                  to="/admin/promotions"
                  className="inline-block mt-2 font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Review Promotion Requests &rarr;
                </Link>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400 flex items-center justify-between">
            <span>Primary Super Admin</span>
            <span className="font-mono text-slate-600 dark:text-slate-300">akashpandey00866@gmail.com</span>
          </div>
        </div>
      </div>
    </div>
  );
}
