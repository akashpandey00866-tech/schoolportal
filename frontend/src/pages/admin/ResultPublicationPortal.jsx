import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import StatusBadge from '../../components/StatusBadge';
import MarksheetModal from '../../components/MarksheetModal';
import ConfirmationModal from '../../components/ConfirmationModal';
import {
  Award,
  CheckCircle2,
  XCircle,
  Clock,
  Send,
  Eye,
  History,
  AlertCircle,
  CheckSquare,
  Square
} from 'lucide-react';

export default function ResultPublicationPortal() {
  const [activeTab, setActiveTab] = useState('SUBMITTED'); // 'SUBMITTED' | 'VERIFIED' | 'PUBLISHED' | 'REJECTED'
  const [results, setResults] = useState([]);
  const [schoolSettings, setSchoolSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState([]);

  // Modals
  const [previewResult, setPreviewResult] = useState(null);
  const [isBulkPublishOpen, setIsBulkPublishOpen] = useState(false);
  const [isBulkVerifyOpen, setIsBulkVerifyOpen] = useState(false);
  const [singleRejectId, setSingleRejectId] = useState(null);

  const fetchTabResults = async () => {
    try {
      setLoading(true);
      const [resRes, setRes] = await Promise.all([
        api.get('/results', { params: { workflowStatus: activeTab } }),
        api.get('/settings')
      ]);

      if (resRes.data.success) setResults(resRes.data.data);
      if (setRes.data.success) setSchoolSettings(setRes.data.data);
      setSelectedIds([]);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTabResults();
  }, [activeTab]);

  const handleToggleSelect = (id) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    if (selectedIds.length === results.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(results.map(r => r.id));
    }
  };

  const handleBulkVerify = async () => {
    if (selectedIds.length === 0) return;
    try {
      await api.post('/results/verify', { resultIds: selectedIds });
      setIsBulkVerifyOpen(false);
      fetchTabResults();
    } catch (err) {
      alert('Verification failed.');
    }
  };

  const handleBulkPublish = async () => {
    if (selectedIds.length === 0) return;
    try {
      const res = await api.post('/results/publish', { resultIds: selectedIds });
      alert(res.data.message);
      setIsBulkPublishOpen(false);
      fetchTabResults();
    } catch (err) {
      alert('Publication failed.');
    }
  };

  const handleSingleReject = async (reason) => {
    if (!singleRejectId) return;
    try {
      await api.post('/results/reject', {
        resultIds: [singleRejectId],
        rejectionReason: reason
      });
      setSingleRejectId(null);
      fetchTabResults();
    } catch (err) {
      alert('Rejection action failed.');
    }
  };

  const tabs = [
    { key: 'SUBMITTED', name: 'Submitted For Verification', icon: Clock, countClass: 'bg-amber-100 text-amber-700' },
    { key: 'VERIFIED', name: 'Verified (Ready to Publish)', icon: CheckCircle2, countClass: 'bg-blue-100 text-blue-700' },
    { key: 'PUBLISHED', name: 'Published Results', icon: Award, countClass: 'bg-emerald-100 text-emerald-700' },
    { key: 'REJECTED', name: 'Rejected (Under Correction)', icon: XCircle, countClass: 'bg-rose-100 text-rose-700' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center space-x-2">
            <Award className="w-6 h-6 text-purple-600 dark:text-purple-400" />
            <span>Result Publication Portal</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Admin oversight: Audit class results, reject discrepancies, and publish official marksheets
          </p>
        </div>

        {/* Bulk Action Controls */}
        <div className="flex items-center space-x-2">
          {activeTab === 'SUBMITTED' && selectedIds.length > 0 && (
            <button
              onClick={() => setIsBulkVerifyOpen(true)}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 shadow-xs transition"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Verify Selected ({selectedIds.length})</span>
            </button>
          )}

          {activeTab === 'VERIFIED' && selectedIds.length > 0 && (
            <button
              onClick={() => setIsBulkPublishOpen(true)}
              className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs transition"
            >
              <Send className="w-4 h-4" />
              <span>Publish Selected ({selectedIds.length})</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex space-x-2 border-b border-slate-200 dark:border-slate-800 overflow-x-auto pb-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center space-x-2 py-2 px-3.5 border-b-2 font-semibold text-xs whitespace-nowrap transition ${
                isActive
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300 dark:hover:text-slate-300'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.name}</span>
            </button>
          );
        })}
      </div>

      {/* Results List */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
          <div className="flex items-center space-x-2">
            <button
              onClick={handleSelectAll}
              className="text-slate-600 dark:text-slate-300 hover:text-indigo-600 flex items-center space-x-1"
            >
              {selectedIds.length > 0 && selectedIds.length === results.length ? (
                <CheckSquare className="w-4 h-4 text-indigo-600" />
              ) : (
                <Square className="w-4 h-4 text-slate-400" />
              )}
              <span>Select All ({results.length})</span>
            </button>
          </div>

          <span className="text-slate-500 text-[11px]">
            {results.length} student result(s) in this queue
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/50 dark:bg-slate-800/30 text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-3 w-8"></th>
                <th className="py-2.5 px-3">Student Name</th>
                <th className="py-2.5 px-3">Enrollment / Class</th>
                <th className="py-2.5 px-3 text-center">Score</th>
                <th className="py-2.5 px-3 text-center">Percentage</th>
                <th className="py-2.5 px-3 text-center">Pass/Fail</th>
                <th className="py-2.5 px-3 text-center">Submitted / Pub Date</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan="8" className="text-center py-8 text-slate-400">Loading queue...</td>
                </tr>
              ) : results.length === 0 ? (
                <tr>
                  <td colSpan="8" className="text-center py-8 text-slate-400">Queue is empty.</td>
                </tr>
              ) : (
                results.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                    <td className="py-2.5 px-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(r.id)}
                        onChange={() => handleToggleSelect(r.id)}
                        className="rounded text-indigo-600 focus:ring-indigo-500"
                      />
                    </td>
                    <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
                      {r.studentName}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-mono text-slate-700 dark:text-slate-300 block font-semibold">
                        {r.enrollmentNumber}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {r.classId?.replace('class_', 'Class ')} (Sec {r.sectionId?.replace(/.*_/, '') || 'A'})
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold">
                      {r.grandTotalObtained} / {r.grandTotalMax}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      {r.percentage}%
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <StatusBadge status={r.overallStatus} />
                    </td>
                    <td className="py-2.5 px-3 text-center text-[11px] text-slate-500">
                      {activeTab === 'PUBLISHED' && r.publishedAt
                        ? new Date(r.publishedAt).toLocaleString('en-GB')
                        : (r.submittedAt ? new Date(r.submittedAt).toLocaleDateString('en-GB') : 'Draft')}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="flex items-center justify-end space-x-2">
                        <button
                          onClick={() => setPreviewResult(r)}
                          className="p-1 rounded text-slate-500 hover:text-indigo-600"
                          title="Preview Marksheet"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        {activeTab === 'SUBMITTED' && (
                          <button
                            onClick={() => setSingleRejectId(r.id)}
                            className="px-2 py-0.5 rounded text-[11px] bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-400 font-semibold hover:bg-rose-100"
                          >
                            Reject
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

      {/* Bulk Verify Modal */}
      <ConfirmationModal
        isOpen={isBulkVerifyOpen}
        title="Verify Selected Results"
        message={`Authorize and verify ${selectedIds.length} result record(s)? They will become ready for one-click student publication.`}
        confirmText="Verify Records"
        confirmVariant="primary"
        onConfirm={handleBulkVerify}
        onClose={() => setIsBulkVerifyOpen(false)}
      />

      {/* Bulk Publish Modal */}
      <ConfirmationModal
        isOpen={isBulkPublishOpen}
        title="Publish Results to Student Portal"
        message={`Are you sure you want to publish ${selectedIds.length} verified results? Students will immediately be able to view their marks and download official PDF marksheets.`}
        confirmText="Publish to Students"
        confirmVariant="success"
        onConfirm={handleBulkPublish}
        onClose={() => setIsBulkPublishOpen(false)}
      />

      {/* Reject with mandatory reason */}
      <ConfirmationModal
        isOpen={Boolean(singleRejectId)}
        title="Reject Result with Feedback"
        message="Please provide a mandatory reason for rejection so the class teacher can correct marks."
        confirmText="Reject Result"
        confirmVariant="danger"
        requireReason={true}
        reasonPlaceholder="Specify marks discrepancy, missing assessment, or evaluation error..."
        onConfirm={handleSingleReject}
        onClose={() => setSingleRejectId(null)}
      />
    </div>
  );
}
