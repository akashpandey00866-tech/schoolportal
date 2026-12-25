import React, { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';

// Components
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import ProtectedRoute, { getHomePathForUser } from './components/ProtectedRoute';
import { PORTAL_HOME_PATHS, getAllowedPortals } from './components/erp/portalRoutes';
import './components/erp/admin-shell.css';

// Auth Pages
import LoginPage from './pages/auth/LoginPage';
import OwnerSetupPage from './pages/auth/OwnerSetupPage';
import ResetPasswordPage from './pages/auth/ResetPasswordPage';
import LandingPage from './pages/LandingPage';

// Public Pages
import AboutPage from './pages/public/AboutPage';
import AcademicsPage from './pages/public/AcademicsPage';
import FacilitiesPage from './pages/public/FacilitiesPage';
import GalleryPage from './pages/public/GalleryPage';
import NoticesPage from './pages/public/NoticesPage';
import AdmissionsPage from './pages/public/AdmissionsPage';
import ContactPage from './pages/public/ContactPage';
import PrivacyPolicyPage from './pages/public/PrivacyPolicyPage';
import TermsPage from './pages/public/TermsPage';
import RefundPolicyPage from './pages/public/RefundPolicyPage';
import FeeStructurePage from './pages/public/FeeStructurePage';

// Admin Pages
import AdminDashboard from './pages/admin/AdminDashboard';
import StudentsManagement from './pages/admin/StudentsManagement';
import TeachersManagement from './pages/admin/TeachersManagement';
import ClassesManagement from './pages/admin/ClassesManagement';
import SubjectsManagement from './pages/admin/SubjectsManagement';
import SessionsManagement from './pages/admin/SessionsManagement';
import ExamsManagement from './pages/admin/ExamsManagement';
import MarksOverview from './pages/admin/MarksOverview';
import ResultsManagement from './pages/admin/ResultsManagement';
import ResultPublicationPortal from './pages/admin/ResultPublicationPortal';
import PromotionsManagement from './pages/admin/PromotionsManagement';
import UsersManagement from './pages/admin/UsersManagement';
import SchoolSettings from './pages/admin/SchoolSettings';
import PublicWebsiteManagement from './pages/admin/PublicWebsiteManagement';
import SchoolProfileWebsiteSettings from './pages/admin/SchoolProfileWebsiteSettings';
import AuditLogsPage from './pages/admin/AuditLogsPage';
import AdminAttendanceDashboard from './attendance/pages/admin/AdminAttendanceDashboard';
import AdminAttendanceReports from './attendance/pages/admin/AdminAttendanceReports';
import AdminAttendanceHistory from './attendance/pages/admin/AdminAttendanceHistory';

// Accounts Pages
import AccountsDashboard from './pages/accounts/AccountsDashboard.jsx';
import ExpenseManagement from './pages/accounts/ExpenseManagement.jsx';
import FeeCollection from './pages/accounts/FeeCollection.jsx';
import FeeReceipts from './pages/accounts/FeeReceipts.jsx';
import FeeStructures from './pages/accounts/FeeStructures.jsx';
import SalaryManagement from './pages/accounts/SalaryManagement.jsx';
import StudentFees from './pages/accounts/StudentFees.jsx';
import DiscountManagement from './pages/accounts/DiscountManagement.jsx';
import Reports from './pages/accounts/Reports.jsx';

// Teacher Pages
import TeacherDashboard from './pages/teacher/TeacherDashboard';
import MarksEntrySheet from './pages/teacher/MarksEntrySheet';
import TeacherResultsReview from './pages/teacher/TeacherResultsReview';
import TeacherPromotionRequest from './pages/teacher/TeacherPromotionRequest';
import TeacherAttendanceDashboard from './attendance/pages/teacher/TeacherAttendanceDashboard';
import TeacherAttendanceMark from './attendance/pages/teacher/TeacherAttendanceMark';
import TeacherAttendanceHistory from './attendance/pages/teacher/TeacherAttendanceHistory';
import TeacherAttendanceReports from './attendance/pages/teacher/TeacherAttendanceReports';

// Student Pages
import StudentDashboard from './pages/student/StudentDashboard';
import StudentHistory from './pages/student/StudentHistory';
import StudentFeeDetails from './pages/student/StudentFeeDetails';
import StudentOnlinePayments from './pages/student/StudentOnlinePayments';
import StudentAttendance from './attendance/pages/student/StudentAttendance';
import './attendance/attendance-theme.css';
import AttendanceMobileNav from './attendance/components/AttendanceMobileNav';

const attendancePage = (page) => <div className="attendance-module">{page}<AttendanceMobileNav /></div>;

// 404
import NotFoundPage from './pages/NotFoundPage';

function PortalLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { isAuthenticated, loading } = useAuth();
  const { pathname } = useLocation();
  const isAdminPage = pathname === '/admin' || pathname.startsWith('/admin/');

  if (loading) {
    return (
      <div className="erp grid min-h-screen place-items-center">
        <div
          className="h-8 w-8 animate-spin rounded-full border-b-2"
          style={{ borderColor: 'var(--e-pine)' }}
        />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className={`erp flex h-screen h-[100dvh] overflow-hidden flex-col${isAdminPage ? ' erp-admin-shell' : ''}`}>
      <Navbar onToggleSidebar={() => setSidebarOpen(!sidebarOpen)} />
      <div className={`flex min-h-0 min-w-0 flex-1 overflow-hidden${isAdminPage ? ' erp-admin-body' : ''}`}>
        <Sidebar
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          onOpenMenu={() => setSidebarOpen(true)}
        />
        <main id="workspace" className="erp-main min-h-0 min-w-0 flex-1 overflow-y-auto pb-24 lg:pb-0">
          <Outlet />
        </main>
      </div>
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
                <Route path="attendance" element={attendancePage(<AdminAttendanceDashboard />)} />
                <Route path="attendance/mark" element={attendancePage(<TeacherAttendanceMark />)} />
                <Route path="attendance/reports" element={attendancePage(<AdminAttendanceReports />)} />
                <Route path="attendance/history" element={attendancePage(<AdminAttendanceHistory />)} />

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
                <Route path="marks-entry" element={<MarksEntrySheet />} />
                <Route path="results" element={<TeacherResultsReview />} />
                <Route path="promotions" element={<TeacherPromotionRequest />} />
                <Route path="attendance" element={attendancePage(<TeacherAttendanceDashboard />)} />
                <Route path="attendance/mark" element={attendancePage(<TeacherAttendanceMark />)} />
                <Route path="attendance/history" element={attendancePage(<TeacherAttendanceHistory />)} />
                <Route path="attendance/reports" element={attendancePage(<TeacherAttendanceReports />)} />
              </Route>

              {/* Student Portal */}
              <Route path="/student" element={<ProtectedRoute allowedRoles={['student']} />}>
                <Route index element={<StudentDashboard />} />
                <Route path="fees" element={<StudentFeeDetails />} />
                <Route path="online-payments" element={<StudentOnlinePayments />} />
                <Route path="attendance" element={attendancePage(<StudentAttendance />)} />
                <Route path="marksheets" element={<StudentDashboard />} />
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
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
