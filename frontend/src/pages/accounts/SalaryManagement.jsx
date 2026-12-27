import React, { useEffect, useState } from 'react';
import { Plus, Download, Eye, X } from 'lucide-react';
import api from '../../services/api';
import { downloadSalarySlipPDF, generateSalarySlipPDF } from '../../services/salarySlipPdfService';
import { useReceiptSchoolSettings } from '../../hooks/useReceiptSchoolSettings';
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
const detailMoney = value => value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? 'Not available' : `₹${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const MONTHS = ['', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' },
];

export default function SalaryManagement() {
  const [salaries, setSalaries] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState(null);
  const [schoolSettings, setSchoolSettings] = useState({});
  const receiptSchoolSettings = useReceiptSchoolSettings(schoolSettings);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [error, setError] = useState('');

  const now = new Date();
  const [form, setForm] = useState({
    teacherId: '',
    month: now.getMonth() + 1,
    year: now.getFullYear(),
    financialYear: '2026-2027',
    basicSalary: '',
    allowances: '',
    deductions: '',
    paymentMethod: 'bank_transfer',
    paymentDate: now.toISOString().split('T')[0],
    bankAccountNumber: '',
    remarks: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const [salRes, tRes, settRes] = await Promise.all([
        api.get('/accounts/salaries'),
        api.get('/accounts/salaries/teachers'),
        api.get('/settings'),
      ]);
      setSalaries(salRes.data.data || []);
      setTeachers(tRes.data.data || []);
      setSchoolSettings(settRes.data.data || {});
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!selected) return undefined;
    setPreviewError('');
    let url = '';
    try {
      url = URL.createObjectURL(generateSalarySlipPDF(selected, receiptSchoolSettings).output('blob'));
      setPreviewUrl(url);
    } catch {
      setPreviewUrl('');
      setPreviewError('Could not prepare salary slip preview.');
    }
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [selected, receiptSchoolSettings]);

  const selectedTeacher = teachers.find((t) => t.id === form.teacherId);

  const handleTeacherChange = (e) => {
    const t = teachers.find((x) => x.id === e.target.value);
    setForm((f) => ({
      ...f,
      teacherId: e.target.value,
      basicSalary: t?.basicSalary || '',
      designation: t?.designation || '',
      department: t?.department || '',
    }));
  };

  const netPreview = Math.max(0, Number(form.basicSalary || 0) + Number(form.allowances || 0) - Number(form.deductions || 0));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const teacher = teachers.find((t) => t.id === form.teacherId);
      await api.post('/accounts/salaries', {
        ...form,
        employeeName: teacher?.name || '',
        designation: teacher?.designation || '',
        department: teacher?.department || '',
        month: Number(form.month),
        year: Number(form.year),
        basicSalary: Number(form.basicSalary),
        allowances: Number(form.allowances || 0),
        deductions: Number(form.deductions || 0),
      });
      setShowForm(false);
      setForm({
        teacherId: '',
        month: now.getMonth() + 1,
        year: now.getFullYear(),
        financialYear: '2026-2027',
        basicSalary: '',
        allowances: '',
        deductions: '',
        paymentMethod: 'bank_transfer',
        paymentDate: now.toISOString().split('T')[0],
        bankAccountNumber: '',
        remarks: '',
      });
      load();
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        folio="01"
        eyebrow="Accounts &amp; Finance"
        title="Salary Management"
        description="Process staff salaries and generate salary slips"
        actions={
          <button onClick={() => setShowForm(true)} className="erp-btn erp-btn-primary">
            <Plus className="w-4 h-4" />
            <span>Process Salary</span>
          </button>
        }
      />

      {error && <InlineError>{error}</InlineError>}

      {/* Form */}
      {showForm && (
        <Card className="p-5">
          <h2 className="erp-section-title mb-4">Process Salary</h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="col-span-2">
                <label className="erp-label" htmlFor="salary-teacher">Employee <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                <select
                  id="salary-teacher"
                  value={form.teacherId}
                  required
                  onChange={handleTeacherChange}
                  className="erp-input"
                >
                  <option value="">Select Employee</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} - {t.designation}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="erp-label" htmlFor="salary-month">Month <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                <select
                  id="salary-month"
                  name="month"
                  value={form.month}
                  required
                  onChange={(e) => setForm((f) => ({ ...f, month: e.target.value }))}
                  className="erp-input"
                >
                  {MONTHS.slice(1).map((m, i) => (
                    <option key={i + 1} value={i + 1}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="erp-label" htmlFor="salary-year">Year <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                <input
                  type="number"
                  id="salary-year"
                  name="year"
                  value={form.year}
                  required
                  onChange={(e) => setForm((f) => ({ ...f, year: e.target.value }))}
                  className="erp-input"
                />
              </div>
              <div>
                <label className="erp-label" htmlFor="salary-basic">Basic Salary (&minus;) <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                <input
                  type="number"
                  id="salary-basic"
                  name="basicSalary"
                  value={form.basicSalary}
                  required
                  onChange={(e) => setForm((f) => ({ ...f, basicSalary: e.target.value }))}
                  className="erp-input"
                />
              </div>
              <div>
                <label className="erp-label" htmlFor="salary-allowances">Allowances (&minus;)</label>
                <input
                  type="number"
                  id="salary-allowances"
                  name="allowances"
                  value={form.allowances}
                  onChange={(e) => setForm((f) => ({ ...f, allowances: e.target.value }))}
                  className="erp-input"
                />
              </div>
              <div>
                <label className="erp-label" htmlFor="salary-deductions">Deductions (&minus;)</label>
                <input
                  type="number"
                  id="salary-deductions"
                  name="deductions"
                  value={form.deductions}
                  onChange={(e) => setForm((f) => ({ ...f, deductions: e.target.value }))}
                  className="erp-input"
                />
              </div>
              <div>
                <label className="erp-label" htmlFor="salary-payment-method">Payment Method <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                <select
                  id="salary-payment-method"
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
              <div>
                <label className="erp-label" htmlFor="salary-payment-date">Payment Date <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                <input
                  type="date"
                  id="salary-payment-date"
                  name="paymentDate"
                  value={form.paymentDate}
                  required
                  onChange={(e) => setForm((f) => ({ ...f, paymentDate: e.target.value }))}
                  className="erp-input"
                />
              </div>
              <div>
                <label className="erp-label" htmlFor="salary-financial-year">Financial Year <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                <input
                  type="text"
                  id="salary-financial-year"
                  name="financialYear"
                  value={form.financialYear}
                  required
                  placeholder="2026-2027"
                  onChange={(e) => setForm((f) => ({ ...f, financialYear: e.target.value }))}
                  className="erp-input"
                />
              </div>
              <div>
                <label className="erp-label" htmlFor="salary-remarks">Remarks</label>
                <input
                  type="text"
                  id="salary-remarks"
                  name="remarks"
                  value={form.remarks}
                  onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))}
                  className="erp-input"
                />
              </div>
            </div>

            <Card className="p-3" style={{ background: 'var(--e-positive-soft)', borderColor: 'var(--e-positive)' }}>
              <p className="text-xs font-bold" style={{ color: 'var(--e-positive)' }}>
                Net Salary Preview: {fmt(netPreview)}
              </p>
            </Card>

            <div className="flex gap-3">
              <button type="submit" disabled={saving} className="erp-btn erp-btn-primary">
                {saving ? 'Processing...' : 'Process Salary'}
              </button>
              <button type="button" onClick={() => setShowForm(false)} className="erp-btn erp-btn-ghost">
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
        ) : salaries.length === 0 ? (
          <EmptyState title="No salary records found">
            Processed salary slips will appear here once a payroll run has been completed.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="erp-table w-full">
              <thead>
                <tr>
                  <th>Slip No</th>
                  <th>Employee</th>
                  <th>Month/Year</th>
                  <th className="text-right">Basic</th>
                  <th className="text-right">Allowances</th>
                  <th className="text-right">Deductions</th>
                  <th className="text-right">Net Salary</th>
                  <th>Method</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {salaries.map((s) => (
                  <tr key={s.id}>
                    <td className="font-mono" style={{ color: 'var(--e-pine)' }}>
                      {s.slipNumber}
                    </td>
                    <td>
                      <p className="font-medium" style={{ color: 'var(--e-ink)' }}>
                        {s.employeeName}
                      </p>
                      <p className="text-[10px]" style={{ color: 'var(--e-ink-muted)' }}>
                        {s.designation}
                      </p>
                    </td>
                    <td style={{ color: 'var(--e-ink-soft)' }}>
                      {MONTHS[s.month]} {s.year}
                    </td>
                    <td className="text-right">{fmt(s.basicSalary)}</td>
                    <td className="text-right" style={{ color: 'var(--e-positive)' }}>
                      {fmt(s.allowances)}
                    </td>
                    <td className="text-right" style={{ color: 'var(--e-negative)' }}>
                      {fmt(s.deductions)}
                    </td>
                    <td className="text-right font-bold" style={{ color: 'var(--e-pine)' }}>
                      {fmt(s.netSalary)}
                    </td>
                    <td className="capitalize">{s.paymentMethod?.replace('_', ' ')}</td>
                    <td>
                      <Badge tone="positive">{s.status}</Badge>
                    </td>
                    <td className="text-right">
                      <div className="flex items-center justify-end space-x-1.5">
                        <button onClick={() => { setPreviewUrl(''); setSelected(s); }} className="erp-icon-btn" title="View Details">
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => downloadSalarySlipPDF(s, receiptSchoolSettings)}
                          className="erp-icon-btn"
                          style={{ color: 'var(--e-positive)' }}
                          title="Download Slip"
                        >
                          <Download className="w-3.5 h-3.5" />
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

      {/* Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(10, 20, 16, 0.55)', backdropFilter: 'blur(3px)' }}>
          <div className="erp relative flex h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border shadow-xl" style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }} role="dialog" aria-modal="true" aria-label={`Salary Slip - ${selected.slipNumber}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3" style={{ color: 'var(--e-ink)', borderColor: 'var(--e-rule)' }}>
              <h2 className="text-sm font-bold">Salary Slip - {selected.slipNumber}</h2>
              <p className="text-xs">{selected.employeeName} - {MONTHS[selected.month]} {selected.year}</p>
              <button onClick={() => setSelected(null)} className="erp-icon-btn" aria-label="Close details"><X className="w-4 h-4" /></button>
            </div>
            <div className="min-h-0 flex-1 bg-slate-100 p-2 dark:bg-slate-800">
              {previewUrl ? <iframe title="Salary slip PDF preview" src={previewUrl} className="h-full w-full rounded border border-slate-200 bg-white" /> : <p role={previewError ? 'alert' : 'status'} className="p-4 text-sm text-slate-600">{previewError || 'Preparing salary slip preview…'}</p>}
            </div>
            <details className="border-t px-4 py-2 text-xs" style={{ borderColor: 'var(--e-rule)', color: 'var(--e-ink)' }}>
              <summary className="cursor-pointer font-semibold">Salary details</summary>
              <div className="max-h-36 space-y-2 overflow-y-auto py-2">
              {[
                ['Designation', selected.designation],
                ['Basic Salary', detailMoney(selected.basicSalary)],
                ['Allowances', detailMoney(selected.allowances)],
                ['Deductions', detailMoney(selected.deductions)],
                ['Net Salary', detailMoney(selected.netSalary)],
                ['Payment Method', selected.paymentMethod?.replace('_', ' ')],
                ['Payment Date', selected.paymentDate],
                ['Remarks', selected.remarks || '—'],
              ].map(([l, v]) => (
                <div key={l} className="flex items-center justify-between py-1 border-b" style={{ borderColor: 'var(--e-rule)' }}>
                  <span className="text-xs" style={{ color: 'var(--e-ink-muted)' }}>{l}</span>
                  <span className="text-xs font-medium" style={{ color: 'var(--e-ink)' }}>{v}</span>
                </div>
              ))}
              </div>
            </details>
            <div className="px-4 pb-4 flex gap-2">
              <button
                onClick={() => downloadSalarySlipPDF(selected, receiptSchoolSettings)}
                className="erp-btn erp-btn-primary flex-1 flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Slip</span>
              </button>
              <button onClick={() => setSelected(null)} className="erp-btn erp-btn-ghost flex-1">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
