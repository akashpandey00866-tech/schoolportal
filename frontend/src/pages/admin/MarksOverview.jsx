import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import { FileCheck2, Filter, AlertCircle } from 'lucide-react';

export default function MarksOverview() {
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSection, setSelectedSection] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('');
  const [selectedExam, setSelectedExam] = useState('FINAL');
  const [marks, setMarks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadMeta() {
      try {
        const [cRes, sRes, sesRes] = await Promise.all([
          api.get('/classes'),
          api.get('/subjects'),
          api.get('/sessions')
        ]);
        if (cRes.data.success && cRes.data.data.length > 0) {
          setClasses(cRes.data.data);
          setSelectedClass(cRes.data.data[0].id);
          setSelectedSection(cRes.data.data[0].sectionsList[0]?.id || '');
        }
        if (sRes.data.success && sRes.data.data.length > 0) {
          setSubjects(sRes.data.data);
          setSelectedSubject(sRes.data.data[0].id);
        }
        if (sesRes.data.success) {
          setSessions(sesRes.data.data);
        }
      } catch (err) {
        console.error(err);
      }
    }
    loadMeta();
  }, []);

  const fetchMarks = async () => {
    if (!selectedClass || !selectedSubject) return;
    try {
      setLoading(true);
      setError('');
      const res = await api.get('/marks', {
        params: {
          classId: selectedClass,
          sectionId: selectedSection || undefined,
          subjectId: selectedSubject,
          examType: selectedExam
        }
      });
      if (res.data.success) {
        setMarks(res.data.data);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load marks.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedClass && selectedSubject) {
      fetchMarks();
    }
  }, [selectedClass, selectedSection, selectedSubject, selectedExam]);

  const currentClassObj = classes.find(c => c.id === selectedClass);
  const currentSections = currentClassObj?.sectionsList || [];
  const currentSubjectObj = subjects.find(s => s.id === selectedSubject);

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center space-x-2">
          <FileCheck2 className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
          <span>Marks Sheet & Assessment Records</span>
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Review entered theory and practical scores across classes, terms, and subject assessments
        </p>
      </div>

      {/* Filter Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Class:</label>
          <select
            value={selectedClass}
            onChange={(e) => {
              setSelectedClass(e.target.value);
              const c = classes.find(item => item.id === e.target.value);
              setSelectedSection(c?.sectionsList[0]?.id || '');
            }}
            className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
          >
            {classes.map(c => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Section:</label>
          <select
            value={selectedSection}
            onChange={(e) => setSelectedSection(e.target.value)}
            className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
          >
            <option value="">All Sections</option>
            {currentSections.map(s => (
              <option key={s.id} value={s.id}>Section {s.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Subject:</label>
          <select
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
            className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
          >
            {subjects.filter(s => !selectedClass || s.classId === selectedClass).map(s => (
              <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Examination / Term:</label>
          <select
            value={selectedExam}
            onChange={(e) => setSelectedExam(e.target.value)}
            className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
          >
            <option value="ST1">Periodic Test 1 (ST1)</option>
            <option value="ST2">Periodic Test 2 (ST2 / Mid-Term)</option>
            <option value="ST3">Periodic Test 3 (ST3 / Pre-Board)</option>
            <option value="FINAL">Annual Final Examination</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 text-xs text-rose-700 flex items-center space-x-2">
          <AlertCircle className="w-4 h-4" />
          <span>{error}</span>
        </div>
      )}

      {/* Marks Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Student Enrollment</th>
                <th className="py-3 px-3">Roll No</th>
                <th className="py-3 px-3 text-center">Theory Marks (Max {currentSubjectObj?.maxTheoryMarks || 80})</th>
                <th className="py-3 px-3 text-center">Practical Marks (Max {currentSubjectObj?.maxPracticalMarks || 20})</th>
                <th className="py-3 px-3 text-center">Attendance</th>
                <th className="py-3 px-4 text-right">Last Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan="6" className="text-center py-8 text-slate-400">Loading marks records...</td>
                </tr>
              ) : marks.length === 0 ? (
                <tr>
                  <td colSpan="6" className="text-center py-8 text-slate-400">
                    No marks records entered yet for this criteria. Teachers can enter marks in the Teacher Portal.
                  </td>
                </tr>
              ) : (
                marks.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900 dark:text-white">
                      {m.enrollmentNumber || m.studentId}
                    </td>
                    <td className="py-3 px-3 font-semibold text-slate-700 dark:text-slate-300">
                      {m.rollNumber || '-'}
                    </td>
                    <td className="py-3 px-3 text-center font-bold text-slate-800 dark:text-slate-200">
                      {m.isAbsent ? '0' : m.theoryMarks}
                    </td>
                    <td className="py-3 px-3 text-center font-bold text-slate-800 dark:text-slate-200">
                      {m.isAbsent ? '0' : (m.practicalMarks || 0)}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        m.isAbsent
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}>
                        {m.isAbsent ? 'ABSENT' : 'PRESENT'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right text-slate-400 text-[11px] font-mono">
                      {m.updatedAt ? new Date(m.updatedAt).toLocaleDateString('en-GB') : 'N/A'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
