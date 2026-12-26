import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  ClipboardList,
  FileCheck2,
  AlertTriangle,
  ArrowUpRight,
  Clock,
  Calendar,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTeacherDashboardStats } from '../../hooks/index.mjs';
import { Card, Badge } from '../../components/erp/ErpUI';

export default function TeacherDashboard() {
  const { user } = useAuth();
  const [profileOpen, setProfileOpen] = useState(false);
  const { data: stats, isLoading: loading, isError, error, refetch, isFetching } = useTeacherDashboardStats();

  const displayName = user?.fullName || user?.name || 'Teacher';
  const firstName = String(displayName).trim().split(/\s+/)[0] || 'Teacher';
  const initials =
    String(displayName)
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'TR';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const statCards = [
    { title: 'Assigned classes', value: stats?.assignedClassesCount ?? 0, icon: BookOpen, accent: 'pine', link: '/teacher/marks-entry' },
    { title: 'Assigned students', value: stats?.assignedStudentsCount ?? 0, icon: FileCheck2, accent: 'positive', link: '/teacher/marks-entry' },
    { title: 'Submitted to admin', value: stats?.activeSessionName ? (stats.submittedResults ?? 0) : '—', icon: Clock, accent: 'warning', link: '/teacher/results' },
    { title: 'Rejected / needs fix', value: stats?.activeSessionName ? (stats.rejectedResults ?? 0) : '—', icon: AlertTriangle, accent: 'negative', link: '/teacher/results' },
  ];

  const quickActions = [
    {
      title: 'Tabular marks entry',
      body: 'Select a class cohort and record periodic tests (ST1, ST2, ST3), practical marks, or absent status in a high-speed matrix.',
      to: '/teacher/marks-entry',
      cta: 'Enter marks',
      icon: ClipboardList,
      accent: 'var(--e-pine)',
      soft: 'var(--e-pine-soft)',
    },
    {
      title: 'Submission & review desk',
      body: 'Run automatic result calculations, review subject pass/fail ratios, and submit results to the principal for verification.',
      to: '/teacher/results',
      cta: 'Review class results',
      icon: FileCheck2,
      accent: 'var(--e-info)',
      soft: 'var(--e-info-soft)',
    },
    {
      title: 'Student promotion requests',
      body: 'Submit batch promotion requests for students who cleared annual examinations into subsequent grade levels.',
      to: '/teacher/promotions',
      cta: 'Request promotions',
      icon: ArrowUpRight,
      accent: 'var(--e-brass-ink)',
      soft: 'var(--e-brass-soft)',
    },
  ];

  return (
    <div className="max-w-5xl space-y-5">
      {isError && (
        <div
          className="flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs"
          style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)', color: 'var(--e-ink-muted)' }}
        >
          <span>{error?.response?.data?.message || 'Some summary stats could not be refreshed.'}</span>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="font-semibold underline"
            style={{ color: 'var(--e-pine)' }}
          >
            {isFetching ? 'Retrying…' : 'Retry'}
          </button>
        </div>
      )}

      {/* Compact Header Bar with Top-Right Round Profile Avatar */}
      <header
        className="flex items-center justify-between gap-3 rounded-xl border px-4 py-3.5 sm:px-5"
        style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }}
      >
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--e-ink-muted)' }}>
            Teacher Overview
          </p>
          <h1 className="erp-title truncate !text-[1.25rem] sm:!text-[1.4rem]">
            {greeting}, {firstName}
          </h1>
          <p className="mt-0.5 truncate text-xs" style={{ color: 'var(--e-ink-muted)' }}>
            {stats?.activeSessionName || 'Active Session'} · {stats?.assignedClassesCount ?? 0} Classes · {stats?.assignedStudentsCount ?? 0} Students
          </p>
        </div>
        <button
          type="button"
          onClick={() => setProfileOpen(true)}
          aria-label="Open teacher profile"
          className="group relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition hover:ring-2 hover:ring-emerald-500/40"
          style={{ background: 'var(--e-pine)', color: 'var(--e-on-pine)', borderColor: 'var(--e-rule)' }}
        >
          {user?.avatarUrl ? (
            <img src={user.avatarUrl} alt={displayName} className="h-full w-full rounded-full object-cover" />
          ) : (
            <span className="text-sm font-bold tracking-wide">{initials}</span>
          )}
        </button>
      </header>

      {/* Teacher Profile Modal */}
      {profileOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs" onClick={() => setProfileOpen(false)}>
          <div
            className="w-full max-w-md rounded-2xl border p-5 shadow-xl"
            style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div
                  className="grid h-14 w-14 shrink-0 place-items-center rounded-full text-base font-bold"
                  style={{ background: 'var(--e-pine)', color: 'var(--e-on-pine)' }}
                >
                  {initials}
                </div>
                <div className="min-w-0">
                  <h2 className="erp-title truncate !text-lg">{displayName}</h2>
                  <p className="truncate text-xs" style={{ color: 'var(--e-ink-muted)' }}>
                    {user?.email || '—'}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <Badge tone="neutral">Teacher</Badge>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                aria-label="Close profile"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <dl className="mt-5 grid grid-cols-2 gap-3 rounded-xl border p-3.5 text-xs" style={{ borderColor: 'var(--e-rule)' }}>
              {[
                ['Session', stats?.activeSessionName || '—'],
                ['Assigned Classes', stats?.assignedClassesCount ?? 0],
                ['Assigned Students', stats?.assignedStudentsCount ?? 0],
                ['Submitted Results', stats?.activeSessionName ? (stats.submittedResults ?? 0) : '—'],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[11px]" style={{ color: 'var(--e-ink-muted)' }}>{label}</dt>
                  <dd className="mt-0.5 font-semibold" style={{ color: 'var(--e-ink)' }}>{value}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <Link
                to="/teacher/attendance/mark"
                onClick={() => setProfileOpen(false)}
                className="rounded-lg border px-3 py-1.5 text-xs font-medium"
                style={{ borderColor: 'var(--e-rule)', color: 'var(--e-ink)' }}
              >
                Mark Attendance
              </Link>
              <Link
                to="/teacher/marks-entry"
                onClick={() => setProfileOpen(false)}
                className="rounded-lg border px-3 py-1.5 text-xs font-medium"
                style={{ borderColor: 'var(--e-rule)', color: 'var(--e-ink)' }}
              >
                Marks Entry
              </Link>
              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                className="rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white"
                style={{ background: 'var(--e-pine)' }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Compact 3-column horizontal KPI cards */}
      <section aria-label="Teacher overview" className="grid grid-cols-3 gap-2 sm:gap-3">
        <Card className="p-2.5 sm:p-4">
          <div className="flex items-center justify-between gap-1">
            <span className="erp-stat-label text-[10px] sm:text-xs">Classes</span>
            <BookOpen className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" style={{ color: 'var(--e-pine)' }} />
          </div>
          <p className="erp-stat-value text-xs sm:text-lg">{loading ? '…' : (stats?.assignedClassesCount ?? 0)}</p>
          <p className="mt-0.5 text-[10px] sm:text-[11px]" style={{ color: 'var(--e-ink-muted)' }}>
            {stats?.assignedStudentsCount ?? 0} students
          </p>
          <Link to="/teacher/attendance/mark" className="mt-2 inline-block text-[10px] sm:text-xs font-semibold hover:underline" style={{ color: 'var(--e-pine)' }}>
            Attendance →
          </Link>
        </Card>

        <Card className="p-2.5 sm:p-4">
          <div className="flex items-center justify-between gap-1">
            <span className="erp-stat-label text-[10px] sm:text-xs">Submitted</span>
            <Clock className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" style={{ color: 'var(--e-brass-ink)' }} />
          </div>
          <p className="erp-stat-value text-xs sm:text-lg">{loading ? '…' : (stats?.activeSessionName ? (stats.submittedResults ?? 0) : '—')}</p>
          <p className="mt-0.5 text-[10px] sm:text-[11px]" style={{ color: 'var(--e-ink-muted)' }}>
            To admin
          </p>
          <Link to="/teacher/results" className="mt-2 inline-block text-[10px] sm:text-xs font-semibold hover:underline" style={{ color: 'var(--e-pine)' }}>
            Results →
          </Link>
        </Card>

        <Card className="p-2.5 sm:p-4">
          <div className="flex items-center justify-between gap-1">
            <span className="erp-stat-label text-[10px] sm:text-xs">Needs Fix</span>
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" style={{ color: 'var(--e-warning)' }} />
          </div>
          <p className="erp-stat-value text-xs sm:text-lg">{loading ? '…' : (stats?.activeSessionName ? (stats.rejectedResults ?? 0) : '—')}</p>
          <p className="mt-0.5 text-[10px] sm:text-[11px]" style={{ color: 'var(--e-ink-muted)' }}>
            Rejected
          </p>
          <Link to="/teacher/marks-entry" className="mt-2 inline-block text-[10px] sm:text-xs font-semibold hover:underline" style={{ color: 'var(--e-pine)' }}>
            Marks →
          </Link>
        </Card>
      </section>

      {isError && <div role="alert" className="erp-note erp-note-danger">Could not refresh dashboard data. Showing previously loaded values. <button type="button" onClick={() => refetch()}>Retry</button></div>}
      {!stats?.activeSessionName && <div role="status" className="erp-note">No active academic session is configured. Result counts are unavailable; contact your administrator.</div>}

      {stats?.rejectedResults > 0 && (
        <div
          className="erp-note erp-note-danger items-start"
          role="alert"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold" style={{ color: 'var(--e-ink)' }}>
              Action required: {stats.rejectedResults} student result(s) rejected by admin
            </p>
            <p className="mt-1">
              Administration requested corrections on submitted evaluation records. Review the feedback, correct the marks, and resubmit.
            </p>
            <Link
              to="/teacher/results"
              className="mt-2 inline-block font-semibold underline underline-offset-2"
            >
              View rejected results &amp; feedback →
            </Link>
          </div>
        </div>
      )}

      <section aria-label="Teaching workload" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {statCards.map((c) => (
          <StatCard
            key={c.title}
            label={c.title}
            value={c.value}
            icon={c.icon}
            accent={c.accent}
            to={c.link}
          />
        ))}
      </section>

      <section aria-label="Quick actions" className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {quickActions.map((action) => {
          const Icon = action.icon;
          return (
            <Card key={action.title} className="flex flex-col justify-between">
              <div className="erp-card-body">
                <span
                  className="mb-3 grid h-9 w-9 place-items-center rounded-lg"
                  style={{ background: action.soft, color: action.accent }}
                  aria-hidden="true"
                >
                  <Icon className="h-4 w-4" />
                </span>
                <h2 className="erp-section-title !text-[13.5px]">{action.title}</h2>
                <p className="mt-1.5 text-[12px] leading-6" style={{ color: 'var(--e-ink-muted)' }}>
                  {action.body}
                </p>
              </div>
              <div className="px-[18px] pb-[18px]">
                <Link
                  to={action.to}
                  className="inline-flex items-center gap-1 text-[11.5px] font-semibold hover:underline"
                  style={{ color: action.accent }}
                >
                  {action.cta} <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
            </Card>
          );
        })}
      </section>
    </div>
  );
}
