import api from '../../services/api';

/**
 * Attendance API Service
 * Centralized API calls for attendance management
 */

// Teacher Attendance APIs
export const teacherAttendanceApi = {
  // Dashboard
  getDashboardStats: () => api.get('/attendance/dashboard/stats'),
  
  // Assigned Classes
  getAssignedClasses: () => api.get('/attendance/assigned-classes'),
  
  // Students for Attendance
  getStudentsForAttendance: (classId, sectionId) => 
    api.get('/attendance/students', { params: { classId, sectionId } }),
  
  // Mark/Update Attendance
  markAttendance: (data) => api.post('/attendance', data),
  
  // Attendance History
  getAttendanceHistory: (filters = {}) => 
    api.get('/attendance/history', { params: filters }),
  
  // Attendance Reports
  getAttendanceReports: (params) => 
    api.get('/attendance/reports', { params }),
  
  // Export
  exportAttendance: (format, params = {}) => 
    api.get(`/attendance/reports/export/${format}`, { 
      params, 
      responseType: 'blob' 
    }),
  
  // Teacher Attendance by Subject
  getAttendanceBySubject: (params) => 
    api.get('/attendance/by-subject', { params }),
  
  // Sections for Class
  getSections: (classId) => 
    api.get('/sections', { params: { classId, isActive: 'true' } }),
  
  // Subjects for Class
  getSubjects: (classId) => 
    api.get('/subjects', { params: { classId, isActive: 'true' } }),
  
  // Sessions
  getSessions: () => api.get('/sessions'),
  
  // Classes
  getClasses: () => api.get('/classes'),
  
  // Subjects
  getSubjects: () => api.get('/subjects')
};

// Student Attendance APIs
export const studentAttendanceApi = {
  // Get own attendance
  getMyAttendance: (filters = {}) => 
    api.get('/attendance', { params: filters }),
  
  // Export own attendance
  exportAttendance: (format, filters = {}) => 
    api.get(`/attendance/export/${format}`, { 
      params: filters, 
      responseType: 'blob' 
    }),
  
  // Get attendance summary
  getAttendanceSummary: (filters = {}) => 
    api.get('/attendance/summary', { params: filters })
};

// Admin Attendance APIs
export const adminAttendanceApi = {
  // Dashboard Stats
  getDashboardStats: () => api.get('/admin/attendance/dashboard/stats'),
  
  // All Attendance Records
  getAllAttendance: (filters = {}) => 
    api.get('/attendance', { params: filters }),
  
  // Attendance History
  getAttendanceHistory: (filters = {}) => 
    api.get('/attendance/history', { params: filters }),
  
  // Attendance Reports
  getReports: (params) => 
    api.get('/attendance/reports', { params }),
  
  // Export
  exportAttendance: (format, params = {}) => 
    api.get(`/attendance/reports/export/${format}`, { 
      params, 
      responseType: 'blob' 
    }),
  
  // Teacher Submission Activity
  getTeacherSubmissions: (filters = {}) => 
    api.get('/attendance/teacher-submissions', { params: filters }),
  
  // Missing Submissions
  getMissingSubmissions: (filters = {}) => 
    api.get('/attendance/missing-submissions', { params: filters }),
  
  // Low Attendance Students
  getLowAttendanceStudents: (threshold = 75, filters = {}) => 
    api.get('/attendance/low-attendance', { 
      params: { threshold, ...filters } 
    }),
  
  // Class-wise Attendance
  getClassAttendance: (classId, filters = {}) => 
    api.get(`/attendance/class/${classId}`, { params: filters }),
  
  // Section-wise Attendance
  getSectionAttendance: (sectionId, filters = {}) => 
    api.get(`/attendance/section/${sectionId}`, { params: filters }),
  
  // Teacher-wise Attendance
  getTeacherAttendance: (teacherId, filters = {}) => 
    api.get(`/attendance/teacher/${teacherId}`, { params: filters })
};

// Generic Attendance APIs (shared)
export const attendanceApi = {
  // Get attendance with filters
  getAttendance: (filters = {}) => 
    api.get('/attendance', { params: filters }),
  
  // Get single attendance record
  getAttendanceById: (id) => 
    api.get(`/attendance/${id}`),
  
  // Create/Update attendance
  saveAttendance: (data) => api.post('/attendance', data),
  
  // Get attendance history for specific class/section/date
  getHistory: (classId, sectionId, date) => 
    api.get('/attendance/history', { 
      params: { classId, sectionId, date } 
    }),
  
  // Get students for attendance
  getStudents: (classId, sectionId, sessionId) => 
    api.get('/attendance/students', { 
      params: { classId, sectionId, sessionId } 
    }),
  
  // Export attendance
  export: (format, filters = {}) => 
    api.get(`/attendance/export/${format}`, { 
      params: filters, 
      responseType: 'blob' 
    }),
  
  // Get attendance reports
  getReports: (params) => 
    api.get('/attendance/reports', { params }),
  
  // Export reports
  exportReports: (format, params = {}) => 
    api.get(`/attendance/reports/export/${format}`, { 
      params, 
      responseType: 'blob' 
    }),
  
  // Get Razorpay config (for fee payments)
  getRazorpayConfig: () => api.get('/accounts/razorpay/config')
};

// Utility functions
export const attendanceUtils = {
  // Format date for API
  formatDateForApi: (date) => {
    if (!date) return '';
    const d = new Date(date);
    return d.toISOString().split('T')[0];
  },
  
  // Parse date from API
  parseDateFromApi: (dateStr) => {
    if (!dateStr) return null;
    return new Date(dateStr + 'T00:00:00');
  },
  
  // Calculate attendance percentage
  calculatePercentage: (present, total) => {
    if (total === 0) return 0;
    return ((present / total) * 100).toFixed(1);
  },
  
  // Get status color
  getStatusColor: (status) => {
    const colors = {
      PRESENT: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400',
      ABSENT: 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400',
      LATE: 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
      HALF_DAY: 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400',
      LEAVE: 'bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400',
      EXCUSED: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400'
    };
    return colors[status] || 'bg-slate-100 text-slate-700';
  },
  
  // Get status icon
  getStatusIcon: (status) => {
    const icons = {
      PRESENT: 'CheckCircle2',
      ABSENT: 'XCircle',
      LATE: 'Clock',
      HALF_DAY: 'MinusCircle',
      LEAVE: 'AlertTriangle',
      EXCUSED: 'MinusCircle'
    };
    return icons[status] || 'MinusCircle';
  },
  
  // Format date for display
  formatDate: (dateStr, options = {}) => {
    if (!dateStr) return '—';
    try {
      return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        ...options
      });
    } catch {
      return dateStr;
    }
  },
  
  // Format date for input
  formatDateForInput: (dateStr) => {
    if (!dateStr) return '';
    return dateStr.split('T')[0];
  }
};

export default {
  teacher: teacherAttendanceApi,
  student: studentAttendanceApi,
  admin: adminAttendanceApi,
  common: attendanceApi,
  utils: attendanceUtils
};