import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import StatusBadge from '../../components/StatusBadge';
import MarksheetModal from '../../components/MarksheetModal';
import ConfirmationModal from '../../components/ConfirmationModal';
import {
  FileText,
  Calculator,
  Award,
  CheckCircle2,
  XCircle,
  Eye,
  Filter,
  Clock,
  Printer,
  Download,
  AlertCircle
} from 'lucide-react';

export default function ResultsManagement() {
  const [results, setResults] = useState([]);
  const [classes, setClasses] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [schoolSettings, setSchoolSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSession, setSelectedSession] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');

  // Marksheet Modal
  const [previewResult, setPreviewResult] = useState(null);

  // Workflow Confirmation Modals
  const [verifyModalId, setVerifyModalId] = useState(null);
  const [rejectModalId, setRejectModalId] = useState(null);
  const [publishModalId, setPublishModalId] = useState(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [resRes, clsRes, sesRes, setRes] = await Promise.all([
        api.get('/results', {
          params: {
            classId: selectedClass || undefined,
            sessionId: selectedSession || undefined,
            workflowStatus: selectedStatus || undefined
          }
        }),
        api.get('/classes'),
        api.get('/sessions'),
        api.get('/settings')
      ]);

      if (resRes.data.success) setResults(resRes.data.data);
      if (clsRes.data.success) setClasses(clsRes.data.data);
      if (sesRes.data.success) setSessions(sesRes.data.data);
      if (setRes.data.success) setSchoolSettings(setRes.data.data);
    } catch (err) {
      setError('Failed to fetch results data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [selectedClass, selectedSession, selectedStatus]);

  const handleRunCalculation = async () => {
    if (!selectedClass) {
      alert('Please select a specific class to run calculations.');
      return;
    }
    const activeSes = sessions.find(s => s.isActive)?.id || selectedSession;
    if (!activeSes) {
      alert('No active academic session found.');
      return;
    }

    try {
      setLoading(true);
      const calcRes = await api.post('/results/calculate', {
        classId: selectedClass,
        sessionId: activeSes
      });

      if (calcRes.data.success) {
        // Save as draft
        await api.post('/results/save-draft', { results: calcRes.data.data });
        alert(`Successfully calculated results for ${calcRes.data.count} student(s)!`);
        fetchData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Error running calculation engine.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmVerify = async () => {
    if (!verifyModalId) return;
    try {
      await api.post('/results/verify', { resultIds: [verifyModalId] });
      setVerifyModalId(null);
      fetchData();
    } catch (err) {
      alert('Failed to verify result.');
    }
  };

  const handleConfirmReject = async (reason) => {
    if (!rejectModalId) return;
    try {
      await api.post('/results/reject', {
        resultIds: [rejectModalId],
        rejectionReason: reason
      });
      setRejectModalId(null);
      fetchData();
    } catch (err) {
      alert('Failed to reject result.');
    }
  };

  const handleConfirmPublish = async () => {
    if (!publishModalId) return;
    try {
      await api.post('/results/publish', { resultIds: [publishModalId] });
      setPublishModalId(null);
      fetchData();
    } catch (err) {
      alert('Failed to publish result.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center space-x-2">
            <FileText className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            <span>Academic Results Workflow</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Audit calculations, examine grade distributions, verify submissions, and publish to students
          </p>
        </div>

        <button
          onClick={handleRunCalculation}
          className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition"
        >
          <Calculator className="w-4 h-4" />
          <span>Execute Calculation Engine</span>
        </button>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 text-xs text-rose-700">{error}</div>}

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Filter Class:</label>
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="w-full text-xs py-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">All Classes</option>
            {classes.map(c => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Filter Session:</label>
          <select
            value={selectedSession}
            onChange={(e) => setSelectedSession(e.target.value)}
            className="w-full text-xs py-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">All Sessions</option>
            {sessions.map(s => (
              <option key={s.id} value={s.id}>{s.name} {s.isActive ? '(Active)' : ''}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Workflow Status:</label>
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="w-full text-xs py-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="SUBMITTED">Submitted (Pending Review)</option>
            <option value="VERIFIED">Verified (Ready to Publish)</option>
            <option value="PUBLISHED">Published</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </div>
      </div>

      {/* Results Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-3">Enrollment / Roll</th>
                <th className="py-3 px-3 text-center">Score</th>
                <th className="py-3 px-3 text-center">Percentage</th>
                <th className="py-3 px-3 text-center">Rank</th>
                <th className="py-3 px-3 text-center">Result</th>
                <th className="py-3 px-3 text-center">Workflow</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan="8" className="text-center py-8 text-slate-400">Loading student results...</td>
                </tr>
              ) : results.length === 0 ? (
                <tr>
                  <td colSpan="8" className="text-center py-8 text-slate-400">No results found for current filters.</td>
                </tr>
              ) : (
                results.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                    <td className="py-3 px-4">
                      <p className="font-bold text-slate-900 dark:text-white leading-tight">
                        {r.studentName}
                      </p>
                      <span className="text-[11px] text-slate-400">
                        {r.classId?.replace('class_', 'Class ')} &bull; {r.sectionId?.replace(/.*_/, 'Sec ') || 'A'}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 block">
                        {r.enrollmentNumber}
                      </span>
                      <span className="text-[11px] text-slate-400">Roll: {r.rollNumber || 'N/A'}</span>
                    </td>
                    <td className="py-3 px-3 text-center font-bold text-slate-800 dark:text-slate-200">
                      {r.grandTotalObtained} / {r.grandTotalMax}
                    </td>
                    <td className="py-3 px-3 text-center font-bold font-mono text-indigo-600 dark:text-indigo-400">
                      {r.percentage}%
                    </td>
                    <td className="py-3 px-3 text-center font-bold">
                      {r.rank ? `#${r.rank}` : '-'}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <StatusBadge status={r.overallStatus} />
                    </td>
                    <td className="py-3 px-3 text-center">
                      <StatusBadge status={r.workflowStatus} />
                      {r.workflowStatus === 'REJECTED' && r.rejectionReason && (
                        <p className="text-[10px] text-rose-500 mt-0.5 line-clamp-1" title={r.rejectionReason}>
                          {r.rejectionReason}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end space-x-1.5">
                        <button
                          onClick={() => setPreviewResult(r)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-slate-800 transition"
                          title="Preview Marksheet"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        {/* Admin Workflow Actions */}
                        {r.workflowStatus === 'SUBMITTED' && (
                          <>
                            <button
                              onClick={() => setVerifyModalId(r.id)}
                              className="px-2 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950 dark:text-blue-300 text-[11px] font-semibold transition"
                              title="Verify Result"
                            >
                              Verify
                            </button>
                            <button
                              onClick={() => setRejectModalId(r.id)}
                              className="px-2 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950 dark:text-rose-300 text-[11px] font-semibold transition"
                              title="Reject Result"
                            >
                              Reject
                            </button>
                          </>
                        )}

                        {r.workflowStatus === 'VERIFIED' && (
                          <button
                            onClick={() => setPublishModalId(r.id)}
                            className="px-2 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 text-[11px] font-semibold transition shadow-xs"
                            title="Publish Result to Student Portal"
                          >
                            Publish
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Marksheet Modal Preview */}
      <MarksheetModal
        isOpen={Boolean(previewResult)}
        result={previewResult}
        schoolSettings={schoolSettings}
        onClose={() => setPreviewResult(null)}
      />

      {/* Verify Confirmation Modal */}
      <ConfirmationModal
        isOpen={Boolean(verifyModalId)}
        title="Verify Academic Result"
        message="Are you sure you want to verify this result? Once verified, it will be authorized for official publication to students."
        confirmText="Verify Result"
        confirmVariant="primary"
        onConfirm={handleConfirmVerify}
        onClose={() => setVerifyModalId(null)}
      />

      {/* Reject Confirmation Modal with Mandatory Reason */}
      <ConfirmationModal
        isOpen={Boolean(rejectModalId)}
        title="Reject Result for Correction"
        message="Please provide constructive feedback or specify the discrepancy for the class teacher."
        confirmText="Reject Result"
        confirmVariant="danger"
        requireReason={true}
        reasonPlaceholder="e.g. Mathematics practical component score discrepancy, please re-evaluate."
        onConfirm={handleConfirmReject}
        onClose={() => setRejectModalId(null)}
      />

      {/* Publish Confirmation Modal */}
      <ConfirmationModal
        isOpen={Boolean(publishModalId)}
        title="Publish Result to Student Portal"
        message="Are you sure you want to publish this result? It will immediately become visible to the student and eligible for official PDF marksheet download."
        confirmText="Publish to Students"
        confirmVariant="success"
        onConfirm={handleConfirmPublish}
        onClose={() => setPublishModalId(null)}
      />
    </div>
  );
}
