import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { queryKeys, invalidateQueries } from '../queryClient.mjs';

// ==================== ATTENDANCE HOOKS ====================

export function useAttendance(params = {}) {
  return useQuery({
    queryKey: queryKeys.attendance.list(params),
    queryFn: async () => {
      const res = await api.get('/attendance', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load attendance');
      return res.data;
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function useAttendanceRecord(id, enabled = true) {
  return useQuery({
    queryKey: queryKeys.attendance.detail(id),
    queryFn: async () => {
      const res = await api.get(`/attendance/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load attendance record');
      return res.data.data;
    },
    enabled: enabled && !!id,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function useAttendanceReports(params = {}) {
  return useQuery({
    queryKey: queryKeys.attendance.reports(params),
    queryFn: async () => {
      const res = await api.get('/attendance/reports', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load attendance reports');
      return res.data.data;
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function useMarkAttendance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/attendance', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to mark attendance');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.allAttendance();
    },
  });
}

export function useUpdateAttendance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/attendance/${id}`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to update attendance');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.attendance.detail(variables.id), data);
      invalidateQueries.allAttendance();
    },
  });
}

export function useDeleteAttendance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const res = await api.delete(`/attendance/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to delete attendance');
      return res.data;
    },
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.attendance.detail(id) });
      invalidateQueries.allAttendance();
    },
  });
}

// ==================== ATTENDANCE SUMMARY HOOKS ====================

export function useAttendanceSummary(params = {}) {
  return useQuery({
    queryKey: ['attendance', 'summary', params],
    queryFn: async () => {
      const res = await api.get('/attendance/summary', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load attendance summary');
      return res.data.data;
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}