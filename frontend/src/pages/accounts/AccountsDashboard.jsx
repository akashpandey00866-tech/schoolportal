import React, { useState } from 'react';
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
import { useAuth } from '../../context/AuthContext';
import { useAccountsDashboardStats } from '../../hooks/index.mjs';
import { PageHeader, Card, CardHeader, StatCard, EmptyState, InlineError } from '../../components/erp/ErpUI';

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

export default function AccountsDashboard() {
  const { user } = useAuth();
  const isStaff = user?.role === 'accounts_staff';

  const [filters, setFilters] = useState({
    sessionId: '',
    classId: '',
    sectionId: '',
    fromDate: '',
    toDate: '',
    status: '',
    paymentMethod: '',
  });

  const { data: stats, isLoading: loading, error, refetch } = useAccountsDashboardStats(filters);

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
  };

  const applyFilters = () => {
    refetch();
  };

  if (loading && !stats) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div
          className="h-8 w-8 animate-spin rounded-full border-b-2"
          style={{ borderColor: 'var(--e-pine)' }}
          role="status"
          aria-label="Loading accounts dashboard"
        />
      </div>
    );
  }

  const filterOpts = stats?.filterOptions || { sessions: [], classes: [], sections: [] };
  const availableSections = filters.classId
    ? (filterOpts.sections || []).filter((s) => String(s.classId) === String(filters.classId))
    : filterOpts.sections || [];

  const kpis = [
    { label: 'Total fee demand', value: fmt(stats?.totalFeeDemand), icon: TrendingUp, accent: 'muted' },
    { label: 'Total fee collected', value: fmt(stats?.totalFeeCollection), icon: IndianRupee, accent: 'positive' },
    {
      label: 'Outstanding fees',
      value: fmt(stats?.totalPendingFees),
      icon: AlertCircle,
      accent: 'warning',
      hint: `${stats?.totalStudentsWithPendingFees ?? 0} student(s)`,
    },
    { label: 'Overdue fees', value: fmt(stats?.overdueFees), icon: Clock, accent: 'negative' },
    { label: "Today's collection", value: fmt(stats?.todayCollection), icon: Calendar, accent: 'pine' },
    { label: 'Monthly collection', value: fmt(stats?.monthlyCollection), icon: Calendar, accent: 'pine' },
    {
      label: 'Total expenses',
      value: fmt(stats?.totalExpenses),
      icon: TrendingDown,
      accent: 'negative',
      hint: `This month: ${fmt(stats?.monthlyExpenses)}`,
    },
    ...(!isStaff
      ? [
          {
            label: 'Salary paid',
            value: fmt(stats?.totalSalariesPaid),
            icon: Users,
            accent: 'brass',
            hint: `This month: ${fmt(stats?.monthlySalariesPaid)}`,
          },
        ]
      : []),
    {
      label: 'Net financial position',
      value: fmt(stats?.netFinancialPosition),
      icon: Wallet,
      accent: 'positive',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        folio={`Accounts · Financial year ${stats?.financialYear ?? '—'}`}
        eyebrow="Finance overview"
        title={'Accounts & finance dashboard'}
        description="Live database aggregations for collection, outstanding dues, expenses and salaries across the selected scope."
        actions={
          <>
            <Link to="fee-collection" className="erp-btn erp-btn-primary">
              <IndianRupee className="h-3.5 w-3.5" />
              Collect fee
            </Link>
            <Link to="reports" className="erp-btn erp-btn-ghost">
              Reports
            </Link>
          </>
        }
      />

      <Card padded>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="erp-inline-label inline-flex items-center gap-1.5">
            <Filter className="h-3.5 w-3.5" /> Filter
          </span>
          <select name="sessionId" value={filters.sessionId} onChange={handleFilterChange} className="erp-input !w-auto">
            <option value="">All sessions</option>
            {filterOpts.sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select name="classId" value={filters.classId} onChange={handleFilterChange} className="erp-input !w-auto">
            <option value="">All classes</option>
            {filterOpts.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select name="sectionId" value={filters.sectionId} onChange={handleFilterChange} className="erp-input !w-auto">
            <option value="">All sections</option>
            {availableSections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select name="status" value={filters.status} onChange={handleFilterChange} className="erp-input !w-auto">
            <option value="">All fee status</option>
            {['PAID', 'PARTIAL', 'PENDING', 'OVERDUE'].map((st) => <option key={st} value={st}>{st}</option>)}
          </select>
          <select name="paymentMethod" value={filters.paymentMethod} onChange={handleFilterChange} className="erp-input !w-auto">
            <option value="">All payment modes</option>
            {['cash', 'upi', 'bank_transfer', 'cheque', 'razorpay', 'other'].map((pm) => (
              <option key={pm} value={pm}>{pm.replace('_', ' ')}</option>
            ))}
          </select>
          <input type="date" name="fromDate" value={filters.fromDate} onChange={handleFilterChange} className="erp-input !w-auto" aria-label="From date" />
          <input type="date" name="toDate" value={filters.toDate} onChange={handleFilterChange} className="erp-input !w-auto" aria-label="To date" />
          <button onClick={applyFilters} className="erp-btn erp-btn-primary erp-btn-sm">Apply</button>
          <button onClick={resetFilters} className="erp-btn erp-btn-ghost erp-btn-sm">Reset</button>
        </div>
      </Card>

      {error && (
        <InlineError>
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            {typeof error === 'string' ? error : error.message || 'Failed to load accounts dashboard'}
          </span>
        </InlineError>
      )}

      <section aria-label="Financial key figures" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {kpis.map((kpi) => (
          <StatCard
            key={kpi.label}
            label={kpi.label}
            value={kpi.value}
            icon={kpi.icon}
            accent={kpi.accent}
            hint={kpi.hint}
          />
        ))}
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <BarChart3 className="h-4 w-4" style={{ color: 'var(--e-pine)' }} /> Monthly collection vs expense
              </span>
            }
          />
          <div className="px-2 pb-3 pt-2">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={stats?.monthlyChart || []} margin={{ top: 5, right: 5, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                <XAxis dataKey="month" tick={{ fontSize: 10 }} stroke={AXIS} tickLine={false} />
                <YAxis tick={{ fontSize: 10 }} stroke={AXIS} tickLine={false} />
                <Tooltip formatter={(v) => fmt(v)} contentStyle={tooltipStyle} cursor={{ fill: 'var(--e-surface-2)' }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="income" name="Collection" fill="var(--e-positive)" radius={[3, 3, 0, 0]} />
                <Bar dataKey="expense" name="Expenses" fill="var(--e-negative)" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Collection vs outstanding breakdown" />
          <div className="px-2 pb-3 pt-2">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={stats?.collectionVsOutstanding || []} margin={{ top: 5, right: 5, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke={AXIS} tickLine={false} />
                <YAxis tick={{ fontSize: 10 }} stroke={AXIS} tickLine={false} />
                <Tooltip formatter={(v) => fmt(v)} contentStyle={tooltipStyle} cursor={{ fill: 'var(--e-surface-2)' }} />
                <Bar dataKey="amount" name="Amount" fill="var(--e-pine)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Class-wise fee collection" />
          <div className="erp-table-wrap">
            {(stats?.classWiseCollection || []).length === 0 ? (
              <EmptyState title="No class fee data" />
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Class</th>
                    <th className="num">Collected</th>
                    <th className="num">Pending</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.classWiseCollection.map((c) => (
                    <tr key={c.classId}>
                      <td className="strong">{c.className}</td>
                      <td className="num font-semibold" style={{ color: 'var(--e-positive)' }}>{fmt(c.collected)}</td>
                      <td className="num" style={{ color: 'var(--e-negative)' }}>{fmt(c.pending)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Payment mode breakdown" />
          <div className="erp-table-wrap">
            {(stats?.paymentMethodBreakdown || []).length === 0 ? (
              <EmptyState title="No completed payments" />
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Method</th>
                    <th className="num">Count</th>
                    <th className="num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.paymentMethodBreakdown.map((m) => (
                    <tr key={m.method}>
                      <td className="strong capitalize">{String(m.method).replace('_', ' ')}</td>
                      <td className="num">{m.count}</td>
                      <td className="num font-semibold">{fmt(m.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Expense categories" />
          <div className="erp-table-wrap">
            {(stats?.expenseCategoryBreakdown || []).length === 0 ? (
              <EmptyState title="No expenses recorded" />
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th className="num">Entries</th>
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.expenseCategoryBreakdown.map((ec) => (
                    <tr key={ec.category}>
                      <td className="strong">{ec.category}</td>
                      <td className="num">{ec.count}</td>
                      <td className="num font-semibold" style={{ color: 'var(--e-negative)' }}>{fmt(ec.amount)}</td>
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
            title="Recent payments"
            actions={
              <Link to="fee-collection" className="inline-flex items-center gap-1 text-[11px] hover:underline" style={{ color: 'var(--e-brass-ink)' }}>
                Collect <ArrowRight className="h-3 w-3" />
              </Link>
            }
          />
          <div className="px-4 pb-2">
            {(stats?.recentPayments || []).length === 0 ? (
              <EmptyState title="No payments recorded" />
            ) : (
              <ul>
                {stats.recentPayments.slice(0, 6).map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 py-2" style={{ borderBottom: '1px solid var(--e-rule)' }}>
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-medium">{p.studentName}</p>
                      <p className="text-[10.5px]" style={{ color: 'var(--e-ink-muted)' }}>{p.receiptNumber} · {p.paymentDate}</p>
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
            title="Pending dues"
            actions={
              <Link to="student-fees" className="inline-flex items-center gap-1 text-[11px] hover:underline" style={{ color: 'var(--e-brass-ink)' }}>
                View all <ArrowRight className="h-3 w-3" />
              </Link>
            }
          />
          <div className="px-4 pb-2">
            {(stats?.pendingDues || []).length === 0 ? (
              <EmptyState title="No pending student dues" />
            ) : (
              <ul>
                {stats.pendingDues.slice(0, 6).map((f) => (
                  <li key={f.id} className="flex items-center justify-between gap-2 py-2" style={{ borderBottom: '1px solid var(--e-rule)' }}>
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-medium">{f.studentName}</p>
                      <p className="text-[10.5px]" style={{ color: 'var(--e-ink-muted)' }}>{f.studentEnrollment} · {f.status}</p>
                    </div>
                    <span className="shrink-0 text-[12.5px] font-semibold tabular-nums" style={{ color: 'var(--e-negative)' }}>
                      {fmt(f.pendingBalance)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Recent expenses"
            actions={
              <Link to="expenses" className="inline-flex items-center gap-1 text-[11px] hover:underline" style={{ color: 'var(--e-brass-ink)' }}>
                Manage <ArrowRight className="h-3 w-3" />
              </Link>
            }
          />
          <div className="px-4 pb-2">
            {(stats?.recentExpenses || []).length === 0 ? (
              <EmptyState title="No expenses recorded" />
            ) : (
              <ul>
                {stats.recentExpenses.slice(0, 6).map((ex) => (
                  <li key={ex.id} className="flex items-center justify-between gap-2 py-2" style={{ borderBottom: '1px solid var(--e-rule)' }}>
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-medium">{ex.title || ex.description || ex.category}</p>
                      <p className="text-[10.5px]" style={{ color: 'var(--e-ink-muted)' }}>{ex.category} · {ex.expenseDate}</p>
                    </div>
                    <span className="shrink-0 text-[12.5px] font-semibold tabular-nums" style={{ color: 'var(--e-negative)' }}>
                      {fmt(ex.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
