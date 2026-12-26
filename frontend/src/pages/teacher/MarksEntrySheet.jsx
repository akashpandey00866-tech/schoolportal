import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import {
  PageHeader,
  Card,
  CardHeader,
  EmptyState,
  InlineError,
  InlineNote,
  Spinner,
  Badge,
} from '../../components/erp/ErpUI';
import {
  ClipboardList,
  Save,
  CheckCircle2,
  AlertCircle,
  Calculator,
  Search,
  Send,
  UserX,
} from 'lucide-react';

const EXAM_TYPES = [
  { value: 'ST1', label: 'Periodic Test 1 (ST1)' },
  { value: 'ST2', label: 'Periodic Test 2 (ST2 / Mid-Term)' },
  { value: 'ST3', label: 'Periodic Test 3 (ST3 / Pre-Board)' },
  { value: 'FINAL', label: 'Annual Final Examination' },
];

export default function MarksEntrySheet() {
  const { user } = useAuth();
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
  const [assignments, setAssignments] = useState(null);

  // 1. Fetch metadata on mount
  useEffect(() => {
    async function loadMeta() {
      try {
        const teacherScoped = user?.role === 'teacher' && !user?.isOwner;
        const [cRes, sRes, sesRes, assignmentRes] = await Promise.all([
          api.get('/classes'),
          api.get('/subjects'),
          api.get('/sessions'),
          teacherScoped ? api.get('/attendance/assigned-classes') : Promise.resolve(null),
        ]);

        const teacherAssignments = teacherScoped ? (assignmentRes?.data?.data || []) : null;
        setAssignments(teacherAssignments);
        const permittedClasses = teacherAssignments
          ? (cRes.data.data || []).filter(c => teacherAssignments.some(a => String(a.classId?._id || a.classId?.id || a.classId) === String(c.id)))
          : (cRes.data.data || []);

        if (cRes.data.success) {
          setClasses(permittedClasses);
          setSelectedClass(permittedClasses[0]?.id || '');
          setSelectedSection('');
        }

        if (sRes.data.success && sRes.data.data.length > 0) {
          setSubjects(sRes.data.data);
        }

        if (sesRes.data.success) {
          setSessions(sesRes.data.data);
          const activeSes = sesRes.data.data.find((s) => s.isActive);
          if (activeSes) setSelectedSession(activeSes.id);
        }
      } catch (err) {
        setErrorMsg(err.response?.data?.message || 'Could not load classes, subjects or sessions.');
      }
    }
    loadMeta();
  }, [user?.role, user?.isOwner]);

  const availableSubjects = subjects.filter((s) => {
    const classId = String(s.classId?._id || s.classId?.id || s.classId || '');
    if (classId !== String(selectedClass)) return false;
    if (!assignments) return true;
    return assignments.some(a => String(a.classId?._id || a.classId?.id || a.classId) === String(selectedClass) &&
      String(a.subjectId?._id || a.subjectId?.id || a.subjectId || '') === String(s.id));
  });

  useEffect(() => {
    if (!availableSubjects.some(subject => subject.id === selectedSubject)) {
      setSelectedSubject(availableSubjects[0]?.id || '');
    }
  }, [selectedClass, subjects, assignments]);

  // 2. Fetch students and existing marks whenever class/section/subject/exam changes
  useEffect(() => {
    if (!selectedClass || !selectedSubject || !availableSubjects.some(s => s.id === selectedSubject)) {
      setStudents([]); setMarksMap({}); setLoading(false);
      return undefined;
    }
    const controller = new AbortController();

    async function loadSheet() {
      try {
        setLoading(true);
        setErrorMsg('');
        setSuccessMsg('');
        setStudents([]);
        setMarksMap({});

        // Fetch students enrolled in this class & section
        const stuRes = await api.get('/students', {
          params: {
            classId: selectedClass,
            sectionId: selectedSection || undefined,
            sessionId: selectedSession || undefined,
            status: 'active',
          },
          signal: controller.signal,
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
            sessionId: selectedSession || undefined,
          },
          signal: controller.signal,
        });

        const existingMarks = marksRes.data.success ? marksRes.data.data : [];
        const newMap = {};

        // Populate map for each student
        for (const s of studentsList) {
          const m = existingMarks.find((item) => String(item.studentId?._id || item.studentId?.id || item.studentId) === String(s.id));
          if (m) {
            newMap[s.id] = {
              theoryMarks: m.theoryMarks ?? 0,
              practicalMarks: m.practicalMarks ?? 0,
              isAbsent: Boolean(m.isAbsent),
            };
          } else {
            newMap[s.id] = {
              theoryMarks: '',
              practicalMarks: '',
              isAbsent: false,
            };
          }
        }

        setMarksMap(newMap);
      } catch (err) {
        if (!controller.signal.aborted) setErrorMsg(err.response?.data?.message || 'Failed to load assessment marksheet.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadSheet();
    return () => controller.abort();
  }, [selectedClass, selectedSection, selectedSubject, selectedExam, selectedSession, subjects, assignments]);

  const currentSubject = subjects.find((s) => s.id === selectedSubject);
  const currentClassObj = classes.find((c) => c.id === selectedClass);
  const classAssignments = assignments?.filter(a => String(a.classId?._id || a.classId?.id || a.classId) === String(selectedClass));
  const availableSections = (currentClassObj?.sectionsList || []).filter(section => !classAssignments || classAssignments.some(a => !a.sectionId || String(a.sectionId?._id || a.sectionId?.id || a.sectionId) === String(section.id)));

  const maxTheory = currentSubject?.maxTheoryMarks ?? 80;
  const maxPractical = currentSubject?.maxPracticalMarks ?? 20;

  const handleInputChange = (studentId, field, value) => {
    setMarksMap((prev) => {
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
          [field]: parsed,
        },
      };
    });
  };

  const handleToggleAbsent = (studentId) => {
    setMarksMap((prev) => {
      const current = prev[studentId] || { theoryMarks: 0, practicalMarks: 0, isAbsent: false };
      const nextAbsent = !current.isAbsent;
      return {
        ...prev,
        [studentId]: {
          ...current,
          isAbsent: nextAbsent,
          theoryMarks: nextAbsent ? 0 : current.theoryMarks,
          practicalMarks: nextAbsent ? 0 : current.practicalMarks,
        },
      };
    });
  };

  const handleSaveMarks = async () => {
    try {
      setSaving(true);
      setErrorMsg('');
      setSuccessMsg('');

      const entries = students.map((s) => {
        const m = marksMap[s.id] || { theoryMarks: 0, practicalMarks: 0, isAbsent: false };
        return {
          studentId: s.id,
          enrollmentNumber: s.enrollmentNumber,
          rollNumber: s.rollNumber,
          theoryMarks: m.isAbsent ? 0 : Number(m.theoryMarks || 0),
          practicalMarks: m.isAbsent ? 0 : Number(m.practicalMarks || 0),
          isAbsent: Boolean(m.isAbsent),
        };
      });

      const res = await api.post('/marks/bulk', {
        classId: selectedClass,
        sectionId: selectedSection || null,
        sessionId: selectedSession || null,
        subjectId: selectedSubject,
        examType: selectedExam,
        entries,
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
  const filteredStudents = students.filter(
    (s) =>
      (s.fullName && s.fullName.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (s.enrollmentNumber && s.enrollmentNumber.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (s.rollNumber && s.rollNumber.includes(searchTerm))
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        folio="01"
        eyebrow="Teaching desk"
        title="Interactive Marks Entry Sheet"
        description="Bulk marks recording with real-time validation, absent toggles, and instant auto-save"
        actions={
          <button
            onClick={handleSaveMarks}
            disabled={saving || students.length === 0}
            className="erp-btn erp-btn-primary"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Assessment Marks'}</span>
          </button>
        }
      />

      {successMsg && (
        <InlineNote tone="positive">
          <CheckCircle2 className="w-4 h-4" />
          <span>{successMsg}</span>
        </InlineNote>
      )}

      {errorMsg && <InlineError>{errorMsg}</InlineError>}

      {/* Cohort Selector Ribbon */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="erp-label" htmlFor="marks-class">Class <span style={{ color: 'var(--e-negative)' }}>*</span></label>
            <select
              id="marks-class"
              value={selectedClass}
              onChange={(e) => {
                const cId = e.target.value;
                setSelectedClass(cId);
                setSelectedSection('');
              }}
              className="erp-input"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="erp-label" htmlFor="marks-section">Section</label>
            <select
              id="marks-section"
              value={selectedSection}
              onChange={(e) => setSelectedSection(e.target.value)}
              className="erp-input"
            >
              <option value="">All Sections</option>
              {availableSections.map((s) => (
                <option key={s.id} value={s.id}>Section {s.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="erp-label" htmlFor="marks-subject">Subject <span style={{ color: 'var(--e-negative)' }}>*</span></label>
            <select
              id="marks-subject"
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="erp-input"
            >
              {availableSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="erp-label" htmlFor="marks-exam">Exam Type <span style={{ color: 'var(--e-negative)' }}>*</span></label>
            <select
              id="marks-exam"
              value={selectedExam}
              onChange={(e) => setSelectedExam(e.target.value)}
              className="erp-input font-medium"
            >
              {EXAM_TYPES.map((e) => (
                <option key={e.value} value={e.value}>
                  {e.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="erp-label" htmlFor="marks-session">Session</label>
            <select
              id="marks-session"
              value={selectedSession}
              onChange={(e) => setSelectedSession(e.target.value)}
              className="erp-input"
            >
              {sessions.map((ses) => (
                <option key={ses.id} value={ses.id}>
                  {ses.name} {ses.isActive ? '(Active)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Card>

      {/* Sheet Banner Info */}
      <Card className="p-4" style={{ background: 'var(--e-pine-soft)', borderColor: 'var(--e-pine)' }}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center space-x-3">
            <span className="font-bold" style={{ color: 'var(--e-pine)' }}>
              {currentSubject?.name} ({currentSubject?.code})
            </span>
            <span style={{ color: 'var(--e-ink-muted)' }}>&bull;</span>
            <span style={{ color: 'var(--e-pine)' }}>
              Theory Max: <strong className="font-mono">{maxTheory}</strong>
            </span>
            <span style={{ color: 'var(--e-ink-muted)' }}>&bull;</span>
            <span style={{ color: 'var(--e-pine)' }}>
              Practical Max: <strong className="font-mono">{maxPractical}</strong>
            </span>
            <span style={{ color: 'var(--e-ink-muted)' }}>&bull;</span>
            <span style={{ color: 'var(--e-pine)' }}>
              Passing Marks: <strong className="font-mono">{currentSubject?.passingMarks || 33}</strong>
            </span>
          </div>

          {/* Quick Search */}
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2" style={{ color: 'var(--e-ink-muted)' }} />
            <input
              type="text"
              placeholder="Search students..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="erp-input pl-8"
            />
          </div>
        </div>
      </Card>

      {/* Marks Table */}
      <Card>
        <div className="overflow-x-auto">
          <table className="erp-table w-full">
            <thead>
              <tr>
                <th className="w-12 text-center">Roll</th>
                <th>Student Name</th>
                <th>Enrollment No</th>
                <th className="text-center">Theory Score (Max {maxTheory})</th>
                <th className="text-center">Practical Score (Max {maxPractical})</th>
                <th className="text-center">Absent?</th>
                <th className="text-center">Total Computed</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="7" className="text-center py-8">
                    <Spinner label="Loading student sheet..." />
                  </td>
                </tr>
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan="7" className="text-center py-8">
                    <EmptyState title="No students enrolled in this class cohort" icon={UserX} />
                  </td>
                </tr>
              ) : (
                filteredStudents.map((s) => {
                  const m = marksMap[s.id] || { theoryMarks: '', practicalMarks: '', isAbsent: false };
                  const theoryVal = m.isAbsent ? 0 : Number(m.theoryMarks || 0);
                  const practicalVal = m.isAbsent ? 0 : Number(m.practicalMarks || 0);
                  const total = m.isAbsent ? 0 : theoryVal + practicalVal;

                  return (
                    <tr
                      key={s.id}
                      className={m.isAbsent ? 'bg-rose-50/30 dark:bg-rose-950/20' : ''}
                    >
                      <td className="text-center font-bold" style={{ color: 'var(--e-ink-soft)' }}>
                        {s.rollNumber || '-'}
                      </td>
                      <td className="font-bold" style={{ color: 'var(--e-ink)' }}>
                        {s.fullName}
                      </td>
                      <td className="font-mono" style={{ color: 'var(--e-ink-muted)' }}>
                        {s.enrollmentNumber}
                      </td>
                      <td className="text-center">
                        <input
                          type="number"
                          min="0"
                          max={maxTheory}
                          disabled={m.isAbsent}
                          value={m.theoryMarks}
                          onChange={(e) => handleInputChange(s.id, 'theoryMarks', e.target.value)}
                          placeholder="0"
                          className="erp-input w-20 text-center font-mono font-bold mx-auto"
                        />
                      </td>
                      <td className="text-center">
                        <input
                          type="number"
                          min="0"
                          max={maxPractical}
                          disabled={m.isAbsent}
                          value={m.practicalMarks}
                          onChange={(e) => handleInputChange(s.id, 'practicalMarks', e.target.value)}
                          placeholder="0"
                          className="erp-input w-20 text-center font-mono font-bold mx-auto"
                        />
                      </td>
                      <td className="text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleAbsent(s.id)}
                          className={`erp-btn ${m.isAbsent ? 'erp-btn-danger' : 'erp-btn-ghost'} text-[11px] w-auto`}
                        >
                          {m.isAbsent ? 'ABSENT' : 'Mark Absent'}
                        </button>
                      </td>
                      <td className="text-center font-mono font-bold text-sm" style={{ color: m.isAbsent ? 'var(--e-negative)' : 'var(--e-pine)' }}>
                        {m.isAbsent ? 'ABS' : total}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
