import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import StatusBadge from '../../components/StatusBadge';
import ConfirmationModal from '../../components/ConfirmationModal';
import { ArrowUpRight, CheckCircle2, XCircle, Clock, Users, Calendar, AlertCircle } from 'lucide-react';

export default function PromotionsManagement() {
  const [promotions, setPromotions] = useState([]);
  const [classes, setClasses] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [approveId, setApproveId] = useState(null);
  const [rejectId, setRejectId] = useState(null);

  const fetchPromotions = async () => {
    try {
      setLoading(true);
      const [promoRes, clsRes, sesRes] = await Promise.all([
        api.get('/promotions'),
        api.get('/classes'),
        api.get('/sessions')
      ]);
      if (promoRes.data.success) setPromotions(promoRes.data.data);
      if (clsRes.data.success) setClasses(clsRes.data.data);
      if (sesRes.data.success) setSessions(sesRes.data.data);
    } catch (err) {
      setError('Failed to fetch promotion requests.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPromotions();
  }, []);

  const handleConfirmApprove = async () => {
    if (!approveId) return;
    try {
      await api.post(`/promotions/${approveId}/approve`);
      setApproveId(null);
      alert('Promotion request approved. Students updated to target class.');
      fetchPromotions();
    } catch (err) {
      alert(err.response?.data?.message || 'Approval failed.');
    }
  };

  const handleConfirmReject = async (reason) => {
    if (!rejectId) return;
    try {
      await api.post(`/promotions/${rejectId}/reject`, { rejectionReason: reason });
      setRejectId(null);
      fetchPromotions();
    } catch (err) {
      alert(err.response?.data?.message || 'Rejection failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center space-x-2">
          <ArrowUpRight className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
          <span>Student Promotion Review</span>
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Review academic promotion proposals submitted by class teachers and promote students to subsequent grades
        </p>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 text-xs text-rose-700">{error}</div>}

      <div className="space-y-4">
        {loading ? (
          <div className="text-center py-10 text-slate-400">Loading promotion requests...</div>
        ) : promotions.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-slate-400 text-xs">
            No promotion requests pending review.
          </div>
        ) : (
          promotions.map((promo) => {
            const currentCls = classes.find(c => c.id === promo.currentClassId);
            const targetCls = classes.find(c => c.id === promo.targetClassId);
            const targetSes = sessions.find(s => s.id === promo.targetSessionId);

            return (
              <div
                key={promo.id}
                className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div>
                  <div className="flex items-center space-x-3">
                    <StatusBadge status={promo.status} />
                    <span className="text-xs text-slate-400 font-mono">
                      Requested by: <strong>{promo.teacherName || promo.teacherEmail}</strong>
                    </span>
                  </div>

                  <div className="mt-2 text-sm font-bold text-slate-900 dark:text-white flex items-center space-x-2">
                    <span>{currentCls?.name || promo.currentClassId}</span>
                    <ArrowUpRight className="w-4 h-4 text-indigo-500" />
                    <span className="text-indigo-600 dark:text-indigo-400 font-extrabold">
                      {targetCls?.name || promo.targetClassId}
                    </span>
                    <span className="text-xs font-normal text-slate-400">
                      ({targetSes?.name || promo.targetSessionId})
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    Reason: <em>"{promo.reason}"</em>
                  </p>

                  <div className="mt-2 text-[11px] text-slate-500 flex items-center space-x-2">
                    <Users className="w-3.5 h-3.5" />
                    <span>Includes <strong>{(promo.studentIds || []).length}</strong> student(s)</span>
                  </div>
                </div>

                {promo.status === 'PENDING' && (
                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => setApproveId(promo.id)}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs transition"
                    >
                      Approve & Promote
                    </button>
                    <button
                      onClick={() => setRejectId(promo.id)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300 hover:bg-rose-100 transition"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <ConfirmationModal
        isOpen={Boolean(approveId)}
        title="Approve Academic Promotion"
        message="Approving this request will update all included students to the new class and academic session. Historical records of their previous class will be saved."
        confirmText="Approve & Promote"
        confirmVariant="success"
        onConfirm={handleConfirmApprove}
        onClose={() => setApproveId(null)}
      />

      <ConfirmationModal
        isOpen={Boolean(rejectId)}
        title="Reject Promotion Request"
        message="Please provide a reason for rejecting this promotion request."
        confirmText="Reject Request"
        confirmVariant="danger"
        requireReason={true}
        onConfirm={handleConfirmReject}
        onClose={() => setRejectId(null)}
      />
    </div>
  );
}
