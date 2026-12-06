import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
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

export default function Sidebar({ isOpen, onClose }) {
  const { user, activePortal, isSuperAdmin, isAccountsAdmin, switchPortal } = useAuth();
  const location = useLocation();
  const isAccountsStaff = user?.role === 'accounts_staff';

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
    { name: 'Audit Logs', path: '/admin/audit-logs', icon: History },
    { group: 'ATTENDANCE MANAGEMENT' },
    { name: 'Attendance Dashboard', path: '/admin/attendance', icon: Calendar },
    { name: 'Attendance History', path: '/admin/attendance/history', icon: History },
    { name: 'Attendance Reports', path: '/admin/attendance/reports', icon: BarChart3 },
    { group: 'ACCOUNTS DEPARTMENT' },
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
    { group: 'ACCOUNTS DASHBOARD' },
    { name: 'Financial Overview', path: '/accounts', icon: Wallet },
    { group: 'FEE MANAGEMENT' },
    { name: 'Fee Structures', path: '/accounts/fee-structures', icon: FileCheck2 },
    { name: 'Student Fee Assignment', path: '/accounts/student-fees', icon: FileText },
    { name: 'Fee Collection', path: '/accounts/fee-collection', icon: ClipboardList },
    { name: 'Receipts & History', path: '/accounts/receipts', icon: Receipt },
    { name: 'Discounts & Concessions', path: '/accounts/discounts', icon: ArrowUpRight },
    { group: 'EXPENSE MANAGEMENT' },
    { name: 'Expenses & Categories', path: '/accounts/expenses', icon: Settings },
    ...(!isAccountsStaff
      ? [
          { group: 'SALARY MANAGEMENT' },
          { name: 'Salary Processing & Slips', path: '/accounts/salaries', icon: Users },
        ]
      : []),
    { group: 'FINANCIAL REPORTS' },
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
  if (activePortal === 'accounts') currentNav = accountsNav;
  else if (activePortal === 'teacher') currentNav = teacherNav;
  else if (activePortal === 'student') currentNav = studentNav;
  else if (activePortal === 'result_publication') currentNav = publicationNav;

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-sm lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 transition-transform duration-200 ease-in-out lg:translate-x-0 lg:static lg:h-[calc(100vh-4rem)] flex flex-col ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between p-4 border-b border-slate-100 dark:border-slate-800 lg:hidden">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Navigation Menu
          </span>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 py-3 bg-slate-50/70 dark:bg-slate-900/50 border-b border-slate-100 dark:border-slate-800">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Active Workspace
          </p>
          <div className="flex items-center justify-between mt-1">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
              {activePortal === 'admin' && 'ADMINISTRATION'}
              {activePortal === 'accounts' && 'ACCOUNTS & FINANCE'}
              {activePortal === 'teacher' && 'TEACHER DESK'}
              {activePortal === 'student' && 'STUDENT PORTAL'}
              {activePortal === 'result_publication' && 'RESULT PUBLICATION'}
            </span>
            {isSuperAdmin && activePortal !== 'admin' && (
              <button
                onClick={() => switchPortal('admin')}
                className="text-[10px] text-indigo-600 dark:text-indigo-400 font-medium hover:underline"
              >
                Back to Admin
              </button>
            )}
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {currentNav.map((item, idx) => {
            if (item.group) {
              return (
                <div key={`grp_${idx}`} className="pt-3 pb-1 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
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
                className={({ isActive }) => {
                  const activeState = hasQuery ? fullCurrent === item.path : isActive;
                  return `flex items-center px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                    activeState
                      ? 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-400 font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                  }`;
                }}
              >
                <Icon className="w-4 h-4 mr-3 shrink-0" />
                <span className="truncate">{item.name}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400 flex items-center justify-between">
          <span>CBSE Academic Core</span>
          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 font-mono text-[10px]">
            v3.0
          </span>
        </div>
      </aside>
    </>
  );
}
