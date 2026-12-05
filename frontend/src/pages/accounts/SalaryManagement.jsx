import React, { useEffect, useState } from 'react';
import { Plus, Download, Eye } from 'lucide-react';
import api from '../../services/api';
import { downloadSalarySlipPDF } from '../../services/salarySlipPdfService';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

const MONTHS = ['', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' }
];

export default function SalaryManagement() {
  const [salaries, setSalaries] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState(null);
  const [schoolSettings, setSchoolSettings] = useState({});
  const [error, setError] = useState('');

  const now = new Date();
  const [form, setForm] = useState({
    teacherId: '', month: now.getMonth() + 1, year: now.getFullYear(),
    financialYear: '2026-2027', basicSalary: '', allowances: '',
    deductions: '', paymentMethod: 'bank_transfer',
    paymentDate: now.toISOString().split('T')[0],
    bankAccountNumber: '', remarks: ''
  });

  const load = async () => {
    setLoading(true);
    try {
      const [salRes, tRes, settRes] = await Promise.all([
        api.get('/accounts/salaries'),
        api.get('/accounts/salaries/teachers'),
        api.get('/settings')
      ]);
      setSalaries(salRes.data.data || []);
      setTeachers(tRes.data.data || []);
      setSchoolSettings(settRes.data.data || {});
    } catch (e) { setError(e.response?.data?.message || e.message); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const selectedTeacher = teachers.find(t => t.id === form.teacherId);

  const handleTeacherChange = (e) => {
    const t = teachers.find(x => x.id === e.target.value);
    setForm(f => ({
      ...f, teacherId: e.target.value,
      basicSalary: t?.basicSalary || '',
      designation: t?.designation || '',
      department: t?.department || ''
    }));
  };

  const netPreview = Math.max(0, Number(form.basicSalary || 0) + Number(form.allowances || 0) - Number(form.deductions || 0));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true); setError('');
    try {
      const teacher = teachers.find(t => t.id === form.teacherId);
      await api.post('/accounts/salaries', {
        ...form,
        employeeName: teacher?.name || '',
        designation: teacher?.designation || '',
        department: teacher?.department || '',
        month: Number(form.month),
        year: Number(form.year),
        basicSalary: Number(form.basicSalary),
        allowances: Number(form.allowances || 0),
        deductions: Number(form.deductions || 0)
      });
      setShowForm(false);
      setForm({ teacherId: '', month: now.getMonth() + 1, year: now.getFullYear(), financialYear: '2026-2027', basicSalary: '', allowances: '', deductions: '', paymentMethod: 'bank_transfer', paymentDate: now.toISOString().split('T')[0], bankAccountNumber: '', remarks: '' });
      load();
    } catch (e) { setError(e.response?.data?.message || e.message); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Salary Management</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">Process staff salaries and generate salary slips</p>
        </div>
        <button onClick={() => setShowForm(true)}
          className="flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-medium">
          <Plus className="w-4 h-4" /> Process Salary
        </button>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 text-red-700 text-xs">{error}</div>}

      {/* Form */}
      {showForm && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-4">Process Salary</h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Employee *</label>
                <select value={form.teacherId} required onChange={handleTeacherChange}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500">
                  <option value="">Select Employee</option>
                  {teachers.map(t => <option key={t.id} value={t.id}>{t.name} — {t.designation}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="salary-month">Month *</label>
                <select id="salary-month" name="month" value={form.month} required onChange={e => setForm(f => ({ ...f, month: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500">
                  {MONTHS.slice(1).map((m, i) => <option key={i + 1} value={i + 1}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="salary-year">Year *</label>
                <input type="number" id="salary-year" name="year" value={form.year} required onChange={e => setForm(f => ({ ...f, year: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="salary-basic">Basic Salary (₹) *</label>
                <input type="number" id="salary-basic" name="basicSalary" value={form.basicSalary} required onChange={e => setForm(f => ({ ...f, basicSalary: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="salary-allowances">Allowances (₹)</label>
                <input type="number" id="salary-allowances" name="allowances" value={form.allowances} onChange={e => setForm(f => ({ ...f, allowances: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="salary-deductions">Deductions (₹)</label>
                <input type="number" id="salary-deductions" name="deductions" value={form.deductions} onChange={e => setForm(f => ({ ...f, deductions: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="salary-payment-method">Payment Method *</label>
                <select id="salary-payment-method" name="paymentMethod" value={form.paymentMethod} required onChange={e => setForm(f => ({ ...f, paymentMethod: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500">
                  {PAYMENT_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="salary-payment-date">Payment Date *</label>
                <input type="date" id="salary-payment-date" name="paymentDate" value={form.paymentDate} required onChange={e => setForm(f => ({ ...f, paymentDate: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="salary-financial-year">Financial Year *</label>
                <input type="text" id="salary-financial-year" name="financialYear" value={form.financialYear} required placeholder="2026-2027" onChange={e => setForm(f => ({ ...f, financialYear: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="salary-remarks">Remarks</label>
                <input type="text" id="salary-remarks" name="remarks" value={form.remarks} onChange={e => setForm(f => ({ ...f, remarks: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
              </div>
            </div>

            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 rounded-lg">
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">Net Salary Preview: {fmt(netPreview)}</p>
            </div>

            <div className="flex gap-3">
              <button type="submit" disabled={saving}
                className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-medium disabled:opacity-50">
                {saving ? 'Processing...' : 'Process Salary'}
              </button>
              <button type="button" onClick={() => setShowForm(false)}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-lg text-xs hover:bg-slate-50 dark:hover:bg-slate-800">Cancel</button>
            </div>
          </form>
        </div>
      )}

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading ? <div className="p-8 text-center text-sm text-slate-400">Loading...</div> :
          salaries.length === 0 ? <div className="p-8 text-center text-sm text-slate-400">No salary records found.</div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                  {['Slip No', 'Employee', 'Month/Year', 'Basic', 'Allowances', 'Deductions', 'Net Salary', 'Method', 'Status', 'Actions'].map(h => (
                    <th key={h} className="px-4 py-3 text-left font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {salaries.map(s => (
                  <tr key={s.id} className="border-b border-slate-50 dark:border-slate-800/50 hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3 font-mono text-indigo-700 dark:text-indigo-400">{s.slipNumber}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-800 dark:text-slate-200">{s.employeeName}</p>
                      <p className="text-[10px] text-slate-400">{s.designation}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{MONTHS[s.month]} {s.year}</td>
                    <td className="px-4 py-3">{fmt(s.basicSalary)}</td>
                    <td className="px-4 py-3 text-emerald-600">{fmt(s.allowances)}</td>
                    <td className="px-4 py-3 text-rose-600">{fmt(s.deductions)}</td>
                    <td className="px-4 py-3 font-bold text-teal-700 dark:text-teal-400">{fmt(s.netSalary)}</td>
                    <td className="px-4 py-3 text-slate-500 capitalize">{s.paymentMethod?.replace('_', ' ')}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                        {s.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => setSelected(s)} className="p-1 rounded text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40">
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => downloadSalarySlipPDF(s, schoolSettings)}
                          className="p-1 rounded text-teal-600 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950/40">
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
      </div>

      {/* Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-sm border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="bg-emerald-600 px-5 py-4">
              <h2 className="text-sm font-bold text-white">Salary Slip — {selected.slipNumber}</h2>
              <p className="text-xs text-emerald-100 mt-0.5">{selected.employeeName} • {MONTHS[selected.month]} {selected.year}</p>
            </div>
            <div className="p-5 space-y-2">
              {[
                ['Designation', selected.designation],
                ['Basic Salary', fmt(selected.basicSalary)],
                ['Allowances', fmt(selected.allowances)],
                ['Deductions', fmt(selected.deductions)],
                ['Net Salary', fmt(selected.netSalary)],
                ['Payment Method', selected.paymentMethod?.replace('_', ' ')],
                ['Payment Date', selected.paymentDate],
                ['Remarks', selected.remarks || '—'],
              ].map(([l, v]) => (
                <div key={l} className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                  <span className="text-xs text-slate-500">{l}</span>
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200">{v}</span>
                </div>
              ))}
            </div>
            <div className="px-5 pb-5 flex gap-2">
              <button onClick={() => downloadSalarySlipPDF(selected, schoolSettings)}
                className="flex-1 py-2 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg flex items-center justify-center gap-1.5">
                <Download className="w-3.5 h-3.5" /> Download Slip
              </button>
              <button onClick={() => setSelected(null)}
                className="flex-1 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
