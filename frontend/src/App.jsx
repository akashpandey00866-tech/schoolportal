import {inboxLogin} from './services/inbox.mjs';
import {Recovery} from './components/Recovery';
import React, { Suspense, lazy, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation, Link } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';

// Components
import { useSettings } from './hooks/index.mjs';
import { appearanceVars, schoolAppearance } from './components/public/Appearance';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import ZoomControl from './components/ZoomControl';
import ProtectedRoute, { getHomePathForUser } from './components/ProtectedRoute';
import ActivityTracker from './components/ActivityTracker';
import { PORTAL_HOME_PATHS, getAllowedPortals } from './components/erp/portalRoutes';
import './components/erp/admin-shell.css';
import './components/erp/mobile-layout.css';

// Auth Pages
const LoginPage = lazy(() => import('./pages/auth/LoginPage'));
const OwnerSetupPage = lazy(() => import('./pages/auth/OwnerSetupPage'));
const ResetPasswordPage = lazy(() => import('./pages/auth/ResetPasswordPage'));
const LandingPage = lazy(() => import('./pages/LandingPage'));
const AdminSecurity = lazy(() => import('./pages/admin/AdminSecurity'));
const Notice = lazy(()=>import('./pages/student/Notice'));
const DailyReview = lazy(() => import('./pages/admin/DailyReview'));
const LoginAccess = lazy(() => import('./pages/admin/LoginAccess'));
const Operations = lazy(() => import('./pages/admin/Operations'));

// Public Pages
const AboutPage = lazy(() => import('./pages/public/AboutPage'));
const AcademicsPage = lazy(() => import('./pages/public/AcademicsPage'));
const FacilitiesPage = lazy(() => import('./pages/public/FacilitiesPage'));
const GalleryPage = lazy(() => import('./pages/public/GalleryPage'));
const NoticesPage = lazy(() => import('./pages/public/NoticesPage'));
const AdmissionsPage = lazy(() => import('./pages/public/AdmissionsPage'));
const ContactPage = lazy(() => import('./pages/public/ContactPage'));
const PrivacyPolicyPage = lazy(() => import('./pages/public/PrivacyPolicyPage'));
const TermsPage = lazy(() => import('./pages/public/TermsPage'));
const RefundPolicyPage = lazy(() => import('./pages/public/RefundPolicyPage'));
const FeeStructurePage = lazy(() => import('./pages/public/FeeStructurePage'));

// Admin Pages
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const StudentsManagement = lazy(() => import('./pages/admin/StudentsManagement'));
const TeachersManagement = lazy(() => import('./pages/admin/TeachersManagement'));
const ClassesManagement = lazy(() => import('./pages/admin/ClassesManagement'));
const SubjectsManagement = lazy(() => import('./pages/admin/SubjectsManagement'));
const SessionsManagement = lazy(() => import('./pages/admin/SessionsManagement'));
const AcademicYearManagement = lazy(() => import('./pages/admin/AcademicYearManagement'));
const ExamsManagement = lazy(() => import('./pages/admin/ExamsManagement'));
const MarksOverview = lazy(() => import('./pages/admin/MarksOverview'));
const ResultsManagement = lazy(() => import('./pages/admin/ResultsManagement'));
const ResultPublicationPortal = lazy(() => import('./pages/admin/ResultPublicationPortal'));
const PromotionsManagement = lazy(() => import('./pages/admin/PromotionsManagement'));
const UsersManagement = lazy(() => import('./pages/admin/UsersManagement'));
const SchoolSettings = lazy(() => import('./pages/admin/SchoolSettings'));
const PublicWebsiteManagement = lazy(() => import('./pages/admin/PublicWebsiteManagement'));
const SchoolProfileWebsiteSettings = lazy(() => import('./pages/admin/SchoolProfileWebsiteSettings'));
const AuditLogsPage = lazy(() => import('./pages/admin/AuditLogsPage'));
const ActivityPage = lazy(() => import('./pages/admin/ActivityPage'));
const AdminAttendanceDashboard = lazy(() => import('./attendance/pages/admin/AdminAttendanceDashboard'));
const AdminAttendanceReports = lazy(() => import('./attendance/pages/admin/AdminAttendanceReports'));
const AdminAttendanceHistory = lazy(() => import('./attendance/pages/admin/AdminAttendanceHistory'));

// Accounts Pages
const AccountsDashboard = lazy(() => import('./pages/accounts/AccountsDashboard.jsx'));
const ExpenseManagement = lazy(() => import('./pages/accounts/ExpenseManagement.jsx'));
const FeeCollection = lazy(() => import('./pages/accounts/FeeCollection.jsx'));
const FeeReceipts = lazy(() => import('./pages/accounts/FeeReceipts.jsx'));
const FeeStructures = lazy(() => import('./pages/accounts/FeeStructures.jsx'));
const SalaryManagement = lazy(() => import('./pages/accounts/SalaryManagement.jsx'));
const StudentFees = lazy(() => import('./pages/accounts/StudentFees.jsx'));
const DiscountManagement = lazy(() => import('./pages/accounts/DiscountManagement.jsx'));
const Reports = lazy(() => import('./pages/accounts/Reports.jsx'));

// Teacher Pages
const TeacherDashboard = lazy(() => import('./pages/teacher/TeacherDashboard'));
const TeacherSalarySlips = lazy(() => import('./pages/teacher/TeacherSalarySlips'));
const MarksEntrySheet = lazy(() => import('./pages/teacher/MarksEntrySheet'));
const TeacherResultsReview = lazy(() => import('./pages/teacher/TeacherResultsReview'));
const TeacherPromotionRequest = lazy(() => import('./pages/teacher/TeacherPromotionRequest'));
const TeacherAttendanceDashboard = lazy(() => import('./attendance/pages/teacher/TeacherAttendanceDashboard'));
const TeacherAttendanceMark = lazy(() => import('./attendance/pages/teacher/TeacherAttendanceMark'));
const TeacherAttendanceHistory = lazy(() => import('./attendance/pages/teacher/TeacherAttendanceHistory'));
const TeacherAttendanceReports = lazy(() => import('./attendance/pages/teacher/TeacherAttendanceReports'));

// Student Pages
const StudentDashboard = lazy(() => import('./pages/student/StudentDashboard'));
const StudentHome = lazy(() => import('./pages/student/StudentHome'));
const StudentHistory = lazy(() => import('./pages/student/StudentHistory'));
const StudentFeeDetails = lazy(() => import('./pages/student/StudentFeeDetails'));
const StudentOnlinePayments = lazy(() => import('./pages/student/StudentOnlinePayments'));
const StudentAttendance = lazy(() => import('./attendance/pages/student/StudentAttendance'));
import './attendance/attendance-theme.css';
import AttendanceLayout from './attendance/components/AttendanceMobileNav';



// 404
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

function PortalLayout() {
  const location=useLocation();
  const { user, isAuthenticated, loading } = useAuth();
  if (loading) return <div className="erp grid min-h-screen place-items-center">
    <div className="h-8 w-8 animate-spin rounded-full border-b-2" style={{borderColor:'var(--e-pine)'}}/>
  </div>;
  if (!isAuthenticated) return <Navigate to={inboxLogin(location)} replace />;
  if (user?.requiresAdminFactor) return <AdminSecurity challenge />;
  return <PortalWorkspace />;
}

function PortalWorkspace() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const { data: settings } = useSettings();
  const { pathname } = useLocation();
  const isAdminPage = pathname === '/admin' || pathname.startsWith('/admin/');
  const isStudentPage = pathname === '/student' || pathname.startsWith('/student/');
  const isTeacherPage = pathname === '/teacher' || pathname.startsWith('/teacher/');
  const hideSidebar = isStudentPage || isTeacherPage;

  return (
    <div style={appearanceVars(schoolAppearance(settings))} data-depth={settings?.siteDepth !== false} className={`erp erp-portal-shell flex h-screen h-[100dvh] overflow-hidden flex-col${isAdminPage ? ' erp-admin-shell' : ''}`}>
      <Navbar settings={settings} onToggleSidebar={() => setSidebarOpen(!sidebarOpen)} hideNavigation={hideSidebar || isAdminPage} />
      <div className={`flex min-h-0 min-w-0 flex-1 overflow-hidden${isAdminPage ? ' erp-admin-body' : ''}`}>
        {!hideSidebar && (
          <div className="erp-navigation">
            <Sidebar
              isOpen={sidebarOpen}
              onClose={() => setSidebarOpen(false)}
              onOpenMenu={() => setSidebarOpen(true)}
            />
          </div>
        )}
        <main id="workspace" style={{ zoom }} className={`erp-main min-h-0 min-w-0 flex-1 overflow-y-auto ${hideSidebar && pathname !== '/student/attendance' && pathname !== '/teacher/attendance/mark' ? 'pb-6' : 'pb-24 lg:pb-0'}`}>
          {isStudentPage && pathname !== '/student' && <Link to="/student" className="mb-4 inline-flex items-center gap-2 rounded-lg px-1 py-2 text-sm font-semibold hover:underline" style={{ color: 'var(--e-pine)' }}>← Student dashboard</Link>}
          {isTeacherPage && pathname !== '/teacher' && <Link to="/teacher" className="mb-4 inline-flex items-center gap-2 rounded-lg px-1 py-2 text-sm font-semibold hover:underline" style={{ color: 'var(--e-pine)' }}>← Teacher dashboard</Link>}
          {isAdminPage && pathname !== '/admin' && <Link to="/admin" className="mb-4 inline-flex items-center gap-2 rounded-lg px-1 py-2 text-sm font-semibold hover:underline lg:hidden" style={{ color: 'var(--e-pine)' }}>← Admin dashboard</Link>}
          <Recovery key={pathname}><Outlet /></Recovery>
        </main>
      </div>
      <ZoomControl zoom={zoom} onZoomChange={setZoom} defaultZoom={1} bg="var(--e-surface)" border="var(--e-rule-strong)" color="var(--e-ink)" />
    </div>
  );
}

function RootRedirect() {
  const { user, isAuthenticated, activePortal, loading } = useAuth();

  if (loading) return null;
  if (!isAuthenticated) return <Navigate to="/login" replace />;

  const allowedPortals = getAllowedPortals(user);
  if (allowedPortals.includes(activePortal) && PORTAL_HOME_PATHS[activePortal]) {
    return <Navigate to={PORTAL_HOME_PATHS[activePortal]} replace />;
  }

  return <Navigate to={getHomePathForUser(user)} replace />;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <ActivityTracker />
          <Suspense fallback={<div role="status" aria-live="polite" className="erp grid min-h-screen place-items-center">Loading...</div>}>
          <Routes>
            {/* Public Routes */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/academics" element={<AcademicsPage />} />
            <Route path="/facilities" element={<FacilitiesPage />} />
            <Route path="/gallery" element={<GalleryPage />} />
            <Route path="/notices" element={<NoticesPage />} />
            <Route path="/admissions" element={<AdmissionsPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/refund-policy" element={<RefundPolicyPage />} />
            <Route path="/fee-structure" element={<FeeStructurePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/setup-owner" element={<OwnerSetupPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/admin-dashboard" element={<Navigate to="/admin" replace />} />
            <Route path="/student-dashboard" element={<Navigate to="/student" replace />} />
            <Route path="/teacher-dashboard" element={<Navigate to="/teacher" replace />} />

            {/* Authenticated Portals Layout */}
            <Route element={<PortalLayout />}>
              {/* Admin Portal */}
              <Route path="/admin" element={<ProtectedRoute allowedRoles={['owner', 'super_admin', 'admin']} />}>
                <Route index element={<AdminDashboard />} />
                <Route path="students" element={<StudentsManagement />} />
                <Route path="teachers" element={<TeachersManagement />} />
                <Route path="classes" element={<ClassesManagement />} />
                <Route path="subjects" element={<SubjectsManagement />} />
                <Route path="sessions" element={<SessionsManagement />} />
                <Route path="academic-year" element={<AcademicYearManagement />} />
                <Route path="examinations" element={<ExamsManagement />} />
                <Route path="marks" element={<MarksOverview />} />
                <Route path="results" element={<ResultsManagement />} />
                <Route path="publication" element={<ResultPublicationPortal />} />
                <Route path="promotions" element={<PromotionsManagement />} />
                <Route path="users" element={<UsersManagement />} />
                <Route path="settings" element={<SchoolSettings />} />
                <Route path="public-website" element={<PublicWebsiteManagement />} />
                <Route path="school-profile" element={<SchoolProfileWebsiteSettings />} />
                <Route path="audit-logs" element={<AuditLogsPage />} />
                <Route path="sign-in-security" element={<AdminSecurity />} />
                <Route path="daily-review" element={<DailyReview />} />
                <Route path="login-access" element={<LoginAccess />} />
                <Route path="operations" element={<ProtectedRoute allowedRoles={['owner', 'super_admin']}><Operations /></ProtectedRoute>} />
                <Route path="activity" element={<ProtectedRoute allowedRoles={['owner', 'super_admin']}><ActivityPage /></ProtectedRoute>} />
                <Route path="attendance" element={<AttendanceLayout role="admin"/>}>
                  <Route index element={<AdminAttendanceDashboard />} />
                  <Route path="lectures" element={<AdminAttendanceDashboard page="lectures" />} />
                  <Route path="progress" element={<AdminAttendanceDashboard page="progress" />} />
                  <Route path="classes" element={<AdminAttendanceDashboard page="classes" />} />
                  <Route path="analytics" element={<AdminAttendanceDashboard page="analytics" />} />
                  <Route path="mark" element={<TeacherAttendanceMark />} />
                  <Route path="history" element={<AdminAttendanceHistory />} />
                  <Route path="reports" element={<AdminAttendanceReports />} />
                </Route>

                {/* Accounts sub-routes under /admin/accounts */}
                <Route path="accounts" element={<AccountsDashboard />} />
                <Route path="accounts/fee-structures" element={<FeeStructures />} />
                <Route path="accounts/student-fees" element={<StudentFees />} />
                <Route path="accounts/fee-collection" element={<FeeCollection />} />
                <Route path="accounts/receipts" element={<FeeReceipts />} />
                <Route path="accounts/expenses" element={<ExpenseManagement />} />
                <Route
                  path="accounts/salaries"
                  element={
                    <ProtectedRoute allowedRoles={['owner', 'super_admin', 'accounts_admin']}>
                      <SalaryManagement />
                    </ProtectedRoute>
                  }
                />
                <Route path="accounts/discounts" element={<DiscountManagement />} />
                <Route path="accounts/reports" element={<Reports />} />
              </Route>

              {/* Dedicated Accounts Portal (/accounts/*) */}
              <Route
                path="/accounts"
                element={<ProtectedRoute allowedRoles={['owner', 'super_admin', 'admin', 'accounts_admin', 'accounts_staff']} />}
              >
                <Route index element={<AccountsDashboard />} />
                <Route path="fee-structures" element={<FeeStructures />} />
                <Route path="student-fees" element={<StudentFees />} />
                <Route path="fee-collection" element={<FeeCollection />} />
                <Route path="receipts" element={<FeeReceipts />} />
                <Route path="expenses" element={<ExpenseManagement />} />
                <Route
                  path="salaries"
                  element={
                    <ProtectedRoute allowedRoles={['owner', 'super_admin', 'accounts_admin']}>
                      <SalaryManagement />
                    </ProtectedRoute>
                  }
                />
                <Route path="discounts" element={<DiscountManagement />} />
                <Route path="reports" element={<Reports />} />
              </Route>

              {/* Teacher Portal */}
              <Route path="/teacher" element={<ProtectedRoute allowedRoles={['teacher']} />}>
                <Route index element={<TeacherDashboard />} />
                <Route path="salary-slips" element={<TeacherSalarySlips />} />
                <Route path="marks-entry" element={<MarksEntrySheet />} />
                <Route path="results" element={<TeacherResultsReview />} />
                <Route path="promotions" element={<TeacherPromotionRequest />} />
                <Route path="attendance" element={<AttendanceLayout role="teacher"/>}>
                  <Route index element={<TeacherAttendanceDashboard />} />
                  <Route path="lectures" element={<TeacherAttendanceDashboard page="lectures" />} />
                  <Route path="progress" element={<TeacherAttendanceDashboard page="progress" />} />
                  <Route path="classes" element={<TeacherAttendanceDashboard page="classes" />} />
                  <Route path="mark" element={<TeacherAttendanceMark />} />
                  <Route path="history" element={<TeacherAttendanceHistory />} />
                  <Route path="reports" element={<TeacherAttendanceReports />} />
                </Route>
              </Route>

              {/* Student Portal */}
              <Route path="/student" element={<ProtectedRoute allowedRoles={['student']} />}>
                <Route index element={<StudentHome />} />
                <Route path="overview" element={<StudentDashboard view="overview" />} />
                <Route path="notifications/*" element={<Notice/>} />
                <Route path="notifications" element={<StudentDashboard view="notifications" />} />
                <Route path="fees" element={<StudentFeeDetails />} />
                <Route path="online-payments" element={<StudentOnlinePayments />} />
                <Route path="attendance" element={<AttendanceLayout role="student"/>}>
                  <Route index element={<StudentAttendance />} />
                  <Route path="subjects" element={<StudentAttendance page="subjects" />} />
                  <Route path="planner" element={<StudentAttendance page="planner" />} />
                  <Route path="calendar" element={<StudentAttendance page="calendar" />} />
                  <Route path="history" element={<StudentAttendance page="history" />} />
                </Route>
                <Route path="marksheets" element={<StudentDashboard view="marksheets" />} />
                <Route path="history" element={<StudentHistory />} />
              </Route>

              {/* Dedicated Result Publication Portal */}
              <Route path="/publication" element={<ProtectedRoute allowedRoles={['owner', 'super_admin', 'admin']} />}>
                <Route index element={<ResultPublicationPortal />} />
                <Route path="*" element={<ResultPublicationPortal />} />
              </Route>
            </Route>

            {/* 404 Fallback */}
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
