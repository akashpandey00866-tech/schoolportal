import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { queryKeys, invalidateQueries } from '../queryClient.mjs';

// ==================== TEACHER HOOKS ====================

/**
 * Get paginated list of teachers
 */
export function useTeachers(params = {}) {
  return useQuery({
    queryKey: queryKeys.teachers.list(params),
    queryFn: async () => {
      const res = await api.get('/teachers', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load teachers');
      return res.data;
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

/**
 * Get single teacher detail
 */
export function useTeacher(id, enabled = true) {
  return useQuery({
    queryKey: queryKeys.teachers.detail(id),
    queryFn: async () => {
      const res = await api.get(`/teachers/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load teacher');
      return res.data.data;
    },
    enabled: enabled && !!id,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

/**
 * Create a new teacher
 */
export function useCreateTeacher() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/teachers', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to create teacher');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.teacherList();
    },
  });
}

/**
 * Update teacher
 */
export function useUpdateTeacher() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/teachers/${id}`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to update teacher');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.teachers.detail(variables.id), data);
      invalidateQueries.teacherList();
    },
  });
}

/**
 * Delete/Deactivate teacher
 */
export function useDeleteTeacher() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const res = await api.delete(`/teachers/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to delete teacher');
      return res.data;
    },
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.teachers.detail(id) });
      invalidateQueries.teacherList();
    },
  });
}

// ==================== TEACHER ATTENDANCE HOOKS ====================

/**
 * Get teacher attendance
 */
export function useTeacherAttendance(params = {}) {
  return useQuery({
    queryKey: queryKeys.teachers.attendance(params),
    queryFn: async () => {
      const res = await api.get('/attendance', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load teacher attendance');
      return res.data.data;
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}