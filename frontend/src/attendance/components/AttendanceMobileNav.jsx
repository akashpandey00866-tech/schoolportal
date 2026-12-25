import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, CalendarDays, ClipboardCheck, BarChart3, History } from 'lucide-react';

export default function AttendanceMobileNav() {
  const { pathname } = useLocation();
  const base = pathname.startsWith('/admin/') ? '/admin/attendance' : pathname.startsWith('/teacher/') ? '/teacher/attendance' : '/student/attendance';
  const student = base.startsWith('/student');
  const links = student
    ? [{ label: 'Overview', href: base, icon: Home }, { label: 'Calendar', href: '#attendance-calendar', icon: CalendarDays }, { label: 'History', href: '#attendance-history', icon: History }]
    : [{ label: 'Overview', href: base, icon: Home }, { label: 'Mark', href: `${base}/mark`, icon: ClipboardCheck }, { label: 'History', href: `${base}/history`, icon: History }, { label: 'Reports', href: `${base}/reports`, icon: BarChart3 }];
  return <nav className="att-mobile-nav" aria-label="Attendance navigation">{links.map(({ label, href, icon: Icon }) => href.startsWith('#') ? <a key={label} href={href}><Icon size={19} /><span>{label}</span></a> : <Link key={label} to={href} aria-current={pathname === href ? 'page' : undefined}><Icon size={19} /><span>{label}</span></Link>)}</nav>;
}
