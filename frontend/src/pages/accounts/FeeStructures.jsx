import React, { useEffect, useState } from 'react';
import { Plus, Edit2, Trash2, ChevronDown } from 'lucide-react';
import api from '../../services/api';
import ConfirmationModal from '../../components/ConfirmationModal';
import { formatCurrency, getFrequencyLabel, FREQUENCY_LABELS } from '../../services/feeCalculation';

const emptyForm = {
  name: '', classId: '', sessionId: '', academicYear: '',
  tuitionFee: '', admissionFee: '', examinationFee: '',
  transportFee: '', libraryFee: '', miscellaneousFee: '',
  frequency: 'annual', dueDate: '', description: ''
};

export default function FeeStructures() {
  const [structures, setStructures] = useState([]);
  const [classes, setClasses] = useState([]);
  const [sessions, setSessions] = useState([]);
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
      const [fsRes, clRes, seRes] = await Promise.all([
        api.get('/accounts/fee-structures'),
        api.get('/classes'),
        api.get('/sessions')
      ]);
      setStructures(fsRes.data.data || []);
      setClasses(clRes.data.data || []);
      setSessions(seRes.data.data || []);
    } catch (e) { setError(e.response?.data?.message || e.message); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const gross = () => ['tuitionFee', 'admissionFee', 'examinationFee', 'transportFee', 'libraryFee', 'miscellaneousFee']
    .reduce((s, k) => s + Number(form[k] || 0), 0);

  const handleEdit = (fs) => {
    setEditId(fs.id);
    setForm({
      name: fs.name, classId: fs.classId, sessionId: fs.sessionId, academicYear: fs.academicYear,
      tuitionFee: fs.tuitionFee, admissionFee: fs.admissionFee, examinationFee: fs.examinationFee,
      transportFee: fs.transportFee, libraryFee: fs.libraryFee, miscellaneousFee: fs.miscellaneousFee,
      frequency: fs.frequency, dueDate: fs.dueDate || '', description: fs.description || ''
    });
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editId) {
        await api.put(`/accounts/fee-structures/${editId}`, form);
      } else {
        await api.post('/accounts/fee-structures', form);
      }
      setShowForm(false);
      setEditId(null);
      setForm(emptyForm);
      load();
    } catch (e) { setError(e.response?.data?.message || e.message); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    try {
      await api.delete(`/accounts/fee-structures/${deleteTarget.id}`);
      setDeleteTarget(null);
      load();
    } catch (e) { setError(e.response?.data?.message || e.message); }
  };

  const F = ({ label, name, type = 'number' }) => (
    <div>
      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor={`fee-${name}`}>{label}</label>
      <input type={type} id={`fee-${name}`} name={name} value={form[name]} onChange={e => setForm(f => ({ ...f, [name]: e.target.value }))}
        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Fee Structures</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">Configure class-wise fee structures</p>
        </div>
        <button onClick={() => { setShowForm(true); setEditId(null); setForm(emptyForm); }}
          className="flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-medium transition">
          <Plus className="w-4 h-4" /> Add Fee Structure
        </button>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 text-red-700 text-xs">{error}</div>}

      {/* Form */}
      {showForm && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-4">
            {editId ? 'Edit Fee Structure' : 'Create Fee Structure'}
          </h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="col-span-2 lg:col-span-3">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="fee-name">Structure Name *</label>
                <input type="text" id="fee-name" name="name" value={form.name} required onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Class 10 Annual Fee 2025-26"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="fee-class">Class *</label>
                <select id="fee-class" name="classId" value={form.classId} required onChange={e => setForm(f => ({ ...f, classId: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500">
                  <option value="">Select Class</option>
                  {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="fee-session">Session *</label>
                <select id="fee-session" name="sessionId" value={form.sessionId} required onChange={e => setForm(f => ({ ...f, sessionId: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500">
                  <option value="">Select Session</option>
                  {sessions.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="fee-academic-year">Academic Year *</label>
                <input type="text" id="fee-academic-year" name="academicYear" value={form.academicYear} required placeholder="2025-2026"
                  onChange={e => setForm(f => ({ ...f, academicYear: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
              </div>

              <F label="Tuition Fee (₹)" name="tuitionFee" />
              <F label="Admission Fee (₹)" name="admissionFee" />
              <F label="Examination Fee (₹)" name="examinationFee" />
              <F label="Transport Fee (₹)" name="transportFee" />
              <F label="Library Fee (₹)" name="libraryFee" />
              <F label="Miscellaneous Fee (₹)" name="miscellaneousFee" />

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="fee-frequency">Frequency *</label>
                <select id="fee-frequency" name="frequency" value={form.frequency} onChange={e => setForm(f => ({ ...f, frequency: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500">
                  {Object.entries(FREQUENCY_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <F label="Due Date" name="dueDate" type="date" />
            </div>

            <div className="p-3 bg-teal-50 dark:bg-teal-950/30 rounded-lg">
              <p className="text-xs font-bold text-teal-700 dark:text-teal-400">
                Gross Total: {fmt(gross())}
              </p>
            </div>

            <div className="flex gap-3">
              <button type="submit" disabled={saving}
                className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-medium disabled:opacity-50">
                {saving ? 'Saving...' : (editId ? 'Update' : 'Create')}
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
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading...</div>
        ) : structures.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">No fee structures configured yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                  {['Name', 'Class', 'Session', 'Gross Total', 'Frequency', 'Due Date', 'Status', 'Actions'].map(h => (
                    <th key={h} className="px-4 py-3 text-left font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {structures.map(fs => (
                  <tr key={fs.id} className="border-b border-slate-50 dark:border-slate-800/50 hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-200">{fs.name}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{fs.classId}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{fs.academicYear}</td>
                    <td className="px-4 py-3 font-semibold text-teal-700 dark:text-teal-400">{formatCurrency(fs.grossTotal)}</td>
                    <td className="px-4 py-3">{getFrequencyLabel(fs.frequency)}</td>
                    <td className="px-4 py-3 text-slate-500">{fs.dueDate || '—'}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${fs.isActive ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400' : 'bg-slate-100 text-slate-500'}`}>
                        {fs.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button onClick={() => handleEdit(fs)} className="p-1 rounded text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => setDeleteTarget(fs)} className="p-1 rounded text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40">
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
        <ConfirmationModal
          title="Delete Fee Structure"
          message={`Are you sure you want to delete "${deleteTarget.name}"? This cannot be undone.`}
          confirmLabel="Delete"
          variant="danger"
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
