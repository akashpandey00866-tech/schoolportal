// Dashboard hooks
export * from './useDashboardQueries.js';

// Student hooks
export * from './useStudentQueries.mjs';

// Teacher hooks
export * from './useTeacherQueries.mjs';

// Academic hooks (Classes, Sections, Subjects, Sessions)
export * from './useAcademicQueries.mjs';

// Result hooks
export * from './useResultQueries.mjs';

// Attendance hooks
export * from './useAttendanceQueries.mjs';

// Finance hooks (Fees, Expenses, Salaries, Discounts, Transactions)
export * from './useFinanceQueries.mjs';

// System hooks (Settings, Notifications, Audit Logs, Promotions, Examinations, Marks, Users, Reports, Razorpay)
export * from './useSystemQueries.mjs';

// Core query client and utilities
export { queryClient, queryKeys, invalidateQueries, clearUserCache, createUserSpecificKey } from '../queryClient.mjs';