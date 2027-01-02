import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { queryKeys, invalidateQueries } from '../queryClient.mjs';

// ==================== SETTINGS HOOKS ====================

export function useSettings(params = {}) {
  return useQuery({
    queryKey: queryKeys.settings.all,
    queryFn: async () => {
      const res = await api.get('/settings', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load settings');
      return res.data.data;
    },
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
  });
}

export function useSchoolSettings(params = {}) {
  return useQuery({
    queryKey: queryKeys.settings.school,
    queryFn: async () => {
      const res = await api.get('/settings/school', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load school settings');
      return res.data.data;
    },
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
  });
}

export function useUpdateSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.patch('/settings', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to update settings');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.settings();
    },
  });
}

export function useUpdateSchoolSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.patch('/settings/school', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to update school settings');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.settings();
    },
  });
}

// ==================== NOTIFICATION HOOKS ====================

import {validNotice} from '../services/inbox.mjs';
export function useNotifications(params = {}) {
  return useQuery({
    queryKey: queryKeys.notifications.list(params),
    queryFn: async () => {
      const res = await api.get('/notifications', { params });
      if (res.data?.success!==true || !Array.isArray(res.data.data)) throw new Error('Failed to load notifications');
      return res.data.data.filter(validNotice);
    },
    staleTime: 2 * 60 * 1000,
    gcTime: 5 * 60 * 1000,
  });
}

export function useUnreadNotificationCount() {
  return useQuery({
    queryKey: queryKeys.notifications.unreadCount(),
    queryFn: async () => {
      const res = await api.get('/notifications/unread-count');
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load unread count');
      return res.data.data;
    },
    staleTime: 1 * 60 * 1000, // 1 minute for unread count
    gcTime: 5 * 60 * 1000,
  });
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const res = await api.patch(`/notifications/${id}/read`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to mark as read');
      return res.data;
    },
    onSuccess: () => {
      invalidateQueries.notifications();
    },
  });
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await api.post('/notifications/read-all');
      if (!res.data.success) throw new Error(res.data.message || 'Failed to mark all as read');
      return res.data;
    },
    onSuccess: () => {
      invalidateQueries.notifications();
    },
  });
}

// ==================== AUDIT LOG HOOKS ====================

export function useAuditLogs(params = {}) {
  return useQuery({
    queryKey: queryKeys.auditLogs.list(params),
    queryFn: async () => {
      const res = await api.get('/audit-logs', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load audit logs');
      return res.data;
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });
}

// ==================== PROMOTION HOOKS ====================

export function usePromotions(params = {}) {
  return useQuery({
    queryKey: queryKeys.promotions.list(params),
    queryFn: async () => {
      const res = await api.get('/promotions', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load promotions');
      return res.data;
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function usePromotion(id, enabled = true) {
  return useQuery({
    queryKey: queryKeys.promotions.detail(id),
    queryFn: async () => {
      const res = await api.get(`/promotions/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load promotion');
      return res.data.data;
    },
    enabled: enabled && !!id,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function useCreatePromotion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/promotions', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to create promotion');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.promotions();
    },
  });
}

export function useApprovePromotion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/promotions/${id}/approve`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to approve promotion');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.promotions.detail(variables.id), data);
      invalidateQueries.promotions();
    },
  });
}

export function useRejectPromotion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/promotions/${id}/reject`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to reject promotion');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.promotions.detail(variables.id), data);
      invalidateQueries.promotions();
    },
  });
}

// ==================== EXAMINATION HOOKS ====================

export function useExaminations(params = {}) {
  return useQuery({
    queryKey: queryKeys.examinations.list(params),
    queryFn: async () => {
      const res = await api.get('/examinations', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load examinations');
      return res.data;
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

export function useExamination(id, enabled = true) {
  return useQuery({
    queryKey: queryKeys.examinations.detail(id),
    queryFn: async () => {
      const res = await api.get(`/examinations/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load examination');
      return res.data.data;
    },
    enabled: enabled && !!id,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

export function useCreateExamination() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/examinations', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to create examination');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.examinations();
    },
  });
}

export function useUpdateExamination() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/examinations/${id}`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to update examination');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.examinations.detail(variables.id), data);
      invalidateQueries.examinations();
    },
  });
}

export function useDeleteExamination() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const res = await api.delete(`/examinations/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to delete examination');
      return res.data;
    },
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.examinations.detail(id) });
      invalidateQueries.examinations();
    },
  });
}

// ==================== MARKS HOOKS ====================

export function useMarksEntry(params = {}) {
  return useQuery({
    queryKey: queryKeys.marks.entry(params),
    queryFn: async () => {
      const res = await api.get('/marks', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load marks entry');
      return res.data;
    },
    staleTime: 2 * 60 * 1000,
    gcTime: 5 * 60 * 1000,
  });
}

export function useSaveMarks() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/marks', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to save marks');
      return res.data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['marks'] });
      invalidateQueries.allResults();
    },
  });
}

export function useUpdateMarks() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/marks/${id}`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to update marks');
      return res.data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['marks'] });
      invalidateQueries.allResults();
    },
  });
}

// ==================== USER HOOKS ====================

export function useUsers(params = {}) {
  return useQuery({
    queryKey: queryKeys.users.list(params),
    queryFn: async () => {
      const res = await api.get('/users', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load users');
      return res.data;
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });
}

export function useUser(id, enabled = true) {
  return useQuery({
    queryKey: queryKeys.users.detail(id),
    queryFn: async () => {
      const res = await api.get(`/users/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load user');
      return res.data.data;
    },
    enabled: enabled && !!id,
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/users', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to create user');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.users();
    },
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/users/${id}`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to update user');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.users.detail(variables.id), data);
      invalidateQueries.users();
    },
  });
}

export function useDeleteUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const res = await api.delete(`/users/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to delete user');
      return res.data;
    },
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.users.detail(id) });
      invalidateQueries.users();
    },
  });
}

// ==================== REPORT HOOKS ====================

export function useFinancialReports(params = {}) {
  return useQuery({
    queryKey: queryKeys.reports.financial(params),
    queryFn: async () => {
      const res = await api.get('/accounts/reports/financial', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load financial reports');
      return res.data.data;
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });
}

export function useAcademicReports(params = {}) {
  return useQuery({
    queryKey: queryKeys.reports.academic(params),
    queryFn: async () => {
      const res = await api.get('/reports/academic', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load academic reports');
      return res.data.data;
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });
}

export function useAttendanceReports(params = {}) {
  return useQuery({
    queryKey: queryKeys.reports.attendance(params),
    queryFn: async () => {
      const res = await api.get('/attendance/reports', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load attendance reports');
      return res.data.data;
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });
}

// ==================== RAZORPAY HOOKS ====================

export function useRazorpayConfig() {
  return useQuery({
    queryKey: queryKeys.razorpay.config(),
    queryFn: async () => {
      const res = await api.get('/accounts/razorpay/config');
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load Razorpay config');
      return res.data.data;
    },
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
  });
}

export function useCreateRazorpayOrder() {
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/accounts/razorpay/orders', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to create Razorpay order');
      return res.data.data;
    },
  });
}

export function useVerifyRazorpayPayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/accounts/razorpay/verify', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to verify payment');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.fees();
    },
  });
}
