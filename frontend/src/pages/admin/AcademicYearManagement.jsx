import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  ArrowUpRight,
  Wallet,
  GraduationCap,
  Archive,
  CheckCircle2,
  AlertTriangle,
  Clock,
} from 'lucide-react';
import { useSessions, usePromotions, useStudentFeesList } from '../../hooks/index.mjs';
import { PageHeader, Card, CardHeader, StatCard, Badge } from '../../components/erp/ErpUI';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export default function AcademicYearManagement() {
  const [confirmOpen, setConfirmOpen] = useState(false);

  const { data: sessionsRes } = useSessions();
  const { data: promotionsRes } = usePromotions();
  const { data: feesRes } = useStudentFeesList({ limit: 1000 });

  const sessions = Array.isArray(sessionsRes) ? sessionsRes : sessionsRes?.data || [];
  const promotions = Array.isArray(promotionsRes) ? promotionsRes : promotionsRes?.data || [];
  const fees = Array.isArray(feesRes) ? feesRes : feesRes?.data || [];

  const activeSession = sessions.find((s) => s.isActive) || null;
  const pendingPromotions = promotions.filter((p) => p.status === 'PENDING');
  const approvedPromotions = promotions.filter((p) => p.status === 'APPROVED');

  const currentSessionId = activeSession?._id || activeSession?.id;
  let previousPending = 0;
  let currentPending = 0;
  for (const f of fees) {
    const bal = Number(f.pendingBalance || 0);
    if (bal <= 0) continue;
    const fSessionId = typeof f.sessionId === 'object' ? (f.sessionId?._id || f.sessionId?.id) : f.sessionId;
    if (currentSessionId && String(fSessionId) === String(currentSessionId)) {
      currentPending += bal;
    } else {
      previousPending += bal;
    }
  }
  const totalOutstanding = previousPending + currentPending;

  const sections = [
    {
      title: '1. Session Management',
      description: 'Create a new academic year (e.g. 2027–28) and activate it when ready.',
      status: activeSession ? `Active: ${activeSession.name}` : 'No active session',
      to: '/admin/sessions',
      cta: 'Manage sessions',
      icon: Calendar,
    },
    {
      title: '2. Student Promotion',
      description: 'Bulk promotion, repeat class, and section assignment while preserving history.',
      status: `${pendingPromotions.length} pending request(s)`,
      to: '/admin/promotions',
      cta: 'Open promotions',
      icon: ArrowUpRight,
    },
    {
      title: '3. Pending Fees (Combined)',
      description: 'Track previous session dues alongside current session fees without overwriting records.',
      status: `Total due: ${fmt(totalOutstanding)}`,
      to: '/admin/accounts/student-fees',
      cta: 'View student fees',
      icon: Wallet,
    },
    {
      title: '4. New Admission',
      description: 'Admit new students into the active session, class, and section with unique enrollment IDs.',
      status: 'Session-scoped admission',
      to: '/admin/students',
      cta: 'Admit / manage students',
      icon: GraduationCap,
    },
    {
      title: '5. Academic Archive',
      description: 'Read-only access to past attendance, published marksheets, and fee receipts.',
      status: 'Preserved per session',
      to: '/admin/attendance/history',
      cta: 'View attendance archive',
      secondaryTo: '/admin/accounts/receipts',
      secondaryCta: 'Receipts',
      icon: Archive,
    },
  ];

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        folio="Administration · Academic Year"
        eyebrow="Academic Year Management"
        title="Session transition & archive hub"
        description="Safely manage academic sessions, student promotions, combined pending dues, new admissions, and historical archives without overwriting past data."
        actions={
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className="erp-btn erp-btn-primary"
          >
            <CheckCircle2 className="h-4 w-4" />
            Final Review
          </button>
        }
      />

      {/* Combined Summary Strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          label="Active Session"
          value={activeSession?.name || 'Not set'}
          icon={Calendar}
          accent="pine"
          to="/admin/sessions"
        />
        <StatCard
          label="Pending Promotions"
          value={pendingPromotions.length}
          icon={Clock}
          accent="warning"
          to="/admin/promotions"
        />
        <StatCard
          label="Previous Session Dues"
          value={fmt(previousPending)}
          icon={AlertTriangle}
          accent="negative"
          to="/admin/accounts/student-fees"
        />
        <StatCard
          label="Total Outstanding"
          value={fmt(totalOutstanding)}
          icon={Wallet}
          accent="positive"
          to="/admin/accounts/student-fees"
        />
      </section>

      {/* 5 Core Modules */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {sections.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.title} padded className="flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="grid h-9 w-9 place-items-center rounded-lg"
                    style={{ background: 'var(--e-pine-soft)', color: 'var(--e-pine)' }}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <Badge tone="neutral">{item.status}</Badge>
                </div>
                <h3 className="mt-3 text-sm font-semibold" style={{ color: 'var(--e-ink)' }}>
                  {item.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--e-ink-muted)' }}>
                  {item.description}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-2" style={{ borderTop: '1px solid var(--e-rule)' }}>
                <Link to={item.to} className="text-xs font-semibold hover:underline" style={{ color: 'var(--e-pine)' }}>
                  {item.cta} →
                </Link>
                {item.secondaryTo && (
                  <Link to={item.secondaryTo} className="ml-auto text-xs font-medium hover:underline" style={{ color: 'var(--e-ink-muted)' }}>
                    {item.secondaryCta} →
                  </Link>
                )}
              </div>
            </Card>
          );
        })}
      </section>

      {/* Promoted Students Tracker (Who moved from which class to which) */}
      <Card padded>
        <CardHeader
          title="Recent Student Promotions"
          subtitle="Track which student moved from which class to which class (old attendance & results stay archived; pending dues remain in total)."
          action={
            <Link to="/admin/promotions" className="text-xs font-semibold hover:underline" style={{ color: 'var(--e-pine)' }}>
              Manage all →
            </Link>
          }
        />
        {promotions.length === 0 ? (
          <p className="mt-3 text-xs" style={{ color: 'var(--e-ink-muted)' }}>
            No promotion records yet.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b text-[11px]" style={{ borderColor: 'var(--e-rule)', color: 'var(--e-ink-muted)' }}>
                  <th className="py-2 pr-3">Student</th>
                  <th className="py-2 pr-3">From Class</th>
                  <th className="py-2 pr-3">To Class</th>
                  <th className="py-2 pr-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--e-rule)' }}>
                {[...approvedPromotions, ...pendingPromotions].slice(0, 10).map((p) => {
                  const studentName = p.studentId?.fullName || p.studentName || 'Student';
                  const fromClass = p.fromClassId?.name || p.fromClassName || '—';
                  const toClass = p.toClassId?.name || p.toClassName || '—';
                  return (
                    <tr key={p._id || p.id}>
                      <td className="py-2 pr-3 font-medium" style={{ color: 'var(--e-ink)' }}>{studentName}</td>
                      <td className="py-2 pr-3" style={{ color: 'var(--e-ink-muted)' }}>{fromClass}</td>
                      <td className="py-2 pr-3 font-semibold" style={{ color: 'var(--e-pine)' }}>{toClass}</td>
                      <td className="py-2 pr-3">
                        <Badge tone={p.status === 'APPROVED' ? 'positive' : 'warning'}>{p.status}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* 6. Final Review Preview Modal */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setConfirmOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border p-5 shadow-xl"
            style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <CardHeader
              title="Final Review: Pre-Session Checklist"
              subtitle="Verify these items before activating a new academic session."
            />
            <dl className="mt-4 space-y-2.5 rounded-xl border p-3.5 text-xs" style={{ borderColor: 'var(--e-rule)' }}>
              <div className="flex justify-between gap-2">
                <dt style={{ color: 'var(--e-ink-muted)' }}>Current Active Session</dt>
                <dd className="font-semibold" style={{ color: 'var(--e-ink)' }}>{activeSession?.name || 'None'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt style={{ color: 'var(--e-ink-muted)' }}>Pending Promotion Requests</dt>
                <dd className="font-semibold" style={{ color: 'var(--e-ink)' }}>{pendingPromotions.length}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt style={{ color: 'var(--e-ink-muted)' }}>Previous Session Pending Dues</dt>
                <dd className="font-semibold text-rose-600">{fmt(previousPending)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt style={{ color: 'var(--e-ink-muted)' }}>Current Session Pending Dues</dt>
                <dd className="font-semibold" style={{ color: 'var(--e-ink)' }}>{fmt(currentPending)}</dd>
              </div>
              <div className="flex justify-between gap-2 border-t pt-2" style={{ borderColor: 'var(--e-rule)' }}>
                <dt className="font-semibold" style={{ color: 'var(--e-ink)' }}>Total Outstanding</dt>
                <dd className="font-bold" style={{ color: 'var(--e-pine)' }}>{fmt(totalOutstanding)}</dd>
              </div>
            </dl>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="rounded-lg border px-3.5 py-1.5 text-xs font-medium"
                style={{ borderColor: 'var(--e-rule)', color: 'var(--e-ink)' }}
              >
                Close
              </button>
              <Link
                to="/admin/sessions"
                onClick={() => setConfirmOpen(false)}
                className="rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white"
                style={{ background: 'var(--e-pine)' }}
              >
                Proceed to Session Activation →
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
