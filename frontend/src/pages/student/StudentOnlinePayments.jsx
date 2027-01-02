import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CreditCard,
  Download,
  CheckCircle2,
  AlertCircle,
  Clock,
  FileText,
  ShieldCheck
} from 'lucide-react';
import api from '../../services/api';
import { isFeatureEnabled } from '../../config';
import { useAuth } from '../../context/AuthContext';
import { payFeeWithRazorpay, reconcilePayment } from '../../services/razorpayCheckout';
import { paymentDisplayStatus } from '../../services/paymentStatus.mjs';
import { queryClient } from '../../queryClient.mjs';
import { downloadReceiptWithDetails } from '../../services/receiptActions';
import { useReceiptSchoolSettings } from '../../hooks/useReceiptSchoolSettings';
import StatusBadge from '../../components/StatusBadge';
import { formatCurrency, formatDateForDisplay, getPaymentMethodLabel, getPaymentStatusLabel, formatPaymentTimestamp, formatOrderCreatedTimestamp, getPaymentStatusStyles } from '../../services/feeCalculation';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const fmtExact = (paise) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function StudentOnlinePayments() {
  const { user } = useAuth();
  const razorpayEnabled = isFeatureEnabled('enableRazorpay');
  const [profile, setProfile] = useState(null);
  const [fees, setFees] = useState([]);
  const [payments, setPayments] = useState([]);
  const [schoolSettings, setSchoolSettings] = useState({});
  const receiptSchoolSettings = useReceiptSchoolSettings(schoolSettings);
  const [razorpayStatus, setRazorpayStatus] = useState({ configured: false, mode: 'test' });
  const [confirmDevelopmentLivePayment, setConfirmDevelopmentLivePayment] = useState(false);

  const [selectedFeeId, setSelectedFeeId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [loading, setLoading] = useState(true);
  const account=user?.id || user?._id || user?.uid;
  const slot='portal.pendingPayment.'+account;
  const paying=React.useRef(false);
  const [saved]=useState(()=>{
    try {
      const entry=account && JSON.parse(sessionStorage.getItem(slot));
      if(typeof entry?.id==='string' && /^[a-zA-Z0-9_-]{1,100}$/.test(entry.id)) return entry;
    } catch { /* Storage may be unavailable. */ }
    return null;
  });
  function remember(id,allowCheck=true) {
    try {
      if(account && id) sessionStorage.setItem(slot,JSON.stringify({id,allowCheck}));
      else if(account) sessionStorage.removeItem(slot);
    } catch { /* The in-memory guard remains active. */ }
  }
  const [paymentState, setPaymentState] = useState(saved?'pending':'idle'); // idle | processing | success | failed
  const [statusMessage, setStatusMessage] = useState(saved?'Payment confirmation is pending. Check the original order before paying again.':'');
  const [checkingOrder, setCheckingOrder] = useState('');
  const [pendingOrder, setPendingOrder] = useState(saved?.id || '');
  const [canCheckPending, setCanCheckPending] = useState(saved?.allowCheck!==false);
  const [historyUnavailable, setHistoryUnavailable] = useState(false);
  const [paymentPage, setPaymentPage] = useState(1);
  const [paymentPages, setPaymentPages] = useState(1);
  const [error, setError] = useState('');

  const loadData = async (page = paymentPage) => {
    try {
      setLoading(true);
      setError('');
      const [meRes, feeRes, payRes, setRes, rzpRes] = await Promise.allSettled([
        api.get('/auth/me'),
        api.get('/accounts/student-fees'),
        api.get('/accounts/fee-payments', { params: { page } }),
        api.get('/settings'),
        razorpayEnabled
          ? api.get('/accounts/razorpay/config')
          : Promise.resolve({ data: { success: true, data: { configured: false, mode: 'disabled' } } }),
      ]);

      let hasError = false;
      for(const response of [feeRes,payRes]) {
        if(response.status==='fulfilled' && (!Array.isArray(response.value.data?.data) ||
          !response.value.data.data.every(row=>row && typeof row.id==='string'))) {
          throw new Error('Invalid fee data');
        }
      }

      if (meRes.status === 'fulfilled' && meRes.value.data?.success) {
        setProfile(meRes.value.data.user?.linkedProfile || null);
      } else if (meRes.status === 'rejected' || !meRes.value.data?.success) {
        hasError = true;
      }

      if (feeRes.status === 'fulfilled' && feeRes.value.data?.success) {
        const list = feeRes.value.data.data || [];
        setFees(list);
        const firstPending = list.find((f) => Number(f.pendingBalance || 0) > 0);
        if (firstPending) {
          setSelectedFeeId((prev) => prev || firstPending.id);
          setPayAmount((prev) => prev || String(firstPending.pendingBalance));
        }
      } else if (feeRes.status === 'rejected' || !feeRes.value.data?.success) {
        hasError = true;
      }

      if (payRes.status === 'fulfilled' && payRes.value.data?.success) {
        setPayments(payRes.value.data.data || []);
        setPaymentPage(page);
        setPaymentPages(Math.max(1, payRes.value.data.pagination?.totalPages || 1));
        setHistoryUnavailable(false);
      } else if (payRes.status === 'rejected' || !payRes.value.data?.success) {
        setError('Payment history could not be loaded. Please refresh before paying again.');
        setHistoryUnavailable(true);
      }

      if (setRes.status === 'fulfilled' && setRes.value.data?.success) {
        setSchoolSettings(setRes.value.data.data || {});
      }

      if (rzpRes.status === 'fulfilled' && rzpRes.value.data?.success) {
        setRazorpayStatus(rzpRes.value.data.data || { configured: false });
      }

      if (hasError || rzpRes.status==='rejected' || !rzpRes.value.data?.success) {
        setHistoryUnavailable(true);
        setError('Failed to load fee data. Please try again later.');
      }
    } catch {
      setHistoryUnavailable(true);
      setError('Could not confirm current fee details. Refresh before paying.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const pendingFees = fees.filter((f) => Number(f.pendingBalance || 0) > 0);
  const selectedFee = fees.find((f) => f.id === selectedFeeId) || pendingFees[0] || null;
  const totalOutstanding = fees.reduce((s, f) => s + Number(f.pendingBalance || 0), 0);
  const enteredPaise = Math.round(Number(payAmount) * 100);
  const validPreview = Number.isSafeInteger(enteredPaise) && enteredPaise > 0 && Number(payAmount) <= Number(selectedFee?.pendingBalance || 0);
  const platformFeePaise = validPreview ? Math.floor(enteredPaise / 50 + 0.5) : 0;

  const handleSelectFee = (feeId) => {
    setSelectedFeeId(feeId);
    const found = fees.find((f) => f.id === feeId);
    setPayAmount(found ? String(found.pendingBalance || 0) : '');
    if (!pendingOrder) { setPaymentState('idle'); setStatusMessage(''); }
  };

  const handlePayNow = async (e) => {
    e.preventDefault();
    if (!razorpayEnabled || !selectedFee || paymentState === 'processing' || pendingOrder || historyUnavailable || !razorpayStatus.configured || (razorpayStatus.developmentLiveGateway && !confirmDevelopmentLivePayment)) return;

    const amt = Number(payAmount);
    if (!/^\d+(?:\.\d{1,2})?$/.test(String(payAmount).trim()) || !Number.isFinite(amt) || amt < 1 || amt > Number(selectedFee.pendingBalance || 0)) {
      setPaymentState('failed');
      setStatusMessage(`Enter a valid amount between ₹1 and ${fmt(selectedFee.pendingBalance)}.`);
      return;
    }

    if (paying.current || checking.current || loading) return;
    paying.current=true;
    setPaymentState('processing');
    setStatusMessage('Initializing secure Razorpay order...');

    // Sanitize contact number for Razorpay (must be valid 10-digit Indian mobile for OTP)
    const rawContact = String(profile?.guardianPhone || '');
    const sanitizedContact = rawContact.replace(/\D/g, '').slice(-10); // Keep only last 10 digits
    const validContact = sanitizedContact.length === 10 ? sanitizedContact : '';

    await payFeeWithRazorpay({
      studentFeeId: selectedFee.id,
      amount: amt,
      confirmDevelopmentLivePayment,
      studentName: profile?.fullName || user?.fullName || user?.name,
      email: profile?.email || user?.email,
      contact: validContact,
      onOpening: id=>remember(id),
      onSuccess: async (paymentData, receiptData) => {
        remember(null);
        setPendingOrder('');
        setPaymentState('success');
        setStatusMessage(
          `Payment verified! Receipt ${receiptData?.receiptNumber || paymentData?.receiptNumber || ''} generated.`
        );
        await Promise.all([queryClient.invalidateQueries({ queryKey: ['dashboard'] }), queryClient.invalidateQueries({ queryKey: ['fees'] })]);
        await loadData(1);
        paying.current=false;
      },
      onPending: async ({ orderId, message, allowCheck = true }) => {
        remember(orderId,allowCheck);
        paying.current=false;
        setPendingOrder(orderId);
        setCanCheckPending(allowCheck);
        setPaymentState('pending');
        setStatusMessage(message);
        await loadData();
      },
      onError: () => {
        paying.current=false;
        setPaymentState('failed');
        setStatusMessage('Unable to start checkout. Refresh your fee details and try again.');
      },
    });
  };

  const automaticAttempts=React.useRef(new Map());
  const checking=React.useRef(false);
  const checkOrder = async (orderId) => {
    if (!orderId || checkingOrder || checking.current || paying.current || (pendingOrder && (pendingOrder!==orderId || !canCheckPending))) return;
    checking.current=true;
    setCheckingOrder(orderId);
    try {
      const result = await reconcilePayment(orderId);
      if (result.success===true && result.data?.status==='COMPLETED' && result.data.razorpayOrderId===orderId) {
        remember(null);
        setPendingOrder(''); setPaymentState('success'); setStatusMessage(result.message || 'Payment verified.');
        await Promise.all([queryClient.invalidateQueries({ queryKey: ['dashboard'] }), queryClient.invalidateQueries({ queryKey: ['fees'] })]);
        await loadData();
      } else {
        if(result.success!==false) throw Error();
        if (result.errorCode === 'RECONCILE_PAYMENT_FAILED') {
          if(result.data?.orderId!==orderId) throw Error();
          remember(null); setPendingOrder('');
        }
        setPaymentState(result.errorCode === 'RECONCILE_PAYMENT_FAILED' ? 'failed' : 'pending');
        setStatusMessage(`${result.message || 'Payment is still pending.'} Verify the status before paying again.`);
        await loadData();
      }
    } catch (err) {
      setPaymentState('pending');
      setStatusMessage('Payment status could not be checked. Do not pay again; retry or contact the school.');
    } finally { checking.current=false; setCheckingOrder(''); }
  };

  useEffect(()=>{
    if (!pendingOrder || !canCheckPending || checkingOrder || paymentState!=='pending') return;
    const attempts=automaticAttempts.current.get(pendingOrder) || 0;
    if (attempts>=3) return;
    const verify=()=>{
      if (!navigator.onLine || checking.current || automaticAttempts.current.get(pendingOrder)>attempts) return;
      automaticAttempts.current.set(pendingOrder,attempts+1);
      checkOrder(pendingOrder);
    };
    const timer=setTimeout(verify,[6000,20000,60000][attempts]);
    window.addEventListener('online',verify);
    return ()=>{clearTimeout(timer);window.removeEventListener('online',verify);};
  },[pendingOrder,canCheckPending,checkingOrder,paymentState]);

  if (loading) {
    return (
      <div role="status" aria-label="Loading fee details" className="flex items-center justify-center min-h-[40vh]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl">
      {error && (
        <div role="alert" className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" /><button type="button" onClick={()=>loadData()} className="underline">Refresh fees</button>
          <span>{error}</span>
        </div>
      )}

      <div className="space-y-6 max-w-5xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-indigo-600" />
            <span>Online Fee Payments</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Pay pending school fees securely via Razorpay and download verified payment receipts
          </p>
        </div>

        <Link
          to="/student/fees"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <FileText className="w-3.5 h-3.5" />
          <span>View Fee Details</span>
        </Link>
      </div>

      {/* Payment Checkout Card */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <p className="text-xs text-slate-500">Total Outstanding Balance</p>
            <p className={`text-2xl font-bold ${totalOutstanding > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
              {fmt(totalOutstanding)}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <ShieldCheck className={`w-4 h-4 ${razorpayEnabled && razorpayStatus.configured ? 'text-emerald-600' : 'text-amber-600'}`} />
            {razorpayEnabled && razorpayStatus.configured ? (
              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                Razorpay Gateway Ready ({razorpayStatus.mode === 'live' ? 'Live' : 'Test Mode'})
              </span>
            ) : !razorpayEnabled ? (
              <span className="text-amber-700 dark:text-amber-400 font-medium">
                Online payments temporarily disabled
              </span>
            ) : (
              <span className="text-amber-700 dark:text-amber-400 font-medium">
                Payment gateway not configured
              </span>
            )}
          </div>
        </div>

        {paymentState === 'processing' && (
          <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs flex items-center gap-2">
            <Clock className="w-4 h-4 animate-spin shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}
        {razorpayEnabled && razorpayStatus.configured && razorpayStatus.mode === 'test' && (
          <div role="status" className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs">
            Test mode: payments are simulated and no real money is transferred. Use only test student and fee records; successful test payments can update this application's fee records.
          </div>
        )}
        {paymentState === 'pending' && <div role="status" className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs">{statusMessage}{pendingOrder && canCheckPending && <button type="button" className="ml-2 underline font-semibold" disabled={Boolean(checkingOrder)} onClick={() => checkOrder(pendingOrder)}>Check payment status</button>}</div>}
        {paymentState === 'success' && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}
        {paymentState === 'failed' && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {pendingFees.length === 0 ? (
          <div className="py-4 text-xs text-slate-500">
            All assigned fees are currently settled. No pending payment is due.
          </div>
        ) : (
          <form onSubmit={handlePayNow} className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
            {razorpayStatus.developmentLiveGateway && <label className="sm:col-span-4 flex gap-2 items-start rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <input type="checkbox" checked={confirmDevelopmentLivePayment} onChange={e => setConfirmDevelopmentLivePayment(e.target.checked)} />
              <span>I understand this development server uses live payments. Real money will be charged and the connected database's fee records will be updated.</span>
            </label>}
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="payment-fee-select">
                Select Pending Fee Record
              </label>
              <select
                id="payment-fee-select"
                name="feeId"
                value={selectedFee?.id || ''}
                onChange={(e) => handleSelectFee(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                {pendingFees.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.academicYear} — Pending: {fmt(f.pendingBalance)} (Due: {f.dueDate || 'N/A'})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="payment-amount">
                Payable Amount (₹)
              </label>
              <input
                type="number"
                id="payment-amount"
                name="amount"
                min="1"
                max={selectedFee?.pendingBalance || 0}
                step="0.01"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            <div>
              <button
                type="submit"
                disabled={!razorpayEnabled || !razorpayStatus.configured || !selectedFee || selectedFee.pendingBalance <= 0 || paymentState === 'processing' || Boolean(pendingOrder) || historyUnavailable || (razorpayStatus.developmentLiveGateway && !confirmDevelopmentLivePayment)}
                className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 disabled:cursor-not-allowed transition"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>{paymentState === 'processing' ? 'Processing...' : 'Pay Now'}</span>
              </button>
            </div>
            {validPreview && <div className="sm:col-span-4 rounded-lg border border-slate-200 dark:border-slate-700 p-3 text-xs space-y-1" aria-live="polite">
              <div className="flex justify-between"><span>School fee</span><span>{fmtExact(enteredPaise)}</span></div>
              <div className="flex justify-between"><span>Platform fee (2%)</span><span>{fmtExact(platformFeePaise)}</span></div>
              <div className="flex justify-between font-semibold"><span>Total to pay</span><span>{fmtExact(enteredPaise + platformFeePaise)}</span></div>
            </div>}
          </form>
        )}
      </div>

      {/* Payment History & Receipts */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Payment History & Receipts</h2>
        </div>

        {payments.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">No fee payments recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 uppercase text-[10px] border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 text-left">Receipt #</th>
                  <th className="px-4 py-3 text-left">Transaction ID</th>
                  <th className="px-4 py-3 text-left">Gateway / Ref ID</th>
                  <th className="px-4 py-3 text-left">Date & Time</th>
                  <th className="px-4 py-3 text-left">Method</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {payments.map((p) => {
                  // Use paymentTimestamp for actual payment completion time
                  // Use createdAt for order creation time
                  const paymentDateTime = p.paymentTimestamp ? formatPaymentTimestamp(p.paymentTimestamp) : '—';
                  const orderCreatedTime = formatOrderCreatedTimestamp(p.createdAt);
                  
                  // Determine display status
                  const displayStatus = paymentDisplayStatus(p.status);
                  
                  return (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono font-semibold">{p.receiptNumber || '—'}</td>
                      <td className="px-4 py-3 font-mono text-slate-500">{p.transactionId || '—'}</td>
                      <td className="px-4 py-3 font-mono text-slate-500">{p.razorpayPaymentId || p.transactionRef || '—'}</td>
                      <td className="px-4 py-3">
                        <div className="text-xs font-mono">{paymentDateTime}</div>
                        {p.createdAt && (
                          <div className="text-[10px] text-slate-400">Order Created: {formatOrderCreatedTimestamp(p.createdAt)}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 capitalize">{getPaymentMethodLabel(p.paymentMethod)}</td>
                      <td className="px-4 py-3 text-right font-semibold">{Number.isSafeInteger(p.gatewayAmountPaise) ? <>{formatCurrency(p.gatewayAmountPaise / 100)}<div className="text-xs font-normal">School fee {formatCurrency(p.amount)} + platform fee {formatCurrency(p.platformFeePaise / 100)}</div></> : formatCurrency(p.amount)}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={displayStatus} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {displayStatus === 'SUCCESSFUL' ? (
                          <button
                            onClick={() => downloadReceiptWithDetails(p, receiptSchoolSettings, user, fees.find(f => String(f.id || f._id) === String(p.studentFeeId)) || null, profile)}
                            className="inline-flex items-center gap-1 text-indigo-600 hover:underline font-medium"
                          >
                            <Download className="w-3.5 h-3.5" /> PDF
                          </button>
                        ) : p.razorpayOrderId && ['PENDING', 'FAILED'].includes(displayStatus) && (p.razorpayOrderId !== pendingOrder || canCheckPending) ? (
                          <button type="button" disabled={Boolean(checkingOrder || (pendingOrder && pendingOrder!==p.razorpayOrderId))} onClick={() => checkOrder(p.razorpayOrderId)} className="text-indigo-600 hover:underline">{checkingOrder === p.razorpayOrderId ? 'Checking…' : 'Check status'}</button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div className="flex items-center justify-end gap-3 text-sm">
        <button type="button" disabled={loading || paymentPage <= 1} onClick={() => loadData(paymentPage - 1)}>Previous</button>
        <span>Page {paymentPage} of {paymentPages}</span>
        <button type="button" disabled={loading || paymentPage >= paymentPages} onClick={() => loadData(paymentPage + 1)}>Next</button>
      </div>
    </div>
  </div>
  );
}
