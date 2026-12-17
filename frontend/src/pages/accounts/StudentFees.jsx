import React, { useEffect, useState } from 'react';
import { Search, Eye, Plus, SlidersHorizontal, X } from 'lucide-react';
import api from '../../services/api';
import { formatCurrency, getStatusStyles } from '../../services/feeCalculation';
import {
  PageHeader,
  Card,
  CardHeader,
  EmptyState,
  InlineError,
  Badge,
  Spinner,
} from '../../components/erp/ErpUI';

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
    sectionIds: [],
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
    setBulkAssignForm((f) => ({ ...f, classId, sectionIds: [] }));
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
          sectionIds: [],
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

  const getClassSectionLabel = (f) => {
    const classLabel = f.className || classes.find((c) => String(c.id) === String(f.classId))?.name;
    const sectionLabel = f.sectionName || sections.find((s) => String(s.id) === String(f.sectionId))?.name;
    if (!classLabel && !sectionLabel) return '&mdash;';
    return `${classLabel || '&mdash;'} / ${sectionLabel || '&mdash;'}`;
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        folio="01"
        eyebrow="Accounts &amp; Finance"
        title="Student Fee Management"
        description="Assign fee structures, view balances, and manage concessions"
        actions={
          <>
            <button
              onClick={() => setShowAssign(true)}
              className="erp-btn erp-btn-primary"
            >
              <Plus className="w-4 h-4" />
              <span>Assign Fee to Student</span>
            </button>
            <button
              onClick={() => {
                setShowBulkAssign(true);
                setBulkPreview(null);
              }}
              className="erp-btn erp-btn-ghost"
            >
              <Plus className="w-4 h-4" />
              <span>Bulk Assign</span>
            </button>
          </>
        }
      />

      {error && <InlineError>{error}</InlineError>}

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-wrap gap-3 items-end">
          <form onSubmit={handleSearch} className="flex gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or enrollment..."
              className="erp-input w-48"
            />
            <button type="submit" className="erp-btn erp-btn-primary">
              <Search className="w-4 h-4" />
            </button>
          </form>
          <select value={sessionFilter} onChange={(e) => setSessionFilter(e.target.value)} className="erp-input w-auto">
            <option value="">All Sessions</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="erp-input w-auto">
            <option value="">All Classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="erp-input w-auto">
            <option value="">All Status</option>
            {['PAID', 'PARTIAL', 'PENDING', 'OVERDUE'].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select value={paymentMethodFilter} onChange={(e) => setPaymentMethodFilter(e.target.value)} className="erp-input w-auto">
            <option value="">All Payment Methods</option>
            {['cash', 'upi', 'bank_transfer', 'cheque', 'razorpay', 'other'].map((pm) => (
              <option key={pm} value={pm}>
                {pm.replace('_', ' ')}
              </option>
            ))}
          </select>
          <input type="date" value={fromDateFilter} onChange={(e) => setFromDateFilter(e.target.value)} className="erp-input w-auto" title="From Date" />
          <input type="date" value={toDateFilter} onChange={(e) => setToDateFilter(e.target.value)} className="erp-input w-auto" title="To Date" />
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
            className="erp-btn erp-btn-ghost"
          >
            Clear Filters
          </button>
        </div>
      </Card>

      {/* Table */}
      <Card>
        {loading ? (
          <div className="p-8 text-center">
            <Spinner label="Loading..." />
          </div>
        ) : fees.length === 0 ? (
          <EmptyState title="No student fee records found" icon={Search} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="erp-table w-full">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Class / Section</th>
                    <th className="text-right">Gross Total</th>
                    <th className="text-right">Discount</th>
                    <th className="text-right">Net Payable</th>
                    <th className="text-right">Paid</th>
                    <th className="text-right">Pending</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {fees.map((f) => (
                    <tr key={f.id}>
                      <td>
                        <p className="font-medium" style={{ color: 'var(--e-ink)' }}>
                          {f.studentName}
                        </p>
                        <p className="text-[10px]" style={{ color: 'var(--e-ink-muted)' }}>
                          {f.studentEnrollment}
                        </p>
                      </td>
                      <td style={{ color: 'var(--e-ink-soft)' }}>
                        {getClassSectionLabel(f)}
                      </td>
                      <td className="text-right" style={{ color: 'var(--e-ink)' }}>
                        {formatCurrency(f.grossTotal)}
                      </td>
                      <td className="text-right" style={{ color: 'var(--e-warning)' }}>
                        {(f.discountAmount || 0) + (f.scholarshipAmount || 0) > 0
                          ? formatCurrency((f.discountAmount || 0) + (f.scholarshipAmount || 0))
                          : '&mdash;'}
                      </td>
                      <td className="text-right font-semibold" style={{ color: 'var(--e-ink)' }}>
                        {formatCurrency(f.netPayable)}
                      </td>
                      <td className="text-right font-semibold" style={{ color: 'var(--e-positive)' }}>
                        {formatCurrency(f.paidAmount)}
                      </td>
                      <td className="text-right">
                        <span
                          style={{
                            color: f.pendingBalance > 0 ? 'var(--e-negative)' : 'var(--e-ink-muted)',
                            fontWeight: f.pendingBalance > 0 ? 'bold' : 'normal',
                          }}
                        >
                          {formatCurrency(f.pendingBalance)}
                        </span>
                      </td>
                      <td>
                        <Badge tone={
                          f.status === 'PAID' ? 'positive' :
                          f.status === 'OVERDUE' ? 'negative' : 'warning'
                        }>
                          {f.status}
                        </Badge>
                      </td>
                      <td className="text-right">
                        <div className="flex items-center justify-end space-x-1">
                          <button
                            onClick={() => setSelected(f)}
                            className="erp-icon-btn"
                            title="View Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => openAdjust(f)}
                            className="erp-icon-btn"
                            style={{ color: 'var(--e-pine)' }}
                            title="Adjust Concession"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Pagination */}
            <div className="flex items-center justify-between px-4 py-3 border-t" style={{ borderColor: 'var(--e-rule)' }}>
              <p className="text-xs" style={{ color: 'var(--e-ink-muted)' }}>
                Showing {((currentPage - 1) * pageSize) + 1} to {Math.min(currentPage * pageSize, fees.length)} of {fees.length} records
              </p>
              <div className="flex items-center gap-2">
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="erp-input w-auto"
                >
                  <option value={10}>10 per page</option>
                  <option value={20}>20 per page</option>
                  <option value={50}>50 per page</option>
                  <option value={100}>100 per page</option>
                </select>
                <button
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="erp-btn erp-btn-ghost text-xs"
                >
                  Previous
                </button>
                <span className="px-2 text-xs" style={{ color: 'var(--e-ink-muted)' }}>
                  Page {currentPage}
                </span>
                <button
                  onClick={() => setCurrentPage((p) => p + 1)}
                  disabled={fees.length < pageSize}
                  className="erp-btn erp-btn-ghost text-xs"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </Card>

      {/* Assign Fee Structure Modal */}
      {showAssign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(10, 20, 16, 0.55)', backdropFilter: 'blur(3px)' }}>
          <div className="erp relative w-full max-w-md overflow-hidden rounded-xl border shadow-xl" style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }} role="dialog" aria-modal="true" aria-label="Assign Fee Structure to Student">
            <div className="flex items-center justify-between pb-3 border-b" style={{ borderColor: 'var(--e-rule)' }}>
              <h2 className="text-sm font-bold" style={{ color: 'var(--e-ink)' }}>Assign Fee Structure to Student</h2>
              <button onClick={() => setShowAssign(false)} className="erp-icon-btn" aria-label="Close assign modal"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleAssignSubmit} className="p-4 space-y-3">
              <div>
                <label className="erp-label" htmlFor="assign-student">Student <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                <select
                  id="assign-student"
                  required
                  value={assignForm.studentId}
                  onChange={(e) => setAssignForm((f) => ({ ...f, studentId: e.target.value }))}
                  className="erp-input"
                >
                  <option value="">Select Student</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.enrollmentNumber})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="erp-label" htmlFor="assign-fee-structure">Fee Structure <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                <select
                  id="assign-fee-structure"
                  required
                  value={assignForm.feeStructureId}
                  onChange={(e) => setAssignForm((f) => ({ ...f, feeStructureId: e.target.value }))}
                  className="erp-input"
                >
                  <option value="">Select Fee Structure</option>
                  {feeStructures.map((fs) => (
                    <option key={fs.id} value={fs.id}>
                      {fs.name} ({formatCurrency(fs.grossTotal)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="erp-label" htmlFor="assign-session">Session <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                  <select
                    id="assign-session"
                    required
                    value={assignForm.sessionId}
                    onChange={(e) => {
                      const s = sessions.find((x) => x.id === e.target.value);
                      setAssignForm((f) => ({ ...f, sessionId: e.target.value, academicYear: s?.name || f.academicYear }));
                    }}
                    className="erp-input"
                  >
                    <option value="">Select Session</option>
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="erp-label" htmlFor="assign-due-date">Due Date</label>
                  <input
                    type="date"
                    id="assign-due-date"
                    value={assignForm.dueDate}
                    onChange={(e) => setAssignForm((f) => ({ ...f, dueDate: e.target.value }))}
                    className="erp-input"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="erp-label" htmlFor="assign-discount">Discount (&minus;)</label>
                  <input
                    type="number"
                    id="assign-discount"
                    min="0"
                    value={assignForm.discountAmount}
                    onChange={(e) => setAssignForm((f) => ({ ...f, discountAmount: e.target.value }))}
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label" htmlFor="assign-scholarship">Scholarship (&minus;)</label>
                  <input
                    type="number"
                    id="assign-scholarship"
                    min="0"
                    value={assignForm.scholarshipAmount}
                    onChange={(e) => setAssignForm((f) => ({ ...f, scholarshipAmount: e.target.value }))}
                    className="erp-input"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--e-rule)' }}>
                <button type="button" onClick={() => setShowAssign(false)} className="erp-btn erp-btn-ghost">Cancel</button>
                <button type="submit" disabled={savingAssign} className="erp-btn erp-btn-primary">
                  {savingAssign ? 'Assigning...' : 'Assign Fee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Adjust Discount Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(10, 20, 16, 0.55)', backdropFilter: 'blur(3px)' }}>
          <div className="erp relative w-full max-w-md overflow-hidden rounded-xl border shadow-xl" style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }} role="dialog" aria-modal="true" aria-label={`Adjust Fee Concession - ${adjustTarget.studentName}`}>
            <div className="flex items-center justify-between pb-3 border-b" style={{ borderColor: 'var(--e-rule)' }}>
              <h2 className="text-sm font-bold" style={{ color: 'var(--e-ink)' }}>Adjust Fee Concession - {adjustTarget.studentName}</h2>
              <button onClick={() => setAdjustTarget(null)} className="erp-icon-btn" aria-label="Close adjustment modal"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleAdjustSubmit} className="p-4 space-y-3">
              <div>
                <label className="erp-label" htmlFor="adj-discount">Discount Amount (&minus;)</label>
                <input type="number" id="adj-discount" min="0" value={adjustForm.discountAmount} onChange={(e) => setAdjustForm((f) => ({ ...f, discountAmount: e.target.value }))} className="erp-input" />
              </div>
              <div>
                <label className="erp-label" htmlFor="adj-scholarship">Scholarship Amount (&minus;)</label>
                <input type="number" id="adj-scholarship" min="0" value={adjustForm.scholarshipAmount} onChange={(e) => setAdjustForm((f) => ({ ...f, scholarshipAmount: e.target.value }))} className="erp-input" />
              </div>
              <div>
                <label className="erp-label" htmlFor="adj-notes">Notes</label>
                <textarea id="adj-notes" value={adjustForm.notes} onChange={(e) => setAdjustForm((f) => ({ ...f, notes: e.target.value }))} className="erp-input resize-y" />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--e-rule)' }}>
                <button type="button" onClick={() => setAdjustTarget(null)} className="erp-btn erp-btn-ghost">Cancel</button>
                <button type="submit" disabled={savingAdjust} className="erp-btn erp-btn-primary">
                  {savingAdjust ? 'Saving...' : 'Save Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(10, 20, 16, 0.55)', backdropFilter: 'blur(3px)' }}>
          <div className="erp relative w-full max-w-md overflow-hidden rounded-xl border shadow-xl" style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }} role="dialog" aria-modal="true" aria-label={`Fee Details - ${selected.studentName}`}>
            <div className="flex items-center justify-between px-4 py-3 border-b" style={{ background: 'var(--e-pine)', color: 'var(--e-on-pine)', borderColor: 'var(--e-rule)' }}>
              <h2 className="text-sm font-bold">Fee Details</h2>
              <p className="text-xs">{selected.studentName} - {selected.studentEnrollment}</p>
              <button onClick={() => setSelected(null)} className="erp-icon-btn" aria-label="Close details"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-4 space-y-2">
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
                ['Due Date', selected.dueDate || '&mdash;'],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between py-1 border-b" style={{ borderColor: 'var(--e-rule)' }}>
                  <span className="text-xs" style={{ color: 'var(--e-ink-muted)' }}>{label}</span>
                  <span className="text-xs font-medium" style={{ color: 'var(--e-ink)' }}>{value}</span>
                </div>
              ))}
            </div>
            <div className="px-4 pb-4">
              <button onClick={() => setSelected(null)} className="erp-btn erp-btn-ghost w-full">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}