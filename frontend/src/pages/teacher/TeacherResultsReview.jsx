import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import { queryClient } from '../../queryClient.mjs';
import StatusBadge from '../../components/StatusBadge';
import MarksheetModal from '../../components/MarksheetModal';
import {
  PageHeader,
  Card,
  CardHeader,
  EmptyState,
  InlineNote,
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
  const [classes, setClasses] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSession, setSelectedSession] = useState('');
  const [results, setResults] = useState([]);
  const [schoolSettings, setSchoolSettings] = useState({});
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [previewResult, setPreviewResult] = useState(null);

  useEffect(() => {
    async function loadMeta() {
      try {
        const [cRes, sesRes, setRes] = await Promise.all([
          api.get('/classes'),
          api.get('/sessions'),
          api.get('/settings'),
        ]);
        if (cRes.data.success && cRes.data.data.length > 0) {
          setClasses(cRes.data.data);
          setSelectedClass(cRes.data.data[0].id);
        }
        if (sesRes.data.success) {
          setSessions(sesRes.data.data);
          const active = sesRes.data.data.find((s) => s.isActive);
          if (active) setSelectedSession(active.id);
        }
        if (setRes.data.success) setSchoolSettings(setRes.data.data);
      } catch (err) {
        console.error(err);
      }
    }
    loadMeta();
  }, []);

  const fetchResults = async () => {
    if (!selectedClass) return;
    try {
      setLoading(true);
      const res = await api.get('/results', {
        params: {
          classId: selectedClass,
          sessionId: selectedSession || undefined,
        },
      });
      if (res.data.success) {
        setResults(res.data.data);
        setSelectedIds([]);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedClass) fetchResults();
  }, [selectedClass, selectedSession]);

  const handleCalculate = async () => {
    if (!selectedClass) return;
    try {
      setLoading(true);
      const res = await api.post('/results/calculate', {
        classId: selectedClass,
        sessionId: selectedSession,
      });
      if (res.data.success) {
        await api.post('/results/save-draft', { results: res.data.data });
        await queryClient.invalidateQueries({ queryKey: ['dashboard', 'teacher'] });
        alert(`Calculated results for ${res.data.count} student(s)!`);
        fetchResults();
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
      await api.post('/results/submit', { resultIds: idsToSubmit });
      await queryClient.invalidateQueries({ queryKey: ['dashboard', 'teacher'] });
      alert(`Submitted ${idsToSubmit.length} result(s) to Admin for verification!`);
      fetchResults();
    } catch (err) {
      alert('Failed to submit results.');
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
              className="erp-btn erp-btn-ghost"
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>Auto-Calculate</span>
            </button>
            <button
              onClick={handleSubmitToAdmin}
              disabled={results.length === 0}
              className="erp-btn erp-btn-primary"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Submit Class Results to Admin</span>
            </button>
          </>
        }
      />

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
            onChange={(e) => setSelectedClass(e.target.value)}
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
            onChange={(e) => setSelectedSession(e.target.value)}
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
                      {r.grandTotalObtained} / {r.grandTotalMax}
                    </td>
                    <td className="text-center font-mono font-bold" style={{ color: 'var(--e-positive)' }}>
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
                        <p className="text-[10px] font-semibold mt-0.5" style={{ color: 'var(--e-negative)' }} title={r.rejectionReason}>
                          Reason: {r.rejectionReason}
                        </p>
                      )}
                    </td>
                    <td className="text-right">
                      <button
                        onClick={() => setPreviewResult(r)}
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
