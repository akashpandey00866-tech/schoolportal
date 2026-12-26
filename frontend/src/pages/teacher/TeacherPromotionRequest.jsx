import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { ArrowUpRight, CheckSquare, Square, Users, Send, CheckCircle2 } from 'lucide-react';

export default function TeacherPromotionRequest() {
  const { user } = useAuth();
  const [classes, setClasses] = useState([]);
  const [sourceClasses, setSourceClasses] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [students, setStudents] = useState([]);

  const [currentClassId, setCurrentClassId] = useState('');
  const [targetClassId, setTargetClassId] = useState('');
  const [targetSessionId, setTargetSessionId] = useState('');
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [reason, setReason] = useState('Cleared academic annual evaluations');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    async function loadMeta() {
      try {
        const teacherScoped = user?.role === 'teacher' && !user?.isOwner;
        const [cRes, sRes, assignmentsRes] = await Promise.all([
          api.get('/classes'),
          api.get('/sessions'),
          teacherScoped ? api.get('/attendance/assigned-classes') : Promise.resolve(null),
        ]);
        if (cRes.data.success && cRes.data.data.length > 0) {
          setClasses(cRes.data.data);
          const assignments = teacherScoped ? (assignmentsRes?.data?.data || []) : null;
          const allowed = assignments ? cRes.data.data.filter(c => assignments.some(a => String(a.classId?._id || a.classId?.id || a.classId) === String(c.id))) : cRes.data.data;
          setSourceClasses(allowed);
          setCurrentClassId(allowed[0]?.id || '');
          if (cRes.data.data.length > 1) {
            setTargetClassId(cRes.data.data[1].id);
          }
        }
        if (sRes.data.success && sRes.data.data.length > 0) {
          setSessions(sRes.data.data);
          setTargetSessionId(sRes.data.data[0].id);
        }
      } catch (err) {
        console.error(err);
      }
    }
    loadMeta();
  }, [user?.role, user?.isOwner]);

  useEffect(() => {
    if (!currentClassId) return;
    async function loadStudents() {
      try {
        setLoading(true);
        const res = await api.get('/students', { params: { classId: currentClassId, status: 'active' } });
        if (res.data.success) {
          setStudents(res.data.data);
          // Default select all
          setSelectedStudentIds(res.data.data.map(s => s.id));
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    loadStudents();
  }, [currentClassId]);

  const handleToggleStudent = (id) => {
    setSelectedStudentIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    if (selectedStudentIds.length === students.length) {
      setSelectedStudentIds([]);
    } else {
      setSelectedStudentIds(students.map(s => s.id));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (selectedStudentIds.length === 0) {
      alert('Please select at least one student for promotion.');
      return;
    }

    try {
      setSubmitting(true);
      await api.post('/promotions', {
        currentClassId,
        targetClassId,
        targetSessionId,
        studentIds: selectedStudentIds,
        reason
      });
      setSuccess(true);
      setTimeout(() => setSuccess(false), 4000);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to submit promotion request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center space-x-2">
          <ArrowUpRight className="w-6 h-6 text-purple-600 dark:text-purple-400" />
          <span>Student Academic Promotion Proposal</span>
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Propose qualified students in your cohort for promotion to the subsequent academic grade and session
        </p>
      </div>

      {success && (
        <div className="p-3.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900 text-xs flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>Promotion request successfully submitted to Admin for review!</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Current Class Cohort *
            </label>
            <select
              value={currentClassId}
              onChange={(e) => setCurrentClassId(e.target.value)}
              className="w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {sourceClasses.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Target Promotion Class *
            </label>
            <select
              value={targetClassId}
              onChange={(e) => setTargetClassId(e.target.value)}
              className="w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-bold text-indigo-600"
            >
              {classes.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Target Academic Session *
            </label>
            <select
              value={targetSessionId}
              onChange={(e) => setTargetSessionId(e.target.value)}
              className="w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {sessions.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Promotion Justification / Recommendation Remarks
            </label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {/* Student Checklist */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={handleSelectAll}
              className="text-slate-700 dark:text-slate-200 font-semibold flex items-center space-x-1.5"
            >
              {selectedStudentIds.length === students.length && students.length > 0 ? (
                <CheckSquare className="w-4 h-4 text-purple-600" />
              ) : (
                <Square className="w-4 h-4 text-slate-400" />
              )}
              <span>Select All Enrolled Students ({students.length})</span>
            </button>
            <span className="text-slate-500 font-mono text-[11px]">
              {selectedStudentIds.length} of {students.length} selected
            </span>
          </div>

          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs max-h-72 overflow-y-auto">
            {loading ? (
              <p className="col-span-full text-center py-4 text-slate-400">Loading students...</p>
            ) : students.length === 0 ? (
              <p className="col-span-full text-center py-4 text-slate-400">No students enrolled in this class.</p>
            ) : (
              students.map((s) => (
                <label
                  key={s.id}
                  className={`flex items-center space-x-3 p-2.5 rounded-xl border cursor-pointer transition ${
                    selectedStudentIds.includes(s.id)
                      ? 'bg-purple-50/60 border-purple-200 text-purple-900 dark:bg-purple-950/40 dark:border-purple-800 dark:text-purple-200'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selectedStudentIds.includes(s.id)}
                    onChange={() => handleToggleStudent(s.id)}
                    className="rounded text-purple-600 focus:ring-purple-500"
                  />
                  <div>
                    <p className="font-bold">{s.fullName}</p>
                    <p className="text-[10px] text-slate-400 font-mono">
                      {s.enrollmentNumber} &bull; Roll: {s.rollNumber || 'N/A'}
                    </p>
                  </div>
                </label>
              ))
            )}
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting || selectedStudentIds.length === 0}
          className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-xl text-xs font-semibold bg-purple-600 text-white hover:bg-purple-700 shadow-xs transition disabled:opacity-50"
        >
          <Send className="w-4 h-4" />
          <span>{submitting ? 'Submitting Proposal...' : `Submit Promotion Request (${selectedStudentIds.length} Students)`}</span>
        </button>
      </form>
    </div>
  );
}
