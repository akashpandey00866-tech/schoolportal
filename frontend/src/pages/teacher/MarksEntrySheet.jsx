import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  ClipboardList,
  Save,
  CheckCircle2,
  AlertCircle,
  Calculator,
  Search,
  Send,
  UserX
} from 'lucide-react';

export default function MarksEntrySheet() {
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [students, setStudents] = useState([]);

  // Selectors
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSection, setSelectedSection] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('');
  const [selectedExam, setSelectedExam] = useState('FINAL');
  const [selectedSession, setSelectedSession] = useState('');

  // Sheet Rows: Map of studentId -> { theoryMarks, practicalMarks, isAbsent }
  const [marksMap, setMarksMap] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  // 1. Fetch metadata on mount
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
          const activeSes = sesRes.data.data.find(s => s.isActive);
          if (activeSes) setSelectedSession(activeSes.id);
        }
      } catch (err) {
        console.error(err);
      }
    }
    loadMeta();
  }, []);

  // 2. Fetch students and existing marks whenever class/section/subject/exam changes
  useEffect(() => {
    if (!selectedClass || !selectedSubject) return;

    async function loadSheet() {
      try {
        setLoading(true);
        setErrorMsg('');
        setSuccessMsg('');

        // Fetch students enrolled in this class & section
        const stuRes = await api.get('/students', {
          params: {
            classId: selectedClass,
            sectionId: selectedSection || undefined,
            status: 'active'
          }
        });

        const studentsList = stuRes.data.success ? stuRes.data.data : [];
        setStudents(studentsList);

        // Fetch existing marks for this exam
        const marksRes = await api.get('/marks', {
          params: {
            classId: selectedClass,
            sectionId: selectedSection || undefined,
            subjectId: selectedSubject,
            examType: selectedExam,
            sessionId: selectedSession || undefined
          }
        });

        const existingMarks = marksRes.data.success ? marksRes.data.data : [];
        const newMap = {};

        // Populate map for each student
        for (const s of studentsList) {
          const m = existingMarks.find(item => item.studentId === s.id);
          if (m) {
            newMap[s.id] = {
              theoryMarks: m.theoryMarks ?? 0,
              practicalMarks: m.practicalMarks ?? 0,
              isAbsent: Boolean(m.isAbsent)
            };
          } else {
            newMap[s.id] = {
              theoryMarks: '',
              practicalMarks: '',
              isAbsent: false
            };
          }
        }

        setMarksMap(newMap);
      } catch (err) {
        setErrorMsg(err.response?.data?.message || 'Failed to load assessment marksheet.');
      } finally {
        setLoading(false);
      }
    }

    loadSheet();
  }, [selectedClass, selectedSection, selectedSubject, selectedExam, selectedSession]);

  const currentSubject = subjects.find(s => s.id === selectedSubject);
  const currentClassObj = classes.find(c => c.id === selectedClass);
  const availableSections = currentClassObj?.sectionsList || [];

  const maxTheory = currentSubject?.maxTheoryMarks ?? 80;
  const maxPractical = currentSubject?.maxPracticalMarks ?? 20;

  const handleInputChange = (studentId, field, value) => {
    setMarksMap(prev => {
      const current = prev[studentId] || { theoryMarks: 0, practicalMarks: 0, isAbsent: false };
      let parsed = value === '' ? '' : Number(value);

      // Bound validation
      if (field === 'theoryMarks' && parsed > maxTheory) parsed = maxTheory;
      if (field === 'practicalMarks' && parsed > maxPractical) parsed = maxPractical;
      if (parsed < 0) parsed = 0;

      return {
        ...prev,
        [studentId]: {
          ...current,
          [field]: parsed
        }
      };
    });
  };

  const handleToggleAbsent = (studentId) => {
    setMarksMap(prev => {
      const current = prev[studentId] || { theoryMarks: 0, practicalMarks: 0, isAbsent: false };
      const nextAbsent = !current.isAbsent;
      return {
        ...prev,
        [studentId]: {
          ...current,
          isAbsent: nextAbsent,
          theoryMarks: nextAbsent ? 0 : current.theoryMarks,
          practicalMarks: nextAbsent ? 0 : current.practicalMarks
        }
      };
    });
  };

  const handleSaveMarks = async () => {
    try {
      setSaving(true);
      setErrorMsg('');
      setSuccessMsg('');

      const entries = students.map(s => {
        const m = marksMap[s.id] || { theoryMarks: 0, practicalMarks: 0, isAbsent: false };
        return {
          studentId: s.id,
          enrollmentNumber: s.enrollmentNumber,
          rollNumber: s.rollNumber,
          theoryMarks: m.isAbsent ? 0 : Number(m.theoryMarks || 0),
          practicalMarks: m.isAbsent ? 0 : Number(m.practicalMarks || 0),
          isAbsent: Boolean(m.isAbsent)
        };
      });

      const res = await api.post('/marks/bulk', {
        classId: selectedClass,
        sectionId: selectedSection || null,
        sessionId: selectedSession || null,
        subjectId: selectedSubject,
        examType: selectedExam,
        entries
      });

      if (res.data.success) {
        setSuccessMsg(`Successfully saved marks for ${res.data.count} student(s)!`);
        setTimeout(() => setSuccessMsg(''), 4000);
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Error saving marks.');
    } finally {
      setSaving(false);
    }
  };

  // Filter students by search term
  const filteredStudents = students.filter(s =>
    (s.fullName && s.fullName.toLowerCase().includes(searchTerm.toLowerCase())) ||
    (s.enrollmentNumber && s.enrollmentNumber.toLowerCase().includes(searchTerm.toLowerCase())) ||
    (s.rollNumber && s.rollNumber.includes(searchTerm))
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center space-x-2">
            <ClipboardList className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
            <span>Interactive Marks Entry Sheet</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Bulk marks recording with real-time validation, absent toggles, and instant auto-save
          </p>
        </div>

        <button
          onClick={handleSaveMarks}
          disabled={saving || students.length === 0}
          className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs transition disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save Assessment Marks'}</span>
        </button>
      </div>

      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-300 flex items-center space-x-2">
          <AlertCircle className="w-4 h-4" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Cohort Selector Ribbon */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Class *</label>
          <select
            value={selectedClass}
            onChange={(e) => {
              const cId = e.target.value;
              setSelectedClass(cId);
              const c = classes.find(item => item.id === cId);
              setSelectedSection(c?.sectionsList[0]?.id || '');
            }}
            className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {classes.map(c => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Section</label>
          <select
            value={selectedSection}
            onChange={(e) => setSelectedSection(e.target.value)}
            className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">All Sections</option>
            {availableSections.map(s => (
              <option key={s.id} value={s.id}>Section {s.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Subject *</label>
          <select
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
            className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {subjects.filter(s => !selectedClass || s.classId === selectedClass).map(s => (
              <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Exam Type *</label>
          <select
            value={selectedExam}
            onChange={(e) => setSelectedExam(e.target.value)}
            className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
          >
            <option value="ST1">Periodic Test 1 (ST1)</option>
            <option value="ST2">Periodic Test 2 (ST2 / Mid-Term)</option>
            <option value="ST3">Periodic Test 3 (ST3 / Pre-Board)</option>
            <option value="FINAL">Annual Final Examination</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Session</label>
          <select
            value={selectedSession}
            onChange={(e) => setSelectedSession(e.target.value)}
            className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {sessions.map(ses => (
              <option key={ses.id} value={ses.id}>{ses.name} {ses.isActive ? '(Active)' : ''}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Sheet Banner Info */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-indigo-50/70 dark:bg-indigo-950/40 p-3.5 rounded-xl border border-indigo-100 dark:border-indigo-900 text-xs">
        <div className="flex items-center space-x-3">
          <span className="font-bold text-indigo-900 dark:text-indigo-200">
            {currentSubject?.name} ({currentSubject?.code})
          </span>
          <span className="text-slate-400">&bull;</span>
          <span className="text-indigo-700 dark:text-indigo-300">
            Theory Max: <strong className="font-mono">{maxTheory}</strong>
          </span>
          <span className="text-slate-400">&bull;</span>
          <span className="text-indigo-700 dark:text-indigo-300">
            Practical Max: <strong className="font-mono">{maxPractical}</strong>
          </span>
          <span className="text-slate-400">&bull;</span>
          <span className="text-indigo-700 dark:text-indigo-300">
            Passing Marks: <strong className="font-mono">{currentSubject?.passingMarks || 33}</strong>
          </span>
        </div>

        {/* Quick Search */}
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
          <input
            type="text"
            placeholder="Search students..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-3 py-1 text-xs rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none"
          />
        </div>
      </div>

      {/* Marks Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4 w-12 text-center">Roll</th>
                <th className="py-3 px-4">Student Name</th>
                <th className="py-3 px-3">Enrollment No</th>
                <th className="py-3 px-3 text-center">Theory Score (Max {maxTheory})</th>
                <th className="py-3 px-3 text-center">Practical Score (Max {maxPractical})</th>
                <th className="py-3 px-3 text-center">Absent?</th>
                <th className="py-3 px-3 text-center">Total Computed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan="7" className="text-center py-8 text-slate-400">Loading student sheet...</td>
                </tr>
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan="7" className="text-center py-8 text-slate-400">
                    No students enrolled in this class cohort.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((s) => {
                  const m = marksMap[s.id] || { theoryMarks: '', practicalMarks: '', isAbsent: false };
                  const theoryVal = m.isAbsent ? 0 : Number(m.theoryMarks || 0);
                  const practicalVal = m.isAbsent ? 0 : Number(m.practicalMarks || 0);
                  const total = m.isAbsent ? 0 : (theoryVal + practicalVal);

                  return (
                    <tr
                      key={s.id}
                      className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition ${
                        m.isAbsent ? 'bg-rose-50/30 dark:bg-rose-950/20' : ''
                      }`}
                    >
                      <td className="py-3 px-4 text-center font-bold text-slate-700 dark:text-slate-300">
                        {s.rollNumber || '-'}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                        {s.fullName}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-600 dark:text-slate-400">
                        {s.enrollmentNumber}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <input
                          type="number"
                          min="0"
                          max={maxTheory}
                          disabled={m.isAbsent}
                          value={m.theoryMarks}
                          onChange={(e) => handleInputChange(s.id, 'theoryMarks', e.target.value)}
                          placeholder="0"
                          className="w-20 text-center font-mono font-bold text-xs p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </td>
                      <td className="py-3 px-3 text-center">
                        <input
                          type="number"
                          min="0"
                          max={maxPractical}
                          disabled={m.isAbsent}
                          value={m.practicalMarks}
                          onChange={(e) => handleInputChange(s.id, 'practicalMarks', e.target.value)}
                          placeholder="0"
                          className="w-20 text-center font-mono font-bold text-xs p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </td>
                      <td className="py-3 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleAbsent(s.id)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                            m.isAbsent
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-700'
                          }`}
                        >
                          {m.isAbsent ? 'ABSENT' : 'Mark Absent'}
                        </button>
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold text-sm text-indigo-600 dark:text-indigo-400">
                        {m.isAbsent ? 'ABS' : total}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
