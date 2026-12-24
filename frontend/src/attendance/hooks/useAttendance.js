import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import attendanceApi from '../services/attendanceApi';

// Query Keys
export const attendanceKeys = {
  all: ['attendance'],
  dashboardStats: () => [...attendanceKeys.all, 'dashboardStats'],
  assignedClasses: () => [...attendanceKeys.all, 'assignedClasses'],
  students: (classId, sectionId) => [...attendanceKeys.all, 'students', classId, sectionId],
  history: (filters) => [...attendanceKeys.all, 'history', filters],
  reports: (params) => [...attendanceKeys.all, 'reports', params],
  studentAttendance: (studentId, filters) => [...attendanceKeys.all, 'student', studentId, filters],
  sections: (classId) => [...attendanceKeys.all, 'sections', classId],
  subjects: (classId) => [...attendanceKeys.all, 'subjects', classId],
  sessions: () => [...attendanceKeys.all, 'sessions'],
  classes: () => [...attendanceKeys.all, 'classes'],
  subjects: () => [...attendanceKeys.all, 'subjects'],
  teacherAssignedClasses: () => [...attendanceKeys.all, 'teacherAssignedClasses'],
  config: () => [...attendanceKeys.all, 'config']
};

// ==================== TEACHER ATTENDANCE HOOKS ====================

// Teacher Dashboard Stats
export function useTeacherDashboardStats() {
  return useQuery({
    queryKey: attendanceKeys.dashboardStats(),
    queryFn: async () => (await attendanceApi.teacher.getDashboardStats()).data.data,
    staleTime: 2 * 60 * 1000, // 2 minutes
  });
}

export function useTeacherAssignedClasses() {
  return useQuery({
    queryKey: attendanceKeys.assignedClasses(),
    queryFn: async () => (await attendanceApi.teacher.getAssignedClasses()).data.data,
    staleTime: 10 * 60 * 1000, // 10 minutes
  });
}

export function useStudentsForAttendance(classId, sectionId) {
  return useQuery({
    queryKey: attendanceKeys.students(classId, sectionId),
    queryFn: () => attendanceApi.teacher.getStudentsForAttendance(classId, sectionId),
    enabled: !!classId && !!sectionId,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}

export function useSections(classId) {
  return useQuery({
    queryKey: attendanceKeys.sections(classId),
    queryFn: () => attendanceApi.teacher.getSections(classId),
    enabled: !!classId,
    staleTime: 10 * 60 * 1000,
  });
}

export function useSubjects(classId) {
  return useQuery({
    queryKey: attendanceKeys.subjects(classId),
    queryFn: () => attendanceApi.teacher.getSubjects(classId),
    enabled: !!classId,
    staleTime: 10 * 60 * 1000,
  });
}

export function useSessions() {
  return useQuery({
    queryKey: attendanceKeys.sessions(),
    queryFn: attendanceApi.teacher.getSessions,
    staleTime: 30 * 60 * 1000, // 30 minutes
  });
}

export function useClasses() {
  return useQuery({
    queryKey: attendanceKeys.classes(),
    queryFn: attendanceApi.teacher.getClasses,
    staleTime: 30 * 60 * 1000,
  });
}
 
// Attendance History
export function useAttendanceHistory(filters) {
  return useQuery({
    queryKey: attendanceKeys.history(filters),
    queryFn: () => attendanceApi.common.getHistory(filters),
    staleTime: 2 * 60 * 1000,
  });
}

// Attendance Reports
export function useAttendanceReports(params) {
  return useQuery({
    queryKey: attendanceKeys.reports(params),
    queryFn: () => attendanceApi.common.getReports(params),
    enabled: !!params.fromDate && !!params.toDate,
    staleTime: 5 * 60 * 1000,
  });
}

// Student Attendance
export function useStudentAttendance(studentId, filters) {
  return useQuery({
    queryKey: attendanceKeys.studentAttendance(studentId, filters),
    queryFn: () => attendanceApi.student.getMyAttendance(filters),
    enabled: !!studentId,
    staleTime: 2 * 60 * 1000,
  });
}

// Attendance by Subject
export function useAttendanceBySubject(params) {
  return useQuery({
    queryKey: attendanceKeys.bySubject(params),
    queryFn: () => attendanceApi.teacher.getAttendanceBySubject(params),
    enabled: !!params.classId && !!params.subjectId && !!params.fromDate && !!params.toDate,
    staleTime: 5 * 60 * 1000,
  });
}

// Teacher Assigned Classes

// ==================== MUTATIONS ====================

// Mark Attendance
export function useMarkAttendance() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: (data) => attendanceApi.common.saveAttendance(data),
    onSuccess: (data, variables) => {
      // Invalidate related queries
      queryClient.invalidateQueries({ queryKey: attendanceKeys.history({}) });
      queryClient.invalidateQueries({ queryKey: attendanceKeys.dashboardStats() });
      queryClient.invalidateQueries({ queryKey: attendanceKeys.history({ classId: variables.classId, sectionId: variables.sectionId, date: variables.date }) });
    },
  });
}

// Update Attendance (same as mark for upsert)
export function useUpdateAttendance() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: (data) => attendanceApi.common.saveAttendance(data),
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({ queryKey: attendanceKeys.history({}) });
      queryClient.invalidateQueries({ queryKey: attendanceKeys.dashboardStats() });
      queryClient.invalidateQueries({ queryKey: attendanceKeys.history({ classId: variables.classId, sectionId: variables.sectionId, date: variables.date }) });
    },
  });
}

// Export Attendance
export function useExportAttendance() {
  return useMutation({
    mutationFn: async ({ format, params }) => {
      const res = await attendanceApi.common.export(format, params);
      const ext = format === 'excel' ? 'xlsx' : 'pdf';
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `attendance_${Date.now()}.${ext}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    },
  });
}


export function useAdminAttendance(filters) {
  return useQuery({
    queryKey: ['attendance', 'admin', 'list', filters],
    queryFn: () => attendanceApi.admin.getAllAttendance(filters),
    staleTime: 2 * 60 * 1000,
  });
}

export function useAdminAttendanceHistory(filters) {
  return useQuery({
    queryKey: ['attendance', 'admin', 'history', filters],
    queryFn: () => attendanceApi.admin.getAttendanceHistory(filters),
    staleTime: 2 * 60 * 1000,
  });
}

export function useAdminAttendanceReports(params) {
  return useQuery({
    queryKey: ['attendance', 'admin', 'reports', params],
    queryFn: () => attendanceApi.admin.getReports(params),
    enabled: !!params.fromDate && !!params.toDate,
    staleTime: 5 * 60 * 1000,
  });
}

export function useAdminTeacherSubmissions(filters) {
  return useQuery({
    queryKey: ['attendance', 'admin', 'teacherSubmissions', filters],
    queryFn: () => attendanceApi.admin.getTeacherSubmissions(filters),
    staleTime: 2 * 60 * 1000,
  });
}

export function useAdminMissingSubmissions(filters) {
  return useQuery({
    queryKey: ['attendance', 'admin', 'missingSubmissions', filters],
    queryFn: () => attendanceApi.admin.getMissingSubmissions(filters),
    staleTime: 2 * 60 * 1000,
  });
}

export function useAdminLowAttendanceStudents(threshold = 75, filters = {}) {
  return useQuery({
    queryKey: ['attendance', 'admin', 'lowAttendance', threshold, filters],
    queryFn: () => attendanceApi.admin.getLowAttendanceStudents(threshold, filters),
    staleTime: 5 * 60 * 1000,
  });
}

export function useAdminClassAttendance(classId, filters) {
  return useQuery({
    queryKey: ['attendance', 'admin', 'class', classId, filters],
    queryFn: () => attendanceApi.admin.getClassAttendance(classId, filters),
    enabled: !!classId,
    staleTime: 2 * 60 * 1000,
  });
}

export function useAdminExportAttendance() {
  return useMutation({
    mutationFn: async ({ format, params }) => {
      const res = await attendanceApi.admin.exportAttendance(format, params);
      const ext = format === 'excel' ? 'xlsx' : 'pdf';
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `attendance_${Date.now()}.${ext}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    },
  });
}

// ==================== STUDENT ATTENDANCE HOOKS ====================

export function useStudentAttendanceSummary(filters) {
  return useQuery({
    queryKey: ['attendance', 'student', 'summary', filters],
    queryFn: () => attendanceApi.student.getAttendanceSummary(filters),
    staleTime: 5 * 60 * 1000,
  });
}

export function useStudentExportAttendance() {
  return useMutation({
    mutationFn: async ({ format, filters }) => {
      const res = await attendanceApi.student.exportAttendance(format, filters);
      const ext = format === 'excel' ? 'xlsx' : 'pdf';
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `my_attendance_${Date.now()}.${ext}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    },
  });
}

// ==================== SHARED HOOKS ====================

export function useAttendanceConfig() {
  return useQuery({
    queryKey: attendanceKeys.config(),
    queryFn: attendanceApi.common.getAttendanceConfig,
    staleTime: 30 * 60 * 1000,
  });
}



export function useAttendanceSections(classId) {
  return useQuery({
    queryKey: attendanceKeys.sections(classId),
    queryFn: () => attendanceApi.teacher.getSections(classId),
    enabled: !!classId,
    staleTime: 10 * 60 * 1000,
  });
}

export function useAttendanceSubjects(classId) {
  return useQuery({
    queryKey: attendanceKeys.subjects(classId),
    queryFn: () => attendanceApi.teacher.getSubjects(classId),
    enabled: !!classId,
    staleTime: 10 * 60 * 1000,
  });
}
