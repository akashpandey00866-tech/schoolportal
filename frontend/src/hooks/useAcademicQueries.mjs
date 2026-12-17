import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { queryKeys, invalidateQueries } from '../queryClient.mjs';

// ==================== CLASS HOOKS ====================

export function useClasses(params = {}) {
  return useQuery({
    queryKey: queryKeys.classes.list(params),
    queryFn: async () => {
      const res = await api.get('/classes', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load classes');
      return res.data;
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

export function useClass(id, enabled = true) {
  return useQuery({
    queryKey: queryKeys.classes.detail(id),
    queryFn: async () => {
      const res = await api.get(`/classes/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load class');
      return res.data.data;
    },
    enabled: enabled && !!id,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

export function useCreateClass() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/classes', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to create class');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.classes();
      invalidateQueries.sections();
    },
  });
}

export function useUpdateClass() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/classes/${id}`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to update class');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.classes.detail(variables.id), data);
      invalidateQueries.classes();
    },
  });
}

export function useDeleteClass() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const res = await api.delete(`/classes/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to delete class');
      return res.data;
    },
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.classes.detail(id) });
      invalidateQueries.classes();
      invalidateQueries.sections();
    },
  });
}

// ==================== SECTION HOOKS ====================

export function useSections(params = {}) {
  return useQuery({
    queryKey: queryKeys.sections.list(params),
    queryFn: async () => {
      const res = await api.get('/sections', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load sections');
      return res.data;
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

export function useSection(id, enabled = true) {
  return useQuery({
    queryKey: queryKeys.sections.detail(id),
    queryFn: async () => {
      const res = await api.get(`/sections/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load section');
      return res.data.data;
    },
    enabled: enabled && !!id,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

export function useCreateSection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/sections', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to create section');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.sections();
    },
  });
}

export function useUpdateSection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/sections/${id}`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to update section');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.sections.detail(variables.id), data);
      invalidateQueries.sections();
    },
  });
}

export function useDeleteSection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const res = await api.delete(`/sections/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to delete section');
      return res.data;
    },
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.sections.detail(id) });
      invalidateQueries.sections();
    },
  });
}

// ==================== SUBJECT HOOKS ====================

export function useSubjects(params = {}) {
  return useQuery({
    queryKey: queryKeys.subjects.list(params),
    queryFn: async () => {
      const res = await api.get('/subjects', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load subjects');
      return res.data;
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

export function useSubject(id, enabled = true) {
  return useQuery({
    queryKey: queryKeys.subjects.detail(id),
    queryFn: async () => {
      const res = await api.get(`/subjects/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load subject');
      return res.data.data;
    },
    enabled: enabled && !!id,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

export function useCreateSubject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/subjects', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to create subject');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.subjects();
    },
  });
}

export function useUpdateSubject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/subjects/${id}`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to update subject');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.subjects.detail(variables.id), data);
      invalidateQueries.subjects();
    },
  });
}

export function useDeleteSubject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const res = await api.delete(`/subjects/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to delete subject');
      return res.data;
    },
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.subjects.detail(id) });
      invalidateQueries.subjects();
    },
  });
}

// ==================== SESSION HOOKS ====================

export function useSessions(params = {}) {
  return useQuery({
    queryKey: queryKeys.sessions.list(params),
    queryFn: async () => {
      const res = await api.get('/sessions', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load sessions');
      return res.data;
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

export function useSession(id, enabled = true) {
  return useQuery({
    queryKey: queryKeys.sessions.detail(id),
    queryFn: async () => {
      const res = await api.get(`/sessions/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load session');
      return res.data.data;
    },
    enabled: enabled && !!id,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

export function useCreateSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/sessions', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to create session');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.sessions();
    },
  });
}

export function useUpdateSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/sessions/${id}`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to update session');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.sessions.detail(variables.id), data);
      invalidateQueries.sessions();
    },
  });
}

export function useDeleteSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const res = await api.delete(`/sessions/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to delete session');
      return res.data;
    },
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.sessions.detail(id) });
      invalidateQueries.sessions();
    },
  });
}