import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Cache data for 5 minutes by default
      staleTime: 5 * 60 * 1000,
      // Keep unused data in cache for 10 minutes
      gcTime: 10 * 60 * 1000,
      // Retry failed requests 2 times
      retry: 2,
      // Retry delay with exponential backoff
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
      // Don't refetch on window focus by default (can be overridden per query)
      refetchOnWindowFocus: false,
      // Don't refetch on reconnect by default
      refetchOnReconnect: false,
      // Prevent duplicate simultaneous requests
      // structuralSharing: true (default)
    },
    mutations: {
      // Retry mutations once on network errors, but don't retry on 4xx errors
      retry: (failureCount, error) => {
        if (error?.response?.status >= 400 && error?.response?.status < 500) {
          return false;
        }
        return failureCount < 1;
      },
    },
  },
});

// Query key factories for consistent cache keys
export const queryKeys = {
  // Auth
  auth: {
    me: ['auth', 'me'],
    user: (id) => ['auth', 'user', id],
  },

  // Dashboard
  dashboard: {
    admin: (filters = {}) => ['dashboard', 'admin', filters],
    teacher: (filters = {}) => ['dashboard', 'teacher', filters],
    student: (filters = {}) => ['dashboard', 'student', filters],
    accounts: (filters = {}) => ['dashboard', 'accounts', filters],
    attendance: (filters = {}) => ['dashboard', 'attendance', filters],
  },

  // Students
  students: {
    list: (params = {}) => ['students', 'list', params],
    detail: (id) => ['students', 'detail', id],
    fees: (studentId, params = {}) => ['students', 'fees', studentId, params],
    results: (studentId, params = {}) => ['students', 'results', studentId, params],
    attendance: (studentId, params = {}) => ['students', 'attendance', studentId, params],
  },

  // Teachers
  teachers: {
    list: (params = {}) => ['teachers', 'list', params],
    detail: (id) => ['teachers', 'detail', id],
    attendance: (params = {}) => ['teachers', 'attendance', params],
  },

  // Classes & Sections
  classes: {
    list: (params = {}) => ['classes', 'list', params],
    detail: (id) => ['classes', 'detail', id],
  },
  sections: {
    list: (params = {}) => ['sections', 'list', params],
    detail: (id) => ['sections', 'detail', id],
  },

  // Subjects
  subjects: {
    list: (params = {}) => ['subjects', 'list', params],
    detail: (id) => ['subjects', 'detail', id],
  },

  // Sessions
  sessions: {
    list: (params = {}) => ['sessions', 'list', params],
    detail: (id) => ['sessions', 'detail', id],
  },

  // Results
  results: {
    list: (params = {}) => ['results', 'list', params],
    detail: (id) => ['results', 'detail', id],
    published: (params = {}) => ['results', 'published', params],
  },

  // Attendance
  attendance: {
    list: (params = {}) => ['attendance', 'list', params],
    detail: (id) => ['attendance', 'detail', id],
    reports: (params = {}) => ['attendance', 'reports', params],
  },

  // Fee Management
  fees: {
    structures: (params = {}) => ['fees', 'structures', params],
    studentFees: (params = {}) => ['fees', 'student-fees', params],
    payments: (params = {}) => ['fees', 'payments', params],
    receipts: (params = {}) => ['fees', 'receipts', params],
  },

  // Expenses
  expenses: {
    list: (params = {}) => ['expenses', 'list', params],
    detail: (id) => ['expenses', 'detail', id],
    categories: (params = {}) => ['expenses', 'categories', params],
  },

  // Salaries
  salaries: {
    list: (params = {}) => ['salaries', 'list', params],
    detail: (id) => ['salaries', 'detail', id],
  },

  // Reports
  reports: {
    financial: (params = {}) => ['reports', 'financial', params],
    academic: (params = {}) => ['reports', 'academic', params],
    attendance: (params = {}) => ['reports', 'attendance', params],
  },

  // Settings
  settings: {
    all: ['settings'],
    school: ['settings', 'school'],
  },

  // Notifications
  notifications: {
    list: (params = {}) => ['notifications', 'list', params],
    unreadCount: () => ['notifications', 'unread-count'],
  },

  // Audit Logs
  auditLogs: {
    list: (params = {}) => ['audit-logs', 'list', params],
  },

  // Promotions
  promotions: {
    list: (params = {}) => ['promotions', 'list', params],
    detail: (id) => ['promotions', 'detail', id],
  },

  // Examinations
  examinations: {
    list: (params = {}) => ['examinations', 'list', params],
    detail: (id) => ['examinations', 'detail', id],
  },

  // Marks
  marks: {
    entry: (params = {}) => ['marks', 'entry', params],
  },

  // Users
  users: {
    list: (params = {}) => ['users', 'list', params],
    detail: (id) => ['users', 'detail', id],
  },

  // Discounts
  discounts: {
    list: (params = {}) => ['discounts', 'list', params],
    detail: (id) => ['discounts', 'detail', id],
  },

  // Transactions
  transactions: {
    list: (params = {}) => ['transactions', 'list', params],
  },

  // Razorpay
  razorpay: {
    config: () => ['razorpay', 'config'],
    orders: (params = {}) => ['razorpay', 'orders', params],
  },
};

// Helper to create a query key with current user context for sensitive data
export const createUserSpecificKey = (baseKey, userId) => [...baseKey, 'user', userId];

// Cache invalidation helpers
export const invalidateQueries = {
  // Invalidate all dashboard queries
  allDashboards: () => queryClient.invalidateQueries({ queryKey: ['dashboard'] }),

  // Student related
  student: (studentId) => queryClient.invalidateQueries({ queryKey: ['students', 'detail', studentId] }),
  studentList: () => queryClient.invalidateQueries({ queryKey: ['students', 'list'] }),
  studentFees: (studentId) => queryClient.invalidateQueries({ queryKey: ['fees', 'student-fees', studentId] }),
  studentResults: (studentId) => queryClient.invalidateQueries({ queryKey: ['students', 'results', studentId] }),
  studentAttendance: (studentId) => queryClient.invalidateQueries({ queryKey: ['students', 'attendance', studentId] }),

  // Teacher related
  teacher: (teacherId) => queryClient.invalidateQueries({ queryKey: ['teachers', 'detail', teacherId] }),
  teacherList: () => queryClient.invalidateQueries({ queryKey: ['teachers', 'list'] }),

  // Academic data
  classes: () => queryClient.invalidateQueries({ queryKey: ['classes', 'list'] }),
  sections: () => queryClient.invalidateQueries({ queryKey: ['sections', 'list'] }),
  subjects: () => queryClient.invalidateQueries({ queryKey: ['subjects', 'list'] }),
  sessions: () => queryClient.invalidateQueries({ queryKey: ['sessions', 'list'] }),

  // Results
  results: (params) => queryClient.invalidateQueries({ queryKey: ['results', 'list', params] }),
  allResults: () => queryClient.invalidateQueries({ queryKey: ['results'] }),

  // Attendance
  attendance: (params) => queryClient.invalidateQueries({ queryKey: ['attendance', 'list', params] }),
  allAttendance: () => queryClient.invalidateQueries({ queryKey: ['attendance'] }),

  // Fees
  fees: () => queryClient.invalidateQueries({ queryKey: ['fees'] }),
  feeStructures: () => queryClient.invalidateQueries({ queryKey: ['fees', 'structures'] }),

  // Expenses
  expenses: () => queryClient.invalidateQueries({ queryKey: ['expenses'] }),

  // Salaries
  salaries: () => queryClient.invalidateQueries({ queryKey: ['salaries'] }),

  // Notifications
  notifications: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),

  // Audit logs
  auditLogs: () => queryClient.invalidateQueries({ queryKey: ['audit-logs'] }),

  // Promotions
  promotions: () => queryClient.invalidateQueries({ queryKey: ['promotions'] }),

  // Settings
  settings: () => queryClient.invalidateQueries({ queryKey: ['settings'] }),

  // Users
  users: () => queryClient.invalidateQueries({ queryKey: ['users'] }),

  // Discounts
  discounts: () => queryClient.invalidateQueries({ queryKey: ['discounts'] }),

  // Transactions
  transactions: () => queryClient.invalidateQueries({ queryKey: ['transactions'] }),
};

// Clear user-specific cache on logout
export const clearUserCache = (userId) => {
  if (userId) {
    queryClient.removeQueries({ queryKey: ['students', 'detail', userId] });
    queryClient.removeQueries({ queryKey: ['teachers', 'detail', userId] });
    queryClient.removeQueries({ queryKey: ['fees', 'student-fees', userId] });
    queryClient.removeQueries({ queryKey: ['students', 'results', userId] });
    queryClient.removeQueries({ queryKey: ['students', 'attendance', userId] });
    queryClient.removeQueries({ queryKey: ['notifications', 'unread-count'] });
  }
  // Clear all user-specific caches
  queryClient.removeQueries({ queryKey: ['auth'] });
  queryClient.removeQueries({ queryKey: ['dashboard'] });
};

export default queryClient;