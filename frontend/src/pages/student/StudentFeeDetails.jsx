import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Wallet, ArrowRight, FileText, AlertCircle } from 'lucide-react';
import api from '../../services/api';
import StatusBadge from '../../components/StatusBadge';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export default function StudentFeeDetails() {
  const [fees, setFees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function loadFees() {
      try {
        setLoading(true);
        const res = await api.get('/accounts/student-fees');
        if (!cancelled && res.data?.success) {
          setFees(res.data.data || []);
        }
      } catch (err) {
        if (!cancelled) setError(err.response?.data?.message || 'Failed to load fee details.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadFees();
    return () => {
      cancelled = true;
    };
  }, []);

  const totalGross = fees.reduce((s, f) => s + Number(f.grossTotal || 0), 0);
  const totalConcession = fees.reduce(
    (s, f) => s + Number(f.discountAmount || 0) + Number(f.scholarshipAmount || 0),
    0
  );
  const totalPayable = fees.reduce((s, f) => s + Number(f.netPayable || 0), 0);
  const totalPaid = fees.reduce((s, f) => s + Number(f.paidAmount || 0), 0);
  const totalPending = fees.reduce((s, f) => s + Number(f.pendingBalance || 0), 0);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-600" />
            <span>Fee Details & Structure</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Complete breakdown of academic fees, concessions, installments, due dates, and balances
          </p>
        </div>

        {totalPending > 0 && (
          <Link
            to="/student/online-payments"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition"
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>Go to Online Payments</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <p className="text-[11px] text-slate-500">Total Academic Fee</p>
          <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{fmt(totalGross)}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <p className="text-[11px] text-slate-500">Discounts / Concessions</p>
          <p className="text-base font-bold text-amber-600 mt-0.5">{fmt(totalConcession)}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <p className="text-[11px] text-slate-500">Total Payable</p>
          <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{fmt(totalPayable)}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <p className="text-[11px] text-slate-500">Amount Paid</p>
          <p className="text-base font-bold text-emerald-600 mt-0.5">{fmt(totalPaid)}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <p className="text-[11px] text-slate-500">Pending Balance</p>
          <p className={`text-base font-bold mt-0.5 ${totalPending > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {fmt(totalPending)}
          </p>
        </div>
      </div>

      {/* Detailed Fee Breakdown */}
      {fees.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center text-xs text-slate-400">
          No fee structures have been assigned to your account yet.
        </div>
      ) : (
        <div className="space-y-4">
          {fees.map((f) => (
            <div
              key={f.id}
              className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Academic Year {f.academicYear || '—'}
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Schedule / Frequency: <span className="font-medium">{f.frequency || 'ANNUAL'}</span> &bull; Due Date:{' '}
                    <span className="font-medium">{f.dueDate || 'Not specified'}</span>
                  </p>
                </div>
                <StatusBadge status={f.status} />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 text-xs">
                <div>
                  <span className="text-[11px] text-slate-400 block">Tuition Fee</span>
                  <span className="font-semibold">{fmt(f.tuitionFee)}</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">Admission Fee</span>
                  <span className="font-semibold">{fmt(f.admissionFee)}</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">Examination Fee</span>
                  <span className="font-semibold">{fmt(f.examinationFee)}</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">Transport Fee</span>
                  <span className="font-semibold">{fmt(f.transportFee)}</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">Library Fee</span>
                  <span className="font-semibold">{fmt(f.libraryFee)}</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">Miscellaneous</span>
                  <span className="font-semibold">{fmt(f.miscellaneousFee)}</span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="flex flex-wrap gap-4">
                  <span>
                    Gross: <strong>{fmt(f.grossTotal)}</strong>
                  </span>
                  <span>
                    Discount: <strong className="text-amber-600">{fmt(f.discountAmount)}</strong>
                  </span>
                  <span>
                    Scholarship: <strong className="text-amber-600">{fmt(f.scholarshipAmount)}</strong>
                  </span>
                  <span>
                    Net Payable: <strong>{fmt(f.netPayable)}</strong>
                  </span>
                  <span>
                    Paid: <strong className="text-emerald-600">{fmt(f.paidAmount)}</strong>
                  </span>
                  <span>
                    Pending: <strong className={f.pendingBalance > 0 ? 'text-rose-600' : 'text-emerald-600'}>{fmt(f.pendingBalance)}</strong>
                  </span>
                </div>
                {f.notes && <span className="text-[11px] text-slate-400">Note: {f.notes}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
