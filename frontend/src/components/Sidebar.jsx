import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getPortalFromPath } from './erp/portalRoutes';
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  Building2,
  BookOpen,
  Calendar,
  FileCheck2,
  FileText,
  Award,
  ArrowUpRight,
  UserCog,
  Settings,
  History,
  ShieldCheck,
  ClipboardList,
  CheckCircle2,
  Wallet,
  CreditCard,
  Receipt,
  BarChart3,
  X,
  ChevronDown,
  Home,
  User,
  LogOut,
  Menu
} from 'lucide-react';

const PORTAL_TITLES = {
  admin: { label: 'Administration', caption: 'School operations' },
  accounts: { label: 'Accounts & Finance', caption: 'Fees and ledgers' },
  teacher: { label: 'Teacher Desk', caption: 'Teaching workspace' },
  student: { label: 'Student Portal', caption: 'Personal record' },
  result_publication: { label: 'Result Publication', caption: 'Verification desk' },
};

export default function Sidebar({ isOpen, onClose, onOpenMenu }) {
  const { user, activePortal, isSuperAdmin, isAccountsAdmin, switchPortal, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [openGroup, setOpenGroup] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const isAccountsStaff = user?.role === 'accounts_staff';
  const portalKey = getPortalFromPath(location.pathname) || activePortal;

  const adminNav = [
    { name: 'Dashboard', path: '/admin', icon: LayoutDashboard },
    { group: 'School management' },
    { name: 'Students', path: '/admin/students', icon: GraduationCap },
    { name: 'Teachers', path: '/admin/teachers', icon: Users },
    { name: 'Classes & Sections', path: '/admin/classes', icon: Building2 },
    { name: 'Subjects', path: '/admin/subjects', icon: BookOpen },
    { name: 'Academic Year', path: '/admin/academic-year', icon: Calendar },
    { name: 'Academic Sessions', path: '/admin/sessions', icon: Calendar },
    { group: 'Examinations & results' },
    { name: 'Examinations', path: '/admin/examinations', icon: ClipboardList },
    { name: 'Marks Management', path: '/admin/marks', icon: FileCheck2 },
    { name: 'Results Workflow', path: '/admin/results', icon: FileText },
    { name: 'Result Publication', path: '/admin/publication', icon: Award },
    { name: 'Promotion System', path: '/admin/promotions', icon: ArrowUpRight },
    { group: 'Settings & administration' },
    { name: 'Users & Roles', path: '/admin/users', icon: UserCog },
    { name: 'School Settings', path: '/admin/settings', icon: Settings },
    { name: 'School Profile & Website Settings', path: '/admin/school-profile', icon: Building2 },
    { name: 'Public Website', path: '/admin/public-website', icon: FileText },
    { name: 'Daily review', path: '/admin/daily-review', icon: BarChart3 },
    { name: 'Sign-in security', path: '/admin/sign-in-security', icon: ShieldCheck },
    { name: 'Login access', path: '/admin/login-access', icon: ShieldCheck },
    { name: 'Audit Logs', path: '/admin/audit-logs', icon: History },
    ...(isSuperAdmin ? [{ name: 'System health', path: '/admin/operations', icon: BarChart3 }, { name: 'Activity & IP Controls', path: '/admin/activity', icon: ShieldCheck }] : []),
    { group: 'Attendance management' },
    { name: 'Attendance Dashboard', path: '/admin/attendance', icon: Calendar },
    { name: 'Attendance History', path: '/admin/attendance/history', icon: History },
    { name: 'Attendance Reports', path: '/admin/attendance/reports', icon: BarChart3 },
    { group: 'Accounts department' },
    { name: 'Accounts Dashboard', path: '/admin/accounts', icon: Wallet },
    { name: 'Fee Structures', path: '/admin/accounts/fee-structures', icon: FileCheck2 },
    { name: 'Student Fees', path: '/admin/accounts/student-fees', icon: FileText },
    { name: 'Fee Collection', path: '/admin/accounts/fee-collection', icon: ClipboardList },
    { name: 'Receipts', path: '/admin/accounts/receipts', icon: Receipt },
    { name: 'Expenses', path: '/admin/accounts/expenses', icon: Settings },
    ...(isAccountsAdmin ? [{ name: 'Salaries', path: '/admin/accounts/salaries', icon: Users }] : []),
    { name: 'Discounts', path: '/admin/accounts/discounts', icon: ArrowUpRight },
    { name: 'Financial Reports', path: '/admin/accounts/reports', icon: BarChart3 },
  ];

  const accountsNav = [
    { name: 'Financial Overview', path: '/accounts', icon: Wallet },
    { group: 'Fee management' },
    { name: 'Fee Structures', path: '/accounts/fee-structures', icon: FileCheck2 },
    { name: 'Student Fee Assignment', path: '/accounts/student-fees', icon: FileText },
    { name: 'Fee Collection', path: '/accounts/fee-collection', icon: ClipboardList },
    { name: 'Receipts & History', path: '/accounts/receipts', icon: Receipt },
    { name: 'Discounts & Concessions', path: '/accounts/discounts', icon: ArrowUpRight },
    { group: 'Expense management' },
    { name: 'Expenses & Categories', path: '/accounts/expenses', icon: Settings },
    ...(!isAccountsStaff
      ? [
          { group: 'Salary management' },
          { name: 'Salary Processing & Slips', path: '/accounts/salaries', icon: Users },
        ]
      : []),
    { group: 'Financial reports' },
    { name: 'Daily Collection Report', path: '/accounts/reports?type=daily_collection', icon: BarChart3 },
    { name: 'Monthly Collection Report', path: '/accounts/reports?type=monthly_collection', icon: BarChart3 },
    { name: 'Outstanding Fee Report', path: '/accounts/reports?type=outstanding_fees', icon: BarChart3 },
    { name: 'Class-wise Fee Report', path: '/accounts/reports?type=class_wise_collection', icon: BarChart3 },
    { name: 'Expense Report', path: '/accounts/reports?type=expense_summary', icon: BarChart3 },
    ...(!isAccountsStaff
      ? [{ name: 'Salary Report', path: '/accounts/reports?type=salary_summary', icon: BarChart3 }]
      : []),
    { name: 'Payment Mode Report', path: '/accounts/reports?type=payment_mode_breakdown', icon: BarChart3 },
    { name: 'Financial Summary', path: '/accounts/reports?type=income_vs_expense', icon: BarChart3 },
  ];

  const teacherNav = [
    { name: 'Teacher Dashboard', path: '/teacher', icon: LayoutDashboard },
    { group: 'Attendance management' },
    { name: 'Attendance Dashboard', path: '/teacher/attendance', icon: Calendar },
    { name: 'Mark Attendance', path: '/teacher/attendance/mark', icon: CheckCircle2 },
    { name: 'Attendance History', path: '/teacher/attendance/history', icon: History },
    { name: 'Attendance Reports', path: '/teacher/attendance/reports', icon: BarChart3 },
    { group: 'Academics & results' },
    { name: 'Marks Entry Sheet', path: '/teacher/marks-entry', icon: ClipboardList },
    { name: 'Results & Submissions', path: '/teacher/results', icon: FileCheck2 },
    { name: 'Promotion Requests', path: '/teacher/promotions', icon: ArrowUpRight },
  ];

  const studentNav = [
    { name: 'Student Dashboard', path: '/student', icon: LayoutDashboard },
    { name: 'Fee Details', path: '/student/fees', icon: FileText },
    { name: 'Online Payments', path: '/student/online-payments', icon: CreditCard },
    { name: 'My Attendance', path: '/student/attendance', icon: Calendar },
    { name: 'My Marksheets', path: '/student/marksheets', icon: Award },
    { name: 'Academic History', path: '/student/history', icon: History },
  ];

  const publicationNav = [
    { name: 'Publication Hub', path: '/publication', icon: Award },
    { name: 'Submitted Queue', path: '/publication/submitted', icon: ClipboardList },
    { name: 'Verified Results', path: '/publication/verified', icon: CheckCircle2 },
    { name: 'Publication Log', path: '/publication/history', icon: History },
  ];

  let currentNav = adminNav;
  if (portalKey === 'accounts') currentNav = accountsNav;
  else if (portalKey === 'teacher') currentNav = teacherNav;
  else if (portalKey === 'student') currentNav = studentNav;
  else if (portalKey === 'result_publication') currentNav = publicationNav;

  const portal = PORTAL_TITLES[portalKey] || PORTAL_TITLES.admin;

  // Keep standalone links visible and organize the remaining links under their headings.
  const sections = [];
  currentNav.forEach(item => {
    if (item.group) sections.push({ name: item.group, items: [] });
    else if (sections.length && sections[sections.length - 1].items) sections[sections.length - 1].items.push(item);
    else sections.push({ item });
  });
  const currentFullPath = `${location.pathname}${location.search}`;
  const matchingSection = sections.flatMap(section => (section.items || []).map(item => ({ section: section.name, item })))
    .filter(({ item }) => item.path.includes('?') ? currentFullPath === item.path : location.pathname === item.path || location.pathname.startsWith(`${item.path}/`))
    .sort((a, b) => b.item.path.length - a.item.path.length)[0]?.section || null;
  useEffect(() => {
    setOpenGroup(matchingSection);
  }, [portalKey, location.pathname, location.search, matchingSection]);

  const renderLink = item => {
    const Icon = item.icon;
    const hasQuery = item.path.includes('?');
    return <NavLink key={item.path} to={item.path}
      end={item.path === '/admin' || item.path === '/accounts' || item.path === '/teacher' || item.path === '/student' || item.path === '/publication'}
      onClick={() => onClose && onClose()} className="erp-nav-link"
      aria-current={(hasQuery ? currentFullPath === item.path : location.pathname === item.path) ? 'page' : false}>
      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.6} aria-hidden="true" />
      <span className="truncate" title={item.name}>{item.name}</span>
    </NavLink>;
  };

  // Mobile app-style bottom navigation items (5 slots: 2 left, 1 center raised gold button, 1 right, 1 Profile)
  const displayName = user?.fullName || user?.name || user?.email || 'User';
  const roleLabel = user?.isOwner ? 'Primary Owner' : String(user?.role || 'member').replace(/_/g, ' ');
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  let mobileTabs = [];
  if (portalKey === 'student') {
    mobileTabs = [
      { key: 'home', label: 'Home', path: '/student', icon: Home, end: true },
      { key: 'fees', label: 'Fees', path: '/student/fees', icon: Wallet },
      { key: 'attend', label: 'Attend', path: '/student/attendance', icon: Calendar, center: true },
      { key: 'marks', label: 'Marks', path: '/student/marksheets', icon: Award },
    ];
  } else if (portalKey === 'teacher') {
    mobileTabs = [
      { key: 'home', label: 'Home', path: '/teacher', icon: Home, end: true },
      { key: 'marks', label: 'Marks', path: '/teacher/marks-entry', icon: ClipboardList },
      { key: 'attend', label: 'Attend', path: '/teacher/attendance/mark', icon: CheckCircle2, center: true },
      { key: 'results', label: 'Results', path: '/teacher/results', icon: FileCheck2 },
    ];
  } else if (portalKey === 'accounts') {
    mobileTabs = [
      { key: 'home', label: 'Home', path: '/accounts', icon: Home, end: true },
      { key: 'fees', label: 'Fees', path: '/accounts/student-fees', icon: FileText },
      { key: 'collect', label: 'Collect', path: '/accounts/fee-collection', icon: Wallet, center: true },
      { key: 'receipts', label: 'Receipts', path: '/accounts/receipts', icon: Receipt },
    ];
  } else if (portalKey === 'result_publication') {
    mobileTabs = [
      { key: 'home', label: 'Hub', path: '/publication', icon: Home, end: true },
      { key: 'submitted', label: 'Queue', path: '/publication/submitted', icon: ClipboardList },
      { key: 'verified', label: 'Verify', path: '/publication/verified', icon: CheckCircle2, center: true },
      { key: 'history', label: 'Log', path: '/publication/history', icon: History },
    ];
  } else {
    mobileTabs = [
      { key: 'home', label: 'Home', path: '/admin', icon: Home, end: true },
      { key: 'students', label: 'Students', path: '/admin/students', icon: GraduationCap },
      { key: 'menu', label: 'Menu', action: 'menu', icon: Menu, center: true },
      { key: 'attend', label: 'Attend', path: '/admin/attendance', icon: Calendar },
    ];
  }

  const handleLogout = async () => {
    setProfileOpen(false);
    if (onClose) onClose();
    await logout();
    navigate('/login');
  };

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-sm lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`erp-sidebar erp-scroll fixed bottom-0 left-0 top-0 z-50 flex w-64 flex-col overflow-hidden transition-transform duration-200 ease-out lg:static lg:h-[calc(100vh-4rem)] lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Portal navigation"
      >
        <div
          className="flex items-center justify-between px-4 py-3.5 lg:hidden"
          style={{ borderBottom: '1px solid var(--e-rule)' }}
        >
          <span className="erp-stat-label">Navigation</span>
          <button type="button" onClick={onClose} className="erp-icon-btn" aria-label="Close navigation">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 pb-4 pt-5">
          <p className="erp-eyebrow">Workspace</p>
          <h2 className="erp-side-title mt-2">{portal.label}</h2>
          <p className="mt-0.5 text-[11px]" style={{ color: 'var(--e-ink-muted)' }}>
            {portal.caption}
          </p>
          {isSuperAdmin && portalKey !== 'admin' && (
            <button
              type="button"
              onClick={() => {
                switchPortal('admin');
                navigate('/admin');
              }}
              className="mt-3 text-[11px] font-medium underline-offset-2 hover:underline"
              style={{ color: 'var(--e-brass-ink)' }}
            >
              Return to administration
            </button>
          )}
        </div>

        <nav className="erp-scroll flex-1 overflow-y-auto pb-4" aria-label="Main sections">
          {sections.map(section => section.item ? renderLink(section.item) : <div className="erp-nav-section" key={section.name}>
            <button type="button" className={`erp-side-group erp-side-group-toggle${matchingSection === section.name ? ' is-current' : ''}`}
              aria-expanded={openGroup === section.name} onClick={() => setOpenGroup(openGroup === section.name ? null : section.name)}>
              <span>{section.name}</span><ChevronDown size={15} aria-hidden="true" />
            </button>
            {openGroup === section.name && <div className="erp-nav-section-items">{section.items.map(renderLink)}</div>}
          </div>)}
        </nav>

        <div
          className="flex items-center justify-between px-4 py-3 text-[10px]"
          style={{ borderTop: '1px solid var(--e-rule)', color: 'var(--e-ink-muted)' }}
        >
          <span>Academic core</span>
          <span className="erp-chip !text-[9px]">v3.0</span>
        </div>
      </aside>

      {/* Mobile Profile Bottom Sheet */}
      {profileOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-slate-900/45 backdrop-blur-sm lg:hidden"
          onClick={() => setProfileOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="User profile"
        >
          <div
            className="mobile-profile-sheet w-full"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-slate-300" />
            <div className="flex items-center gap-3.5">
              <div className="mobile-profile-avatar">{initials || 'U'}</div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-bold" style={{ color: 'var(--e-ink)' }}>{displayName}</p>
                <p className="truncate text-xs text-slate-500">{user?.email || ''}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide" style={{ background: 'var(--e-brass-soft)', color: 'var(--e-brass-ink)' }}>
                    {roleLabel}
                  </span>
                  <span className="rounded-full px-2.5 py-0.5 text-[10px] font-medium" style={{ background: 'var(--e-pine-soft)', color: 'var(--e-ink)' }}>
                    {portal.label}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
                aria-label="Close profile"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  if (onOpenMenu) onOpenMenu();
                }}
                className="flex items-center justify-center gap-2 rounded-lg border px-4 py-3 text-xs font-semibold"
                style={{ borderColor: 'var(--e-rule-strong)', background: 'var(--e-surface-2)', color: 'var(--e-ink)' }}
              >
                <Menu className="h-4 w-4" />
                All Menu
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-xs font-semibold"
                style={{ background: 'var(--e-pine-deep)', color: 'var(--e-on-pine)' }}
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile App-Style Floating Bottom Navigation Dock */}
      <nav className="mobile-app-dock lg:hidden" aria-label="Mobile navigation">
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          if (tab.action === 'menu') {
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => onOpenMenu && onOpenMenu()}
                className="mobile-dock-center"
                aria-label={tab.label}
              >
                <Icon className="h-5 w-5" strokeWidth={2.2} />
              </button>
            );
          }
          if (tab.center) {
            return (
              <NavLink
                key={tab.key}
                to={tab.path}
                onClick={() => setProfileOpen(false)}
                className="mobile-dock-center"
                aria-label={tab.label}
              >
                <Icon className="h-5 w-5" strokeWidth={2.2} />
              </NavLink>
            );
          }
          return (
            <NavLink
              key={tab.key}
              to={tab.path}
              end={tab.end}
              onClick={() => setProfileOpen(false)}
              className={({ isActive }) => `mobile-dock-item${isActive ? ' is-active' : ''}`}
            >
              <Icon className="h-5 w-5" strokeWidth={1.8} />
              <span>{tab.label}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={() => setProfileOpen((v) => !v)}
          className={`mobile-dock-item${profileOpen ? ' is-active' : ''}`}
          aria-label="Profile"
          aria-expanded={profileOpen}
        >
          <User className="h-5 w-5" strokeWidth={1.8} />
          <span>Profile</span>
        </button>
      </nav>
    </>
  );
}
