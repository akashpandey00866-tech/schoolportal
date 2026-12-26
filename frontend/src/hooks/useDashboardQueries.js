import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { queryKeys, invalidateQueries } from '../queryClient.mjs';

// ==================== DASHBOARD HOOKS ====================

/**
 * Admin Dashboard Stats
 * Caches for 5 minutes, refetches on filter changes
 */
export function useAdminDashboardStats(filters = {}) {
  return useQuery({
    queryKey: queryKeys.dashboard.admin(filters),
    queryFn: async () => {
      const params = {};
      Object.entries(filters).forEach(([k, v]) => {
        if (v) params[k] = v;
      });
      const res = await api.get('/dashboard/stats', { params, timeout: 8000 });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load dashboard');
      return res.data.data;
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: 30000,
    refetchIntervalInBackground: false,
  });
}

/**
 * Teacher Dashboard Stats
 */
export function useTeacherDashboardStats(filters = {}) {
  return useQuery({
    queryKey: queryKeys.dashboard.teacher(filters),
    queryFn: async () => {
      const params = {};
      Object.entries(filters).forEach(([k, v]) => {
        if (v) params[k] = v;
      });
      const res = await api.get('/dashboard/stats', { params, timeout: 8000 });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load teacher dashboard');
      return res.data.data;
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    retry: 1,
  });
}

/**
 * Student Dashboard Stats
 */
export function useStudentDashboardStats(filters = {}) {
  return useQuery({
    queryKey: queryKeys.dashboard.student(filters),
    queryFn: async () => {
      const params = {};
      Object.entries(filters).forEach(([k, v]) => {
        if (v) params[k] = v;
      });
      const res = await api.get('/dashboard/stats', { params, timeout: 8000 });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load student dashboard');
      return res.data.data;
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: 1,
  });
}

/**
 * Accounts Dashboard Stats
 */
export function useAccountsDashboardStats(filters = {}) {
  return useQuery({
    queryKey: queryKeys.dashboard.accounts(filters),
    queryFn: async () => {
      const params = {};
      Object.entries(filters).forEach(([k, v]) => {
        if (v) params[k] = v;
      });
      const res = await api.get('/accounts/dashboard/stats', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load accounts dashboard');
      return res.data.data;
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: 1,
  });
}

/**
 * Attendance Dashboard Stats
 */
export function useAttendanceDashboardStats(filters = {}) {
  return useQuery({
    queryKey: queryKeys.dashboard.attendance(filters),
    queryFn: async () => {
      const params = {};
      Object.entries(filters).forEach(([k, v]) => {
        if (v) params[k] = v;
      });
      const res = await api.get('/attendance', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load attendance dashboard');
      return res.data.data;
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: 1,
  });
}

// ==================== INVALIDATION HELPERS ====================

export function useInvalidateDashboards() {
  const queryClient = useQueryClient();
  return {
    invalidateAdminDashboard: () => queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.admin() }),
    invalidateTeacherDashboard: () => queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.teacher() }),
    invalidateStudentDashboard: () => queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.student() }),
    invalidateAccountsDashboard: () => queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.accounts() }),
    invalidateAttendanceDashboard: () => queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.attendance() }),
    invalidateAllDashboards: () => queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
  };
}
