import React, { useEffect, useState, useMemo } from 'react';
import { Plus, Edit2, Trash2, ChevronDown, AlertCircle } from 'lucide-react';
import api from '../../services/api';
import ConfirmationModal from '../../components/ConfirmationModal';
import { formatCurrency, getFrequencyLabel, FREQUENCY_LABELS } from '../../services/feeCalculation';
import {
  PageHeader,
  Card,
  CardHeader,
  EmptyState,
  InlineError,
  Badge,
  Spinner,
} from '../../components/erp/ErpUI';

const emptyForm = {
  name: '',
  classId: '',
  sessionId: '',
  academicYear: '',
  tuitionFee: '',
  admissionFee: '',
  examinationFee: '',
  transportFee: '',
  libraryFee: '',
  miscellaneousFee: '',
  frequency: 'annual',
  dueDate: '',
  description: '',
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
    setError('');
    try {
      const [fsRes, clRes, seRes] = await Promise.allSettled([
        api.get('/accounts/fee-structures'),
        api.get('/classes'),
        api.get('/sessions'),
      ]);

      if (fsRes.status === 'fulfilled' && fsRes.value.data.success) {
        setStructures(fsRes.value.data.data || []);
      } else if (fsRes.status === 'rejected') {
        console.error('Failed to fetch fee structures:', fsRes.reason);
      } else if (!fsRes.value.data.success) {
        console.error('Failed to fetch fee structures:', fsRes.value.data.message);
      }

      if (clRes.status === 'fulfilled' && clRes.value.data.success) {
        setClasses(clRes.value.data.data || []);
      } else if (clRes.status === 'rejected') {
        console.warn('Failed to fetch classes:', clRes.reason);
      } else if (!clRes.value.data.success) {
        console.warn('Failed to fetch classes:', clRes.value.data.message);
      }

      if (seRes.status === 'fulfilled' && seRes.value.data.success) {
        setSessions(seRes.value.data.data || []);
      } else if (seRes.status === 'rejected') {
        console.warn('Failed to fetch sessions:', seRes.reason);
      } else if (!seRes.value.data.success) {
        console.warn('Failed to fetch sessions:', seRes.value.data.message);
      }
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const gross = () =>
    ['tuitionFee', 'admissionFee', 'examinationFee', 'transportFee', 'libraryFee', 'miscellaneousFee'].reduce(
      (s, k) => s + Number(form[k] || 0),
      0
    );

  // Helper to get class name from classId
  const getClassName = (classId) => {
    const cls = classes.find((c) => c.id === classId);
    return cls ? cls.name : classId || '&mdash;';
  };

  // Memoized sorted structures for consistent rendering
  const sortedStructures = useMemo(
    () => [...structures].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)),
    [structures]
  );

  const handleEdit = (fs) => {
    setEditId(fs.id);
    setForm({
      name: fs.name,
      classId: fs.classId,
      sessionId: fs.sessionId,
      academicYear: fs.academicYear,
      tuitionFee: fs.tuitionFee,
      admissionFee: fs.admissionFee,
      examinationFee: fs.examinationFee,
      transportFee: fs.transportFee,
      libraryFee: fs.libraryFee,
      miscellaneousFee: fs.miscellaneousFee,
      frequency: fs.frequency,
      dueDate: fs.dueDate || '',
      description: fs.description || '',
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
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    try {
      await api.delete(`/accounts/fee-structures/${deleteTarget.id}`);
      setDeleteTarget(null);
      load();
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    }
  };

  const FeeField = ({ label, name, type = 'number' }) => (
    <div>
      <label className="erp-label" htmlFor={`fee-${name}`}>
        {label}
      </label>
      <input
        type={type}
        id={`fee-${name}`}
        name={name}
        value={form[name]}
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
        title="Fee Structures"
        description="Configure class-wise fee structures"
        actions={
          <button
            onClick={() => {
              setShowForm(true);
              setEditId(null);
              setForm(emptyForm);
            }}
            className="erp-btn erp-btn-primary"
          >
            <Plus className="w-4 h-4" />
            <span>Add Fee Structure</span>
          </button>
        }
      />

      {error && <InlineError>{error}</InlineError>}

      {/* Form */}
      {showForm && (
        <Card className="p-5">
          <h2 className="erp-section-title mb-4">
            {editId ? 'Edit Fee Structure' : 'Create Fee Structure'}
          </h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="col-span-2 lg:col-span-3">
                <label className="erp-label" htmlFor="fee-name">
                  Structure Name <span style={{ color: 'var(--e-negative)' }}>*</span>
                </label>
                <input
                  type="text"
                  id="fee-name"
                  name="name"
                  value={form.name}
                  required
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Class 10 Annual Fee 2025-26"
                  className="erp-input"
                />
              </div>
              <div>
                <label className="erp-label" htmlFor="fee-class">
                  Class <span style={{ color: 'var(--e-negative)' }}>*</span>
                </label>
                <select
                  id="fee-class"
                  name="classId"
                  value={form.classId}
                  required
                  onChange={(e) => setForm((f) => ({ ...f, classId: e.target.value }))}
                  className="erp-input"
                >
                  <option value="">Select Class</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="erp-label" htmlFor="fee-session">
                  Session <span style={{ color: 'var(--e-negative)' }}>*</span>
                </label>
                <select
                  id="fee-session"
                  name="sessionId"
                  value={form.sessionId}
                  required
                  onChange={(e) => setForm((f) => ({ ...f, sessionId: e.target.value }))}
                  className="erp-input"
                >
                  <option value="">Select Session</option>
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="erp-label" htmlFor="fee-academic-year">
                  Academic Year <span style={{ color: 'var(--e-negative)' }}>*</span>
                </label>
                <input
                  type="text"
                  id="fee-academic-year"
                  name="academicYear"
                  value={form.academicYear}
                  required
                  placeholder="2025-2026"
                  onChange={(e) => setForm((f) => ({ ...f, academicYear: e.target.value }))}
                  className="erp-input"
                />
              </div>

              <FeeField label="Tuition Fee (&minus;)" name="tuitionFee" />
              <FeeField label="Admission Fee (&minus;)" name="admissionFee" />
              <FeeField label="Examination Fee (&minus;)" name="examinationFee" />
              <FeeField label="Transport Fee (&minus;)" name="transportFee" />
              <FeeField label="Library Fee (&minus;)" name="libraryFee" />
              <FeeField label="Miscellaneous Fee (&minus;)" name="miscellaneousFee" />

              <div>
                <label className="erp-label" htmlFor="fee-frequency">
                  Frequency <span style={{ color: 'var(--e-negative)' }}>*</span>
                </label>
                <select
                  id="fee-frequency"
                  name="frequency"
                  value={form.frequency}
                  onChange={(e) => setForm((f) => ({ ...f, frequency: e.target.value }))}
                  className="erp-input"
                >
                  {Object.entries(FREQUENCY_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <FeeField label="Due Date" name="dueDate" type="date" />
            </div>

            <Card className="p-3" style={{ background: 'var(--e-pine-soft)', borderColor: 'var(--e-pine)' }}>
              <p className="text-xs font-bold" style={{ color: 'var(--e-pine)' }}>
                Gross Total: {formatCurrency(gross())}
              </p>
            </Card>

            <div className="flex gap-3">
              <button type="submit" disabled={saving} className="erp-btn erp-btn-primary">
                {saving ? 'Saving...' : editId ? 'Update' : 'Create'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setEditId(null);
                }}
                className="erp-btn erp-btn-ghost"
              >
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
            <Spinner label="Loading fee structures..." />
          </div>
        ) : error && structures.length === 0 ? (
          <div className="p-8 text-center">
            <EmptyState title="Unable to load fee structures" icon={AlertCircle}>
              <button onClick={load} className="erp-btn erp-btn-ghost text-xs mt-2">
                Retry
              </button>
            </EmptyState>
          </div>
        ) : sortedStructures.length === 0 ? (
          <EmptyState title="No fee structures configured yet" icon={Plus}>
            Click "Add Fee Structure" to create your first structure.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="erp-table w-full">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Class</th>
                  <th>Session</th>
                  <th className="text-right">Gross Total</th>
                  <th>Frequency</th>
                  <th>Due Date</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sortedStructures.map((fs) => (
                  <tr key={fs.id}>
                    <td className="font-medium" style={{ color: 'var(--e-ink)' }}>
                      {fs.name || '&mdash;'}
                    </td>
                    <td style={{ color: 'var(--e-ink-soft)' }}>{getClassName(fs.classId)}</td>
                    <td style={{ color: 'var(--e-ink-soft)' }}>{fs.academicYear || '&mdash;'}</td>
                    <td className="text-right font-semibold" style={{ color: 'var(--e-pine)' }}>
                      {formatCurrency(fs.grossTotal)}
                    </td>
                    <td>{getFrequencyLabel(fs.frequency)}</td>
                    <td style={{ color: 'var(--e-ink-muted)' }}>{fs.dueDate || '&mdash;'}</td>
                    <td>
                      <Badge tone={fs.isActive ? 'positive' : 'neutral'}>
                        {fs.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </td>
                    <td className="text-right">
                      <div className="flex items-center justify-end space-x-2">
                        <button
                          onClick={() => handleEdit(fs)}
                          className="erp-icon-btn"
                          title="Edit"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setDeleteTarget(fs)}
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
          title="Delete Fee Structure"
          message={`Are you sure you want to delete "${deleteTarget.name}"? This cannot be undone.`}
          confirmText="Delete"
          confirmVariant="danger"
          onConfirm={handleDelete}
          onClose={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}