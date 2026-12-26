import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Award, Bell, CalendarDays, CreditCard, FileText, History, UserRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const sections = [
  { name: 'Overview & Profile', description: 'Your profile, fee summary and attendance overview', path: '/student/overview', icon: UserRound },
  { name: 'Fee Details', description: 'View assigned fees and balances', path: '/student/fees', icon: FileText },
  { name: 'Online Payments', description: 'Pay fees and check payment history', path: '/student/online-payments', icon: CreditCard },
  { name: 'My Attendance', description: 'Open your attendance records', path: '/student/attendance', icon: CalendarDays },
  { name: 'My Marksheets', description: 'View, download or print published results', path: '/student/marksheets', icon: Award },
  { name: 'Academic History', description: 'Browse previous academic records', path: '/student/history', icon: History },
  { name: 'Notifications', description: 'Read school updates and mark them as read', path: '/student/notifications', icon: Bell },
];

export default function StudentHome() {
  const { user } = useAuth();
  const name = String(user?.fullName || user?.name || 'Student').trim().split(/\s+/)[0] || 'Student';

  return (
    <div className="mx-auto w-full max-w-6xl space-y-7 py-2 sm:py-5">
      <header className="max-w-2xl space-y-2">
        <p className="erp-eyebrow">Student portal</p>
        <h1 className="erp-title text-2xl sm:text-3xl">Welcome, {name}</h1>
        <p className="text-sm leading-6" style={{ color: 'var(--e-ink-muted)' }}>Choose a section to open your school information.</p>
      </header>
      <nav aria-label="Student sections" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {sections.map(({ name: title, description, path, icon: Icon }, index) => (
          <Link key={path} to={path} className="group flex min-h-36 flex-col justify-between rounded-2xl border p-5 transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)', outlineColor: 'var(--e-pine)' }}>
            <div className="flex items-start justify-between gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: 'var(--e-pine-soft)', color: 'var(--e-pine)' }}><Icon className="h-5 w-5" aria-hidden="true" /></span>
              <span className="text-xs font-medium tabular-nums" style={{ color: 'var(--e-ink-muted)' }}>{String(index + 1).padStart(2, '0')}</span>
            </div>
            <div className="mt-5 flex items-end justify-between gap-3">
              <div><h2 className="text-base font-semibold" style={{ color: 'var(--e-ink)' }}>{title}</h2><p className="mt-1 text-xs leading-5" style={{ color: 'var(--e-ink-muted)' }}>{description}</p></div>
              <ArrowUpRight className="h-4 w-4 shrink-0 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" style={{ color: 'var(--e-pine)' }} aria-hidden="true" />
            </div>
          </Link>
        ))}
      </nav>
    </div>
  );
}
