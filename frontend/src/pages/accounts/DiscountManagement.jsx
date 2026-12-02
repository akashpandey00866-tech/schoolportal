import React, { useEffect, useState } from 'react';
import { Plus, Edit2, Trash2 } from 'lucide-react';
import api from '../../services/api';
import ConfirmationModal from '../../components/ConfirmationModal';

const emptyForm = {
  name: '',
  type: 'fixed',
  value: '',
  isScholarship: false,
  eligibilityCriteria: '',
  validFrom: '',
  validTo: '',
  description: '',
};

export default function DiscountManagement() {
  const [discounts, setDiscounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/accounts/discounts');
      setDiscounts(res.data.data || []);
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleEdit = (d) => {
    setEditId(d.id);
    setForm({
      name: d.name || '',
      type: d.type || 'fixed',
      value: d.value ?? d.amount ?? '',
      isScholarship: Boolean(d.isScholarship),
      eligibilityCriteria: d.eligibilityCriteria || '',
      validFrom: d.validFrom || '',
      validTo: d.validTo || '',
      description: d.description || '',
    });
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = {
        ...form,
        value: Number(form.value),
      };
      if (editId) {
        await api.put(`/accounts/discounts/${editId}`, payload);
      } else {
        await api.post('/accounts/discounts', payload);
      }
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
    try {
      await api.delete(`/accounts/discounts/${deleteTarget.id}`);
      setDeleteTarget(null);
      load();
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Discount & Scholarship Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">Define fixed or percentage fee concessions with eligibility & validity dates</p>
        </div>
        <button
          onClick={() => { setShowForm(true); setEditId(null); setForm(emptyForm); }}
          className="flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-medium"
        >
          <Plus className="w-4 h-4" /> Add Discount
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">{error}</div>
      )}

      {showForm && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
          <h2 className="text-sm font-semibold mb-4">
            {editId ? 'Edit Discount' : 'Create Discount'}
          </h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Type *</label>
                <select
                  value={form.type}
                  onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                >
                  <option value="fixed">Fixed Amount (₹)</option>
                  <option value="percentage">Percentage (%)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Value * ({form.type === 'percentage' ? '%' : '₹'})
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  max={form.type === 'percentage' ? '100' : undefined}
                  step="any"
                  value={form.value}
                  onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Eligibility Criteria</label>
                <input
                  type="text"
                  value={form.eligibilityCriteria}
                  onChange={(e) => setForm((f) => ({ ...f, eligibilityCriteria: e.target.value }))}
                  placeholder="e.g. >90% attendance / Sibling"
                  className="w-full px-3 py-2 text-xs rounded-lg border bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Valid From</label>
                <input
                  type="date"
                  value={form.validFrom}
                  onChange={(e) => setForm((f) => ({ ...f, validFrom: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Valid To</label>
                <input
                  type="date"
                  value={form.validTo}
                  onChange={(e) => setForm((f) => ({ ...f, validTo: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                id="isScholarship"
                type="checkbox"
                checked={form.isScholarship}
                onChange={(e) => setForm((f) => ({ ...f, isScholarship: e.target.checked }))}
              />
              <label htmlFor="isScholarship" className="text-xs font-medium">Mark as Scholarship Scheme</label>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Description</label>
              <textarea
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <div className="flex gap-3">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-medium disabled:opacity-50"
              >
                {saving ? 'Saving...' : editId ? 'Update' : 'Create'}
              </button>
              <button
                type="button"
                onClick={() => { setShowForm(false); setEditId(null); }}
                className="px-4 py-2 border text-slate-600 rounded-lg text-xs hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading...</div>
        ) : discounts.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">No discounts defined.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/50 border-b">
                  {['Name', 'Type', 'Value', 'Validity', 'Description', 'Actions'].map((h) => (
                    <th
                      key={h}
                      className="px-4 py-3 text-left font-semibold text-slate-500 uppercase tracking-wider text-[10px]"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {discounts.map((discount) => {
                  const val = discount.value ?? discount.amount ?? 0;
                  const type = discount.type || 'fixed';
                  return (
                    <tr key={discount.id} className="border-b border-slate-100 dark:border-slate-800">
                      <td className="px-4 py-3 font-medium">
                        {discount.name}
                        {discount.isScholarship && (
                          <span className="ml-2 px-1.5 py-0.5 text-[10px] rounded bg-purple-100 text-purple-700">
                            Scholarship
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 capitalize">{type}</td>
                      <td className="px-4 py-3 font-semibold">
                        {type === 'percentage' ? `${val}%` : `₹${Number(val).toLocaleString('en-IN')}`}
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {discount.validFrom || discount.validTo
                          ? `${discount.validFrom || '—'} to ${discount.validTo || '—'}`
                          : 'Always'}
                      </td>
                      <td className="px-4 py-3">{discount.description || discount.eligibilityCriteria || '—'}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <button onClick={() => handleEdit(discount)} className="p-1 rounded text-indigo-600 hover:bg-indigo-50">
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button onClick={() => setDeleteTarget(discount)} className="p-1 rounded text-rose-600 hover:bg-rose-50">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {deleteTarget && (
        <ConfirmationModal
          title="Delete Discount"
          message={`Are you sure you want to delete "${deleteTarget.name}"? This action cannot be undone.`}
          confirmLabel="Delete"
          variant="danger"
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
