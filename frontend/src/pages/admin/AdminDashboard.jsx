import React, { useState } from 'react';
import { Link } from 'react-router-dom';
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
import { useAdminDashboardStats } from '../../hooks/index.mjs';
import {
  PageHeader,
  Card,
  CardHeader,
  StatCard,
  EmptyState,
  InlineError,
  Badge,
} from '../../components/erp/ErpUI';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

const AXIS = 'var(--e-ink-muted)';
const GRID = 'var(--e-rule)';

const tooltipStyle = {
  background: 'var(--e-surface)',
  border: '1px solid var(--e-rule)',
  borderRadius: 8,
  fontSize: 12,
  color: 'var(--e-ink)',
};

export default function AdminDashboard() {
  const [filters, setFilters] = useState({
    sessionId: '',
    classId: '',
    sectionId: '',
    fromDate: '',
    toDate: '',
  });
  const [appliedFilters, setAppliedFilters] = useState(filters);
  const [filterError, setFilterError] = useState('');

  const { data: stats, isLoading: loading, error, refetch } = useAdminDashboardStats(appliedFilters);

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
    setAppliedFilters(cleared);
    setFilterError('');
  };

  const applyFilters = () => {
    if (filters.fromDate && filters.toDate && filters.fromDate > filters.toDate) {
      setFilterError('From date must be on or before to date.');
      return;
    }
    setFilterError('');
    if (JSON.stringify(filters) === JSON.stringify(appliedFilters)) refetch();
    else setAppliedFilters({ ...filters });
  };

  if (loading && !stats) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div
          className="h-8 w-8 animate-spin rounded-full border-b-2"
          style={{ borderColor: 'var(--e-pine)' }}
          role="status"
          aria-label="Loading dashboard"
        />
      </div>
    );
  }

  if (error && !stats) {
    return <InlineError>Unable to load dashboard. <button type="button" onClick={() => refetch()}>Retry</button></InlineError>;
  }

  const statCards = [
    {
      title: 'Students (active / total)',
      value: `${stats?.activeStudents ?? 0} / ${stats?.totalStudents ?? 0}`,
      icon: GraduationCap,
      accent: 'pine',
      link: '/admin/students',
    },
    {
      title: 'Active teachers',
      value: stats?.totalTeachers ?? 0,
      icon: Users,
      accent: 'muted',
      link: '/admin/teachers',
    },
    {
      title: 'Classes / sections',
      value: `${stats?.totalClasses ?? 0} / ${stats?.totalSections ?? 0}`,
      icon: Building2,
      accent: 'muted',
      link: '/admin/classes',
    },
    {
      title: 'Active session',
      value: stats?.activeAcademicSession || 'None',
      icon: Calendar,
      accent: 'positive',
      link: '/admin/sessions',
    },
    {
      title: 'Pending verification',
      value: stats?.resultsPendingVerification ?? 0,
      icon: Clock,
      accent: 'warning',
      link: '/admin/publication',
    },
    {
      title: 'Verified results',
      value: stats?.verifiedResults ?? 0,
      icon: CheckCircle2,
      accent: 'pine',
      link: '/admin/publication',
    },
    {
      title: 'Published results',
      value: stats?.publishedResults ?? 0,
      icon: Award,
      accent: 'brass',
      link: '/admin/results',
    },
    {
      title: 'Pending promotions',
      value: stats?.pendingPromotionRequests ?? 0,
      icon: ArrowUpRight,
      accent: 'negative',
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
    <div className="admin-dashboard space-y-6">
      {/* Mobile-only 3-column quick navigation cards (desktop keeps sidebar unchanged) */}
      <section aria-label="Admin quick modules" className="grid grid-cols-3 gap-2 lg:hidden">
        {[
          { label: 'Students', to: '/admin/students', icon: GraduationCap },
          { label: 'Teachers', to: '/admin/teachers', icon: Users },
          { label: 'Classes', to: '/admin/classes', icon: Building2 },
          { label: 'Subjects', to: '/admin/subjects', icon: TrendingUp },
          { label: 'Sessions', to: '/admin/sessions', icon: Clock },
          { label: 'Academic Year', to: '/admin/academic-year', icon: Calendar },
          { label: 'Attendance', to: '/admin/attendance', icon: Calendar },
          { label: 'Exams', to: '/admin/examinations', icon: CheckCircle2 },
          { label: 'Marks', to: '/admin/marks', icon: CheckCircle2 },
          { label: 'Results', to: '/admin/results', icon: Award },
          { label: 'Publication', to: '/admin/publication', icon: Award },
          { label: 'Promotions', to: '/admin/promotions', icon: ArrowUpRight },
          { label: 'Accounts', to: '/admin/accounts', icon: Wallet },
          { label: 'Users', to: '/admin/users', icon: ShieldCheck },
          { label: 'Settings', to: '/admin/settings', icon: TrendingUp },
          { label: 'Website Content', to: '/admin/public-website', icon: Building2 },
          { label: 'Website Design', to: '/admin/school-profile', icon: GraduationCap },
          { label: 'Audit Logs', to: '/admin/audit-logs', icon: History },
          { label: 'Activity', to: '/admin/activity', icon: AlertCircle },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.to} to={item.to} className="block h-full">
              <Card className="flex h-full flex-col items-center justify-center gap-1.5 p-2.5 text-center">
                <Icon className="h-4 w-4 shrink-0" style={{ color: 'var(--e-pine)' }} />
                <span className="text-[11px] font-semibold leading-tight" style={{ color: 'var(--e-ink)' }}>
                  {item.label}
                </span>
              </Card>
            </Link>
          );
        })}
      </section>

      <PageHeader
        folio="Administration · Overview"
        eyebrow="Master dashboard"
        title="School at a glance"
        description="Live enrolment, academic workflow, financial health, and the operational activity that needs your attention."
        actions={
          <>
            <Link to="/admin/publication" className="erp-btn erp-btn-primary">
              <Award className="h-3.5 w-3.5" />
              Result publication
            </Link>
            <Link to="/admin/students" className="erp-btn erp-btn-ghost">
              <GraduationCap className="h-3.5 w-3.5" />
              Students
            </Link>
            <Link to="/admin/accounts" className="erp-btn erp-btn-ghost">
              <Wallet className="h-3.5 w-3.5" />
              Accounts
            </Link>
          </>
        }
      />

      <Card padded>
        <div className="admin-dashboard__filters flex flex-wrap items-center gap-2.5">
          <span className="erp-inline-label inline-flex items-center gap-1.5">
            <Filter className="h-3.5 w-3.5" /> Filter
          </span>
          <select aria-label="Filter by session" name="sessionId" value={filters.sessionId} onChange={handleFilterChange} className="erp-input !w-auto">
            <option value="">All sessions</option>
            {(filterOpts.sessions || []).map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select aria-label="Filter by class" name="classId" value={filters.classId} onChange={handleFilterChange} className="erp-input !w-auto">
            <option value="">All classes</option>
            {(filterOpts.classes || []).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select aria-label="Filter by section" name="sectionId" value={filters.sectionId} onChange={handleFilterChange} className="erp-input !w-auto">
            <option value="">All sections</option>
            {availableSections.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <input type="date" name="fromDate" value={filters.fromDate} onChange={handleFilterChange} className="erp-input !w-auto" aria-label="From date" />
          <input type="date" name="toDate" value={filters.toDate} onChange={handleFilterChange} className="erp-input !w-auto" aria-label="To date" />
          <button onClick={applyFilters} className="erp-btn erp-btn-primary erp-btn-sm">Apply</button>
          <button onClick={resetFilters} className="erp-btn erp-btn-ghost erp-btn-sm">Reset</button>
        </div>
        {filterError && <p role="alert" className="mt-2 text-sm">{filterError}</p>}
        <p className="mt-2 text-xs" style={{ color: 'var(--e-ink-muted)' }}>Class, section and session filter students, results, fee balances, payments and promotions. Dates filter payments, expenses and paid salaries. Expenses, salaries and other school-wide figures are not filtered by class or section.</p>
      </Card>

      {error && (
        <InlineError>
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            {error.message || 'Failed to load dashboard'}
          </span>
        </InlineError>
      )}

      <section aria-label="School key figures" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {statCards.map((card) => (
          <StatCard
            key={card.title}
            label={card.title}
            value={card.value}
            icon={card.icon}
            accent={card.accent}
            to={card.link}
          />
        ))}
      </section>

      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Wallet className="h-4 w-4" style={{ color: 'var(--e-brass-ink)' }} /> Financial overview
            </span>
          }
          description="Fee demand and outstanding are current balances. Collected is completed payments in the selected date range. Expenses and paid salaries are school-wide; the two categories may overlap."
          actions={
            <Link to="/admin/accounts/reports" className="text-[11.5px] font-medium hover:underline" style={{ color: 'var(--e-brass-ink)' }}>
              Financial reports →
            </Link>
          }
        />
        <div className="grid grid-cols-2 gap-px sm:grid-cols-5" style={{ background: 'var(--e-rule)' }}>
          {[
            { label: 'Total fee demand', value: fmt(fin.totalFeeDemand), color: 'var(--e-ink)' },
            { label: 'Payments collected', value: fmt(fin.totalFeeCollected), color: 'var(--e-positive)' },
            { label: 'Outstanding fees', value: fmt(fin.outstandingFees), color: 'var(--e-warning)' },
            { label: 'Overdue fees', value: fmt(fin.overdueFees), color: 'var(--e-negative)' },
            { label: 'Expenses + salaries', value: fmt((fin.totalExpenses || 0) + (fin.totalSalariesPaid || 0)), color: 'var(--e-ink)' },
          ].map((item) => (
            <div key={item.label} className="px-4 py-3.5" style={{ background: 'var(--e-surface)' }}>
              <p className="erp-stat-label !normal-case !tracking-normal">{item.label}</p>
              <p className="mt-1 font-semibold tabular-nums" style={{ color: item.color }}>{item.value}</p>
            </div>
          ))}
        </div>
        <p className="px-4 py-2 text-xs" style={{ color: 'var(--e-ink-muted)' }}>Fee balances paid: {fin.collectionPercentage ?? 0}% of current fee demand (all dates).</p>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <TrendingUp className="h-4 w-4" style={{ color: 'var(--e-pine)' }} /> Result workflow &amp; pass rate
              </span>
            }
            description={
              <>
                Pass <strong style={{ color: 'var(--e-positive)' }}>{academic.passPercentage ?? 0}%</strong> · Fail{' '}
                <strong style={{ color: 'var(--e-negative)' }}>{academic.failPercentage ?? 0}%</strong> · {academic.evaluatedCount ?? 0} evaluated
              </>
            }
            actions={
              <Link to="/admin/results" className="text-[11.5px] font-medium hover:underline" style={{ color: 'var(--e-brass-ink)' }}>
                Results →
              </Link>
            }
          />
          <div className="h-56 px-2 pb-3 pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                <XAxis dataKey="name" stroke={AXIS} fontSize={11} tickLine={false} />
                <YAxis stroke={AXIS} fontSize={11} allowDecimals={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'var(--e-surface-2)' }} />
                <Bar dataKey="count" name="Results" fill="var(--e-pine)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <Wallet className="h-4 w-4" style={{ color: 'var(--e-brass-ink)' }} /> 6-month collection vs expense
              </span>
            }
            description="Completed payments and recorded operating expenses for the past six months; refunded or cancelled payments are excluded."
            actions={
              <Link to="/admin/accounts" className="text-[11.5px] font-medium hover:underline" style={{ color: 'var(--e-brass-ink)' }}>
                Accounts →
              </Link>
            }
          />
          <div className="h-56 px-2 pb-3 pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={fin.monthlyFeeTrend || []} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                <XAxis dataKey="month" stroke={AXIS} fontSize={11} tickLine={false} />
                <YAxis stroke={AXIS} fontSize={11} tickLine={false} />
                <Tooltip formatter={(v) => fmt(v)} contentStyle={tooltipStyle} cursor={{ fill: 'var(--e-surface-2)' }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="collected" name="Fee collected" fill="var(--e-positive)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Operating expenses" fill="var(--e-negative)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Top-performing students" description="Best evaluated results across the selected scope." />
          <div className="erp-table-wrap">
            {(academic.topPerformingStudents || []).length === 0 ? (
              <EmptyState title="No evaluated results yet">
                Top performers appear once marks have been evaluated.
              </EmptyState>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Class</th>
                    <th className="num">Score</th>
                    <th className="num">Grade</th>
                  </tr>
                </thead>
                <tbody>
                  {academic.topPerformingStudents.map((s) => (
                    <tr key={s.id}>
                      <td className="strong">
                        {s.studentName}{' '}
                        <span className="text-[10px] font-normal" style={{ color: 'var(--e-ink-muted)' }}>({s.enrollmentNumber})</span>
                      </td>
                      <td>{s.className}</td>
                      <td className="num font-semibold" style={{ color: 'var(--e-positive)' }}>{s.percentage}%</td>
                      <td className="num strong">{s.grade}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Students requiring attention" description="Flagged as failing or below the threshold." />
          <div className="erp-table-wrap">
            {(academic.studentsRequiringAttention || []).length === 0 ? (
              <EmptyState title="No students flagged">
                No failing or below-threshold results in this scope.
              </EmptyState>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th className="num">Score</th>
                    <th className="num">Failed subjects</th>
                    <th className="num">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {academic.studentsRequiringAttention.map((s) => (
                    <tr key={s.id}>
                      <td className="strong">{s.studentName}</td>
                      <td className="num font-semibold" style={{ color: 'var(--e-negative)' }}>{s.percentage}%</td>
                      <td className="num">{s.failedSubjectCount}</td>
                      <td className="num">
                        <Badge tone="negative">{s.overallStatus}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader
            title="Recent admissions"
            actions={<Link to="/admin/students" className="text-[11px] hover:underline" style={{ color: 'var(--e-brass-ink)' }}>All →</Link>}
          />
          <div className="px-4 pb-2">
            {(stats?.recentAdmissions || []).length === 0 ? (
              <EmptyState title="No admissions recorded" />
            ) : (
              <ul>
                {stats.recentAdmissions.map((st) => (
                  <li key={st.id} className="flex items-center justify-between gap-2 py-2" style={{ borderBottom: '1px solid var(--e-rule)' }}>
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-medium">{st.fullName}</p>
                      <p className="text-[10.5px]" style={{ color: 'var(--e-ink-muted)' }}>
                        {st.enrollmentNumber} · {st.className}
                      </p>
                    </div>
                    <Badge tone="positive">{st.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Recent fee payments"
            actions={<Link to="/admin/accounts/receipts" className="text-[11px] hover:underline" style={{ color: 'var(--e-brass-ink)' }}>Receipts →</Link>}
          />
          <div className="px-4 pb-2">
            {(fin.recentPayments || []).length === 0 ? (
              <EmptyState title="No recent payments" />
            ) : (
              <ul>
                {fin.recentPayments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 py-2" style={{ borderBottom: '1px solid var(--e-rule)' }}>
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-medium">{p.studentName}</p>
                      <p className="text-[10.5px]" style={{ color: 'var(--e-ink-muted)' }}>
                        {p.receiptNumber} · {p.paymentDate}
                      </p>
                    </div>
                    <span className="shrink-0 text-[12.5px] font-semibold tabular-nums" style={{ color: 'var(--e-positive)' }}>
                      {fmt(p.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-1.5">
                <History className="h-3.5 w-3.5" style={{ color: 'var(--e-brass-ink)' }} /> Recent audit activity
              </span>
            }
            actions={<Link to="/admin/audit-logs" className="text-[11px] hover:underline" style={{ color: 'var(--e-brass-ink)' }}>Audit logs →</Link>}
          />
          <div className="px-4 pb-2">
            {(stats?.recentAuditActivity || []).length === 0 ? (
              <EmptyState title="No audit events logged" />
            ) : (
              <ul>
                {stats.recentAuditActivity.slice(0, 5).map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 py-2" style={{ borderBottom: '1px solid var(--e-rule)' }}>
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[11px] font-semibold" style={{ color: 'var(--e-pine)' }}>{a.action}</p>
                      <p className="truncate text-[10.5px]" style={{ color: 'var(--e-ink-muted)' }}>
                        {a.actorName || a.actorEmail || 'System'} · {a.module || a.resource}
                      </p>
                    </div>
                    <span className="shrink-0 text-[10px] tabular-nums" style={{ color: 'var(--e-ink-muted)' }}>
                      {a.timestamp || a.createdAt ? new Date(a.timestamp || a.createdAt).toLocaleDateString('en-GB') : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      <Card padded>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className="grid h-8 w-8 place-items-center rounded-lg"
              style={{ background: 'var(--e-positive-soft)', color: 'var(--e-positive)' }}
            >
              <ShieldCheck className="h-4 w-4" />
            </span>
            <p className="text-[12.5px]" style={{ color: 'var(--e-ink-soft)' }}>
              <strong style={{ color: 'var(--e-ink)' }}>{stats?.resultsPendingVerification || 0}</strong> result(s) awaiting verification ·{' '}
              <strong style={{ color: 'var(--e-ink)' }}>{stats?.pendingPromotionRequests || 0}</strong> pending promotion request(s)
            </p>
          </div>
          <span className="erp-folio">Owner oversight</span>
        </div>
      </Card>
    </div>
  );
}
