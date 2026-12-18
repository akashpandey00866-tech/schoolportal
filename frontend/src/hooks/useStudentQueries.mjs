import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { queryKeys, invalidateQueries } from '../queryClient.mjs';

// ==================== STUDENT HOOKS ====================

/**
 * Get paginated list of students
 */
export function useStudents(params = {}) {
  return useQuery({
    queryKey: queryKeys.students.list(params),
    queryFn: async () => {
      const res = await api.get('/students', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load students');
      return res.data;
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

/**
 * Get single student detail
 */
export function useStudent(id, enabled = true) {
  return useQuery({
    queryKey: queryKeys.students.detail(id),
    queryFn: async () => {
      const res = await api.get(`/students/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load student');
      return res.data.data;
    },
    enabled: enabled && !!id,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

/**
 * Create a new student
 */
export function useCreateStudent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/students', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to create student');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.studentList();
    },
  });
}

/**
 * Update student
 */
export function useUpdateStudent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/students/${id}`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to update student');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      // Update the student detail cache
      queryClient.setQueryData(queryKeys.students.detail(variables.id), data);
      // Invalidate list to reflect changes
      invalidateQueries.studentList();
      // Invalidate related data
      invalidateQueries.studentFees(variables.id);
      invalidateQueries.studentResults(variables.id);
      invalidateQueries.studentAttendance(variables.id);
    },
  });
}

/**
 * Delete/Deactivate student
 */
export function useDeleteStudent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const res = await api.delete(`/students/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to delete student');
      return res.data;
    },
    onSuccess: (_, id) => {
      // Remove from cache
      queryClient.removeQueries({ queryKey: queryKeys.students.detail(id) });
      invalidateQueries.studentList();
    },
  });
}

// ==================== STUDENT FEE HOOKS ====================

/**
 * Get student fees
 */
export function useStudentFees(studentId, params = {}) {
  return useQuery({
    queryKey: queryKeys.students.fees(studentId, params),
    queryFn: async () => {
      const res = await api.get(`/accounts/student-fees`, { params: { studentId, ...params } });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load student fees');
      return res.data.data;
    },
    enabled: !!studentId,
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

// ==================== STUDENT RESULT HOOKS ====================

/**
 * Get student results
 */
export function useMyStudentProfile() {
  return useQuery({
    queryKey: ['students', 'me'],
    queryFn: async () => {
      const res = await api.get('/students/me', { timeout: 8000 });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load student profile');
      return res.data.data;
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: 1,
  });
}

export function useStudentResults(studentId, params = {}) {
  return useQuery({
    queryKey: queryKeys.students.results(studentId, params),
    queryFn: async () => {
      const res = await api.get('/results', { params: { studentId, ...params } });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load results');
      return res.data.data;
    },
    enabled: !!studentId,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

// ==================== STUDENT ATTENDANCE HOOKS ====================

/**
 * Get student attendance
 */
export function useStudentAttendance(studentId, params = {}) {
  return useQuery({
    queryKey: queryKeys.students.attendance(studentId, params),
    queryFn: async () => {
      const res = await api.get('/attendance', { params: { studentId, ...params } });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load attendance');
      return res.data.data;
    },
    enabled: !!studentId,
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}