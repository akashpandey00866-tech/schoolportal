import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { queryKeys, invalidateQueries } from '../queryClient.mjs';

// ==================== RESULT HOOKS ====================

export function useResults(params = {}) {
  return useQuery({
    queryKey: queryKeys.results.list(params),
    queryFn: async () => {
      const res = await api.get('/results', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load results');
      return res.data;
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function useResult(id, enabled = true) {
  return useQuery({
    queryKey: queryKeys.results.detail(id),
    queryFn: async () => {
      const res = await api.get(`/results/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load result');
      return res.data.data;
    },
    enabled: enabled && !!id,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function usePublishedResults(params = {}) {
  return useQuery({
    queryKey: queryKeys.results.published(params),
    queryFn: async () => {
      const res = await api.get('/results', { params: { ...params, workflowStatus: 'PUBLISHED' } });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load published results');
      return res.data.data;
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function useCreateResult() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/results', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to create result');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.allResults();
    },
  });
}

export function useUpdateResult() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/results/${id}`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to update result');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.results.detail(variables.id), data);
      invalidateQueries.allResults();
    },
  });
}

export function useDeleteResult() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const res = await api.delete(`/results/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to delete result');
      return res.data;
    },
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.results.detail(id) });
      invalidateQueries.allResults();
    },
  });
}

// ==================== RESULT WORKFLOW HOOKS ====================

export function useSubmitResult() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/results/${id}/submit`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to submit result');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.results.detail(variables.id), data);
      invalidateQueries.allResults();
    },
  });
}

export function useVerifyResult() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/results/${id}/verify`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to verify result');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.results.detail(variables.id), data);
      invalidateQueries.allResults();
    },
  });
}

export function useRejectResult() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/results/${id}/reject`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to reject result');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.results.detail(variables.id), data);
      invalidateQueries.allResults();
    },
  });
}

export function usePublishResult() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/results/${id}/publish`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to publish result');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.results.detail(variables.id), data);
      invalidateQueries.allResults();
    },
  });
}

export function useCalculateResult() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.post(`/results/${id}/calculate`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to calculate result');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.results.detail(variables.id), data);
      invalidateQueries.allResults();
    },
  });
}

export function useAssignRanks() {
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/results/assign-ranks', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to assign ranks');
      return res.data;
    },
    onSuccess: () => {
      invalidateQueries.allResults();
    },
  });
}

// ==================== RESULT HISTORY HOOKS ====================

export function useResultHistory(resultId, enabled = true) {
  return useQuery({
    queryKey: ['results', 'history', resultId],
    queryFn: async () => {
      const res = await api.get(`/results/${resultId}/history`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load result history');
      return res.data.data;
    },
    enabled: enabled && !!resultId,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}