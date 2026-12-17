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
  Badge,
  Spinner,
  FolioRule,
} from '../../components/erp/ErpUI';
import {
  Users,
  Plus,
  Edit2,
  Trash2,
  Mail,
  Phone,
  BookOpen,
  Building2,
  X,
  CheckCircle2,
} from 'lucide-react';

export default function TeachersManagement() {
  const [teachers, setTeachers] = useState([]);
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [selectedTeacher, setSelectedTeacher] = useState(null);
  const [deactivateTeacherId, setDeactivateTeacherId] = useState(null);

  // Form states
  const [formData, setFormData] = useState({
    fullName: '',
    employeeCode: '',
    email: '',
    phone: '',
    password: '',
    photoUrl: '',
    photoPublicId: '',
    designation: '',
    department: '',
    basicSalary: 0,
    assignedClasses: [],
    assignedSubjects: [],
    status: 'active',
    address: '',
    dateOfBirth: '',
    gender: 'Not Specified',
    dateOfJoining: '',
  });

  // Assignment states
  const [assignmentClassId, setAssignmentClassId] = useState('');
  const [assignmentSectionId, setAssignmentSectionId] = useState('');
  const [assignmentSubjectId, setAssignmentSubjectId] = useState('');

  const fetchData = async () => {
    try {
      setLoading(true);
      const [teaRes, clsRes, subRes] = await Promise.all([
        api.get('/teachers'),
        api.get('/classes'),
        api.get('/subjects'),
      ]);

      if (teaRes.data.success) setTeachers(teaRes.data.data);
      if (clsRes.data.success) setClasses(clsRes.data.data);
      if (subRes.data.success) setSubjects(subRes.data.data);
    } catch (err) {
      setError('Failed to fetch teachers data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreateTeacher = async (e) => {
    e.preventDefault();
    try {
      await api.post('/teachers', formData);
      setIsAddModalOpen(false);
      setFormData({ fullName: '', employeeCode: '', email: '', phone: '', password: '', photoUrl: '', photoPublicId: '' });
      fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to create teacher.');
    }
  };

  const handleUpdateTeacher = async (e) => {
    e.preventDefault();
    if (!selectedTeacher) return;
    try {
      await api.patch(`/teachers/${selectedTeacher.id}`, formData);
      setIsEditModalOpen(false);
      setFormData({
        fullName: '', employeeCode: '', email: '', phone: '', password: '',
        photoUrl: '', photoPublicId: '', designation: '', department: '',
        basicSalary: 0, assignedClasses: [], assignedSubjects: [],
        status: 'active', address: '', dateOfBirth: '', gender: 'Not Specified', dateOfJoining: '',
      });
      fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update teacher.');
    }
  };

  const handleOpenAssignModal = (teacher) => {
    setSelectedTeacher(teacher);
    setAssignmentClassId(classes[0]?.id || '');
    setAssignmentSectionId(classes[0]?.sectionsList?.[0]?.id || '');
    setAssignmentSubjectId(subjects[0]?.id || '');
    setIsAssignModalOpen(true);
  };

  const handleAddAssignment = async (e) => {
    e.preventDefault();
    if (!selectedTeacher || !assignmentClassId) return;

    const currentAssignments = Array.isArray(selectedTeacher.assignedClasses)
      ? [...selectedTeacher.assignedClasses]
      : [];

    const newAssignment = {
      classId: assignmentClassId,
      sectionId: assignmentSectionId || null,
      subjectId: assignmentSubjectId || null,
    };

    const exists = currentAssignments.some(
      (a) =>
        a.classId === newAssignment.classId &&
        a.sectionId === newAssignment.sectionId &&
        a.subjectId === newAssignment.subjectId
    );
    if (exists) {
      alert('This exact class/subject assignment is already mapped.');
      return;
    }

    currentAssignments.push(newAssignment);

    try {
      await api.patch(`/teachers/${selectedTeacher.id}`, {
        assignedClasses: currentAssignments,
      });
      setIsAssignModalOpen(false);
      fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update teacher assignment.');
    }
  };

  const handleRemoveAssignment = async (teacher, indexToRemove) => {
    const updated = teacher.assignedClasses.filter((_, idx) => idx !== indexToRemove);
    try {
      await api.patch(`/teachers/${teacher.id}`, { assignedClasses: updated });
      fetchData();
    } catch (err) {
      alert('Failed to remove assignment.');
    }
  };

  const handleConfirmDeactivate = async () => {
    if (!deactivateTeacherId) return;
    try {
      await api.delete(`/teachers/${deactivateTeacherId}`);
      setDeactivateTeacherId(null);
      fetchData();
    } catch (err) {
      alert('Failed to deactivate teacher.');
    }
  };

  const activeClassObj = classes.find((c) => c.id === assignmentClassId);
  const activeSections = activeClassObj?.sectionsList || [];
  const activeSubjects = subjects.filter((s) => !assignmentClassId || s.classId === assignmentClassId);

  const handleOpenAdd = () => {
    setFormData({
      fullName: '',
      employeeCode: `TCH-${Date.now().toString().slice(-4)}`,
      email: '',
      phone: '',
      password: 'password123',
      photoUrl: '',
      photoPublicId: '',
      designation: '',
      department: '',
      basicSalary: 0,
      assignedClasses: [],
      assignedSubjects: [],
      status: 'active',
      address: '',
      dateOfBirth: '',
      gender: 'Not Specified',
      dateOfJoining: '',
    });
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (teacher) => {
    setSelectedTeacher(teacher);
    setFormData({
      fullName: teacher.fullName || '',
      employeeCode: teacher.employeeCode || '',
      email: teacher.email || '',
      phone: teacher.phone || '',
      password: '',
      photoUrl: teacher.photoUrl || '',
      photoPublicId: teacher.photoPublicId || '',
      designation: teacher.designation || '',
      department: teacher.department || '',
      basicSalary: teacher.basicSalary || 0,
      assignedClasses: teacher.assignedClasses || [],
      assignedSubjects: teacher.assignedSubjects || [],
      status: teacher.status || 'active',
      address: teacher.address || '',
      dateOfBirth: teacher.dateOfBirth || '',
      gender: teacher.gender || 'Not Specified',
      dateOfJoining: teacher.dateOfJoining || '',
    });
    setIsEditModalOpen(true);
  };

  const getClassName = (classId) => classes.find((c) => c.id === classId)?.name || classId;
  const getSectionName = (classId, sectionId) =>
    classes.find((c) => c.id === classId)?.sectionsList?.find((s) => s.id === sectionId)?.name || sectionId || 'All Sections';
  const getSubjectName = (subjectId) => subjects.find((s) => s.id === subjectId)?.name || 'All Subjects';

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        folio="02"
        eyebrow="Administration"
        title="Teacher Management &amp; Assignments"
        description="Manage teaching faculty, credentials, and class-subject mappings"
        actions={
          <button onClick={handleOpenAdd} className="erp-btn erp-btn-primary">
            <Plus className="w-4 h-4" />
            <span>Add New Teacher</span>
          </button>
        }
      />

      {error && <InlineError>{error}</InlineError>}

      {/* Teachers Grid */}
      <Card padded>
        {loading ? (
          <div className="flex justify-center py-10">
            <Spinner label="Loading faculty records..." />
          </div>
        ) : teachers.length === 0 ? (
          <EmptyState title="No teachers found" icon={Users} />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {teachers.map((teacher) => (
              <Card key={teacher.id} className="flex flex-col justify-between p-5" style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }}>
                <div>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center space-x-3">
                      <div className="w-10 h-10 rounded-full" style={{ background: 'var(--e-pine-soft)', color: 'var(--e-pine)' }}>
                        {teacher.photoUrl ? (
                          <img src={teacher.photoUrl} alt={teacher.fullName} className="w-full h-full object-cover rounded-full" />
                        ) : (
                          <span className="font-bold text-sm flex w-full h-full items-center justify-center">
                            {teacher.fullName ? teacher.fullName[0].toUpperCase() : 'T'}
                          </span>
                        )}
                      </div>
                      <div>
                        <h3 className="font-medium text-sm" style={{ color: 'var(--e-ink)' }}>
                          {teacher.fullName}
                        </h3>
                        <span className="erp-chip" style={{ background: 'var(--e-surface-2)', color: 'var(--e-ink-soft)', fontSize: '10px' }}>
                          {teacher.employeeCode || 'TCH'}
                        </span>
                      </div>
                    </div>
                    <StatusBadge status={teacher.status || 'ACTIVE'} />
                  </div>

                  <div className="mt-4 space-y-1.5 text-xs" style={{ color: 'var(--e-ink-muted)' }}>
                    <p className="flex items-center space-x-2">
                      <Mail className="w-3.5 h-3.5" />
                      <span>{teacher.email}</span>
                    </p>
                    <p className="flex items-center space-x-2">
                      <Phone className="w-3.5 h-3.5" />
                      <span>{teacher.phone || 'Phone not registered'}</span>
                    </p>
                  </div>

                  {/* Assigned Classes */}
                  <div className="mt-4 pt-3" style={{ borderTop: '1px solid var(--e-rule)' }}>
                    <p className="erp-stat-label mb-2">Class &amp; Subject Assignments:</p>
                    <div className="space-y-1.5">
                      {(teacher.assignedClasses || []).length === 0 ? (
                        <p className="text-xs italic" style={{ color: 'var(--e-ink-muted)' }}>No classes assigned yet.</p>
                      ) : (
                        (teacher.assignedClasses || []).map((ac, idx) => (
                          <div key={idx} className="flex items-center justify-between p-1.5 rounded text-[11px]" style={{ background: 'var(--e-surface-2)', color: 'var(--e-ink-soft)' }}>
                            <span>
                              <strong>{getClassName(ac.classId)}</strong> ({getSectionName(ac.classId, ac.sectionId)}) &bull; {getSubjectName(ac.subjectId)}
                            </span>
                            <button
                              onClick={() => handleRemoveAssignment(teacher, idx)}
                              className="erp-icon-btn"
                              style={{ color: 'var(--e-ink-muted)' }}
                              title="Remove Assignment"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-5 pt-3 flex items-center justify-between" style={{ borderTop: '1px solid var(--e-rule)' }}>
                  <button
                    onClick={() => handleOpenAssignModal(teacher)}
                    className="erp-btn erp-btn-ghost text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Assign Class</span>
                  </button>

                  <button
                    onClick={() => setDeactivateTeacherId(teacher.id)}
                    className="erp-icon-btn"
                    style={{ color: 'var(--e-negative)' }}
                    title="Deactivate Faculty"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </Card>

      {/* Add Teacher Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(10, 20, 16, 0.55)', backdropFilter: 'blur(3px)' }}>
          <div className="erp relative w-full max-w-md overflow-hidden rounded-xl border shadow-xl" style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }} role="dialog" aria-modal="true" aria-label="Add Faculty Member">
            <div className="flex items-center justify-between pb-4 border-b" style={{ borderColor: 'var(--e-rule)' }}>
              <h3 className="text-base font-bold" style={{ color: 'var(--e-ink)' }}>Add Faculty Member</h3>
              <button onClick={() => setIsAddModalOpen(false)} className="erp-icon-btn" aria-label="Close dialog"><X className="w-5 h-5" /></button>
            </div>

            <form onSubmit={handleCreateTeacher} className="p-4 space-y-4">
              <div>
                <label className="erp-label" htmlFor="teacher-fullName">Full Name <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                <input id="teacher-fullName" type="text" required value={formData.fullName} onChange={(e) => setFormData({ ...formData, fullName: e.target.value })} placeholder="e.g. Ramesh Gupta" className="erp-input" />
              </div>

              <div>
                <label className="erp-label" htmlFor="teacher-employeeCode">Employee Code <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                <input id="teacher-employeeCode" type="text" required value={formData.employeeCode} onChange={(e) => setFormData({ ...formData, employeeCode: e.target.value })} className="erp-input font-mono" />
              </div>

              <div>
                <label className="erp-label" htmlFor="teacher-email">Email Address <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                <input id="teacher-email" type="email" required value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} placeholder="teacher@school.edu" className="erp-input" />
              </div>

              <div>
                <label className="erp-label" htmlFor="teacher-phone">Contact Phone</label>
                <input id="teacher-phone" type="text" value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} placeholder="+91 98765 43210" className="erp-input" />
              </div>

              <div>
                <label className="erp-label">Profile Photo</label>
                <PhotoUpload currentPhotoUrl={formData.photoUrl} currentPhotoPublicId={formData.photoPublicId} onPhotoUpdate={(url, publicId) => setFormData((prev) => ({ ...prev, photoUrl: url, photoPublicId: publicId }))} userId="" role="teacher" size="medium" />
              </div>

              <div>
                <label className="erp-label" htmlFor="teacher-password">Initial Portal Password</label>
                <input id="teacher-password" type="password" value={formData.password} onChange={(e) => setFormData({ ...formData, password: e.target.value })} className="erp-input" />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t" style={{ borderColor: 'var(--e-rule)' }}>
                <button type="button" onClick={() => setIsAddModalOpen(false)} className="erp-btn erp-btn-ghost">Cancel</button>
                <button type="submit" className="erp-btn erp-btn-primary">Save Teacher</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Teacher Modal */}
      {isEditModalOpen && selectedTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(10, 20, 16, 0.55)', backdropFilter: 'blur(3px)' }}>
          <div className="erp relative w-full max-w-2xl overflow-hidden rounded-xl border shadow-xl max-h-[90vh] overflow-y-auto" style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }} role="dialog" aria-modal="true" aria-label={`Edit Teacher: ${selectedTeacher.fullName}`}>
            <div className="flex items-center justify-between pb-4 border-b" style={{ borderColor: 'var(--e-rule)' }}>
              <h3 className="text-base font-bold" style={{ color: 'var(--e-ink)' }}>Edit Teacher: {selectedTeacher.fullName}</h3>
              <button onClick={() => { setIsEditModalOpen(false); setSelectedTeacher(null); }} className="erp-icon-btn" aria-label="Close dialog"><X className="w-5 h-5" /></button>
            </div>

            <form onSubmit={handleUpdateTeacher} className="p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="erp-label" htmlFor="edit-fullName">Full Name <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                  <input id="edit-fullName" type="text" required value={formData.fullName} onChange={(e) => setFormData({ ...formData, fullName: e.target.value })} placeholder="e.g. Ramesh Gupta" className="erp-input" />
                </div>

                <div>
                  <label className="erp-label" htmlFor="edit-employeeCode">Employee Code <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                  <input id="edit-employeeCode" type="text" required value={formData.employeeCode} onChange={(e) => setFormData({ ...formData, employeeCode: e.target.value })} className="erp-input font-mono" />
                </div>

                <div>
                  <label className="erp-label" htmlFor="edit-email">Email Address <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                  <input id="edit-email" type="email" required value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} placeholder="teacher@school.edu" className="erp-input" />
                </div>

                <div>
                  <label className="erp-label" htmlFor="edit-phone">Contact Phone</label>
                  <input id="edit-phone" type="text" value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} placeholder="+91 98765 43210" className="erp-input" />
                </div>

                <div>
                  <label className="erp-label" htmlFor="edit-designation">Designation</label>
                  <input id="edit-designation" type="text" value={formData.designation} onChange={(e) => setFormData({ ...formData, designation: e.target.value })} placeholder="e.g. Senior Teacher" className="erp-input" />
                </div>

                <div>
                  <label className="erp-label" htmlFor="edit-department">Department</label>
                  <input id="edit-department" type="text" value={formData.department} onChange={(e) => setFormData({ ...formData, department: e.target.value })} placeholder="e.g. Science" className="erp-input" />
                </div>

                <div>
                  <label className="erp-label" htmlFor="edit-basicSalary">Basic Salary</label>
                  <input id="edit-basicSalary" type="number" value={formData.basicSalary} onChange={(e) => setFormData({ ...formData, basicSalary: Number(e.target.value) || 0 })} min="0" className="erp-input" />
                </div>

                <div>
                  <label className="erp-label" htmlFor="edit-status">Status</label>
                  <select id="edit-status" value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })} className="erp-input">
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="erp-label">Profile Photo</label>
                  <PhotoUpload currentPhotoUrl={formData.photoUrl} currentPhotoPublicId={formData.photoPublicId} onPhotoUpdate={(url, publicId) => setFormData((prev) => ({ ...prev, photoUrl: url, photoPublicId: publicId }))} userId={selectedTeacher.id} role="teacher" size="medium" />
                </div>

                <div className="sm:col-span-2">
                  <label className="erp-label" htmlFor="edit-address">Address</label>
                  <textarea id="edit-address" value={formData.address} onChange={(e) => setFormData({ ...formData, address: e.target.value })} rows={2} className="erp-input resize-y" />
                </div>

                <div>
                  <label className="erp-label" htmlFor="edit-dateOfBirth">Date of Birth</label>
                  <input id="edit-dateOfBirth" type="date" value={formData.dateOfBirth} onChange={(e) => setFormData({ ...formData, dateOfBirth: e.target.value })} className="erp-input" />
                </div>

                <div>
                  <label className="erp-label" htmlFor="edit-gender">Gender</label>
                  <select id="edit-gender" value={formData.gender} onChange={(e) => setFormData({ ...formData, gender: e.target.value })} className="erp-input">
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                    <option value="Not Specified">Not Specified</option>
                  </select>
                </div>

                <div>
                  <label className="erp-label" htmlFor="edit-dateOfJoining">Date of Joining</label>
                  <input id="edit-dateOfJoining" type="date" value={formData.dateOfJoining} onChange={(e) => setFormData({ ...formData, dateOfJoining: e.target.value })} className="erp-input" />
                </div>

                <div className="sm:col-span-2">
                  <label className="erp-label" htmlFor="edit-assignedSubjects">Assigned Subjects</label>
                  <select id="edit-assignedSubjects" multiple value={formData.assignedSubjects} onChange={(e) => { const selected = Array.from(e.target.selectedOptions, (opt) => opt.value); setFormData({ ...formData, assignedSubjects: selected }); }} className="erp-input" size="4">
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                    ))}
                  </select>
                  <p className="text-[10px] mt-1" style={{ color: 'var(--e-ink-muted)' }}>Hold Ctrl/Cmd to select multiple</p>
                </div>
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t" style={{ borderColor: 'var(--e-rule)' }}>
                <button type="button" onClick={() => { setIsEditModalOpen(false); setSelectedTeacher(null); }} className="erp-btn erp-btn-ghost">Cancel</button>
                <button type="submit" className="erp-btn erp-btn-primary">Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Class Modal */}
      {isAssignModalOpen && selectedTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(10, 20, 16, 0.55)', backdropFilter: 'blur(3px)' }}>
          <div className="erp relative w-full max-w-md overflow-hidden rounded-xl border shadow-xl" style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }} role="dialog" aria-modal="true" aria-label={`Assign Class to ${selectedTeacher.fullName}`}>
            <div className="flex items-center justify-between pb-4 border-b" style={{ borderColor: 'var(--e-rule)' }}>
              <h3 className="text-base font-bold" style={{ color: 'var(--e-ink)' }}>Assign Class to {selectedTeacher.fullName}</h3>
              <button onClick={() => setIsAssignModalOpen(false)} className="erp-icon-btn" aria-label="Close dialog"><X className="w-5 h-5" /></button>
            </div>

            <form onSubmit={handleAddAssignment} className="p-4 space-y-4">
              <div>
                <label className="erp-label" htmlFor="assign-class">Select Class <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                <select id="assign-class" required value={assignmentClassId} onChange={(e) => { const cId = e.target.value; const cObj = classes.find((c) => c.id === cId); setAssignmentClassId(cId); setAssignmentSectionId(cObj?.sectionsList?.[0]?.id || ''); }} className="erp-input">
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="erp-label" htmlFor="assign-section">Select Section</label>
                <select id="assign-section" value={assignmentSectionId} onChange={(e) => setAssignmentSectionId(e.target.value)} className="erp-input">
                  <option value="">All Sections</option>
                  {activeSections.map((s) => (
                    <option key={s.id} value={s.id}>Section {s.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="erp-label" htmlFor="assign-subject">Select Subject</label>
                <select id="assign-subject" value={assignmentSubjectId} onChange={(e) => setAssignmentSubjectId(e.target.value)} className="erp-input">
                  <option value="">All Class Subjects</option>
                  {activeSubjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>{sub.name} ({sub.code})</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t" style={{ borderColor: 'var(--e-rule)' }}>
                <button type="button" onClick={() => setIsAssignModalOpen(false)} className="erp-btn erp-btn-ghost">Cancel</button>
                <button type="submit" className="erp-btn erp-btn-primary">Save Assignment</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Deactivate confirmation */}
      <ConfirmationModal
        isOpen={Boolean(deactivateTeacherId)}
        title="Deactivate Faculty Account"
        message="Are you sure you want to deactivate this teacher? They will no longer be able to log in to the Teacher Portal."
        confirmText="Deactivate"
        confirmVariant="danger"
        onConfirm={handleConfirmDeactivate}
        onClose={() => setDeactivateTeacherId(null)}
      />
    </div>
  );
}