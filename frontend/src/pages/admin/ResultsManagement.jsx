import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import StatusBadge from '../../components/StatusBadge';
import MarksheetModal from '../../components/MarksheetModal';
import ConfirmationModal from '../../components/ConfirmationModal';
import {
  PageHeader,
  Card,
  CardHeader,
  EmptyState,
  InlineError,
  Badge,
  Spinner,
} from '../../components/erp/ErpUI';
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
  AlertCircle,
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
            workflowStatus: selectedStatus || undefined,
          },
        }),
        api.get('/classes'),
        api.get('/sessions'),
        api.get('/settings'),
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
    const activeSes = sessions.find((s) => s.isActive)?.id || selectedSession;
    if (!activeSes) {
      alert('No active academic session found.');
      return;
    }

    try {
      setLoading(true);
      const calcRes = await api.post('/results/calculate', {
        classId: selectedClass,
        sessionId: activeSes,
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
        rejectionReason: reason,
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

  const getClassSectionLabel = (r) => {
    const cls = classes.find((c) => String(c.id) === String(r.classId));
    const sec = cls?.sectionsList?.find((s) => String(s.id) === String(r.sectionId));
    const classLabel = cls?.name || r.className || r.classId?.replace('class_', 'Class ');
    const sectionLabel = sec?.name || r.sectionName;
    if (!classLabel && !sectionLabel) return '—';
    return `${classLabel || '—'}${sectionLabel ? ` • Sec ${sectionLabel}` : ''}`;
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        folio="01"
        eyebrow="Administration"
        title="Academic Results Workflow"
        description="Audit calculations, examine grade distributions, verify submissions, and publish to students"
        actions={
          <button
            onClick={handleRunCalculation}
            className="erp-btn erp-btn-primary"
          >
            <Calculator className="w-4 h-4" />
            <span>Execute Calculation Engine</span>
          </button>
        }
      />

      {error && <InlineError>{error}</InlineError>}

      {/* Filters */}
      <Card className="p-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="erp-label" htmlFor="filter-class">Filter Class:</label>
            <select
              id="filter-class"
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="erp-input"
            >
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="erp-label" htmlFor="filter-session">Filter Session:</label>
            <select
              id="filter-session"
              value={selectedSession}
              onChange={(e) => setSelectedSession(e.target.value)}
              className="erp-input"
            >
              <option value="">All Sessions</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} {s.isActive ? '(Active)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="erp-label" htmlFor="filter-status">Workflow Status:</label>
            <select
              id="filter-status"
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="erp-input"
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
      </Card>

      {/* Results Table */}
      <Card>
        <div className="overflow-x-auto">
          <table className="erp-table w-full">
            <thead>
              <tr>
                <th>Student</th>
                <th>Enrollment / Roll</th>
                <th className="text-center">Score</th>
                <th className="text-center">Percentage</th>
                <th className="text-center">Rank</th>
                <th className="text-center">Result</th>
                <th className="text-center">Workflow</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="8" className="text-center py-8">
                    <Spinner label="Loading student results..." />
                  </td>
                </tr>
              ) : results.length === 0 ? (
                <tr>
                  <td colSpan="8" className="text-center py-8">
                    <EmptyState title="No results found for current filters" icon={FileText} />
                  </td>
                </tr>
              ) : (
                results.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <p className="font-bold" style={{ color: 'var(--e-ink)' }}>
                        {r.studentName}
                      </p>
                      <span className="text-[11px]" style={{ color: 'var(--e-ink-muted)' }}>
                        {getClassSectionLabel(r)}
                      </span>
                    </td>
                    <td>
                      <span className="font-mono font-semibold block" style={{ color: 'var(--e-ink)' }}>
                        {r.enrollmentNumber}
                      </span>
                      <span className="text-[11px]" style={{ color: 'var(--e-ink-muted)' }}>Roll: {r.rollNumber || 'N/A'}</span>
                    </td>
                    <td className="text-center font-bold" style={{ color: 'var(--e-ink)' }}>
                      {r.grandTotalObtained} / {r.grandTotalMax}
                    </td>
                    <td className="text-center font-bold font-mono" style={{ color: 'var(--e-pine)' }}>
                      {r.percentage}%
                    </td>
                    <td className="text-center font-bold">
                      {r.rank ? `#${r.rank}` : '-'}
                    </td>
                    <td className="text-center">
                      <StatusBadge status={r.overallStatus} />
                    </td>
                    <td className="text-center">
                      <StatusBadge status={r.workflowStatus} />
                      {r.workflowStatus === 'REJECTED' && r.rejectionReason && (
                        <p className="text-[10px] line-clamp-1 mt-0.5" style={{ color: 'var(--e-negative)' }} title={r.rejectionReason}>
                          {r.rejectionReason}
                        </p>
                      )}
                    </td>
                    <td className="text-right">
                      <div className="flex items-center justify-end space-x-1.5">
                        <button
                          onClick={() => setPreviewResult(r)}
                          className="erp-icon-btn"
                          title="Preview Marksheet"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        {/* Admin Workflow Actions */}
                        {r.workflowStatus === 'SUBMITTED' && (
                          <>
                            <button
                              onClick={() => setVerifyModalId(r.id)}
                              className="erp-btn erp-btn-primary text-[11px] px-2"
                              title="Verify Result"
                            >
                              Verify
                            </button>
                            <button
                              onClick={() => setRejectModalId(r.id)}
                              className="erp-btn erp-btn-danger text-[11px] px-2"
                              title="Reject Result"
                            >
                              Reject
                            </button>
                          </>
                        )}

                        {r.workflowStatus === 'VERIFIED' && (
                          <button
                            onClick={() => setPublishModalId(r.id)}
                            className="erp-btn erp-btn-primary text-[11px] px-2"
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
      </Card>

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