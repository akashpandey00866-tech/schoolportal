import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import StatusBadge from '../../components/StatusBadge';
import ConfirmationModal from '../../components/ConfirmationModal';
import PhotoUpload from '../../components/PhotoUpload';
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
  CheckCircle2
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
        api.get('/subjects')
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
      setFormData({ fullName: '', employeeCode: '', email: '', phone: '', password: 'password123', photoUrl: '', photoPublicId: '' });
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
      setFormData({ fullName: '', employeeCode: '', email: '', phone: '', password: '', photoUrl: '', photoPublicId: '', designation: '', department: '', basicSalary: 0, assignedClasses: [], assignedSubjects: [], status: 'active', address: '', dateOfBirth: '', gender: 'Not Specified', dateOfJoining: '' });
      fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update teacher.');
    }
  };

  const handleOpenAssignModal = (teacher) => {
    setSelectedTeacher(teacher);
    setAssignmentClassId(classes[0]?.id || '');
    setAssignmentSectionId(classes[0]?.sectionsList[0]?.id || '');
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
      subjectId: assignmentSubjectId || null
    };

    const exists = currentAssignments.some(
      a => a.classId === newAssignment.classId && a.sectionId === newAssignment.sectionId && a.subjectId === newAssignment.subjectId
    );
    if (exists) {
      alert('This exact class/subject assignment is already mapped.');
      return;
    }

    currentAssignments.push(newAssignment);

    try {
      await api.patch(`/teachers/${selectedTeacher.id}`, {
        assignedClasses: currentAssignments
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

  const activeClassObj = classes.find(c => c.id === assignmentClassId);
  const activeSections = activeClassObj?.sectionsList || [];
  const activeSubjects = subjects.filter(s => !assignmentClassId || s.classId === assignmentClassId);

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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center space-x-2">
            <Users className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            <span>Teacher Management &amp; Assignments</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Manage teaching faculty, credentials, and class-subject mappings
          </p>
        </div>

        <button
          onClick={handleOpenAdd}
          className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition"
        >
          <Plus className="w-4 h-4" />
          <span>Add New Teacher</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Teachers Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          <div className="col-span-full text-center py-10 text-slate-400">Loading faculty records...</div>
        ) : teachers.length === 0 ? (
          <div className="col-span-full text-center py-10 text-slate-400">No teachers found.</div>
        ) : (
          teachers.map((teacher) => (
            <div
              key={teacher.id}
              className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between">
                  <div className="flex items-center space-x-3">
                    <div className="w-10 h-10 rounded-full bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold text-sm overflow-hidden">
                      {teacher.photoUrl ? (
                        <img
                          src={teacher.photoUrl}
                          alt={teacher.fullName}
                          className="w-full h-full object-cover rounded-full"
                        />
                      ) : (
                        <span className="font-bold text-sm text-indigo-600 dark:text-indigo-400">
                          {teacher.fullName ? teacher.fullName[0].toUpperCase() : 'T'}
                        </span>
                      )}
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                        {teacher.fullName}
                      </h3>
                      <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                        {teacher.employeeCode || 'TCH'}
                      </span>
                    </div>
                  </div>
                  <StatusBadge status={teacher.status || 'ACTIVE'} />
                </div>

                <div className="mt-4 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                  <p className="flex items-center space-x-2">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    <span>{teacher.email}</span>
                  </p>
                  <p className="flex items-center space-x-2">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    <span>{teacher.phone || 'Phone not registered'}</span>
                  </p>
                </div>

                {/* Assigned Classes */}
                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                    Class &amp; Subject Assignments:
                  </p>
                  <div className="space-y-1.5">
                    {(teacher.assignedClasses || []).length === 0 ? (
                      <p className="text-xs text-slate-400 italic">No classes assigned yet.</p>
                    ) : (
                      (teacher.assignedClasses || []).map((ac, idx) => {
                        const c = classes.find(cl => cl.id === ac.classId);
                        const sec = c?.sectionsList?.find(s => s.id === ac.sectionId);
                        const sub = subjects.find(sb => sb.id === ac.subjectId);
                        return (
                          <div
                            key={idx}
                            className="flex items-center justify-between p-1.5 rounded-md bg-slate-50 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-300"
                          >
                            <span>
                              <strong>{c?.name || ac.classId}</strong> ({sec?.name || 'All Sec'}) &bull; {sub?.name || 'All Subjects'}
                            </span>
                            <button
                              onClick={() => handleRemoveAssignment(teacher, idx)}
                              className="text-slate-400 hover:text-rose-500 p-0.5"
                              title="Remove Assignment"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <button
                  onClick={() => handleOpenAssignModal(teacher)}
                  className="inline-flex items-center space-x-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Assign Class</span>
                </button>

                <button
                  onClick={() => setDeactivateTeacherId(teacher.id)}
                  className="p-1 rounded text-slate-400 hover:text-rose-600 transition"
                  title="Deactivate Faculty"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Add Teacher Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Add Faculty Member
              </h3>
              <button onClick={() => setIsAddModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTeacher} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={formData.fullName}
                  onChange={e => setFormData({ ...formData, fullName: e.target.value })}
                  placeholder="e.g. Ramesh Gupta"
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Employee Code *
                </label>
                <input
                  type="text"
                  required
                  value={formData.employeeCode}
                  onChange={e => setFormData({ ...formData, employeeCode: e.target.value })}
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={e => setFormData({ ...formData, email: e.target.value })}
                  placeholder="teacher@school.edu"
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Contact Phone
                </label>
                <input
                  type="text"
                  value={formData.phone}
                  onChange={e => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="+91 98765 43210"
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Profile Photo
                </label>
                <PhotoUpload
                  currentPhotoUrl={formData.photoUrl}
                  currentPhotoPublicId={formData.photoPublicId}
                  onPhotoUpdate={(url, publicId) => setFormData(prev => ({ ...prev, photoUrl: url, photoPublicId: publicId }))}
                  userId=""
                  role="teacher"
                  size="medium"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Initial Portal Password
                </label>
                <input
                  type="password"
                  value={formData.password}
                  onChange={e => setFormData({ ...formData, password: e.target.value })}
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 rounded-lg shadow-xs"
                >
                  Save Teacher
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Teacher Modal */}
      {isEditModalOpen && selectedTeacher ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Edit Teacher: {selectedTeacher.fullName}
              </h3>
              <button onClick={() => { setIsEditModalOpen(false); setSelectedTeacher(null); }} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateTeacher} className="space-y-4 mt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.fullName}
                    onChange={e => setFormData({ ...formData, fullName: e.target.value })}
                    placeholder="e.g. Ramesh Gupta"
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Employee Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.employeeCode}
                    onChange={e => setFormData({ ...formData, employeeCode: e.target.value })}
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={e => setFormData({ ...formData, email: e.target.value })}
                    placeholder="teacher@school.edu"
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Contact Phone
                  </label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={e => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Designation
                  </label>
                  <input
                    type="text"
                    value={formData.designation}
                    onChange={e => setFormData({ ...formData, designation: e.target.value })}
                    placeholder="e.g. Senior Teacher"
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Department
                  </label>
                  <input
                    type="text"
                    value={formData.department}
                    onChange={e => setFormData({ ...formData, department: e.target.value })}
                    placeholder="e.g. Science"
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Basic Salary
                  </label>
                  <input
                    type="number"
                    value={formData.basicSalary}
                    onChange={e => setFormData({ ...formData, basicSalary: Number(e.target.value) || 0 })}
                    min="0"
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={formData.status}
                    onChange={e => setFormData({ ...formData, status: e.target.value })}
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Profile Photo
                  </label>
                  <PhotoUpload
                    currentPhotoUrl={formData.photoUrl}
                    currentPhotoPublicId={formData.photoPublicId}
                    onPhotoUpdate={(url, publicId) => setFormData(prev => ({ ...prev, photoUrl: url, photoPublicId: publicId }))}
                    userId={selectedTeacher.id}
                    role="teacher"
                    size="medium"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Address
                  </label>
                  <textarea
                    value={formData.address}
                    onChange={e => setFormData({ ...formData, address: e.target.value })}
                    rows={2}
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Date of Birth
                  </label>
                  <input
                    type="date"
                    value={formData.dateOfBirth}
                    onChange={e => setFormData({ ...formData, dateOfBirth: e.target.value })}
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Gender
                  </label>
                  <select
                    value={formData.gender}
                    onChange={e => setFormData({ ...formData, gender: e.target.value })}
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                    <option value="Not Specified">Not Specified</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Date of Joining
                  </label>
                  <input
                    type="date"
                    value={formData.dateOfJoining}
                    onChange={e => setFormData({ ...formData, dateOfJoining: e.target.value })}
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Assigned Subjects
                  </label>
                  <select
                    multiple
                    value={formData.assignedSubjects}
                    onChange={e => {
                      const selected = Array.from(e.target.selectedOptions, opt => opt.value);
                      setFormData({ ...formData, assignedSubjects: selected });
                    }}
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    size="4"
                  >
                    {subjects.map(s => (
                      <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                    ))}
                  </select>
                  <p className="text-[10px] text-slate-400 mt-1">Hold Ctrl/Cmd to select multiple</p>
                </div>
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => { setIsEditModalOpen(false); setSelectedTeacher(null); }}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 rounded-lg shadow-xs"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Assign Class Modal */}
      {isAssignModalOpen && selectedTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Assign Class to {selectedTeacher.fullName}
              </h3>
              <button onClick={() => setIsAssignModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddAssignment} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Select Class *
                </label>
                <select
                  required
                  value={assignmentClassId}
                  onChange={e => {
                    const cId = e.target.value;
                    const cObj = classes.find(c => c.id === cId);
                    setAssignmentClassId(cId);
                    setAssignmentSectionId(cObj?.sectionsList[0]?.id || '');
                  }}
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {classes.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Select Section
                </label>
                <select
                  value={assignmentSectionId}
                  onChange={e => setAssignmentSectionId(e.target.value)}
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">All Sections</option>
                  {activeSections.map(s => (
                    <option key={s.id} value={s.id}>Section {s.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Select Subject
                </label>
                <select
                  value={assignmentSubjectId}
                  onChange={e => setAssignmentSubjectId(e.target.value)}
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">All Class Subjects</option>
                  {activeSubjects.map(sub => (
                    <option key={sub.id} value={sub.id}>{sub.name} ({sub.code})</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAssignModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 rounded-lg shadow-xs"
                >
                  Save Assignment
                </button>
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