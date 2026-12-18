import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { queryKeys, invalidateQueries } from '../queryClient.mjs';

// ==================== FEE STRUCTURE HOOKS ====================

export function useFeeStructures(params = {}) {
  return useQuery({
    queryKey: queryKeys.fees.structures(params),
    queryFn: async () => {
      const res = await api.get('/accounts/fee-structures', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load fee structures');
      return res.data;
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

export function useFeeStructure(id, enabled = true) {
  return useQuery({
    queryKey: ['fees', 'structures', 'detail', id],
    queryFn: async () => {
      const res = await api.get(`/accounts/fee-structures/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load fee structure');
      return res.data.data;
    },
    enabled: enabled && !!id,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

export function useCreateFeeStructure() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/accounts/fee-structures', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to create fee structure');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.feeStructures();
    },
  });
}

export function useUpdateFeeStructure() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/accounts/fee-structures/${id}`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to update fee structure');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(['fees', 'structures', 'detail', variables.id], data);
      invalidateQueries.feeStructures();
    },
  });
}

export function useDeleteFeeStructure() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const res = await api.delete(`/accounts/fee-structures/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to delete fee structure');
      return res.data;
    },
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: ['fees', 'structures', 'detail', id] });
      invalidateQueries.feeStructures();
    },
  });
}

// ==================== STUDENT FEES HOOKS ====================

export function useMyStudentFees(params = {}) {
  return useQuery({
    queryKey: ['fees', 'student-fees', 'me', params],
    queryFn: async () => {
      const res = await api.get('/students/me/fees', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load student fees');
      return res.data.data || [];
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function useStudentFeesList(params = {}) {
  return useQuery({
    queryKey: queryKeys.fees.studentFees(params),
    queryFn: async () => {
      const res = await api.get('/accounts/student-fees', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load student fees');
      return res.data.data || [];
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function useStudentFee(id, enabled = true) {
  return useQuery({
    queryKey: ['fees', 'student-fees', 'detail', id],
    queryFn: async () => {
      const res = await api.get(`/accounts/student-fees/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load student fee');
      return res.data.data;
    },
    enabled: enabled && !!id,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function useCreateStudentFee() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/accounts/student-fees', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to create student fee');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.fees();
    },
  });
}

export function useUpdateStudentFee() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/accounts/student-fees/${id}`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to update student fee');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(['fees', 'student-fees', 'detail', variables.id], data);
      invalidateQueries.fees();
    },
  });
}

// ==================== FEE PAYMENT HOOKS ====================

export function useFeePayments(params = {}) {
  return useQuery({
    queryKey: queryKeys.fees.payments(params),
    queryFn: async () => {
      const res = await api.get('/accounts/fee-payments', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load fee payments');
      return res.data;
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function useFeePayment(id, enabled = true) {
  return useQuery({
    queryKey: ['fees', 'payments', 'detail', id],
    queryFn: async () => {
      const res = await api.get(`/accounts/fee-payments/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load fee payment');
      return res.data.data;
    },
    enabled: enabled && !!id,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function useCreateFeePayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/accounts/fee-payments', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to create fee payment');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.fees();
      invalidateQueries.studentFeesList();
    },
  });
}

export function useVerifyFeePayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.post(`/accounts/fee-payments/${id}/verify`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to verify payment');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.fees();
      invalidateQueries.studentFeesList();
    },
  });
}

export function useReconcileFeePayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.post(`/accounts/fee-payments/${id}/reconcile`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to reconcile payment');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.fees();
      invalidateQueries.studentFeesList();
    },
  });
}

// ==================== FEE RECEIPT HOOKS ====================

export function useFeeReceipts(params = {}) {
  return useQuery({
    queryKey: queryKeys.fees.receipts(params),
    queryFn: async () => {
      const res = await api.get('/accounts/receipts', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load fee receipts');
      return res.data;
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

// ==================== EXPENSE HOOKS ====================

export function useExpenses(params = {}) {
  return useQuery({
    queryKey: queryKeys.expenses.list(params),
    queryFn: async () => {
      const res = await api.get('/accounts/expenses', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load expenses');
      return res.data;
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function useExpense(id, enabled = true) {
  return useQuery({
    queryKey: queryKeys.expenses.detail(id),
    queryFn: async () => {
      const res = await api.get(`/accounts/expenses/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load expense');
      return res.data.data;
    },
    enabled: enabled && !!id,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function useExpenseCategories(params = {}) {
  return useQuery({
    queryKey: queryKeys.expenses.categories(params),
    queryFn: async () => {
      const res = await api.get('/accounts/expenses/categories', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load expense categories');
      return res.data.data;
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

export function useCreateExpense() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/accounts/expenses', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to create expense');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.expenses();
    },
  });
}

export function useUpdateExpense() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/accounts/expenses/${id}`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to update expense');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.expenses.detail(variables.id), data);
      invalidateQueries.expenses();
    },
  });
}

export function useDeleteExpense() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const res = await api.delete(`/accounts/expenses/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to delete expense');
      return res.data;
    },
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.expenses.detail(id) });
      invalidateQueries.expenses();
    },
  });
}

// ==================== SALARY HOOKS ====================

export function useSalaries(params = {}) {
  return useQuery({
    queryKey: queryKeys.salaries.list(params),
    queryFn: async () => {
      const res = await api.get('/accounts/salaries', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load salaries');
      return res.data;
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function useSalary(id, enabled = true) {
  return useQuery({
    queryKey: queryKeys.salaries.detail(id),
    queryFn: async () => {
      const res = await api.get(`/accounts/salaries/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load salary');
      return res.data.data;
    },
    enabled: enabled && !!id,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function useCreateSalary() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/accounts/salaries', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to create salary');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.salaries();
    },
  });
}

export function useUpdateSalary() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/accounts/salaries/${id}`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to update salary');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.salaries.detail(variables.id), data);
      invalidateQueries.salaries();
    },
  });
}

export function useDeleteSalary() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const res = await api.delete(`/accounts/salaries/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to delete salary');
      return res.data;
    },
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.salaries.detail(id) });
      invalidateQueries.salaries();
    },
  });
}

// ==================== DISCOUNT HOOKS ====================

export function useDiscounts(params = {}) {
  return useQuery({
    queryKey: queryKeys.discounts.list(params),
    queryFn: async () => {
      const res = await api.get('/accounts/discounts', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load discounts');
      return res.data;
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

export function useDiscount(id, enabled = true) {
  return useQuery({
    queryKey: queryKeys.discounts.detail(id),
    queryFn: async () => {
      const res = await api.get(`/accounts/discounts/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load discount');
      return res.data.data;
    },
    enabled: enabled && !!id,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

export function useCreateDiscount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/accounts/discounts', data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to create discount');
      return res.data.data;
    },
    onSuccess: () => {
      invalidateQueries.discounts();
    },
  });
}

export function useUpdateDiscount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.patch(`/accounts/discounts/${id}`, data);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to update discount');
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(queryKeys.discounts.detail(variables.id), data);
      invalidateQueries.discounts();
    },
  });
}

export function useDeleteDiscount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const res = await api.delete(`/accounts/discounts/${id}`);
      if (!res.data.success) throw new Error(res.data.message || 'Failed to delete discount');
      return res.data;
    },
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.discounts.detail(id) });
      invalidateQueries.discounts();
    },
  });
}

// ==================== TRANSACTION HOOKS ====================

export function useTransactions(params = {}) {
  return useQuery({
    queryKey: queryKeys.transactions.list(params),
    queryFn: async () => {
      const res = await api.get('/accounts/transactions', { params });
      if (!res.data.success) throw new Error(res.data.message || 'Failed to load transactions');
      return res.data;
    },
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}