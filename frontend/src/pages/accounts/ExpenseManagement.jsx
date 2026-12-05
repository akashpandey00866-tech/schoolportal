import React, { useEffect, useState } from 'react';
import { Plus, Edit2, Trash2, Filter } from 'lucide-react';
import api from '../../services/api';
import ConfirmationModal from '../../components/ConfirmationModal';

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
  { value: 'miscellaneous', label: 'Miscellaneous' }
];

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' }
];

const emptyForm = {
  category: '', amount: '', expenseDate: new Date().toISOString().split('T')[0],
  paymentMethod: 'cash', paidTo: '', invoiceNumber: '', description: '',
  financialYear: '2026-2027'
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
    } catch (e) { setError(e.response?.data?.message || e.message); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [catFilter, fromDate, toDate]);

  const totalAmount = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);

  const handleEdit = (exp) => {
    setEditId(exp.id);
    setForm({
      category: exp.category, amount: exp.amount, expenseDate: exp.expenseDate,
      paymentMethod: exp.paymentMethod, paidTo: exp.paidTo, invoiceNumber: exp.invoiceNumber || '',
      description: exp.description || '', financialYear: exp.financialYear
    });
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true); setError('');
    try {
      if (editId) await api.put(`/accounts/expenses/${editId}`, form);
      else await api.post('/accounts/expenses', form);
      setShowForm(false); setEditId(null); setForm(emptyForm);
      load();
    } catch (e) { setError(e.response?.data?.message || e.message); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!deleteReason.trim()) { setError('Deletion reason is required.'); return; }
    try {
      await api.delete(`/accounts/expenses/${deleteTarget.id}`, { data: { reason: deleteReason } });
      setDeleteTarget(null); setDeleteReason('');
      load();
    } catch (e) { setError(e.response?.data?.message || e.message); }
  };

  const FInput = ({ label, name, type = 'text', required = false }) => (
    <div>
      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{label}{required && ' *'}</label>
      <input type={type} value={form[name]} required={required}
        onChange={e => setForm(f => ({ ...f, [name]: e.target.value }))}
        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Expense Management</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">Track and manage school expenses</p>
        </div>
        <button onClick={() => { setShowForm(true); setEditId(null); setForm(emptyForm); }}
          className="flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-medium">
          <Plus className="w-4 h-4" /> Add Expense
        </button>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 text-red-700 text-xs">{error}</div>}

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
        <div className="flex flex-wrap gap-3 items-end">
          <label htmlFor="expense-category-filter" className="sr-only">Category filter</label>
          <select id="expense-category-filter" name="catFilter" value={catFilter} onChange={e => setCatFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none">
            <option value="">All Categories</option>
            {CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
          <input type="date" id="expense-from-date" name="fromDate" value={fromDate} onChange={e => setFromDate(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none" />
          <input type="date" id="expense-to-date" name="toDate" value={toDate} onChange={e => setToDate(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none" />
          {(catFilter || fromDate || toDate) && (
            <button onClick={() => { setCatFilter(''); setFromDate(''); setToDate(''); }}
              className="text-xs text-rose-600 dark:text-rose-400 hover:underline">Clear</button>
          )}
          <div className="ml-auto text-xs font-semibold text-slate-700 dark:text-slate-300">
            Total: <span className="text-rose-700 dark:text-rose-400">{fmt(totalAmount)}</span> ({expenses.length} records)
          </div>
        </div>
      </div>

      {/* Form */}
      {showForm && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-4">{editId ? 'Edit Expense' : 'Add Expense'}</h2>
          <form onSubmit={handleSubmit} className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="expense-category">Category *</label>
              <select id="expense-category" name="category" value={form.category} required onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500">
                <option value="">Select Category</option>
                {CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
            <FInput label="Amount (₹)" name="amount" type="number" required />
            <FInput label="Expense Date" name="expenseDate" type="date" required />
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="expense-payment-method">Payment Method *</label>
              <select id="expense-payment-method" name="paymentMethod" value={form.paymentMethod} required onChange={e => setForm(f => ({ ...f, paymentMethod: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500">
                {PAYMENT_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </div>
            <FInput label="Paid To *" name="paidTo" required />
            <FInput label="Invoice / Bill No" name="invoiceNumber" />
            <FInput label="Financial Year *" name="financialYear" required />
            <div className="col-span-2">
              <FInput label="Description" name="description" />
            </div>
            <div className="col-span-2 lg:col-span-3 flex gap-3">
              <button type="submit" disabled={saving}
                className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-medium disabled:opacity-50">
                {saving ? 'Saving...' : (editId ? 'Update' : 'Add Expense')}
              </button>
              <button type="button" onClick={() => { setShowForm(false); setEditId(null); }}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-lg text-xs hover:bg-slate-50 dark:hover:bg-slate-800">
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading ? <div className="p-8 text-center text-sm text-slate-400">Loading...</div> :
          expenses.length === 0 ? <div className="p-8 text-center text-sm text-slate-400">No expense records found.</div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                  {['Expense No', 'Date', 'Category', 'Paid To', 'Amount', 'Method', 'Invoice', 'Actions'].map(h => (
                    <th key={h} className="px-4 py-3 text-left font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {expenses.map(e => (
                  <tr key={e.id} className="border-b border-slate-50 dark:border-slate-800/50 hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3 font-mono text-indigo-700 dark:text-indigo-400">{e.expenseNumber}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{e.expenseDate}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 capitalize">
                        {CATEGORIES.find(c => c.value === e.category)?.label || e.category}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-200">{e.paidTo}</td>
                    <td className="px-4 py-3 font-bold text-rose-700 dark:text-rose-400">{fmt(e.amount)}</td>
                    <td className="px-4 py-3 text-slate-500 capitalize">{e.paymentMethod?.replace('_', ' ')}</td>
                    <td className="px-4 py-3 text-slate-500">{e.invoiceNumber || '—'}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => handleEdit(e)} className="p-1 rounded text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => { setDeleteTarget(e); setDeleteReason(''); }}
                          className="p-1 rounded text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40">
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
      </div>

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl p-6 w-full max-w-sm border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Delete Expense</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Deleting: <strong>{deleteTarget.expenseNumber}</strong> — {fmt(deleteTarget.amount)}. This action requires a reason and is logged.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="delete-reason">Deletion Reason *</label>
              <textarea id="delete-reason" name="deleteReason" value={deleteReason} onChange={e => setDeleteReason(e.target.value)} rows={3}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                placeholder="Enter reason for deletion..." />
            </div>
            <div className="flex gap-3">
              <button onClick={handleDelete}
                className="flex-1 py-2 text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white rounded-lg">Confirm Delete</button>
              <button onClick={() => setDeleteTarget(null)}
                className="flex-1 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800">Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
