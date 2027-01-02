import { useRosterWindow, Spacer } from '../../components/RosterWindow';
import { restoreAdmissionDraft, saveAdmissionDraft, clearAdmissionDraft } from '../../services/admissionDraft.mjs';
import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import StatusBadge from '../../components/StatusBadge';
import ConfirmationModal from '../../components/ConfirmationModal';
import PhotoUpload from '../../components/PhotoUpload';
import {
  PageHeader,
  Card,
  CardHeader,
  EmptyState,
  InlineError,
  InlineNote,
  Badge,
  Spinner,
  FolioRule,
} from '../../components/erp/ErpUI';
import {
  GraduationCap,
  Plus,
  Search,
  Filter,
  Edit2,
  Trash2,
  Phone,
  Mail,
  User,
  X,
  AlertCircle,
  RefreshCw,
  Loader2,
} from 'lucide-react';

function PrivateContact({value,kind,empty}) {
  const [open,setOpen]=useState(false);
  if (!value) return <span>{empty}</span>;
  const masked=kind==='email' ? String(value).slice(0,1)+'***@***' : '******'+String(value).slice(-2);
  return <button type="button" aria-label={(open?'Hide ':'Show ')+kind} aria-pressed={open}
    className="underline decoration-dotted" onClick={()=>setOpen(!open)}>{open?value:masked}</button>;
}

const SECTIONS_KEY = 'sectionsList';

export default function StudentsManagement() {
  const [students, setStudents] = useState([]);
  const [classes, setClasses] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedClass, setSelectedClass] = useState('');

  // Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [currentStudent, setCurrentStudent] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [successMessage, setSuccessMessage] = useState('');

  // Deactivate modal state
  const [deactivateStudentId, setDeactivateStudentId] = useState(null);

  // Form states
  const [formData, setFormData] = useState({
    fullName: '',
    enrollmentNumber: '',
    rollNumber: '',
    email: '',
    dob: '',
    gender: 'Male',
    guardianName: '',
    guardianPhone: '',
    address: '',
    currentClassId: '',
    currentSectionId: '',
    currentSessionId: '',
    photoUrl: '',
    photoPublicId: '',
  });

  const roster=useRosterWindow(students);
  const latest=React.useRef(0);
  const savingRef=React.useRef(false);
  useEffect(()=>{
    if (isAddModalOpen && formData.fullName.trim()) saveAdmissionDraft(formData);
  },[formData,isAddModalOpen]);
  const fetchData = async () => {
    const seq=++latest.current;
    try {
      setLoading(true);
      setError('');
      const [stuRes, clsRes, sesRes] = await Promise.allSettled([
        api.get('/students', { params: { classId: selectedClass || undefined, search: search || undefined } }),
        api.get('/classes'),
        api.get('/sessions'),
      ]);

      if (seq!==latest.current) return;
      if (stuRes.status === 'fulfilled' && stuRes.value.data.success) {
        setStudents(stuRes.value.data.data || []);
      } else if (stuRes.status === 'rejected') {
        throw new Error(stuRes.reason?.response?.data?.message || 'Failed to fetch students');
      } else if (!stuRes.value.data.success) {
        throw new Error(stuRes.value.data?.message || 'Failed to fetch students');
      }

      if (clsRes.status === 'fulfilled' && clsRes.value.data.success) {
        setClasses(clsRes.value.data.data || []);
      } else if (clsRes.status === 'rejected') {
        console.warn('Failed to fetch classes:', clsRes.reason);
      } else if (!clsRes.value.data.success) {
        console.warn('Failed to fetch classes:', clsRes.value.data?.message);
      }

      if (sesRes.status === 'fulfilled' && sesRes.value.data.success) {
        setSessions(sesRes.value.data.data || []);
        const activeSes = sesRes.value.data.data?.find((s) => s.isActive);
        if (activeSes && !formData.currentSessionId) {
          setFormData((prev) => ({ ...prev, currentSessionId: activeSes.id }));
        }
      }
    } catch (err) {
      setError(err.message || 'Failed to fetch students data.');
    } finally {
      if (seq===latest.current) setLoading(false);
    }
  };

  useEffect(() => {
    const timer=setTimeout(fetchData,search ? 300 : 0);
    const retry=()=>fetchData();
    window.addEventListener('online',retry);
    return ()=>{clearTimeout(timer);latest.current++;window.removeEventListener('online',retry);};
  }, [selectedClass, search]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchData();
  };

  const clearFormFeedback = () => {
    setFormError('');
    setFieldErrors({});
  };

  const validateStudentForm = () => {
    const errors = {};
    if (!formData.fullName.trim()) {
      errors.fullName = 'Full name is required.';
    }
    if (!formData.enrollmentNumber.trim()) {
      errors.enrollmentNumber = 'Enrollment number is required.';
    }
    if (!formData.currentClassId) {
      errors.currentClassId = 'Please select a class.';
    }
    if (formData.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
      errors.email = 'Enter a valid email address.';
    }
    return errors;
  };

  const handleOpenAdd = () => {
    clearFormFeedback();
    setSuccessMessage('');
    setFormData({
      fullName: '',
      enrollmentNumber: `ENR-${Date.now().toString().slice(-4)}`,
      rollNumber: '',
      email: '',
      dob: '',
      gender: 'Male',
      guardianName: '',
      guardianPhone: '',
      address: '',
      currentClassId: classes[0]?.id || '',
      currentSectionId: classes[0]?.[SECTIONS_KEY]?.[0]?.id || '',
      currentSessionId: sessions.find((s) => s.isActive)?.id || '',
      photoUrl: '',
      photoPublicId: '',
    });
    const draft=restoreAdmissionDraft();
    if (draft && window.confirm('Restore your unsaved admission form? Check the details and upload the photo again.')) {
      setFormData(previous=>({...previous,...draft}));
    } else clearAdmissionDraft();
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (student) => {
    clearFormFeedback();
    setSuccessMessage('');
    setCurrentStudent(student);
    setFormData({
      fullName: student.fullName || '',
      enrollmentNumber: student.enrollmentNumber || '',
      rollNumber: student.rollNumber || '',
      email: student.email || '',
      dob: student.dob || '',
      gender: student.gender || 'Male',
      guardianName: student.guardianName || '',
      guardianPhone: student.guardianPhone || '',
      address: student.address || '',
      currentClassId: student.currentClassId || '',
      currentSectionId: student.currentSectionId || '',
      currentSessionId: student.currentSessionId || '',
      photoUrl: student.photoUrl || '',
      photoPublicId: student.photoPublicId || '',
    });
    setIsEditModalOpen(true);
  };

  const handleSaveStudent = async (e) => {
    e.preventDefault();
    if (isSubmitting || savingRef.current) return;

    const validationErrors = validateStudentForm();
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setFormError('Please correct the highlighted fields before saving.');
      return;
    }

    savingRef.current=true;
    setIsSubmitting(true);
    setFormError('');
    setFieldErrors({});
    setSuccessMessage('');

    try {
      if (isEditModalOpen && currentStudent) {
        await api.patch(`/students/${currentStudent.id}`, formData);
        setIsEditModalOpen(false);
        setSuccessMessage('Student profile updated successfully.');
      } else {
        const response = await api.post('/students', formData);
        const createdStudent = response.data?.data;
        if (createdStudent?.id) {
          setStudents((previous) => [
            createdStudent,
            ...previous.filter((student) => student.id !== createdStudent.id),
          ]);
        }
        setIsAddModalOpen(false);
        clearAdmissionDraft();
        setSuccessMessage('Student added successfully.');
      }
      await fetchData();
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save student record. Please try again.');
    } finally {
      savingRef.current=false;
      setIsSubmitting(false);
    }
  };

  const handleConfirmDeactivate = async () => {
    if (!deactivateStudentId) return;
    try {
      await api.delete(`/students/${deactivateStudentId}`);
      setDeactivateStudentId(null);
      fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to deactivate student.');
    }
  };

  // Sections for currently selected class in form
  const selectedClassObj = classes.find((c) => c.id === formData.currentClassId);
  const availableSections = selectedClassObj?.[SECTIONS_KEY] || [];

  const getClassName = (student) => {
    return (
      student.classIdObj?.name ||
      (student.currentClassId ? classes.find((c) => c.id === student.currentClassId)?.name : null) ||
      'Not Assigned'
    );
  };

  const getSectionName = (student) => {
    return (
      student.sectionIdObj?.name ||
      (student.currentClassId && student.currentSectionId
        ? classes.find((c) => c.id === student.currentClassId)?.[SECTIONS_KEY]?.find((s) => s.id === student.currentSectionId)?.name
        : null) ||
      'Not Assigned'
    );
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        folio="01"
        eyebrow="Administration"
        title="Student Management"
        description="Admit, edit, search, and manage enrolled school students"
        actions={
          <button
            onClick={handleOpenAdd}
            className="erp-btn erp-btn-primary"
          >
            <Plus className="w-4 h-4" />
            <span>Admit New Student</span>
          </button>
        }
      />

      {error && <InlineError>{error}</InlineError>}
      {successMessage && <InlineNote tone="positive">{successMessage}</InlineNote>}

      {/* Filter & Search Bar */}
      <Card className="p-4">
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative flex-1 w-full sm:w-auto">
            <Search className="absolute left-3 top-2.5 w-4 h-4" style={{ color: 'var(--e-ink-muted)' }} />
            <input
              type="text"
              placeholder="Search by student name, enrollment no, roll no..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="erp-input pl-9"
            />
          </div>

          <div className="flex items-center space-x-2 w-full sm:w-auto justify-end">
            <Filter className="w-4 h-4" style={{ color: 'var(--e-ink-muted)' }} />
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="erp-input w-auto"
            >
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={fetchData}
              disabled={loading}
              className="erp-btn erp-btn-ghost"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </form>
      </Card>

      {/* Students Data Table */}
      <Card>
        <div ref={roster.ref} className="overflow-x-auto" style={roster.enabled?{maxHeight:'68vh',overflowAnchor:'none'}:undefined}>
          <table className="erp-table w-full" aria-rowcount={students.length+1}>
            <thead>
              <tr>
                <th>Student Info</th>
                <th>Enrollment / Roll</th>
                <th>Class & Section</th>
                <th>Guardian Details</th>
                <th className="text-center">Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              <Spacer height={roster.before}/>
              {loading ? (
                <tr>
                  <td colSpan="6" className="text-center py-8">
                    <Spinner label="Loading student records..." />
                  </td>
                </tr>
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan="6" className="text-center py-8">
                    <EmptyState
                      title="No students found"
                      icon={GraduationCap}
                    >
                      Try adjusting your search or class filter.
                    </EmptyState>
                  </td>
                </tr>
              ) : (
                roster.visible.map((student,index) => (
                  <tr key={student.id} data-row-index={roster.start+index} aria-rowindex={roster.start+index+2}>
                    <td>
                      <div className="flex items-center space-x-2.5">
                        <div className="w-8 h-8 rounded-full" style={{ background: 'var(--e-pine-soft)', color: 'var(--e-pine)' }}>
                          {student.photoUrl ? (
                            <img
                              src={student.photoUrl} loading="lazy" decoding="async"
                              alt={student.fullName}
                              className="w-full h-full object-cover rounded-full"
                            />
                          ) : (
                            <span className="font-bold text-xs flex w-full h-full items-center justify-center">
                              {student.fullName ? student.fullName[0].toUpperCase() : 'S'}
                            </span>
                          )}
                        </div>
                        <div>
                          <p className="font-medium" style={{ color: 'var(--e-ink)' }}>
                            {student.fullName}
                          </p>
                          <p className="text-[11px] flex items-center space-x-1 mt-0.5" style={{ color: 'var(--e-ink-muted)' }}>
                            <Mail className="w-3 h-3" />
                            <PrivateContact value={student.email} kind="email" empty="No email registered"/>
                          </p>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="font-mono font-semibold block" style={{ color: 'var(--e-ink)' }}>
                        {student.enrollmentNumber}
                      </span>
                      <span className="text-[11px]" style={{ color: 'var(--e-ink-muted)' }}>
                        Roll: {student.rollNumber || 'Not set'}
                      </span>
                    </td>
                    <td>
                      <span className="font-medium block" style={{ color: 'var(--e-ink)' }}>
                        {getClassName(student)}
                      </span>
                      <span className="text-[11px]" style={{ color: 'var(--e-ink-muted)' }}>
                        Sec: {getSectionName(student)}
                      </span>
                    </td>
                    <td>
                      <p className="font-medium" style={{ color: 'var(--e-ink-soft)' }}>
                        {student.guardianName || 'N/A'}
                      </p>
                      <p className="text-[11px] flex items-center space-x-1" style={{ color: 'var(--e-ink-muted)' }}>
                        <Phone className="w-3 h-3" />
                        <PrivateContact value={student.guardianPhone} kind="phone" empty="N/A"/>
                      </p>
                    </td>
                    <td className="text-center">
                      <StatusBadge status={student.status || 'ACTIVE'} />
                    </td>
                    <td className="text-right">
                      <div className="flex items-center justify-end space-x-2">
                        <button
                          onClick={() => handleOpenEdit(student)}
                          className="erp-icon-btn"
                          title="Edit Student"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDeactivateStudentId(student.id)}
                          className="erp-icon-btn"
                          style={{ color: 'var(--e-negative)' }}
                          title="Deactivate Student"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
              <Spacer height={roster.after}/>
            </tbody>
          </table>
        </div>
      </Card>

      {/* Add / Edit Student Modal */}
      {(isAddModalOpen || isEditModalOpen) && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4"
          style={{ background: 'rgba(10, 20, 16, 0.55)', backdropFilter: 'blur(3px)' }}
        >
          <div
            className="erp relative flex max-h-[calc(100vh_-_0.5rem)] w-full max-w-xl flex-col overflow-hidden rounded-t-xl border shadow-xl supports-[height:100dvh]:max-h-[calc(100dvh_-_0.5rem)] sm:max-h-[calc(100vh_-_2rem)] sm:max-w-2xl sm:rounded-xl sm:supports-[height:100dvh]:max-h-[calc(100dvh_-_2rem)] lg:max-w-3xl"
            style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }}
            role="dialog"
            aria-modal="true"
            aria-label={isEditModalOpen ? 'Edit Student Profile' : 'Admit New Student'}
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b px-4 py-3 sm:px-6 sm:py-4" style={{ borderColor: 'var(--e-rule)', background: 'var(--e-surface)' }}>
              <h3 className="text-sm sm:text-base font-bold" style={{ color: 'var(--e-ink)' }}>
                {isEditModalOpen ? 'Edit Student Profile' : 'Admit New Student'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsAddModalOpen(false);
                  setIsEditModalOpen(false);
                }}
                className="erp-icon-btn"
                aria-label="Close dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveStudent} noValidate className="flex min-h-0 flex-1 flex-col">
              {formError && (
                <div className="shrink-0 px-4 pt-4 sm:px-6 sm:pt-6">
                  <InlineError>{formError}</InlineError>
                </div>
              )}
              <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div className="sm:col-span-2">
                  <label className="erp-label" htmlFor="student-fullName">
                    Full Name <span style={{ color: 'var(--e-negative)' }}>*</span>
                  </label>
                  <input
                    id="student-fullName"
                    type="text"
                    required
                    aria-invalid={Boolean(fieldErrors.fullName)}
                    aria-describedby={fieldErrors.fullName ? 'student-fullName-error' : undefined}
                    value={formData.fullName}
                    onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                    className="erp-input"
                  />
                  {fieldErrors.fullName && (
                    <p id="student-fullName-error" className="erp-help" style={{ color: 'var(--e-negative)' }}>
                      {fieldErrors.fullName}
                    </p>
                  )}
                </div>

                <div>
                  <label className="erp-label" htmlFor="student-enrollment">
                    Enrollment Number <span style={{ color: 'var(--e-negative)' }}>*</span>
                  </label>
                  <input
                    id="student-enrollment"
                    type="text"
                    required
                    disabled={isEditModalOpen}
                    aria-invalid={Boolean(fieldErrors.enrollmentNumber)}
                    aria-describedby={fieldErrors.enrollmentNumber ? 'student-enrollment-error' : undefined}
                    value={formData.enrollmentNumber}
                    onChange={(e) => setFormData({ ...formData, enrollmentNumber: e.target.value })}
                    className="erp-input font-mono"
                  />
                  {fieldErrors.enrollmentNumber && (
                    <p id="student-enrollment-error" className="erp-help" style={{ color: 'var(--e-negative)' }}>
                      {fieldErrors.enrollmentNumber}
                    </p>
                  )}
                </div>

                <div>
                  <label className="erp-label" htmlFor="student-rollNumber">
                    Class Roll Number
                  </label>
                  <input
                    id="student-rollNumber"
                    type="text"
                    value={formData.rollNumber}
                    onChange={(e) => setFormData({ ...formData, rollNumber: e.target.value })}
                    placeholder="e.g. 1, 2, 14"
                    className="erp-input"
                  />
                </div>

                <div>
                  <label className="erp-label" htmlFor="student-email">
                    Student Login Email
                  </label>
                  <input
                    id="student-email"
                    type="email"
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'student-email-error' : undefined}
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="student@school.internal"
                    className="erp-input"
                  />
                  {fieldErrors.email && (
                    <p id="student-email-error" className="erp-help" style={{ color: 'var(--e-negative)' }}>
                      {fieldErrors.email}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label className="erp-label" htmlFor="student-class">
                    Class <span style={{ color: 'var(--e-negative)' }}>*</span>
                  </label>
                  <select
                    id="student-class"
                    required
                    aria-invalid={Boolean(fieldErrors.currentClassId)}
                    aria-describedby={fieldErrors.currentClassId ? 'student-class-error' : undefined}
                    value={formData.currentClassId}
                    onChange={(e) => {
                      const newCls = e.target.value;
                      const cObj = classes.find((c) => c.id === newCls);
                      setFormData({
                        ...formData,
                        currentClassId: newCls,
                        currentSectionId: cObj?.[SECTIONS_KEY]?.[0]?.id || '',
                      });
                    }}
                    className="erp-input"
                  >
                    <option value="">Select Class</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.currentClassId && (
                    <p id="student-class-error" className="erp-help" style={{ color: 'var(--e-negative)' }}>
                      {fieldErrors.currentClassId}
                    </p>
                  )}
                </div>

                <div>
                  <label className="erp-label" htmlFor="student-section">
                    Section
                  </label>
                  <select
                    id="student-section"
                    value={formData.currentSectionId}
                    onChange={(e) => setFormData({ ...formData, currentSectionId: e.target.value })}
                    className="erp-input"
                  >
                    <option value="">Select Section</option>
                    {availableSections.map((s) => (
                      <option key={s.id} value={s.id}>
                        Section {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="erp-label" htmlFor="student-dob">
                    Date of Birth
                  </label>
                  <input
                    id="student-dob"
                    type="date"
                    value={formData.dob}
                    onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                    className="erp-input"
                  />
                </div>

                <div>
                  <label className="erp-label" htmlFor="student-gender">
                    Gender
                  </label>
                  <select
                    id="student-gender"
                    value={formData.gender}
                    onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                    className="erp-input"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="erp-label" htmlFor="student-guardianName">
                    Guardian Name
                  </label>
                  <input
                    id="student-guardianName"
                    type="text"
                    value={formData.guardianName}
                    onChange={(e) => setFormData({ ...formData, guardianName: e.target.value })}
                    className="erp-input"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="erp-label" htmlFor="student-guardianPhone">
                    Guardian Phone
                  </label>
                  <input
                    id="student-guardianPhone"
                    type="text"
                    value={formData.guardianPhone}
                    onChange={(e) => setFormData({ ...formData, guardianPhone: e.target.value })}
                    className="erp-input"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="erp-label" htmlFor="student-address">
                  Residential Address
                </label>
                <textarea
                  id="student-address"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  rows={2}
                  className="erp-input resize-y"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="erp-label">
                  Profile Photo
                </label>
                <PhotoUpload
                  currentPhotoUrl={formData.photoUrl}
                  currentPhotoPublicId={formData.photoPublicId}
                  onPhotoUpdate={(url, publicId) => setFormData((prev) => ({ ...prev, photoUrl: url, photoPublicId: publicId }))}
                  userId=""
                  role="student"
                  size="medium"
                />
              </div>
              </div>

              <div
                className="flex shrink-0 flex-col-reverse gap-2 border-t p-4 sm:flex-row sm:items-center sm:justify-end sm:gap-3 sm:px-6"
                style={{ borderColor: 'var(--e-rule)', background: 'var(--e-surface)' }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setIsAddModalOpen(false);
                    setIsEditModalOpen(false);
                  }}
                  disabled={isSubmitting}
                  className="erp-btn erp-btn-ghost w-full sm:w-auto"
                  style={{ minHeight: '44px' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  aria-busy={isSubmitting}
                  className="erp-btn erp-btn-primary w-full sm:w-auto"
                  style={{ minHeight: '44px' }}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    isEditModalOpen ? 'Save Changes' : 'Add Student'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Deactivate confirmation */}
      <ConfirmationModal
        isOpen={Boolean(deactivateStudentId)}
        title="Deactivate Student Record"
        message="Are you sure you want to deactivate this student? Their historical academic and result records will be preserved."
        confirmText="Deactivate"
        confirmVariant="danger"
        onConfirm={handleConfirmDeactivate}
        onClose={() => setDeactivateStudentId(null)}
      />
    </div>
  );
}