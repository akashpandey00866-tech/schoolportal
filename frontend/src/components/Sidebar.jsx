import React from 'react';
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
  ClipboardList,
  CheckCircle2,
  Wallet,
  CreditCard,
  Receipt,
  BarChart3,
  X
} from 'lucide-react';

const PORTAL_TITLES = {
  admin: { label: 'Administration', caption: 'School operations' },
  accounts: { label: 'Accounts & Finance', caption: 'Fees and ledgers' },
  teacher: { label: 'Teacher Desk', caption: 'Teaching workspace' },
  student: { label: 'Student Portal', caption: 'Personal record' },
  result_publication: { label: 'Result Publication', caption: 'Verification desk' },
};

export default function Sidebar({ isOpen, onClose }) {
  const { user, activePortal, isSuperAdmin, isAccountsAdmin, switchPortal } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const isAccountsStaff = user?.role === 'accounts_staff';
  const portalKey = getPortalFromPath(location.pathname) || activePortal;

  const adminNav = [
    { name: 'Dashboard', path: '/admin', icon: LayoutDashboard },
    { name: 'Students', path: '/admin/students', icon: GraduationCap },
    { name: 'Teachers', path: '/admin/teachers', icon: Users },
    { name: 'Classes & Sections', path: '/admin/classes', icon: Building2 },
    { name: 'Subjects', path: '/admin/subjects', icon: BookOpen },
    { name: 'Academic Sessions', path: '/admin/sessions', icon: Calendar },
    { name: 'Examinations', path: '/admin/examinations', icon: ClipboardList },
    { name: 'Marks Management', path: '/admin/marks', icon: FileCheck2 },
    { name: 'Results Workflow', path: '/admin/results', icon: FileText },
    { name: 'Result Publication', path: '/admin/publication', icon: Award },
    { name: 'Promotion System', path: '/admin/promotions', icon: ArrowUpRight },
    { name: 'Users & Roles', path: '/admin/users', icon: UserCog },
    { name: 'School Settings', path: '/admin/settings', icon: Settings },
    { name: 'School Profile & Website Settings', path: '/admin/school-profile', icon: Building2 },
    { name: 'Public Website', path: '/admin/public-website', icon: FileText },
    { name: 'Audit Logs', path: '/admin/audit-logs', icon: History },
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
    { group: 'Accounts dashboard' },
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
    { name: 'Attendance Dashboard', path: '/teacher/attendance', icon: Calendar },
    { name: 'Mark Attendance', path: '/teacher/attendance/mark', icon: CheckCircle2 },
    { name: 'Attendance History', path: '/teacher/attendance/history', icon: History },
    { name: 'Attendance Reports', path: '/teacher/attendance/reports', icon: BarChart3 },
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
          {currentNav.map((item, idx) => {
            if (item.group) {
              return (
                <div key={`grp_${idx}`} className="erp-side-group">
                  {item.group}
                </div>
              );
            }
            const Icon = item.icon;
            const hasQuery = item.path.includes('?');
            const fullCurrent = `${location.pathname}${location.search}`;

            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={
                  item.path === '/admin' ||
                  item.path === '/accounts' ||
                  item.path === '/teacher' ||
                  item.path === '/student' ||
                  item.path === '/publication'
                }
                onClick={() => onClose && onClose()}
                className="erp-nav-link"
                aria-current={
                  (hasQuery ? fullCurrent === item.path : location.pathname === item.path)
                    ? 'page'
                    : undefined
                }
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.6} aria-hidden="true" />
                <span className="truncate">{item.name}</span>
              </NavLink>
            );
          })}
        </nav>

        <div
          className="flex items-center justify-between px-4 py-3 text-[10px]"
          style={{ borderTop: '1px solid var(--e-rule)', color: 'var(--e-ink-muted)' }}
        >
          <span>Academic core</span>
          <span className="erp-chip !text-[9px]">v3.0</span>
        </div>
      </aside>
    </>
  );
}
