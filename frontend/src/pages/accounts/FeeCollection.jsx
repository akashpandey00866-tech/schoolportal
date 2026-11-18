import React, { useEffect, useState } from 'react';
import { Search, CreditCard, Download, CheckCircle } from 'lucide-react';
import api from '../../services/api';
import { downloadReceiptPDF } from '../../services/receiptPdfService';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' }
];

export default function FeeCollection() {
  const [step, setStep] = useState(1); // 1: search, 2: fee details, 3: payment, 4: success
  const [studentSearch, setStudentSearch] = useState('');
  const [studentFees, setStudentFees] = useState([]);
  const [selectedFee, setSelectedFee] = useState(null);
  const [schoolSettings, setSchoolSettings] = useState({});
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lastReceipt, setLastReceipt] = useState(null);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    amount: '', paymentMethod: 'cash', paymentDate: new Date().toISOString().split('T')[0],
    transactionRef: '', remarks: ''
  });

  useEffect(() => {
    api.get('/settings').then(r => setSchoolSettings(r.data.data || {})).catch(() => {});
  }, []);

  const searchStudent = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.get(`/accounts/student-fees?search=${encodeURIComponent(studentSearch)}`);
      setStudentFees(res.data.data || []);
    } catch (e) { setError(e.response?.data?.message || e.message); }
    finally { setLoading(false); }
  };

  const selectFee = (fee) => {
    setSelectedFee(fee);
    setForm(f => ({ ...f, amount: fee.pendingBalance }));
    setStep(2);
  };

  const handlePayment = async (e) => {
    e.preventDefault();
    setError('');
    if (Number(form.amount) <= 0) { setError('Amount must be greater than 0.'); return; }
    if (Number(form.amount) > selectedFee.pendingBalance) { setError(`Amount cannot exceed pending balance of ${fmt(selectedFee.pendingBalance)}.`); return; }

    setSubmitting(true);
    try {
      const res = await api.post('/accounts/fee-payments', {
        studentFeeId: selectedFee.id,
        studentId: selectedFee.studentId,
        amount: Number(form.amount),
        paymentMethod: form.paymentMethod,
        paymentDate: form.paymentDate,
        transactionRef: form.transactionRef,
        remarks: form.remarks
      });
      if (res.data.success) {
        setLastReceipt(res.data.data);
        setStep(4);
      } else {
        setError(res.data.message);
      }
    } catch (e) { setError(e.response?.data?.message || e.message); }
    finally { setSubmitting(false); }
  };

  const reset = () => {
    setStep(1); setStudentSearch(''); setStudentFees([]); setSelectedFee(null);
    setLastReceipt(null); setError('');
    setForm({ amount: '', paymentMethod: 'cash', paymentDate: new Date().toISOString().split('T')[0], transactionRef: '', remarks: '' });
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Fee Collection</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">Collect student fee payments and generate receipts</p>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 text-red-700 text-xs">{error}</div>}

      {/* Step 1: Search Student */}
      {step === 1 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Step 1: Find Student</h2>
          <form onSubmit={searchStudent} className="flex gap-2">
            <input type="text" value={studentSearch} onChange={e => setStudentSearch(e.target.value)}
              required placeholder="Enter student name or enrollment number..."
              className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
            <button type="submit" disabled={loading}
              className="flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-medium disabled:opacity-50">
              <Search className="w-3.5 h-3.5" /> {loading ? 'Searching...' : 'Search'}
            </button>
          </form>
          {studentFees.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs text-slate-500">{studentFees.length} result(s) found. Select a fee record:</p>
              {studentFees.map(f => (
                <button key={f.id} onClick={() => selectFee(f)}
                  disabled={f.pendingBalance === 0}
                  className={`w-full p-3 rounded-lg border text-left transition ${f.pendingBalance === 0 ? 'border-slate-100 dark:border-slate-800 opacity-50 cursor-not-allowed' : 'border-teal-200 dark:border-teal-800 hover:bg-teal-50 dark:hover:bg-teal-950/30 cursor-pointer'}`}>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">{f.studentName}</p>
                      <p className="text-[10px] text-slate-400">{f.studentEnrollment} • {f.academicYear} • {f.classId}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-bold text-rose-600 dark:text-rose-400">{fmt(f.pendingBalance)} pending</p>
                      <p className="text-[10px] text-slate-400">of {fmt(f.netPayable)}</p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
          {studentFees.length === 0 && !loading && studentSearch && (
            <p className="text-xs text-slate-400 text-center py-4">No results found. Try a different search term.</p>
          )}
        </div>
      )}

      {/* Step 2: Fee Details */}
      {step === 2 && selectedFee && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-3">Step 2: Fee Details</h2>
            <div className="grid grid-cols-2 gap-y-2 gap-x-4">
              {[
                ['Student', selectedFee.studentName],
                ['Enrollment', selectedFee.studentEnrollment],
                ['Class', selectedFee.classId],
                ['Academic Year', selectedFee.academicYear],
                ['Total Fee', fmt(selectedFee.netPayable)],
                ['Amount Paid', fmt(selectedFee.paidAmount)],
                ['Pending Balance', fmt(selectedFee.pendingBalance)],
                ['Status', selectedFee.status],
              ].map(([l, v]) => (
                <div key={l} className="flex flex-col">
                  <span className="text-[10px] text-slate-400">{l}</span>
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200">{v}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-4">Step 3: Payment Details</h2>
            <form onSubmit={handlePayment} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Amount (₹) *</label>
                  <input type="number" value={form.amount} required min={1} max={selectedFee.pendingBalance}
                    onChange={e => setForm(f => ({ ...f, amount: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
                  <p className="text-[10px] text-slate-400 mt-0.5">Max: {fmt(selectedFee.pendingBalance)}</p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Payment Date *</label>
                  <input type="date" value={form.paymentDate} required
                    onChange={e => setForm(f => ({ ...f, paymentDate: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Payment Method *</label>
                  <select value={form.paymentMethod} required onChange={e => setForm(f => ({ ...f, paymentMethod: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500">
                    {PAYMENT_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Transaction / Reference No</label>
                  <input type="text" value={form.transactionRef} onChange={e => setForm(f => ({ ...f, transactionRef: e.target.value }))}
                    placeholder="UTR / Cheque No / UPI Ref"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Remarks</label>
                  <input type="text" value={form.remarks} onChange={e => setForm(f => ({ ...f, remarks: e.target.value }))}
                    placeholder="Optional remarks..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button type="submit" disabled={submitting}
                  className="flex items-center gap-2 px-5 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold disabled:opacity-50">
                  <CreditCard className="w-4 h-4" />
                  {submitting ? 'Processing...' : 'Process Payment'}
                </button>
                <button type="button" onClick={() => setStep(1)}
                  className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-lg text-xs hover:bg-slate-50 dark:hover:bg-slate-800">
                  Back
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Step 4: Success */}
      {step === 4 && lastReceipt && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
          <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-950/40 rounded-full flex items-center justify-center mx-auto">
            <CheckCircle className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Payment Successful!</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">Receipt generated: <span className="font-semibold text-teal-700 dark:text-teal-400">{lastReceipt.receiptNumber}</span></p>
          <div className="grid grid-cols-2 gap-3 text-xs max-w-xs mx-auto">
            <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-3">
              <p className="text-slate-400">Amount Paid</p>
              <p className="font-bold text-emerald-700 dark:text-emerald-400 text-base">{fmt(lastReceipt.amount)}</p>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-3">
              <p className="text-slate-400">Remaining</p>
              <p className={`font-bold text-base ${lastReceipt.newPendingBalance > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                {fmt(lastReceipt.newPendingBalance)}
              </p>
            </div>
          </div>
          <div className="flex gap-3 justify-center pt-2">
            <button onClick={() => downloadReceiptPDF(lastReceipt, schoolSettings)}
              className="flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-medium">
              <Download className="w-3.5 h-3.5" /> Download Receipt
            </button>
            <button onClick={reset}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-lg text-xs hover:bg-slate-50 dark:hover:bg-slate-800">
              New Payment
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
