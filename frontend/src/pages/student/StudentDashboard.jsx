import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import StatusBadge from '../../components/StatusBadge';
import { generateMarksheetPDF } from '../../services/pdfService';
import { downloadReceiptPDF } from '../../services/receiptPdfService';
import { payFeeWithRazorpay } from '../../services/razorpayCheckout';
import MarksheetModal from '../../components/MarksheetModal';
import {
  GraduationCap,
  Award,
  Download,
  Printer,
  Calendar,
  Eye,
  Wallet,
  CreditCard,
  Bell,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export default function StudentDashboard() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [results, setResults] = useState([]);
  const [fees, setFees] = useState([]);
  const [payments, setPayments] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [razorpayStatus, setRazorpayStatus] = useState({ configured: false });
  const [schoolSettings, setSchoolSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [payingFeeId, setPayingFeeId] = useState(null);
  const [paymentMessage, setPaymentMessage] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [previewResult, setPreviewResult] = useState(null);

  const loadData = async () => {
    try {
      setLoading(true);
      const [resRes, setRes, meRes, feesRes, payRes, attRes, notifRes, rzpRes] = await Promise.allSettled([
        api.get('/results'),
        api.get('/settings'),
        api.get('/auth/me'),
        api.get('/accounts/student-fees'),
        api.get('/accounts/fee-payments'),
        api.get('/attendance'),
        api.get('/notifications'),
        api.get('/accounts/razorpay/config'),
      ]);

      if (resRes.status === 'fulfilled' && resRes.value.data.success) setResults(resRes.value.data.data || []);
      if (setRes.status === 'fulfilled' && setRes.value.data.success) setSchoolSettings(setRes.value.data.data || {});
      if (meRes.status === 'fulfilled' && meRes.value.data.success && meRes.value.data.user?.linkedProfile) {
        setProfile(meRes.value.data.user.linkedProfile);
      }
      if (feesRes.status === 'fulfilled' && feesRes.value.data.success) setFees(feesRes.value.data.data || []);
      if (payRes.status === 'fulfilled' && payRes.value.data.success) setPayments(payRes.value.data.data || []);
      if (attRes.status === 'fulfilled' && attRes.value.data.success) setAttendance(attRes.value.data.data || []);
      if (notifRes.status === 'fulfilled' && notifRes.value.data.success) setNotifications(notifRes.value.data.data || []);
      if (rzpRes.status === 'fulfilled' && rzpRes.value.data.success) setRazorpayStatus(rzpRes.value.data.data || { configured: false });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handlePayOnline = async (fee) => {
    if (payingFeeId || Number(fee.pendingBalance || 0) <= 0) return;
    setPaymentError('');
    setPaymentMessage('');
    setPayingFeeId(fee.id);
    await payFeeWithRazorpay({
      studentFeeId: fee.id,
      amount: fee.pendingBalance,
      studentName: profile?.fullName || user?.fullName || user?.name,
      email: profile?.email || user?.email,
      contact: profile?.guardianPhone || '',
      onSuccess: async (receiptData) => {
        setPayingFeeId(null);
        setPaymentMessage(`Payment verified! Receipt ${receiptData?.receiptNumber || ''} generated.`);
        await loadData();
      },
      onError: (err) => {
        setPayingFeeId(null);
        setPaymentError(err?.response?.data?.message || err?.message || 'Online payment was not completed.');
      },
    });
  };

  const handleMarkNotificationRead = async (id) => {
    try {
      await api.patch(`/notifications/${id}/read`);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    } catch {
      // Non-fatal
    }
  };

  const latestResult = results[0] || null;
  const isPass = latestResult?.overallStatus === 'PASS';
  const totalPayable = fees.reduce((s, f) => s + Number(f.netPayable || 0), 0);
  const totalPaid = fees.reduce((s, f) => s + Number(f.paidAmount || 0), 0);
  const totalPending = fees.reduce((s, f) => s + Number(f.pendingBalance || 0), 0);
  const presentDays = attendance.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length;
  const attendancePct = attendance.length > 0 ? ((presentDays / attendance.length) * 100).toFixed(1) : null;

  const classLabel =
    profile?.classId?.name ||
    (typeof profile?.currentClassId === 'string' ? profile.currentClassId.replace('class_', 'Class ') : '—');
  const sectionLabel =
    profile?.sectionId?.name ||
    (typeof profile?.currentSectionId === 'string' ? profile.currentSectionId.replace(/.*_/, '') : '—');

  if (loading) {
    return <div className="p-8 text-center text-slate-400">Loading your student dashboard...</div>;
  }

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Student Profile Card Header */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center space-x-4">
          <div className="w-14 h-14 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-bold text-xl shadow-md">
            <GraduationCap className="w-8 h-8" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                {profile?.fullName || user?.fullName || user?.name || 'Student Profile'}
              </h1>
              <StatusBadge status={profile?.status ? profile.status.toUpperCase() : 'ACTIVE'} />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mt-1">
              <span>Enrollment: <strong className="font-mono text-slate-700 dark:text-slate-300">{profile?.enrollmentNumber || '—'}</strong></span>
              <span>&bull;</span>
              <span>Roll No: <strong className="text-slate-700 dark:text-slate-300">{profile?.rollNumber || '—'}</strong></span>
              <span>&bull;</span>
              <span>Class: <strong className="text-slate-700 dark:text-slate-300">{classLabel}</strong></span>
              <span>&bull;</span>
              <span>Section: <strong className="text-slate-700 dark:text-slate-300">{sectionLabel}</strong></span>
            </div>
          </div>
        </div>

        {latestResult && (
          <div className="flex items-center space-x-2">
            <button
              onClick={() => generateMarksheetPDF(latestResult, schoolSettings, false)}
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF Marksheet</span>
            </button>
            <button
              onClick={() => generateMarksheetPDF(latestResult, schoolSettings, true)}
              className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          </div>
        )}
      </div>

      {/* Overview Metric Row: Fees & Attendance */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Fee Summary</span>
            <Wallet className="w-4 h-4 text-teal-600" />
          </div>
          <p className="text-lg font-bold text-slate-900 dark:text-white mt-1">
            {totalPending > 0 ? `${fmt(totalPending)} Due` : totalPayable > 0 ? 'All Fees Settled' : 'No Fees Assigned'}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Paid: {fmt(totalPaid)} of {fmt(totalPayable)}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Attendance Record</span>
            <Calendar className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-lg font-bold text-slate-900 dark:text-white mt-1">
            {attendancePct !== null ? `${attendancePct}%` : 'No Records'}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {attendance.length > 0 ? `${presentDays} / ${attendance.length} days present` : 'Attendance tracking pending'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Notifications</span>
            <Bell className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-lg font-bold text-slate-900 dark:text-white mt-1">
            {notifications.filter((n) => !n.isRead).length} Unread
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {notifications.length} total announcement(s)
          </p>
        </div>
      </div>

      {/* Notifications List (if any) */}
      {notifications.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-2">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Bell className="w-4 h-4 text-amber-600" /> Recent Notifications
          </h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {notifications.slice(0, 5).map((n) => (
              <div key={n.id} className="py-2 flex items-center justify-between gap-3">
                <div>
                  <p className={`text-xs ${n.isRead ? 'text-slate-600 dark:text-slate-400' : 'font-semibold text-slate-900 dark:text-white'}`}>
                    {n.title}
                  </p>
                  <p className="text-[11px] text-slate-500">{n.message}</p>
                </div>
                {!n.isRead && (
                  <button
                    onClick={() => handleMarkNotificationRead(n.id)}
                    className="text-[11px] text-indigo-600 hover:underline shrink-0"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Fee & Payment Status */}
      {(paymentMessage || paymentError) && (
        <div className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
          paymentMessage
            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
            : 'bg-rose-50 border-rose-200 text-rose-700'
        }`}>
          {paymentMessage ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{paymentMessage || paymentError}</span>
        </div>
      )}

      {fees.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Wallet className="w-5 h-5 text-teal-600" />
              <span>Fee Dues & Online Payment</span>
            </h2>
            {!razorpayStatus.configured && (
              <span className="text-[11px] text-slate-400">Online payment gateway not configured</span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500 text-left">
                  <th className="py-2 pr-3">Academic Year</th>
                  <th className="py-2 px-3">Net Payable</th>
                  <th className="py-2 px-3">Paid</th>
                  <th className="py-2 px-3">Pending</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 pl-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {fees.map((f) => (
                  <tr key={f.id}>
                    <td className="py-2.5 pr-3 font-medium">{f.academicYear}</td>
                    <td className="py-2.5 px-3">{fmt(f.netPayable)}</td>
                    <td className="py-2.5 px-3 text-emerald-600 font-semibold">{fmt(f.paidAmount)}</td>
                    <td className="py-2.5 px-3 text-rose-600 font-semibold">{fmt(f.pendingBalance)}</td>
                    <td className="py-2.5 px-3"><StatusBadge status={f.status} /></td>
                    <td className="py-2.5 pl-3 text-right">
                      {f.pendingBalance > 0 ? (
                        <button
                          onClick={() => handlePayOnline(f)}
                          disabled={!razorpayStatus.configured || Boolean(payingFeeId)}
                          title={!razorpayStatus.configured ? 'Configure RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET in backend/.env' : 'Pay pending fee via Razorpay'}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          {payingFeeId === f.id ? 'Processing...' : 'Pay Now'}
                        </button>
                      ) : (
                        <span className="text-[11px] font-medium text-emerald-600">Settled</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {payments.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">Payment History & Receipts</h3>
              <div className="space-y-1.5">
                {payments.filter((p) => p.status === 'COMPLETED').map((p) => (
                  <div key={p.id} className="flex items-center justify-between text-xs py-1">
                    <span>
                      <span className="font-mono font-semibold">{p.receiptNumber}</span> &bull; {p.paymentDate} &bull; {fmt(p.amount)}
                    </span>
                    <button
                      onClick={() => downloadReceiptPDF(p, schoolSettings)}
                      className="text-indigo-600 hover:underline flex items-center gap-1 text-[11px]"
                    >
                      <Download className="w-3.5 h-3.5" /> Receipt PDF
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Latest Published Performance Highlights */}
      {latestResult ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center space-x-2">
                <Award className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <span>Published Academic Marksheet</span>
              </h2>
              <p className="text-xs text-slate-400">
                Official statement published on {new Date(latestResult.publishedAt || Date.now()).toLocaleDateString('en-GB')}
              </p>
            </div>

            <div className="flex items-center space-x-3">
              <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                isPass
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
              }`}>
                {isPass ? 'QUALIFIED / PASSED' : 'FAILED / NEEDS IMPROVEMENT'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              <span className="text-xs text-slate-400 font-medium">Grand Score</span>
              <p className="text-xl font-black text-slate-900 dark:text-white mt-1">
                {latestResult.grandTotalObtained}
                <span className="text-xs font-normal text-slate-500"> / {latestResult.grandTotalMax}</span>
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              <span className="text-xs text-slate-400 font-medium">Percentage</span>
              <p className="text-xl font-black font-mono text-indigo-600 dark:text-indigo-400 mt-1">
                {latestResult.percentage}%
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              <span className="text-xs text-slate-400 font-medium">Overall Grade</span>
              <p className="text-xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
                {latestResult.grade}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              <span className="text-xs text-slate-400 font-medium">Class Rank</span>
              <p className="text-xl font-black text-slate-900 dark:text-white mt-1">
                {latestResult.rank ? `#${latestResult.rank}` : 'N/A'}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-semibold uppercase">
                <tr>
                  <th className="py-2.5 px-3">Subject Name</th>
                  <th className="py-2.5 px-2 text-center">ST1 (20)</th>
                  <th className="py-2.5 px-2 text-center">ST2 (20)</th>
                  <th className="py-2.5 px-2 text-center">ST3 (20)</th>
                  <th className="py-2.5 px-2 text-center">Final (80)</th>
                  <th className="py-2.5 px-2 text-center">Practical (20)</th>
                  <th className="py-2.5 px-3 text-center">Total Marks</th>
                  <th className="py-2.5 px-2 text-center">Grade</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(latestResult.subjectResults || []).map((sub, i) => (
                  <tr key={i} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
                      {sub.subjectName}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono">{sub.st1Marks ?? '-'}</td>
                    <td className="py-2.5 px-2 text-center font-mono">{sub.st2Marks ?? '-'}</td>
                    <td className="py-2.5 px-2 text-center font-mono">{sub.st3Marks ?? '-'}</td>
                    <td className="py-2.5 px-2 text-center font-mono">{sub.finalTheoryMarks ?? '-'}</td>
                    <td className="py-2.5 px-2 text-center font-mono">{sub.practicalMarks ?? '-'}</td>
                    <td className="py-2.5 px-3 text-center font-bold text-slate-900 dark:text-white">
                      {sub.obtainedTotal} <span className="text-[10px] text-slate-400 font-normal">/ {sub.maxTotal}</span>
                    </td>
                    <td className="py-2.5 px-2 text-center font-bold text-indigo-600 dark:text-indigo-400">
                      {sub.grade}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        sub.status === 'PASS'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-400'
                      }`}>
                        {sub.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              onClick={() => setPreviewResult(latestResult)}
              className="inline-flex items-center space-x-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              <Eye className="w-4 h-4" />
              <span>Open Marksheet Modal & Verified View</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center space-y-3">
          <Award className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto" />
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
            No Published Results Yet
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Your assessments are currently being compiled or reviewed by the faculty. Once officially published by the administration, your marksheet will appear here for download.
          </p>
        </div>
      )}

      <MarksheetModal
        isOpen={Boolean(previewResult)}
        result={previewResult}
        schoolSettings={schoolSettings}
        onClose={() => setPreviewResult(null)}
      />
    </div>
  );
}
