import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import ConfirmationModal from '../../components/ConfirmationModal';
import { Building2, Plus, Edit2, Trash2, X, Users, DoorOpen } from 'lucide-react';

export default function ClassesManagement() {
  const [classes, setClasses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Modals
  const [isAddClassModalOpen, setIsAddClassModalOpen] = useState(false);
  const [isAddSectionModalOpen, setIsAddSectionModalOpen] = useState(false);
  const [targetClass, setTargetClass] = useState(null);

  // Forms
  const [className, setClassName] = useState('');
  const [gradeLevel, setGradeLevel] = useState('10');
  const [defaultSection, setDefaultSection] = useState('A');

  const [sectionName, setSectionName] = useState('');
  const [roomNumber, setRoomNumber] = useState('101');
  const [classTeacherId, setClassTeacherId] = useState('');

  const fetchData = async () => {
    try {
      setLoading(true);
      const [clsRes, teaRes] = await Promise.all([
        api.get('/classes'),
        api.get('/teachers')
      ]);
      if (clsRes.data.success) setClasses(clsRes.data.data);
      if (teaRes.data.success) setTeachers(teaRes.data.data);
    } catch (err) {
      setError('Failed to fetch classes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreateClass = async (e) => {
    e.preventDefault();
    try {
      await api.post('/classes', {
        name: className,
        gradeLevel: Number(gradeLevel),
        defaultSection
      });
      setIsAddClassModalOpen(false);
      setClassName('');
      fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to create class.');
    }
  };

  const handleOpenAddSection = (cls) => {
    setTargetClass(cls);
    setSectionName('');
    setRoomNumber('101');
    setClassTeacherId('');
    setIsAddSectionModalOpen(true);
  };

  const handleCreateSection = async (e) => {
    e.preventDefault();
    if (!targetClass) return;
    try {
      await api.post(`/classes/${targetClass.id}/sections`, {
        name: sectionName,
        roomNumber,
        classTeacherId: classTeacherId || null
      });
      setIsAddSectionModalOpen(false);
      fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to add section.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center space-x-2">
            <Building2 className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            <span>Class & Section Management</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Configure grades, cohorts, sections, rooms, and assigned class teachers
          </p>
        </div>

        <button
          onClick={() => {
            setClassName('');
            setGradeLevel('10');
            setDefaultSection('A');
            setIsAddClassModalOpen(true);
          }}
          className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition"
        >
          <Plus className="w-4 h-4" />
          <span>Create New Class</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 text-xs text-rose-700">{error}</div>
      )}

      {/* Classes Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {loading ? (
          <div className="col-span-full text-center py-10 text-slate-400">Loading classes...</div>
        ) : classes.length === 0 ? (
          <div className="col-span-full text-center py-10 text-slate-400">No classes configured.</div>
        ) : (
          classes.map((cls) => (
            <div
              key={cls.id}
              className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2.5">
                    <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold text-sm">
                      {cls.gradeLevel || 'C'}
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                        {cls.name}
                      </h3>
                      <span className="text-[11px] text-slate-400">Grade Level {cls.gradeLevel}</span>
                    </div>
                  </div>

                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                    Active
                  </span>
                </div>

                {/* Sections List */}
                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                      Assigned Sections:
                    </p>
                    <button
                      onClick={() => handleOpenAddSection(cls)}
                      className="text-[11px] text-indigo-600 dark:text-indigo-400 font-bold hover:underline inline-flex items-center space-x-0.5"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Section</span>
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {(cls.sectionsList || []).length === 0 ? (
                      <p className="text-xs text-slate-400 italic">No sections created yet.</p>
                    ) : (
                      (cls.sectionsList || []).map((sec) => {
                        return (
                          <div
                            key={sec.id}
                            className="flex items-center justify-between flex-wrap gap-2 p-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800 text-xs"
                          >
                            <div className="flex items-center space-x-2">
                              <span className="w-6 h-6 rounded bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-bold text-xs">
                                {sec.name}
                              </span>
                              <div>
                                <span className="font-semibold text-slate-800 dark:text-slate-200">
                                  Section {sec.name}
                                </span>
                                <span className="text-[10px] text-slate-400 ml-2">
                                  Room {sec.roomNumber || 'TBD'}
                                </span>
                              </div>
                            </div>

                            <ClassTeacherEditor cls={cls} sec={sec} teachers={teachers} refresh={fetchData}/>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Add Class Modal */}
      {isAddClassModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Create Academic Class
              </h3>
              <button onClick={() => setIsAddClassModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateClass} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Class Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Class 10"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Grade Level (Number)
                </label>
                <input
                  type="number"
                  required
                  value={gradeLevel}
                  onChange={(e) => setGradeLevel(e.target.value)}
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Default Initial Section
                </label>
                <input
                  type="text"
                  value={defaultSection}
                  onChange={(e) => setDefaultSection(e.target.value)}
                  placeholder="e.g. A"
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 uppercase"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddClassModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 rounded-lg shadow-xs"
                >
                  Create Class
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Section Modal */}
      {isAddSectionModalOpen && targetClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Add Section to {targetClass.name}
              </h3>
              <button onClick={() => setIsAddSectionModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSection} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Section Name * (e.g. B, C, Science)
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. B"
                  value={sectionName}
                  onChange={(e) => setSectionName(e.target.value)}
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 uppercase"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Class Room Number
                </label>
                <input
                  type="text"
                  placeholder="e.g. 102"
                  value={roomNumber}
                  onChange={(e) => setRoomNumber(e.target.value)}
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Assign Class Teacher
                </label>
                <select
                  value={classTeacherId}
                  onChange={(e) => setClassTeacherId(e.target.value)}
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">None (Unassigned)</option>
                  {teachers.filter(t=>t.status==="active").map(t => (
                    <option key={t.id} value={t.id}>{t.fullName} ({t.employeeCode})</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddSectionModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 rounded-lg shadow-xs"
                >
                  Save Section
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function ClassTeacherEditor({cls,sec,teachers,refresh}) {
  const [editing,setEditing]=useState(false);
  const [value,setValue]=useState('');
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const current=teachers.find(t=>t.id===sec.classTeacherId);
  async function save() {
    setSaving(true);
    setError('');
    try {
      await api.patch('/classes/'+cls.id+'/sections/'+sec.id,{classTeacherId:value || null});
      setEditing(false);
      await refresh();
    } catch(err) {
      setError(err.response?.data?.message || 'Could not update class teacher.');
    } finally {setSaving(false);}
  }
  if (!editing) return <button className="text-sm underline min-h-11" onClick={()=>{
    setValue(sec.classTeacherId || '');setError('');setEditing(true);
  }}>{current?.fullName || (sec.classTeacherId?'Unavailable teacher':'Unassigned')} / Edit teacher</button>;
  return <div className="w-full grid gap-2">
    <label>Class teacher for {cls.name} / {sec.name}
      <select className="block w-full min-h-11 rounded-lg border" value={value} disabled={saving} onChange={e=>setValue(e.target.value)}>
        <option value="">Unassigned</option>
        {teachers.filter(t=>t.status==='active' || t===current).map(t=><option key={t.id} disabled={t.status!=='active'} value={t.id}>{t.fullName} ({t.employeeCode})</option>)}
      </select>
    </label>
    <div className="flex gap-4">
      <button className="font-bold min-h-11" disabled={saving || value===(sec.classTeacherId || '')} onClick={save}>Save teacher</button>
      <button disabled={saving} onClick={()=>setEditing(false)}>Cancel</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </div>;
}
