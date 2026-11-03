import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import StatusBadge from '../../components/StatusBadge';
import MarksheetModal from '../../components/MarksheetModal';
import {
  FileCheck2,
  Calculator,
  Send,
  Eye,
  AlertTriangle,
  CheckCircle2,
  Clock,
  CheckSquare,
  Square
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
          api.get('/settings')
        ]);
        if (cRes.data.success && cRes.data.data.length > 0) {
          setClasses(cRes.data.data);
          setSelectedClass(cRes.data.data[0].id);
        }
        if (sesRes.data.success) {
          setSessions(sesRes.data.data);
          const active = sesRes.data.data.find(s => s.isActive);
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
          sessionId: selectedSession || undefined
        }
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
        sessionId: selectedSession
      });
      if (res.data.success) {
        await api.post('/results/save-draft', { results: res.data.data });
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
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const handleSubmitToAdmin = async () => {
    const idsToSubmit = selectedIds.length > 0 ? selectedIds : results.filter(r => r.workflowStatus === 'DRAFT' || r.workflowStatus === 'REJECTED').map(r => r.id);
    if (idsToSubmit.length === 0) {
      alert('No eligible draft or rejected results to submit.');
      return;
    }

    try {
      setLoading(true);
      await api.post('/results/submit', { resultIds: idsToSubmit });
      alert(`Submitted ${idsToSubmit.length} result(s) to Admin for verification!`);
      fetchResults();
    } catch (err) {
      alert('Failed to submit results.');
    } finally {
      setLoading(false);
    }
  };

  const rejectedCount = results.filter(r => r.workflowStatus === 'REJECTED').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center space-x-2">
            <FileCheck2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
            <span>Class Results & Submission Desk</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Auto-calculate final percentages, review grades, correct rejected items, and submit to administration
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={handleCalculate}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 shadow-xs transition"
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>Auto-Calculate</span>
          </button>
          <button
            onClick={handleSubmitToAdmin}
            disabled={results.length === 0}
            className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs transition disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Submit Class Results to Admin</span>
          </button>
        </div>
      </div>

      {rejectedCount > 0 && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 flex items-start space-x-3">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="text-xs">
            <p className="font-bold text-rose-800 dark:text-rose-200">
              {rejectedCount} Result(s) Marked for Correction by Admin
            </p>
            <p className="text-rose-700 dark:text-rose-300 mt-0.5">
              Review the rejection reasons below, update marks in the Marks Entry Sheet, recalculate, and resubmit to admin.
            </p>
          </div>
        </div>
      )}

      {/* Selectors */}
      <div className="flex flex-wrap items-center gap-3 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <select
          value={selectedClass}
          onChange={(e) => setSelectedClass(e.target.value)}
          className="text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
        >
          {classes.map(c => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>

        <select
          value={selectedSession}
          onChange={(e) => setSelectedSession(e.target.value)}
          className="text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
        >
          {sessions.map(s => (
            <option key={s.id} value={s.id}>{s.name} {s.isActive ? '(Active)' : ''}</option>
          ))}
        </select>
      </div>

      {/* Results Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider">
              <tr>
                <th className="py-3 px-3 w-8"></th>
                <th className="py-3 px-3">Student</th>
                <th className="py-3 px-3 text-center">Score</th>
                <th className="py-3 px-3 text-center">Percentage</th>
                <th className="py-3 px-3 text-center">Rank</th>
                <th className="py-3 px-3 text-center">Result</th>
                <th className="py-3 px-3 text-center">Submission Status</th>
                <th className="py-3 px-4 text-right">Preview</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan="8" className="text-center py-8 text-slate-400">Loading results...</td>
                </tr>
              ) : results.length === 0 ? (
                <tr>
                  <td colSpan="8" className="text-center py-8 text-slate-400">
                    No results calculated for this class yet. Click "Auto-Calculate" to generate scores.
                  </td>
                </tr>
              ) : (
                results.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                    <td className="py-3 px-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(r.id)}
                        onChange={() => handleToggleSelect(r.id)}
                        className="rounded text-emerald-600 focus:ring-emerald-500"
                      />
                    </td>
                    <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">
                      {r.studentName}
                      <span className="text-[10px] text-slate-400 font-mono block">
                        {r.enrollmentNumber}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center font-bold">
                      {r.grandTotalObtained} / {r.grandTotalMax}
                    </td>
                    <td className="py-3 px-3 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400">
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
                        <p className="text-[10px] text-rose-600 font-semibold mt-0.5" title={r.rejectionReason}>
                          Reason: {r.rejectionReason}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => setPreviewResult(r)}
                        className="p-1 rounded text-slate-500 hover:text-emerald-600"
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
      </div>

      <MarksheetModal
        isOpen={Boolean(previewResult)}
        result={previewResult}
        schoolSettings={schoolSettings}
        onClose={() => setPreviewResult(null)}
      />
    </div>
  );
}
