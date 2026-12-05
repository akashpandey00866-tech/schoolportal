import React, { useEffect, useState } from 'react';
import { Search, Eye, Plus, SlidersHorizontal, X } from 'lucide-react';
import api from '../../services/api';
import { formatCurrency, getStatusStyles } from '../../services/feeCalculation';

export default function StudentFees() {
  const [fees, setFees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sessions, setSessions] = useState([]);
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [feeStructures, setFeeStructures] = useState([]);
  const [sessionFilter, setSessionFilter] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState('');
  const [fromDateFilter, setFromDateFilter] = useState('');
  const [toDateFilter, setToDateFilter] = useState('');
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Assign Fee Structure Modal
  const [showAssign, setShowAssign] = useState(false);
  const [assignForm, setAssignForm] = useState({
    studentId: '',
    feeStructureId: '',
    sessionId: '',
    academicYear: '2025-2026',
    discountAmount: 0,
    scholarshipAmount: 0,
    dueDate: '',
    notes: '',
  });
  const [savingAssign, setSavingAssign] = useState(false);

  // Adjust Fee Modal
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [adjustForm, setAdjustForm] = useState({ discountAmount: 0, scholarshipAmount: 0, notes: '' });
  const [savingAdjust, setSavingAdjust] = useState(false);

  // Bulk Assign Fee Modal
  const [showBulkAssign, setShowBulkAssign] = useState(false);
  const [bulkAssignForm, setBulkAssignForm] = useState({
    assignmentType: 'class', // 'individual', 'class', 'section', 'multiple_sections'
    studentIds: [],
    feeStructureId: '',
    sessionId: '',
    academicYear: '2025-2026',
    discountAmount: 0,
    scholarshipAmount: 0,
    dueDate: '',
    notes: '',
    classId: '',
    sectionIds: []
  });
  const [savingBulkAssign, setSavingBulkAssign] = useState(false);
  const [bulkPreview, setBulkPreview] = useState(null);
  const [sections, setSections] = useState([]);

  const load = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (sessionFilter) params.set('sessionId', sessionFilter);
      if (classFilter) params.set('classId', classFilter);
      if (statusFilter) params.set('status', statusFilter);
      if (paymentMethodFilter) params.set('paymentMethod', paymentMethodFilter);
      if (fromDateFilter) params.set('fromDate', fromDateFilter);
      if (toDateFilter) params.set('toDate', toDateFilter);
      if (search) params.set('search', search);
      // Pagination
      params.set('page', currentPage);
      params.set('limit', pageSize);
      
      const [sfRes, seRes, clRes, stRes, fsRes] = await Promise.all([
        api.get(`/accounts/student-fees?${params}`),
        api.get('/sessions'),
        api.get('/classes'),
        api.get('/students').catch(() => ({ data: { data: [] } })),
        api.get('/accounts/fee-structures').catch(() => ({ data: { data: [] } })),
      ]);
      setFees(sfRes.data.data || []);
      const sesList = seRes.data.data || [];
      setSessions(sesList);
      setClasses(clRes.data.data || []);
      setStudents(stRes.data.data || []);
      setFeeStructures(fsRes.data.data || []);
      const activeSes = sesList.find((s) => s.isActive) || sesList[0];
      if (activeSes) {
        setAssignForm((f) => ({
          ...f,
          sessionId: f.sessionId || activeSes.id,
          academicYear: f.academicYear || activeSes.name,
        }));
      }
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionFilter, classFilter, statusFilter, paymentMethodFilter, fromDateFilter, toDateFilter, search]);

  const handleSearch = (e) => {
    e.preventDefault();
    load();
  };

  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    setSavingAssign(true);
    setError('');
    try {
      await api.post('/accounts/student-fees', {
        ...assignForm,
        discountAmount: Number(assignForm.discountAmount || 0),
        scholarshipAmount: Number(assignForm.scholarshipAmount || 0),
      });
      setShowAssign(false);
      load();
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    } finally {
      setSavingAssign(false);
    }
  };

  const openAdjust = (f) => {
    setAdjustTarget(f);
    setAdjustForm({
      discountAmount: f.discountAmount || 0,
      scholarshipAmount: f.scholarshipAmount || 0,
      notes: f.notes || '',
    });
  };

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    setSavingAdjust(true);
    setError('');
    try {
      await api.put(`/accounts/student-fees/${adjustTarget.id}`, {
        discountAmount: Number(adjustForm.discountAmount || 0),
        scholarshipAmount: Number(adjustForm.scholarshipAmount || 0),
        notes: adjustForm.notes,
      });
      setAdjustTarget(null);
      load();
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    } finally {
      setSavingAdjust(false);
    }
  };

  // Load sections for a class
  const loadSections = async (classId) => {
    try {
      const res = await api.get('/sections', { params: { classId } });
      setSections(res.data.data || []);
    } catch (e) {
      setSections([]);
    }
  };

  // Handle class change in bulk assign
  const handleBulkClassChange = (classId) => {
    setBulkAssignForm(f => ({ ...f, classId, sectionIds: [] }));
    if (classId) loadSections(classId);
    else setSections([]);
  };

  // Preview bulk assignment
  const handleBulkPreview = async () => {
    const { assignmentType, studentIds, feeStructureId, sessionId, classId, sectionIds } = bulkAssignForm;
    
    if (!feeStructureId || !sessionId) {
      setError('Fee Structure and Session are required for preview.');
      return;
    }
    
    if (assignmentType === 'individual' && studentIds.length === 0) {
      setError('Select at least one student for individual assignment.');
      return;
    }
    if (['class', 'section', 'multiple_sections'].includes(assignmentType) && !classId) {
      setError('Class is required for this assignment type.');
      return;
    }
    if (['section', 'multiple_sections'].includes(assignmentType) && sectionIds.length === 0) {
      setError('Select at least one section.');
      return;
    }

    try {
      setError('');
      const res = await api.post('/accounts/student-fees/preview', {
        ...bulkAssignForm,
        discountAmount: Number(bulkAssignForm.discountAmount || 0),
        scholarshipAmount: Number(bulkAssignForm.scholarshipAmount || 0),
      });
      if (res.data.success) {
        setBulkPreview(res.data.data);
      }
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    }
  };

  const handleBulkAssignSubmit = async (e) => {
    e.preventDefault();
    const { assignmentType, studentIds, feeStructureId, sessionId, classId, sectionIds } = bulkAssignForm;
    
    if (!feeStructureId || !sessionId) {
      setError('Fee Structure and Session are required.');
      return;
    }
    if (assignmentType === 'individual' && studentIds.length === 0) {
      setError('Select at least one student for individual assignment.');
      return;
    }
    if (['class', 'section', 'multiple_sections'].includes(assignmentType) && !classId) {
      setError('Class is required for this assignment type.');
      return;
    }
    if (['section', 'multiple_sections'].includes(assignmentType) && sectionIds.length === 0) {
      setError('Select at least one section.');
      return;
    }

    setSavingBulkAssign(true);
    setError('');
    try {
      const res = await api.post('/accounts/student-fees/bulk-assign', {
        ...bulkAssignForm,
        discountAmount: Number(bulkAssignForm.discountAmount || 0),
        scholarshipAmount: Number(bulkAssignForm.scholarshipAmount || 0),
      });
      if (res.data.success) {
        setShowBulkAssign(false);
        setBulkAssignForm({
          assignmentType: 'class',
          studentIds: [],
          feeStructureId: '',
          sessionId: '',
          academicYear: '2025-2026',
          discountAmount: 0,
          scholarshipAmount: 0,
          dueDate: '',
          notes: '',
          classId: '',
          sectionIds: []
        });
        setBulkPreview(null);
        load();
      } else {
        setError(res.data.message);
      }
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    } finally {
      setSavingBulkAssign(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Student Fee Management</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Assign fee structures, view balances, and manage concessions
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowAssign(true)}
            className="flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-medium"
          >
            <Plus className="w-4 h-4" /> Assign Fee to Student
          </button>
          <button
            onClick={() => { setShowBulkAssign(true); setBulkPreview(null); }}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium"
          >
            <Plus className="w-4 h-4" /> Bulk Assign
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 text-red-700 text-xs">
          {error}
        </div>
      )}

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
        <div className="flex flex-wrap gap-3 items-end">
          <form onSubmit={handleSearch} className="flex gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or enrollment..."
              className="w-48 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
            <button type="submit" className="p-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg">
              <Search className="w-4 h-4" />
            </button>
          </form>
          <select
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
          >
            <option value="">All Sessions</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
          >
            <option value="">All Classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
          >
            <option value="">All Status</option>
            {['PAID', 'PARTIAL', 'PENDING', 'OVERDUE'].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select
            value={paymentMethodFilter}
            onChange={(e) => setPaymentMethodFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
          >
            <option value="">All Payment Methods</option>
            {['cash', 'upi', 'bank_transfer', 'cheque', 'razorpay', 'other'].map((pm) => (
              <option key={pm} value={pm}>{pm.replace('_', ' ')}</option>
            ))}
          </select>
          <input
            type="date"
            value={fromDateFilter}
            onChange={(e) => setFromDateFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
            title="From Date"
          />
          <input
            type="date"
            value={toDateFilter}
            onChange={(e) => setToDateFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
            title="To Date"
          />
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSessionFilter('');
              setClassFilter('');
              setStatusFilter('');
              setPaymentMethodFilter('');
              setFromDateFilter('');
              setToDateFilter('');
              setCurrentPage(1);
              load();
            }}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Clear Filters
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading...</div>
        ) : fees.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">No student fee records found.</div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                  {['Student', 'Class / Section', 'Gross Total', 'Discount', 'Net Payable', 'Paid', 'Pending', 'Status', 'Actions'].map((h) => (
                    <th key={h} className="px-4 py-3 text-left font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {fees.map((f) => (
                  <tr key={f.id} className="border-b border-slate-50 dark:border-slate-800/50 hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-800 dark:text-slate-200">{f.studentName}</p>
                      <p className="text-[10px] text-slate-400">{f.studentEnrollment}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{f.classId} / {f.sectionId || '—'}</td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{formatCurrency(f.grossTotal)}</td>
                    <td className="px-4 py-3 text-amber-700 dark:text-amber-400">
                      {(f.discountAmount || 0) + (f.scholarshipAmount || 0) > 0
                        ? formatCurrency((f.discountAmount || 0) + (f.scholarshipAmount || 0))
                        : '—'}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{formatCurrency(f.netPayable)}</td>
                    <td className="px-4 py-3 text-emerald-700 dark:text-emerald-400 font-semibold">{formatCurrency(f.paidAmount)}</td>
                    <td className="px-4 py-3">
                      <span className={f.pendingBalance > 0 ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-400'}>
                        {formatCurrency(f.pendingBalance)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${getStatusStyles(f.status)}`}>
                        {f.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 flex items-center gap-1">
                      <button
                        onClick={() => setSelected(f)}
                        title="View Details"
                        className="p-1 rounded text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => openAdjust(f)}
                        title="Adjust Concession"
                        className="p-1 rounded text-teal-600 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950/40"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Pagination */}
          <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 dark:border-slate-800">
            <p className="text-xs text-slate-500">
              Showing {((currentPage - 1) * pageSize) + 1} to {Math.min(currentPage * pageSize, fees.length)} of {fees.length} records
            </p>
            <div className="flex items-center gap-2">
              <select
                value={pageSize}
                onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}
                className="px-2 py-1 text-xs border rounded"
              >
                <option value={10}>10 per page</option>
                <option value={20}>20 per page</option>
                <option value={50}>50 per page</option>
                <option value={100}>100 per page</option>
              </select>
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-3 py-1 text-xs border rounded disabled:opacity-50"
              >
                Previous
              </button>
              <span className="px-2 text-xs text-slate-600">
                Page {currentPage}
              </span>
              <button
                onClick={() => setCurrentPage(p => p + 1)}
                disabled={fees.length < pageSize}
                className="px-3 py-1 text-xs border rounded disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        </>)}
      </div>

      {/* Assign Fee Structure Modal */}
      {showAssign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-sm font-bold">Assign Fee Structure to Student</h2>
              <button onClick={() => setShowAssign(false)} aria-label="Close assign modal"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleAssignSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Student *</label>
                <select
                  required
                  value={assignForm.studentId}
                  onChange={(e) => setAssignForm((f) => ({ ...f, studentId: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border bg-white dark:bg-slate-800"
                >
                  <option value="">Select Student</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>{s.fullName} ({s.enrollmentNumber})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Fee Structure *</label>
                <select
                  required
                  value={assignForm.feeStructureId}
                  onChange={(e) => setAssignForm((f) => ({ ...f, feeStructureId: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border bg-white dark:bg-slate-800"
                >
                  <option value="">Select Fee Structure</option>
                  {feeStructures.map((fs) => (
                    <option key={fs.id} value={fs.id}>{fs.name} ({formatCurrency(fs.grossTotal)})</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Session *</label>
                  <select
                    required
                    value={assignForm.sessionId}
                    onChange={(e) => {
                      const s = sessions.find((x) => x.id === e.target.value);
                      setAssignForm((f) => ({ ...f, sessionId: e.target.value, academicYear: s?.name || f.academicYear }));
                    }}
                    className="w-full px-3 py-2 text-xs rounded-lg border bg-white dark:bg-slate-800"
                  >
                    <option value="">Select Session</option>
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Due Date</label>
                  <input
                    type="date"
                    value={assignForm.dueDate}
                    onChange={(e) => setAssignForm((f) => ({ ...f, dueDate: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-lg border bg-white dark:bg-slate-800"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Discount (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={assignForm.discountAmount}
                    onChange={(e) => setAssignForm((f) => ({ ...f, discountAmount: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-lg border bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Scholarship (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={assignForm.scholarshipAmount}
                    onChange={(e) => setAssignForm((f) => ({ ...f, scholarshipAmount: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-lg border bg-white dark:bg-slate-800"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAssign(false)} className="px-4 py-2 text-xs border rounded-lg">Cancel</button>
                <button type="submit" disabled={savingAssign} className="px-4 py-2 text-xs bg-teal-600 text-white rounded-lg disabled:opacity-50">
                  {savingAssign ? 'Assigning...' : 'Assign Fee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Adjust Discount Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-sm font-bold">Adjust Fee Concession — {adjustTarget.studentName}</h2>
              <button onClick={() => setAdjustTarget(null)} aria-label="Close adjustment modal"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleAdjustSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Discount Amount (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={adjustForm.discountAmount}
                  onChange={(e) => setAdjustForm((f) => ({ ...f, discountAmount: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Scholarship Amount (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={adjustForm.scholarshipAmount}
                  onChange={(e) => setAdjustForm((f) => ({ ...f, scholarshipAmount: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Notes</label>
                <textarea
                  value={adjustForm.notes}
                  onChange={(e) => setAdjustForm((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border bg-white dark:bg-slate-800"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAdjustTarget(null)} className="px-4 py-2 text-xs border rounded-lg">Cancel</button>
                <button type="submit" disabled={savingAdjust} className="px-4 py-2 text-xs bg-teal-600 text-white rounded-lg disabled:opacity-50">
                  {savingAdjust ? 'Saving...' : 'Save Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="bg-teal-600 px-5 py-4">
              <h2 className="text-sm font-bold text-white">Fee Details</h2>
              <p className="text-xs text-teal-100 mt-0.5">{selected.studentName} — {selected.studentEnrollment}</p>
            </div>
            <div className="p-5 space-y-3">
              {[
                ['Academic Year', selected.academicYear],
                ['Fee Structure', selected.feeStructureId],
                ['Tuition Fee', formatCurrency(selected.tuitionFee)],
                ['Admission Fee', formatCurrency(selected.admissionFee)],
                ['Examination Fee', formatCurrency(selected.examinationFee)],
                ['Transport Fee', formatCurrency(selected.transportFee)],
                ['Library Fee', formatCurrency(selected.libraryFee)],
                ['Miscellaneous', formatCurrency(selected.miscellaneousFee)],
                ['Gross Total', formatCurrency(selected.grossTotal)],
                ['Discount', formatCurrency(selected.discountAmount)],
                ['Scholarship', formatCurrency(selected.scholarshipAmount)],
                ['Net Payable', formatCurrency(selected.netPayable)],
                ['Amount Paid', formatCurrency(selected.paidAmount)],
                ['Pending Balance', formatCurrency(selected.pendingBalance)],
                ['Status', selected.status],
                ['Due Date', selected.dueDate || '—'],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                  <span className="text-xs text-slate-500 dark:text-slate-400">{label}</span>
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200">{value}</span>
                </div>
              ))}
            </div>
            <div className="px-5 pb-5">
              <button
                onClick={() => setSelected(null)}
                className="w-full py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
