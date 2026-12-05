import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import StatusBadge from '../../components/StatusBadge';
import ConfirmationModal from '../../components/ConfirmationModal';
import PhotoUpload from '../../components/PhotoUpload';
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
  Loader2,
  RefreshCw
} from 'lucide-react';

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
    photoPublicId: ''
  });

  const fetchData = async () => {
    try {
      setLoading(true);
      setError('');
      const [stuRes, clsRes, sesRes] = await Promise.allSettled([
        api.get('/students', { params: { classId: selectedClass || undefined, search: search || undefined } }),
        api.get('/classes'),
        api.get('/sessions')
      ]);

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
        const activeSes = sesRes.value.data.data?.find(s => s.isActive);
        if (activeSes && !formData.currentSessionId) {
          setFormData(prev => ({ ...prev, currentSessionId: activeSes.id }));
        }
      }
    } catch (err) {
      setError(err.message || 'Failed to fetch students data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [selectedClass, search]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchData();
  };

  const handleOpenAdd = () => {
    setFormData({
      fullName: '',
      enrollmentNumber: `ENR-${Date.now().toString().slice(-4)}`,
      rollNumber: '',
      email: '',
      dob: '2009-01-01',
      gender: 'Male',
      guardianName: '',
      guardianPhone: '',
      address: '',
      currentClassId: classes[0]?.id || '',
      currentSectionId: classes[0]?.sectionsList[0]?.id || '',
      currentSessionId: sessions.find(s => s.isActive)?.id || '',
      photoUrl: '',
      photoPublicId: ''
    });
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (student) => {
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
      photoPublicId: student.photoPublicId || ''
    });
    setIsEditModalOpen(true);
  };

  const handleSaveStudent = async (e) => {
    e.preventDefault();
    try {
      if (isEditModalOpen && currentStudent) {
        await api.patch(`/students/${currentStudent.id}`, formData);
        setIsEditModalOpen(false);
      } else {
        await api.post('/students', formData);
        setIsAddModalOpen(false);
      }
      fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save student record.');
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
  const selectedClassObj = classes.find(c => c.id === formData.currentClassId);
  const availableSections = selectedClassObj?.sectionsList || [];

  return (
    <div className="space-y-6">
      {/* Page Title & Add Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center space-x-2">
            <GraduationCap className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            <span>Student Management</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Admit, edit, search, and manage enrolled school students
          </p>
        </div>

        <button
          onClick={handleOpenAdd}
          className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition"
        >
          <Plus className="w-4 h-4" />
          <span>Admit New Student</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
          <button
            onClick={fetchData}
            className="text-xs text-indigo-600 hover:underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <form onSubmit={handleSearchSubmit} className="relative flex-1 w-full sm:w-auto">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search by student name, enrollment no, roll no..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </form>

        <div className="flex items-center space-x-2 w-full sm:w-auto justify-end">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="text-xs py-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">All Classes</option>
            {classes.map(c => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <button
            onClick={fetchData}
            disabled={loading}
            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-slate-800 transition disabled:opacity-50"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
      </div>

      {/* Students Data Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Student Info</th>
                <th className="py-3 px-3">Enrollment / Roll</th>
                <th className="py-3 px-3">Class & Section</th>
                <th className="py-3 px-3">Guardian Details</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan="6" className="text-center py-8 text-slate-400">Loading student records...</td>
                </tr>
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan="6" className="text-center py-8 text-slate-400">No students found matching criteria.</td>
                </tr>
              ) : (
                students.map((student) => {
                  // Use populated objects if available, fallback to ID lookup
                  const className = student.classIdObj?.name || 
                    (student.currentClassId ? (classes.find(c => c.id === student.currentClassId)?.name) : null);
                  const sectionName = student.sectionIdObj?.name || 
                    (student.currentSectionId ? 
                      (classes.find(c => c.id === student.currentClassId)?.sectionsList?.find(s => s.id === student.currentSectionId)?.name) : null);

                  return (
                    <tr key={student.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                      <td className="py-3 px-4">
                        <div className="flex items-center space-x-2.5">
                          <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 flex items-center justify-center font-bold text-xs shrink-0 overflow-hidden">
                            {student.photoUrl ? (
                              <img
                                src={student.photoUrl}
                                alt={student.fullName}
                                className="w-full h-full object-cover rounded-full"
                              />
                            ) : (
                              <span className="font-bold text-xs text-indigo-700 dark:text-indigo-400">
                                {student.fullName ? student.fullName[0].toUpperCase() : 'S'}
                              </span>
                            )}
                          </div>
                          <div>
                            <p className="font-bold text-slate-900 dark:text-white leading-tight">
                              {student.fullName}
                            </p>
                            <p className="text-[11px] text-slate-400 flex items-center space-x-1 mt-0.5">
                              <Mail className="w-3 h-3" />
                              <span>{student.email || 'No email registered'}</span>
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200 block">
                          {student.enrollmentNumber}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          Roll: {student.rollNumber || 'Not set'}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-semibold text-slate-800 dark:text-slate-200 block">
                          {className || 'Not Assigned'}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          Sec: {sectionName || 'Not Assigned'}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <p className="text-slate-700 dark:text-slate-300 font-medium">
                          {student.guardianName || 'N/A'}
                        </p>
                        <p className="text-[11px] text-slate-400 flex items-center space-x-1">
                          <Phone className="w-3 h-3" />
                          <span>{student.guardianPhone || 'N/A'}</span>
                        </p>
                      </td>
                      <td className="py-3 px-3 text-center">
                        <StatusBadge status={student.status || 'ACTIVE'} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end space-x-2">
                          <button
                            onClick={() => handleOpenEdit(student)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-slate-800 transition"
                            title="Edit Student"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setDeactivateStudentId(student.id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800 transition"
                            title="Deactivate Student"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Student Modal */}
      {(isAddModalOpen || isEditModalOpen) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 my-8 p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {isEditModalOpen ? 'Edit Student Profile' : 'Admit New Student'}
              </h3>
              <button
                onClick={() => { setIsAddModalOpen(false); setIsEditModalOpen(false); }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveStudent} className="space-y-4 mt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.fullName}
                    onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Enrollment Number * (Unique)
                  </label>
                  <input
                    type="text"
                    required
                    disabled={isEditModalOpen}
                    value={formData.enrollmentNumber}
                    onChange={(e) => setFormData({ ...formData, enrollmentNumber: e.target.value })}
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Class Roll Number
                  </label>
                  <input
                    type="text"
                    value={formData.rollNumber}
                    onChange={(e) => setFormData({ ...formData, rollNumber: e.target.value })}
                    placeholder="e.g. 1, 2, 14"
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Student Login Email
                  </label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="student@school.internal"
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Class *
                  </label>
                  <select
                    required
                    value={formData.currentClassId}
                    onChange={(e) => {
                      const newCls = e.target.value;
                      const cObj = classes.find(c => c.id === newCls);
                      setFormData({
                        ...formData,
                        currentClassId: newCls,
                        currentSectionId: cObj?.sectionsList[0]?.id || ''
                      });
                    }}
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">Select Class</option>
                    {classes.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Section
                  </label>
                  <select
                    value={formData.currentSectionId}
                    onChange={(e) => setFormData({ ...formData, currentSectionId: e.target.value })}
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">Select Section</option>
                    {availableSections.map(s => (
                      <option key={s.id} value={s.id}>Section {s.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Date of Birth
                  </label>
                  <input
                    type="date"
                    value={formData.dob}
                    onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Gender
                  </label>
                  <select
                    value={formData.gender}
                    onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Guardian Name
                  </label>
                  <input
                    type="text"
                    value={formData.guardianName}
                    onChange={(e) => setFormData({ ...formData, guardianName: e.target.value })}
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Guardian Phone
                  </label>
                  <input
                    type="text"
                    value={formData.guardianPhone}
                    onChange={(e) => setFormData({ ...formData, guardianPhone: e.target.value })}
                    className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Residential Address
                </label>
                <textarea
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  rows={2}
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Profile Photo
                </label>
                <PhotoUpload
                  currentPhotoUrl={formData.photoUrl}
                  currentPhotoPublicId={formData.photoPublicId}
                  onPhotoUpdate={(url, publicId) => setFormData(prev => ({ ...prev, photoUrl: url, photoPublicId: publicId }))}
                  userId=""
                  role="student"
                  size="medium"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => { setIsAddModalOpen(false); setIsEditModalOpen(false); }}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 rounded-lg shadow-xs"
                >
                  {isEditModalOpen ? 'Save Changes' : 'Complete Admission'}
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
  </div>
  );
}
