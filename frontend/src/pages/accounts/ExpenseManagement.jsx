import React, { useEffect, useState } from 'react';
import { Plus, Edit2, Trash2, Filter } from 'lucide-react';
import api from '../../services/api';
import ConfirmationModal from '../../components/ConfirmationModal';
import {
  PageHeader,
  Card,
  CardHeader,
  EmptyState,
  InlineError,
  Badge,
  Spinner,
} from '../../components/erp/ErpUI';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

const CATEGORIES = [
  { value: 'staff_salary', label: 'Staff Salary' },
  { value: 'electricity_bill', label: 'Electricity Bill' },
  { value: 'water_bill', label: 'Water Bill' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'stationery', label: 'Stationery' },
  { value: 'transportation', label: 'Transportation' },
  { value: 'internet', label: 'Internet' },
  { value: 'examination_expenses', label: 'Examination Expenses' },
  { value: 'events_and_functions', label: 'Events & Functions' },
  { value: 'infrastructure', label: 'Infrastructure' },
  { value: 'miscellaneous', label: 'Miscellaneous' },
];

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' },
];

const emptyForm = {
  category: '',
  amount: '',
  expenseDate: new Date().toISOString().split('T')[0],
  paymentMethod: 'cash',
  paidTo: '',
  invoiceNumber: '',
  description: '',
  financialYear: '2026-2027',
};

export default function ExpenseManagement() {
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (catFilter) params.set('category', catFilter);
      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);
      const res = await api.get(`/accounts/expenses?${params}`);
      setExpenses(res.data.data || []);
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [catFilter, fromDate, toDate]);

  const totalAmount = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);

  const handleEdit = (exp) => {
    setEditId(exp.id);
    setForm({
      category: exp.category,
      amount: exp.amount,
      expenseDate: exp.expenseDate,
      paymentMethod: exp.paymentMethod,
      paidTo: exp.paidTo,
      invoiceNumber: exp.invoiceNumber || '',
      description: exp.description || '',
      financialYear: exp.financialYear,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editId) await api.put(`/accounts/expenses/${editId}`, form);
      else await api.post('/accounts/expenses', form);
      setShowForm(false);
      setEditId(null);
      setForm(emptyForm);
      load();
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteReason.trim()) {
      setError('Deletion reason is required.');
      return;
    }
    try {
      await api.delete(`/accounts/expenses/${deleteTarget.id}`, { data: { reason: deleteReason } });
      setDeleteTarget(null);
      setDeleteReason('');
      load();
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    }
  };

  const ExpenseField = ({ label, name, type = 'text', required = false }) => (
    <div>
      <label className="erp-label" htmlFor={`expense-${name}`}>
        {label}
        {required && <span style={{ color: 'var(--e-negative)' }}> *</span>}
      </label>
      <input
        type={type}
        id={`expense-${name}`}
        name={name}
        value={form[name]}
        required={required}
        onChange={(e) => setForm((f) => ({ ...f, [name]: e.target.value }))}
        className="erp-input"
      />
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        folio="01"
        eyebrow="Accounts &amp; Finance"
        title="Expense Management"
        description="Track and manage school expenses"
        actions={
          <button onClick={() => { setShowForm(true); setEditId(null); setForm(emptyForm); }} className="erp-btn erp-btn-primary">
            <Plus className="w-4 h-4" />
            <span>Add Expense</span>
          </button>
        }
      />

      {error && <InlineError>{error}</InlineError>}

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-wrap gap-3 items-end">
          <label htmlFor="expense-category-filter" className="sr-only">Category filter</label>
          <select
            id="expense-category-filter"
            name="catFilter"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="erp-input w-auto"
          >
            <option value="">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <input type="date" id="expense-from-date" name="fromDate" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="erp-input w-auto" />
          <input type="date" id="expense-to-date" name="toDate" value={toDate} onChange={(e) => setToDate(e.target.value)} className="erp-input w-auto" />
          {(catFilter || fromDate || toDate) && (
            <button onClick={() => { setCatFilter(''); setFromDate(''); setToDate(''); }} className="erp-btn erp-btn-ghost text-xs">
              Clear
            </button>
          )}
          <div className="ml-auto text-xs font-semibold" style={{ color: 'var(--e-ink-soft)' }}>
            Total: <span style={{ color: 'var(--e-negative)' }}>{fmt(totalAmount)}</span> ({expenses.length} records)
          </div>
        </div>
      </Card>

      {/* Form */}
      {showForm && (
        <Card className="p-5">
          <h2 className="erp-section-title mb-4">{editId ? 'Edit Expense' : 'Add Expense'}</h2>
          <form onSubmit={handleSubmit} className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="erp-label" htmlFor="expense-category">Category <span style={{ color: 'var(--e-negative)' }}>*</span></label>
              <select
                id="expense-category"
                name="category"
                value={form.category}
                required
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                className="erp-input"
              >
                <option value="">Select Category</option>
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <ExpenseField label="Amount (&minus;)" name="amount" type="number" required />
            <ExpenseField label="Expense Date" name="expenseDate" type="date" required />
            <div>
              <label className="erp-label" htmlFor="expense-payment-method">Payment Method <span style={{ color: 'var(--e-negative)' }}>*</span></label>
              <select
                id="expense-payment-method"
                name="paymentMethod"
                value={form.paymentMethod}
                required
                onChange={(e) => setForm((f) => ({ ...f, paymentMethod: e.target.value }))}
                className="erp-input"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <ExpenseField label="Paid To" name="paidTo" required />
            <ExpenseField label="Invoice / Bill No" name="invoiceNumber" />
            <ExpenseField label="Financial Year" name="financialYear" required />
            <div className="col-span-2">
              <ExpenseField label="Description" name="description" />
            </div>
            <div className="col-span-2 lg:col-span-3 flex gap-3">
              <button type="submit" disabled={saving} className="erp-btn erp-btn-primary">
                {saving ? 'Saving...' : editId ? 'Update' : 'Add Expense'}
              </button>
              <button type="button" onClick={() => { setShowForm(false); setEditId(null); }} className="erp-btn erp-btn-ghost">
                Cancel
              </button>
            </div>
          </form>
        </Card>
      )}

      {/* Table */}
      <Card>
        {loading ? (
          <div className="p-8 text-center">
            <Spinner label="Loading..." />
          </div>
        ) : expenses.length === 0 ? (
          <EmptyState title="No expense records found" icon={Filter} />
        ) : (
          <div className="overflow-x-auto">
            <table className="erp-table w-full">
              <thead>
                <tr>
                  <th>Expense No</th>
                  <th>Date</th>
                  <th>Category</th>
                  <th>Paid To</th>
                  <th className="text-right">Amount</th>
                  <th>Method</th>
                  <th>Invoice</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((e) => (
                  <tr key={e.id}>
                    <td className="font-mono" style={{ color: 'var(--e-pine)' }}>
                      {e.expenseNumber}
                    </td>
                    <td style={{ color: 'var(--e-ink-soft)' }}>
                      {e.expenseDate}
                    </td>
                    <td>
                      <Badge tone="neutral" style={{ background: 'var(--e-surface-2)' }}>
                        {CATEGORIES.find((c) => c.value === e.category)?.label || e.category}
                      </Badge>
                    </td>
                    <td className="font-medium" style={{ color: 'var(--e-ink)' }}>
                      {e.paidTo}
                    </td>
                    <td className="text-right font-bold" style={{ color: 'var(--e-negative)' }}>
                      {fmt(e.amount)}
                    </td>
                    <td className="capitalize">{e.paymentMethod?.replace('_', ' ')}</td>
                    <td style={{ color: 'var(--e-ink-muted)' }}>{e.invoiceNumber || '&mdash;'}</td>
                    <td className="text-right">
                      <div className="flex items-center justify-end space-x-1.5">
                        <button onClick={() => handleEdit(e)} className="erp-icon-btn" title="Edit">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            setDeleteTarget(e);
                            setDeleteReason('');
                          }}
                          className="erp-icon-btn"
                          style={{ color: 'var(--e-negative)' }}
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {deleteTarget && (
        <ConfirmationModal
          title="Delete Expense"
          message={`Deleting: <strong>${deleteTarget.expenseNumber}</strong> - ${fmt(deleteTarget.amount)}. This action requires a reason and is logged.`}
          confirmText="Confirm Delete"
          confirmVariant="danger"
          requireReason={true}
          reasonPlaceholder="Enter reason for deletion..."
          onConfirm={handleDelete}
          onClose={() => { setDeleteTarget(null); setDeleteReason(''); }}
        />
      )}
    </div>
  );
}