import React from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  ClipboardList,
  FileCheck2,
  AlertTriangle,
  ArrowUpRight,
  Clock,
} from 'lucide-react';
import { useTeacherDashboardStats } from '../../hooks/index.mjs';
import { PageHeader, StatCard, Card } from '../../components/erp/ErpUI';

export default function TeacherDashboard() {
  const { data: stats, isLoading: loading, isError, error, refetch, isFetching } = useTeacherDashboardStats();

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div
          className="h-8 w-8 animate-spin rounded-full border-b-2"
          style={{ borderColor: 'var(--e-pine)' }}
          role="status"
          aria-label="Loading teacher dashboard"
        />
      </div>
    );
  }

  if (isError && !stats) {
    return (
      <div role="alert" className="erp-note erp-note-danger">
        <p>{error?.response?.data?.message || 'Unable to load the teacher dashboard. Please check your connection and try again.'}</p>
        <button type="button" className="erp-btn" onClick={() => refetch()} disabled={isFetching}>Retry</button>
      </div>
    );
  }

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
    <div className="space-y-6">
      <PageHeader
        folio="Faculty · Workspace"
        eyebrow="Teaching desk"
        title="Faculty desk & evaluation portal"
        description="Enter assessments for assigned classes, calculate term results, submit to administration, and propose student promotions."
        actions={
          <Link to="/teacher/marks-entry" className="erp-btn erp-btn-primary">
            <ClipboardList className="h-4 w-4" />
            Open marks entry sheet
          </Link>
        }
      />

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
