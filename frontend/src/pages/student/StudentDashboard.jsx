import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { useStudentDashboardStats, useMyStudentProfile, useStudentResults, useStudentAttendance, useNotifications, useSettings } from '../../hooks/index.mjs';
import { queryClient } from '../../queryClient.mjs';
import StatusBadge from '../../components/StatusBadge';
import { generateMarksheetPDF } from '../../services/pdfService';
import MarksheetModal from '../../components/MarksheetModal';
import {
  GraduationCap,
  Award,
  Download,
  Printer,
  Calendar,
  Eye,
  Wallet,
  CreditCard,
  Bell,
  ArrowRight,
  X,
  User
} from 'lucide-react';
import { Card, CardHeader, EmptyState, Badge, dataTone } from '../../components/erp/ErpUI';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export default function StudentDashboard({ view = 'overview' }) {
  const showOverview = view === 'overview';
  const showMarksheets = view === 'marksheets';
  const showNotifications = view === 'notifications';
  const { user } = useAuth();
  const [previewResult, setPreviewResult] = useState(null);
  const [readOverrides, setReadOverrides] = useState({});
  const [notificationActionError, setNotificationActionError] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);

  // Fetch data using React Query hooks
  const {
    data: dashboardData,
    isLoading: dashboardLoading,
    isError: dashboardError,
    refetch: refetchDashboard,
  } = useStudentDashboardStats();
  const { data: myProfile, isLoading: profileLoading, isError: profileError, error: profileErrorDetails, refetch: refetchProfile } = useMyStudentProfile();

  // Get profile from /api/students/me, dashboard data, or user context
  const profile = myProfile || dashboardData?.studentProfile || null;
  const studentId = profile?.id || user?.studentId || null;

  const { data: results, isLoading: resultsLoading, isError: resultsError, refetch: refetchResults } = useStudentResults(studentId);
  const { data: attendance, isLoading: attendanceLoading, isError: attendanceError, refetch: refetchAttendance } = useStudentAttendance(studentId);
  const { data: notifications, isLoading: notificationsLoading, isError: notificationsError, refetch: refetchNotifications } = useNotifications();
  const { data: schoolSettings } = useSettings();

  // Never block the entire dashboard on dashboardLoading if user is already authenticated
  const isLoading = !showNotifications && profileLoading && dashboardLoading && !studentId;

  const handleMarkNotificationRead = async (id) => {
    try {
      setNotificationActionError('');
      await api.patch(`/notifications/${id}/read`);
      setReadOverrides((prev) => ({ ...prev, [id]: true }));
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    } catch {
      setNotificationActionError('Could not mark the notification as read. Please try again.');
    }
  };

  const isRead = (n) => Boolean(n.isRead || readOverrides[n.id]);

  // Ensure arrays are never undefined
  const safeAttendance = attendance || [];
  const safeNotifications = notifications || [];
  const safeResults = results || [];

  const resultTime = (item) => {
    const value = Date.parse(item.publishedAt || item.createdAt || '');
    return Number.isNaN(value) ? 0 : value;
  };
  const latestResult = [...safeResults].sort((a, b) => resultTime(b) - resultTime(a))[0] || null;
  const isPass = latestResult?.overallStatus === 'PASS';
  const totalPayable = Number(dashboardData?.feeSummary?.totalPayable || 0);
  const totalPaid = Number(dashboardData?.feeSummary?.totalPaid || 0);
  const totalPending = Number(dashboardData?.feeSummary?.pendingBalance || 0);
  const presentDays = safeAttendance.filter((a) => ['PRESENT', 'LATE', 'HALF_DAY'].includes(a.status)).length;
  const attendancePct = safeAttendance.length > 0 ? ((presentDays / safeAttendance.length) * 100).toFixed(1) : null;
  const unreadCount = safeNotifications.filter((n) => !isRead(n)).length;

  const classLabel =
    profile?.className ||
    profile?.classIdObj?.name ||
    profile?.classId?.name ||
    (typeof profile?.currentClassId === 'string' ? profile.currentClassId.replace('class_', 'Class ') : '—');
  const sectionLabel =
    profile?.sectionName ||
    profile?.sectionIdObj?.name ||
    profile?.sectionId?.name ||
    (typeof profile?.currentSectionId === 'string' ? profile.currentSectionId.replace(/.*_/, '') : '—');
  const displayName = profile?.fullName || user?.fullName || user?.name || 'Student';
  const firstName = String(displayName).trim().split(/\s+/)[0] || 'Student';
  const initials =
    String(displayName)
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'ST';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div
          className="h-8 w-8 animate-spin rounded-full border-b-2"
          style={{ borderColor: 'var(--e-pine)' }}
          role="status"
          aria-label="Loading student dashboard"
        />
      </div>
    );
  }

  // Never replace the entire dashboard with an error screen if /dashboard/stats fails;
  // show an inline retry banner instead so Profile, Fees, Attendance, and Marksheets stay visible.
  if (!showNotifications && !studentId && !profileLoading && !dashboardLoading && profileErrorDetails?.response?.status === 404) {
    return (
      <div className="max-w-5xl">
        <Card>
          <EmptyState icon={GraduationCap} title="No student profile linked">
            This account does not have a student record attached, so there are no fees, attendance or
            marksheets to show. If this is unexpected, ask the administration to link your profile.
          </EmptyState>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-5xl space-y-5">
      {/* Subtle inline retry banner if /dashboard/stats failed */}
      {showOverview && dashboardError && (
        <div
          className="flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs"
          style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)', color: 'var(--e-ink-muted)' }}
        >
          <span>Some live summary stats could not be refreshed.</span>
          <button
            type="button"
            onClick={() => refetchDashboard()}
            className="font-semibold underline"
            style={{ color: 'var(--e-pine)' }}
          >
            Retry
          </button>
        </div>
      )}
      {showOverview && profileError && !profile && <div role="alert">Unable to load your student profile. <button type="button" onClick={() => refetchProfile()}>Retry</button></div>}

      {/* Compact Header Bar with Top-Right Round Profile Avatar */}
      {showOverview && <header
        className="flex items-center justify-between gap-3 rounded-xl border px-4 py-3.5 sm:px-5"
        style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }}
      >
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--e-ink-muted)' }}>
            Student Overview
          </p>
          <h1 className="erp-title truncate !text-[1.25rem] sm:!text-[1.4rem]">
            {greeting}, {firstName}
          </h1>
          <p className="mt-0.5 truncate text-xs" style={{ color: 'var(--e-ink-muted)' }}>
            {classLabel !== '—' ? `Class ${classLabel}` : 'Class —'} · {sectionLabel !== '—' ? `Section ${sectionLabel}` : 'Section —'} · Roll {profile?.rollNumber || '—'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setProfileOpen(true)}
          aria-label="Open student profile"
          className="group relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition hover:ring-2 hover:ring-emerald-500/40"
          style={{ background: 'var(--e-pine)', color: 'var(--e-on-pine)', borderColor: 'var(--e-rule)' }}
        >
          {profile?.photoUrl || profile?.avatarUrl || user?.photoUrl || user?.avatarUrl ? (
            <img
              src={profile?.photoUrl || profile?.avatarUrl || user?.photoUrl || user?.avatarUrl}
              alt={displayName}
              className="h-full w-full rounded-full object-cover"
            />
          ) : (
            <span className="text-sm font-bold tracking-wide">{initials}</span>
          )}
        </button>
      </header>}

      {showMarksheets && <header><p className="erp-eyebrow">Academic records</p><h1 className="erp-title mt-2">My Marksheets</h1><p className="mt-1 text-sm" style={{ color: 'var(--e-ink-muted)' }}>View, download and print your published result.</p></header>}
      {showNotifications && <header><p className="erp-eyebrow">School updates</p><h1 className="erp-title mt-2">Notifications</h1><p className="mt-1 text-sm" style={{ color: 'var(--e-ink-muted)' }}>Read and manage your recent updates.</p></header>}

      {/* Student Profile Drawer / Modal */}
      {showOverview && profileOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <button type="button" className="absolute inset-0 h-full w-full" aria-label="Dismiss student profile" onClick={() => setProfileOpen(false)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Student profile"
            className="relative w-full max-w-md rounded-2xl border p-5 shadow-xl"
            style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5">
                {profile?.photoUrl || profile?.avatarUrl || user?.photoUrl || user?.avatarUrl ? (
                  <img
                    src={profile?.photoUrl || profile?.avatarUrl || user?.photoUrl || user?.avatarUrl}
                    alt={displayName}
                    className="h-14 w-14 shrink-0 rounded-full object-cover border"
                    style={{ borderColor: 'var(--e-rule)' }}
                  />
                ) : (
                  <div
                    className="grid h-14 w-14 shrink-0 place-items-center rounded-full text-base font-bold"
                    style={{ background: 'var(--e-pine)', color: 'var(--e-on-pine)' }}
                  >
                    {initials}
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="erp-title truncate !text-lg">{displayName}</h2>
                  <p className="truncate text-xs" style={{ color: 'var(--e-ink-muted)' }}>
                    {profile?.email || user?.email || '—'}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <Badge tone="neutral">Student</Badge>
                    <StatusBadge status={profile?.status ? profile.status.toUpperCase() : 'ACTIVE'} />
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
                ['Class', classLabel],
                ['Section', sectionLabel],
                ['Roll Number', profile?.rollNumber || '—'],
                ['Enrollment No', profile?.enrollmentNumber || profile?.admissionNumber || '—'],
                ['Academic Session', profile?.sessionName || profile?.sessionId?.name || '—'],
                ['Attendance', attendancePct !== null ? `${attendancePct}%` : '—'],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[11px]" style={{ color: 'var(--e-ink-muted)' }}>{label}</dt>
                  <dd className="mt-0.5 font-semibold" style={{ color: 'var(--e-ink)' }}>{value}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <Link
                to="/student/attendance"
                onClick={() => setProfileOpen(false)}
                className="rounded-lg border px-3 py-1.5 text-xs font-medium"
                style={{ borderColor: 'var(--e-rule)', color: 'var(--e-ink)' }}
              >
                My Attendance
              </Link>
              <Link
                to="/student/fees"
                onClick={() => setProfileOpen(false)}
                className="rounded-lg border px-3 py-1.5 text-xs font-medium"
                style={{ borderColor: 'var(--e-rule)', color: 'var(--e-ink)' }}
              >
                Fee Details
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

      {showMarksheets && latestResult && (
        <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => generateMarksheetPDF(latestResult, schoolSettings, false)}
                className="erp-btn erp-btn-primary"
              >
                <Download className="h-3.5 w-3.5" />
                Download marksheet
              </button>
              <button
                onClick={() => generateMarksheetPDF(latestResult, schoolSettings, true)}
                className="erp-btn erp-btn-ghost"
              >
                <Printer className="h-3.5 w-3.5" />
                Print
              </button>
            </div>
          )}

      {/* Overview metrics: minimum 3 cards horizontally on mobile & desktop */}
      {showOverview && <section aria-label="Account overview" className="grid grid-cols-3 gap-2 sm:gap-3">
        <Card className="flex h-full flex-col justify-between p-2.5 sm:p-4">
          <div>
            <div className="flex items-center justify-between gap-1">
              <span className="erp-stat-label text-[10px] sm:text-xs">Fee summary</span>
              <Wallet className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" style={{ color: 'var(--e-brass-ink)' }} />
            </div>
            <p className="erp-stat-value text-xs sm:text-lg">
              {dashboardLoading ? 'Loading…' : dashboardError || !dashboardData?.feeSummary ? 'Unavailable' : totalPending > 0 ? `${fmt(totalPending)} due` : totalPayable > 0 ? 'Settled' : 'No fees'}
            </p>
            <p className="mt-0.5 text-[10px] sm:text-[11px]" style={{ color: 'var(--e-ink-muted)' }}>
              {!dashboardLoading && !dashboardError && dashboardData?.feeSummary && <>Paid {fmt(totalPaid)} / {fmt(totalPayable)}</>}
            </p>
          </div>
          <div
            className="mt-2 flex flex-wrap items-center justify-between gap-1 pt-2"
            style={{ borderTop: '1px solid var(--e-rule)' }}
          >
            <Link to="/student/fees" className="text-[10px] sm:text-[11px] font-medium hover:underline" style={{ color: 'var(--e-brass-ink)' }}>
              Details →
            </Link>
            <Link to="/student/online-payments" className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-semibold hover:underline" style={{ color: 'var(--e-pine)' }}>
              <CreditCard className="h-3 w-3" /> Pay
            </Link>
          </div>
        </Card>

        <Card className="flex h-full flex-col justify-between p-2.5 sm:p-4">
          <div className="flex items-center justify-between gap-1">
            <span className="erp-stat-label text-[10px] sm:text-xs">Attendance</span>
            <Calendar className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" style={{ color: 'var(--e-pine)' }} />
          </div>
          <p className="erp-stat-value text-xs sm:text-lg">{attendanceLoading ? 'Loading…' : attendanceError || !studentId ? 'Unavailable' : attendancePct !== null ? `${attendancePct}%` : 'No records'}</p>
          <p className="mt-0.5 text-[10px] sm:text-[11px]" style={{ color: 'var(--e-ink-muted)' }}>
            {attendanceError ? <button type="button" onClick={() => refetchAttendance()}>Retry</button> : !attendanceLoading && studentId && (safeAttendance.length > 0 ? `${presentDays}/${safeAttendance.length} present` : 'Pending')}
          </p>
          <div className="mt-2">
            {!attendanceError && !attendanceLoading && studentId && <Badge tone={dataTone(attendancePct)}>
              {attendancePct === null ? 'Pending' : Number(attendancePct) >= 75 ? 'On track' : 'Watch'}
            </Badge>}
          </div>
          <Link to="/student/attendance" className="mt-2 inline-block text-[10px] sm:text-xs font-semibold hover:underline" style={{ color: 'var(--e-pine)' }}>View →</Link>
        </Card>

        <Card className="flex h-full flex-col justify-between p-2.5 sm:p-4">
          <div className="flex items-center justify-between gap-1">
            <span className="erp-stat-label text-[10px] sm:text-xs">Notifications</span>
            <Bell className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" style={{ color: 'var(--e-warning)' }} />
          </div>
          <p className="erp-stat-value text-xs sm:text-lg">{notificationsLoading ? 'Loading…' : notificationsError ? 'Unavailable' : `${unreadCount} unread`}</p>
          <p className="mt-0.5 text-[10px] sm:text-[11px]" style={{ color: 'var(--e-ink-muted)' }}>
            {notificationsError ? <button type="button" onClick={() => refetchNotifications()}>Retry</button> : !notificationsLoading && `${safeNotifications.length} recent`}
          </p>
          <Link to="/student/notifications" className="mt-2 inline-block text-[10px] sm:text-xs font-semibold hover:underline" style={{ color: 'var(--e-pine)' }}>View →</Link>
        </Card>
      </section>}

      {/* Notifications */}
      {showNotifications && notificationActionError && <div role="alert">{notificationActionError}</div>}
      {showNotifications && notificationsLoading && <div role="status">Loading notifications…</div>}
      {showNotifications && notificationsError && <div role="alert">Unable to load notifications. <button type="button" onClick={() => refetchNotifications()}>Retry</button></div>}
      {showNotifications && !notificationsLoading && !notificationsError && safeNotifications.length === 0 && <Card><EmptyState icon={Bell} title="No notifications yet">School updates will appear here.</EmptyState></Card>}
      {showNotifications && safeNotifications.length > 0 && (
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <Bell className="h-4 w-4" style={{ color: 'var(--e-warning)' }} /> Recent notifications
              </span>
            }
          />
          <ul className="px-4 pb-1">
            {safeNotifications.map((n) => (
              <li
                key={n.id}
                className="flex items-start justify-between gap-3 py-2.5"
                style={{ borderBottom: '1px solid var(--e-rule)' }}
              >
                <div className="min-w-0">
                  <p
                    className={`text-[12.5px] ${isRead(n) ? '' : 'font-semibold'}`}
                    style={{ color: isRead(n) ? 'var(--e-ink-soft)' : 'var(--e-ink)' }}
                  >
                    {n.title}
                  </p>
                  <p className="text-[11px] leading-5" style={{ color: 'var(--e-ink-muted)' }}>{n.message}</p>
                </div>
                {!isRead(n) && (
                  <button
                    onClick={() => handleMarkNotificationRead(n.id)}
                    className="shrink-0 text-[11px] font-medium hover:underline"
                    style={{ color: 'var(--e-brass-ink)' }}
                  >
                    Mark read
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Latest published result */}
      {showMarksheets && (latestResult ? (
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <Award className="h-4 w-4" style={{ color: 'var(--e-brass-ink)' }} /> Published academic marksheet
              </span>
            }
            description={latestResult.publishedAt && !Number.isNaN(Date.parse(latestResult.publishedAt)) ? `Official statement published on ${new Date(latestResult.publishedAt).toLocaleDateString('en-GB')}` : 'Publication date unavailable'}
            actions={
              <Badge tone={isPass ? 'positive' : 'negative'}>
                {isPass ? 'Qualified / passed' : 'Failed / needs improvement'}
              </Badge>
            }
          />

          <div className="grid grid-cols-2 gap-px sm:grid-cols-4" style={{ background: 'var(--e-rule)' }}>
            {[
              { label: 'Grand score', value: latestResult.grandTotalObtained, suffix: ` / ${latestResult.grandTotalMax}` },
              { label: 'Percentage', value: `${latestResult.percentage}%`, accent: 'var(--e-pine)' },
              { label: 'Overall grade', value: latestResult.grade, accent: 'var(--e-brass-ink)' },
              { label: 'Class rank', value: latestResult.rank ? `#${latestResult.rank}` : 'N/A' },
            ].map((item) => (
              <div key={item.label} className="px-4 py-3.5" style={{ background: 'var(--e-surface)' }}>
                <p className="erp-stat-label !normal-case !tracking-normal">{item.label}</p>
                <p className="mt-1 text-lg font-semibold tabular-nums" style={{ color: item.accent || 'var(--e-ink)' }}>
                  {item.value}
                  {item.suffix && (
                    <span className="text-[11px] font-normal" style={{ color: 'var(--e-ink-muted)' }}>{item.suffix}</span>
                  )}
                </p>
              </div>
            ))}
          </div>

          <div className="erp-table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th className="num">ST1 (20)</th>
                  <th className="num">ST2 (20)</th>
                  <th className="num">ST3 (20)</th>
                  <th className="num">Final (80)</th>
                  <th className="num">Practical (20)</th>
                  <th className="num">Total</th>
                  <th className="num">Grade</th>
                  <th className="num">Status</th>
                </tr>
              </thead>
              <tbody>
                {(latestResult.subjectResults || []).map((sub, i) => (
                  <tr key={i}>
                    <td className="strong">{sub.subjectName}</td>
                    <td className="num font-mono">{sub.st1Marks ?? '-'}</td>
                    <td className="num font-mono">{sub.st2Marks ?? '-'}</td>
                    <td className="num font-mono">{sub.st3Marks ?? '-'}</td>
                    <td className="num font-mono">{sub.finalTheoryMarks ?? '-'}</td>
                    <td className="num font-mono">{sub.practicalMarks ?? '-'}</td>
                    <td className="num strong tabular-nums">
                      {sub.obtainedTotal}
                      <span className="text-[10px] font-normal" style={{ color: 'var(--e-ink-muted)' }}> / {sub.maxTotal}</span>
                    </td>
                    <td className="num strong" style={{ color: 'var(--e-brass-ink)' }}>{sub.grade}</td>
                    <td className="num">
                      <Badge tone={sub.status === 'PASS' ? 'positive' : 'negative'}>{sub.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end px-[18px] py-3.5">
            <button
              onClick={() => setPreviewResult(latestResult)}
              className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold hover:underline"
              style={{ color: 'var(--e-pine)' }}
            >
              <Eye className="h-4 w-4" />
              Open marksheet modal &amp; verified view
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </Card>
      ) : resultsLoading ? <div role="status">Loading results…</div> : resultsError ? <div role="alert">Unable to load results. <button type="button" onClick={() => refetchResults()}>Retry</button></div> : !studentId ? <div role="status">Student profile is required to view results.</div> : (
        <Card>
          <EmptyState icon={Award} title="No published results yet">
            Your assessments are currently being compiled or reviewed by the faculty. Once officially published
            by the administration, your marksheet will appear here for download.
          </EmptyState>
        </Card>
      ))}

      {showMarksheets && <MarksheetModal
        isOpen={Boolean(previewResult)}
        result={previewResult}
        schoolSettings={schoolSettings}
        onClose={() => setPreviewResult(null)}
      />}
    </div>
  );
}
