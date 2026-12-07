import React, { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';

// Components
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import ProtectedRoute, { getHomePathForUser } from './components/ProtectedRoute';

// Auth Pages
import LoginPage from './pages/auth/LoginPage';
import OwnerSetupPage from './pages/auth/OwnerSetupPage';
import ResetPasswordPage from './pages/auth/ResetPasswordPage';
import LandingPage from './pages/LandingPage';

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

// 404
import NotFoundPage from './pages/NotFoundPage';

function PortalLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-500">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 transition-colors">
      <Navbar onToggleSidebar={() => setSidebarOpen(!sidebarOpen)} />
      <div className="flex-1 flex overflow-hidden">
        <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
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

  if (activePortal === 'accounts') return <Navigate to="/accounts" replace />;
  if (activePortal === 'teacher') return <Navigate to="/teacher" replace />;
  if (activePortal === 'student') return <Navigate to="/student" replace />;
  if (activePortal === 'result_publication') return <Navigate to="/publication" replace />;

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
            <Route path="/login" element={<LoginPage />} />
            <Route path="/setup-owner" element={<OwnerSetupPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/admin-dashboard" element={<Navigate to="/admin" replace />} />
            <Route path="/student-dashboard" element={<Navigate to="/student" replace />} />
            <Route path="/teacher-dashboard" element={<Navigate to="/teacher" replace />} />

            {/* Authenticated Portals Layout */}
            <Route element={<PortalLayout />}>
              {/* Admin Portal */}
              <Route path="/admin" element={<ProtectedRoute allowedRoles={['super_admin', 'admin']} />}>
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
                <Route path="audit-logs" element={<AuditLogsPage />} />
                <Route path="attendance" element={<AdminAttendanceDashboard />} />
                <Route path="attendance/reports" element={<AdminAttendanceReports />} />
                <Route path="attendance/history" element={<AdminAttendanceHistory />} />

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
                    <ProtectedRoute allowedRoles={['super_admin', 'accounts_admin']}>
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
                element={<ProtectedRoute allowedRoles={['super_admin', 'admin', 'accounts_admin', 'accounts_staff']} />}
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
                    <ProtectedRoute allowedRoles={['super_admin', 'accounts_admin']}>
                      <SalaryManagement />
                    </ProtectedRoute>
                  }
                />
                <Route path="discounts" element={<DiscountManagement />} />
                <Route path="reports" element={<Reports />} />
              </Route>

              {/* Teacher Portal */}
              <Route path="/teacher" element={<ProtectedRoute allowedRoles={['super_admin', 'teacher']} />}>
                <Route index element={<TeacherDashboard />} />
                <Route path="marks-entry" element={<MarksEntrySheet />} />
                <Route path="results" element={<TeacherResultsReview />} />
                <Route path="promotions" element={<TeacherPromotionRequest />} />
                <Route path="attendance" element={<TeacherAttendanceDashboard />} />
                <Route path="attendance/mark" element={<TeacherAttendanceMark />} />
                <Route path="attendance/history" element={<TeacherAttendanceHistory />} />
                <Route path="attendance/reports" element={<TeacherAttendanceReports />} />
              </Route>

              {/* Student Portal */}
              <Route path="/student" element={<ProtectedRoute allowedRoles={['super_admin', 'student']} />}>
                <Route index element={<StudentDashboard />} />
                <Route path="fees" element={<StudentFeeDetails />} />
                <Route path="online-payments" element={<StudentOnlinePayments />} />
                <Route path="attendance" element={<StudentAttendance />} />
                <Route path="marksheets" element={<StudentDashboard />} />
                <Route path="history" element={<StudentHistory />} />
              </Route>

              {/* Dedicated Result Publication Portal */}
              <Route path="/publication" element={<ProtectedRoute allowedRoles={['super_admin', 'admin']} />}>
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
