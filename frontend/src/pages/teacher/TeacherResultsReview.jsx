import React, { useState, useEffect, useRef } from 'react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { queryClient } from '../../queryClient.mjs';
import StatusBadge from '../../components/StatusBadge';
import MarksheetModal from '../../components/MarksheetModal';
import {
  PageHeader,
  Card,
  CardHeader,
  EmptyState,
  InlineNote,
  InlineError,
  Spinner,
} from '../../components/erp/ErpUI';
import {
  FileCheck2,
  Calculator,
  Send,
  Eye,
  AlertTriangle,
  CheckCircle2,
  Clock,
  CheckSquare,
  Square,
} from 'lucide-react';

export default function TeacherResultsReview() {
  const { user } = useAuth();
  const [classes, setClasses] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSession, setSelectedSession] = useState('');
  const [results, setResults] = useState([]);
  const [schoolSettings, setSchoolSettings] = useState({});
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [previewResult, setPreviewResult] = useState(null);
  const [error, setError] = useState('');
  const requestSequence = useRef(0);

  useEffect(() => {
    async function loadMeta() {
      try {
        const teacherScoped = user?.role === 'teacher' && !user?.isOwner;
        const [cRes, sesRes, setRes, assignmentRes] = await Promise.all([
          api.get('/classes'),
          api.get('/sessions'),
          api.get('/settings'),
          teacherScoped ? api.get('/attendance/assigned-classes') : Promise.resolve(null),
        ]);
        if (cRes.data.success) {
          const assignments = teacherScoped ? (assignmentRes?.data?.data || []) : null;
          const available = assignments ? cRes.data.data.filter(c => assignments.some(a => a.subjectId && String(a.classId?._id || a.classId?.id || a.classId) === String(c.id))) : cRes.data.data;
          setClasses(available);
          setSelectedClass(available[0]?.id || '');
        }
        if (sesRes.data.success) {
          setSessions(sesRes.data.data);
          const active = sesRes.data.data.find((s) => s.isActive);
          if (active) setSelectedSession(active.id);
        }
        if (setRes.data.success) setSchoolSettings(setRes.data.data);
      } catch (err) {
        setError(err.response?.data?.message || 'Could not load classes and sessions.');
      }
    }
    loadMeta();
  }, [user?.role, user?.isOwner]);

  const fetchResults = async () => {
    if (!selectedClass) return;
    const requestId = ++requestSequence.current;
    try {
      setLoading(true);
      setError('');
      const res = await api.get('/results', {
        params: {
          classId: selectedClass,
          sessionId: selectedSession || undefined,
        },
      });
      if (res.data.success && requestId === requestSequence.current) {
        setResults(res.data.data);
        setSelectedIds([]);
      }
    } catch (err) {
      if (requestId === requestSequence.current) {
        setResults([]);
        setError(err.response?.data?.message || 'Could not load results.');
      }
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedClass) fetchResults();
    return () => { requestSequence.current += 1; };
  }, [selectedClass, selectedSession]);

  const handleCalculate = async () => {
    if (!selectedClass) return;
    try {
      setLoading(true);
      const res = await api.post('/results/calculate-save', {
        classId: selectedClass,
        sessionId: selectedSession,
      });
      if (res.data.success) {
        await queryClient.invalidateQueries({ queryKey: ['dashboard', 'teacher'] });
        alert(res.data.message || 'Results calculated and saved.');
        await fetchResults();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Error running calculation.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleSubmitToAdmin = async () => {
    const idsToSubmit =
      selectedIds.length > 0
        ? selectedIds
        : results
            .filter((r) => r.workflowStatus === 'DRAFT' || r.workflowStatus === 'REJECTED')
            .map((r) => r.id);
    if (idsToSubmit.length === 0) {
      alert('No eligible draft or rejected results to submit.');
      return;
    }

    try {
      setLoading(true);
      const response = await api.post('/results/submit', { resultIds: idsToSubmit });
      await queryClient.invalidateQueries({ queryKey: ['dashboard', 'teacher'] });
      alert(response.data.message || 'Results submitted for verification.');
      await fetchResults();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to submit results.');
    } finally {
      setLoading(false);
    }
  };

  const rejectedCount = results.filter((r) => r.workflowStatus === 'REJECTED').length;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        folio="01"
        eyebrow="Teaching desk"
        title="Class Results &amp; Submission Desk"
        description="Auto-calculate final percentages, review grades, correct rejected items, and submit to administration"
        actions={
          <>
            <button
              onClick={handleCalculate}
              disabled={loading || !selectedClass || !selectedSession}
              className="erp-btn erp-btn-ghost"
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>Auto-Calculate</span>
            </button>
            <button
              onClick={handleSubmitToAdmin}
              disabled={loading || results.length === 0}
              className="erp-btn erp-btn-primary"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Submit Class Results to Admin</span>
            </button>
          </>
        }
      />

      {error && <InlineError>{error}</InlineError>}
      {user?.role === 'teacher' && !user?.isOwner && <InlineNote tone="info">Only marks for your assigned subjects are shown. Combined scores and full marksheets are available to administrators.</InlineNote>}

      {rejectedCount > 0 && (
        <InlineNote tone="negative">
          <AlertTriangle className="w-4 h-4" />
          <div>
            <p className="font-bold" style={{ color: 'var(--e-negative)' }}>
              {rejectedCount} Result(s) Marked for Correction by Admin
            </p>
            <p className="text-xs mt-0.5" style={{ color: 'var(--e-ink-muted)' }}>
              Review the rejection reasons below, update marks in the Marks Entry Sheet, recalculate, and resubmit to admin.
            </p>
          </div>
        </InlineNote>
      )}

      {/* Selectors */}
      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedClass}
            onChange={(e) => { requestSequence.current += 1; setResults([]); setSelectedIds([]); setSelectedClass(e.target.value); }}
            className="erp-input w-auto"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={selectedSession}
            onChange={(e) => { requestSequence.current += 1; setResults([]); setSelectedIds([]); setSelectedSession(e.target.value); }}
            className="erp-input w-auto"
          >
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} {s.isActive ? '(Active)' : ''}
              </option>
            ))}
          </select>
        </div>
      </Card>

      {/* Results Table */}
      <Card>
        <div className="overflow-x-auto">
          <table className="erp-table w-full">
            <thead>
              <tr>
                <th className="w-8"></th>
                <th>Student</th>
                <th className="text-center">Score</th>
                <th className="text-center">Percentage</th>
                <th className="text-center">Rank</th>
                <th className="text-center">Result</th>
                <th className="text-center">Submission Status</th>
                <th className="text-right">Preview</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="8" className="text-center py-8">
                    <Spinner label="Loading results..." />
                  </td>
                </tr>
              ) : results.length === 0 ? (
                <tr>
                  <td colSpan="8" className="text-center py-8">
                    <EmptyState
                      title="No results calculated for this class yet"
                      icon={Calculator}
                    >
                      Click "Auto-Calculate" to generate scores.
                    </EmptyState>
                  </td>
                </tr>
              ) : (
                results.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <input
                        type="checkbox"
                        disabled={!['DRAFT', 'REJECTED'].includes(r.workflowStatus)}
                        checked={selectedIds.includes(r.id)}
                        onChange={() => handleToggleSelect(r.id)}
                        className="rounded"
                        style={{ accentColor: 'var(--e-pine)' }}
                      />
                    </td>
                    <td className="font-bold" style={{ color: 'var(--e-ink)' }}>
                      {r.studentName}
                      <span className="text-[10px] font-mono block" style={{ color: 'var(--e-ink-muted)' }}>
                        {r.enrollmentNumber}
                      </span>
                    </td>
                    <td className="text-center font-bold" style={{ color: 'var(--e-ink)' }}>
                      {r.subjectRestricted ? (r.subjectResults?.length ? r.subjectResults.map(s => <div key={s.subjectId}>{s.subjectName}: {s.obtainedTotal} / {s.maxTotal}</div>) : 'No assigned subject marks') : `${r.grandTotalObtained} / ${r.grandTotalMax}`}
                    </td>
                    <td className="text-center font-mono font-bold" style={{ color: 'var(--e-positive)' }}>
                      {r.subjectRestricted ? '—' : `${r.percentage}%`}
                    </td>
                    <td className="text-center font-bold">
                      {!r.subjectRestricted && r.rank ? `#${r.rank}` : '-'}
                    </td>
                    <td className="text-center">
                      {r.subjectRestricted ? '—' : <StatusBadge status={r.overallStatus} />}
                    </td>
                    <td className="text-center">
                      <StatusBadge status={r.workflowStatus} />
                      {r.workflowStatus === 'REJECTED' && r.subjectRestricted && <p className="text-xs mt-1">Ask an administrator for subject-specific feedback.</p>}
                      {r.workflowStatus === 'REJECTED' && r.rejectionReason && (
                        <p className="text-[10px] font-semibold mt-0.5" style={{ color: 'var(--e-negative)' }} title={r.rejectionReason}>
                          Reason: {r.rejectionReason}
                        </p>
                      )}
                    </td>
                    <td className="text-right">
                      <button
                        onClick={() => setPreviewResult(r)}
                        disabled={r.subjectRestricted}
                        className="erp-icon-btn"
                        title="Preview Marksheet"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <MarksheetModal
        isOpen={Boolean(previewResult)}
        result={previewResult}
        schoolSettings={schoolSettings}
        onClose={() => setPreviewResult(null)}
      />
    </div>
  );
}
