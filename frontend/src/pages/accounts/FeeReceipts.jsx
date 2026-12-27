import React, { useEffect, useState } from 'react';
import { Search, Download, Printer, Eye } from 'lucide-react';
import api from '../../services/api';
import { reconcilePayment } from '../../services/razorpayCheckout';
import { paymentDisplayStatus } from '../../services/paymentStatus.mjs';
import { generateReceiptPDF } from '../../services/receiptPdfService';
import { getReceiptContext, downloadReceiptWithDetails, printReceiptWithDetails } from '../../services/receiptActions';
import { useReceiptSchoolSettings } from '../../hooks/useReceiptSchoolSettings';
import { useAuth } from '../../context/AuthContext';
import { formatDateForDisplay, getPaymentMethodLabel } from '../../services/feeCalculation';

const formatCurrency = (amount) => `₹${Number(amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const formatPaise = (paise) => Number.isSafeInteger(paise) && paise >= 0 ? formatCurrency(paise / 100) : null;
const formatOptionalCurrency = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? formatCurrency(value) : 'Not available';
const formatRecordedTime = (payment) => {
  if (!['COMPLETED', 'REFUNDED', 'CANCELLED'].includes(payment.status) || !payment.paymentTimestamp) return '—';
  const date = new Date(payment.paymentTimestamp);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
};

export default function FeeReceipts() {
  const { user } = useAuth();
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [schoolSettings, setSchoolSettings] = useState({});
  const receiptSchoolSettings = useReceiptSchoolSettings(schoolSettings);
  const [selected, setSelected] = useState(null);
  const [selectedFee, setSelectedFee] = useState(null);
  const [selectedProfile, setSelectedProfile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState('');
  const [notice, setNotice] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const load = async (nextPage = page) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);
      if (search) params.set('search', search);
      params.set('page', String(nextPage));
      const [pyRes, settRes] = await Promise.all([
        api.get(`/accounts/fee-payments?${params}`),
        api.get('/settings')
      ]);
      setPayments(pyRes.data.data || []);
      setPage(nextPage);
      setTotalPages(Math.max(1, pyRes.data.pagination?.totalPages || 1));
      setSchoolSettings(settRes.data.data || {});
    } catch (e) { setError(e.response?.data?.message || e.message); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (!selected) return undefined;
    let active = true;
    let objectUrl = '';
    setSelectedFee(null);
    setSelectedProfile(null);
    setPreviewUrl('');
    setPreviewError('');
    const prepare = async () => {
      const { fee, profile } = await getReceiptContext(selected, user);
      try {
        const doc = generateReceiptPDF(selected, receiptSchoolSettings, fee, profile);
        objectUrl = URL.createObjectURL(doc.output('blob'));
        if (active) { setSelectedFee(fee); setSelectedProfile(profile); setPreviewUrl(objectUrl); }
        else URL.revokeObjectURL(objectUrl);
      } catch {
        if (active) setPreviewError('Receipt preview could not be created. Close and try again.');
      }
    };
    prepare();
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [selected, receiptSchoolSettings, user]);

  useEffect(() => {
    if (!selected) return undefined;
    const handleEscape = event => { if (event.key === 'Escape') setSelected(null); };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [selected]);

  const handleSearch = (e) => { e.preventDefault(); load(1); };
  const checkOrder = async (orderId) => {
    if (checking) return;
    setChecking(orderId); setError(''); setNotice('');
    try {
      const result = await reconcilePayment(orderId);
      setNotice(result.message || 'Payment status checked.');
      await load();
    } catch (err) { setError(err.message || 'Could not check payment status.'); }
    finally { setChecking(''); }
  };

  // Use centralized service for method labels and formatting

  return (
    <div className="space-y-6">
      {notice && <div role="status" className="p-3 rounded-lg bg-blue-50 text-blue-800 text-sm">{notice}</div>}
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Fee Receipts</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">Search, view and download fee payment receipts</p>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 text-red-700 text-xs">{error}</div>}

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
        <form onSubmit={handleSearch} className="flex flex-wrap gap-3 items-end">
          <label htmlFor="receipt-search" className="sr-only">Search receipt</label>
          <input type="text" id="receipt-search" name="search" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search receipt no, student name, enrollment..."
            className="w-64 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-teal-500" />
          <div className="flex items-center gap-2">
            <label htmlFor="receipt-from-date" className="sr-only">From date</label>
            <input type="date" id="receipt-from-date" name="fromDate" value={fromDate} onChange={e => setFromDate(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white" />
            <span className="text-xs text-slate-400">to</span>
            <input type="date" id="receipt-to-date" name="toDate" value={toDate} onChange={e => setToDate(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white" />
          </div>
          <button type="submit" className="flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-medium">
            <Search className="w-3.5 h-3.5" /> Search
          </button>
        </form>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading ? <div className="p-8 text-center text-sm text-slate-400">Loading...</div> :
          payments.length === 0 ? <div className="p-8 text-center text-sm text-slate-400">No receipts found.</div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                  {['Receipt No', 'Student', 'Record date', 'Recorded at (IST)', 'School fee', 'Method', 'Balance', 'Status', 'Actions'].map(h => (
                    <th key={h} className="px-4 py-3 text-left font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {payments.map(p => (
                  <tr key={p.id} className="border-b border-slate-50 dark:border-slate-800/50 hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3 font-mono text-indigo-700 dark:text-indigo-400 font-semibold">{p.receiptNumber}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-800 dark:text-slate-200">{p.studentName}</p>
                      <p className="text-[10px] text-slate-400">{p.studentEnrollment}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{formatDateForDisplay(p.paymentDate, false)}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400" title="Time the payment was recorded or verified in the portal">{formatRecordedTime(p)}</td>
                    <td className="px-4 py-3 font-bold text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(p.amount)}
                      {formatPaise(p.platformFeePaise) !== null && formatPaise(p.gatewayAmountPaise) !== null && <div className="mt-1 text-[10px] font-normal text-slate-500 dark:text-slate-400">
                        <div>Platform fee: {formatPaise(p.platformFeePaise)}</div>
                        <div>Gateway total: {formatPaise(p.gatewayAmountPaise)}</div>
                      </div>}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{getPaymentMethodLabel(p.paymentMethod)}</td>
                    <td className="px-4 py-3">
                      <span className={p.newPendingBalance > 0 ? 'text-amber-700 dark:text-amber-400 font-semibold' : 'text-emerald-600 dark:text-emerald-400'}>
                        {formatCurrency(p.newPendingBalance)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${p.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400' : p.status === 'FAILED' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'}`}>
                        {paymentDisplayStatus(p.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        {p.status === 'COMPLETED' && <><button onClick={() => setSelected(p)} title="View Receipt"
                          className="p-1 rounded text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40">
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => downloadReceiptWithDetails(p, receiptSchoolSettings, user)} title="Download PDF"
                          className="p-1 rounded text-teal-600 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950/40">
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => printReceiptWithDetails(p, receiptSchoolSettings, user)} title="Print Receipt"
                          className="p-1 rounded text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800">
                          <Printer className="w-3.5 h-3.5" />
                        </button></>}
                        {p.razorpayOrderId && ['CREATED', 'PENDING', 'FAILED'].includes(p.status) && <button type="button" disabled={Boolean(checking)} onClick={() => checkOrder(p.razorpayOrderId)} className="text-indigo-600 hover:underline">{checking === p.razorpayOrderId ? 'Checking…' : 'Check status'}</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-3 text-sm">
        <button type="button" disabled={loading || page <= 1} onClick={() => load(page - 1)}>Previous</button>
        <span>Page {page} of {totalPages}</span>
        <button type="button" disabled={loading || page >= totalPages} onClick={() => load(page + 1)}>Next</button>
      </div>

      {/* Receipt Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-5">
          <div role="dialog" aria-modal="true" aria-label="Fee receipt preview" className="flex h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-700">
              <div><h2 className="text-sm font-bold text-slate-900 dark:text-white">Receipt — {selected.receiptNumber}</h2><p className="text-xs text-slate-500">{selected.studentName}</p></div>
              <button type="button" onClick={() => setSelected(null)} className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">Close</button>
            </div>
            <div className="min-h-0 flex-1 bg-slate-100 p-2 dark:bg-slate-800">
              {previewUrl ? <iframe title="Fee receipt PDF preview" src={previewUrl} className="h-full w-full rounded border border-slate-200 bg-white" /> : <p role={previewError ? 'alert' : 'status'} className="p-4 text-sm text-slate-600">{previewError || 'Preparing receipt preview…'}</p>}
            </div>
            <details className="border-t border-slate-200 px-4 py-2 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-200">
              <summary className="cursor-pointer font-semibold">Receipt details</summary>
              <dl className="mt-2 grid max-h-36 grid-cols-1 gap-x-4 gap-y-2 overflow-y-auto sm:grid-cols-2">
                {[
                  ['Student', selected.studentName || 'Not available'], ['Enrollment', selected.studentEnrollment || 'Not available'],
                  ['Transaction ID', selected.transactionId || 'Not available'], ['Payment date', formatDateForDisplay(selected.paymentDate)],
                  ['Recorded at (IST)', formatRecordedTime(selected)], ['Order created', formatDateForDisplay(selected.createdAt)],
                  ['School fee paid', formatOptionalCurrency(selected.amount)], ['Platform fee', formatPaise(selected.platformFeePaise) || 'Not available'],
                  ['Gateway total', formatPaise(selected.gatewayAmountPaise) || 'Not available'], ['Remaining balance', formatOptionalCurrency(selected.newPendingBalance)],
                  ['Payment method', getPaymentMethodLabel(selected.paymentMethod) || 'Not available'], ['Reference', selected.razorpayPaymentId || selected.transactionRef || 'Not available'],
                  ['Collected by', selected.collectedByName || 'Not available'], ['Remarks', selected.remarks || 'Not available'],
                ].map(([label, value]) => <div key={label}><dt className="text-slate-500">{label}</dt><dd className="break-words font-medium">{value}</dd></div>)}
              </dl>
            </details>
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 p-3 dark:border-slate-700">
              <button onClick={() => downloadReceiptWithDetails(selected, receiptSchoolSettings, user, selectedFee, selectedProfile)}
                className="flex-1 py-2 text-xs font-medium bg-teal-600 hover:bg-teal-700 text-white rounded-lg flex items-center justify-center gap-1.5">
                <Download className="w-3.5 h-3.5" /> PDF
              </button>
              <button onClick={() => printReceiptWithDetails(selected, receiptSchoolSettings, user, selectedFee, selectedProfile)}
                className="flex-1 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg flex items-center justify-center gap-1.5">
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
