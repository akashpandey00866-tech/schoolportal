import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Search, CreditCard, Download, CheckCircle, AlertCircle, Filter, X, ChevronDown, Plus } from 'lucide-react';
import api from '../../services/api';
import { paymentDisplayStatus } from '../../services/paymentStatus.mjs';
import { downloadReceiptWithDetails } from '../../services/receiptActions';
import { useReceiptSchoolSettings } from '../../hooks/useReceiptSchoolSettings';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDateForDisplay, getPaymentMethodLabel, PAYMENT_METHOD_LABELS } from '../../services/feeCalculation';
import {
  PageHeader,
  Card,
  CardHeader,
  EmptyState,
  InlineError,
  Badge,
  Spinner,
} from '../../components/erp/ErpUI';

const PAYMENT_METHOD_OPTIONS = Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => ({ value, label }));
const PAYMENT_STATUS_OPTIONS = [
  { value: 'SUCCESSFUL', label: 'Successful' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'FAILED', label: 'Failed' },
];

const DATE_RANGE_OPTIONS = [
  { value: '', label: 'All Dates' },
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: 'month', label: 'This Month' },
  { value: 'custom', label: 'Custom Range' },
];

export default function FeeCollection() {
  const { user } = useAuth();
  const location = useLocation();
  const [step, setStep] = useState(1);
  const [studentSearch, setStudentSearch] = useState('');
  const [studentFees, setStudentFees] = useState([]);
  const [selectedFee, setSelectedFee] = useState(null);
  const [schoolSettings, setSchoolSettings] = useState({});
  const receiptSchoolSettings = useReceiptSchoolSettings(schoolSettings);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lastReceipt, setLastReceipt] = useState(null);
  const [error, setError] = useState('');

  // Filters
  const [filters, setFilters] = useState({
    sessionId: '',
    classId: '',
    sectionId: '',
    feeStructureId: '',
    paymentStatus: '',
    paymentMethod: '',
    dateRange: '',
    fromDate: '',
    toDate: '',
    search: '',
  });
  const [sessions, setSessions] = useState([]);
  const [classes, setClasses] = useState([]);
  const [sections, setSections] = useState([]);
  const [feeStructures, setFeeStructures] = useState([]);
  const [allPayments, setAllPayments] = useState([]);
  const [filteredPayments, setFilteredPayments] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [showFilters, setShowFilters] = useState(false);

  const [form, setForm] = useState({
    amount: '', paymentMethod: 'cash', paymentDate: new Date().toISOString().split('T')[0],
    transactionRef: '', remarks: ''
  });

  // Load reference data on mount
  useEffect(() => {
    const loadRefData = async () => {
      try {
        const [sessRes, clRes, fsRes, payRes, setRes] = await Promise.all([
          api.get('/sessions'),
          api.get('/classes'),
          api.get('/accounts/fee-structures'),
          api.get('/accounts/fee-payments?limit=1000'),
          api.get('/settings'),
        ]);
        setSessions(sessRes.data.data || []);
        setClasses(clRes.data.data || []);
        setFeeStructures(fsRes.data.data || []);
        setAllPayments(payRes.data.data || []);
        setFilteredPayments(payRes.data.data || []);
        setSchoolSettings(setRes.data.data || {});
      } catch (e) {
        console.error('Failed to load reference data:', e);
      }
    };
    loadRefData();
  }, []);

  // Load sections when class changes
  useEffect(() => {
    if (filters.classId) {
      api.get('/sections', { params: { classId: filters.classId } })
        .then(r => setSections(r.data.data || []))
        .catch(() => setSections([]));
    } else {
      setSections([]);
    }
  }, [filters.classId]);

  // Apply filters
  useEffect(() => {
    let result = [...allPayments];

    if (filters.sessionId) {
      result = result.filter(p => String(p.sessionId || '') === String(filters.sessionId));
    }
    if (filters.classId) {
      result = result.filter(p => String(p.classId || '') === String(filters.classId));
    }
    if (filters.sectionId) {
      result = result.filter(p => String(p.sectionId || '') === String(filters.sectionId));
    }
    if (filters.feeStructureId) {
      result = result.filter(p => String(p.studentFeeId || '') === String(filters.feeStructureId));
    }
    if (filters.paymentStatus) {
      result = result.filter(p => paymentDisplayStatus(p.status) === filters.paymentStatus);
    }
    if (filters.paymentMethod) {
      result = result.filter(p => p.paymentMethod === filters.paymentMethod);
    }
    if (filters.fromDate) {
      result = result.filter(p => p.paymentDate >= filters.fromDate);
    }
    if (filters.toDate) {
      result = result.filter(p => p.paymentDate <= filters.toDate);
    }
    if (filters.search) {
      const s = filters.search.toLowerCase();
      result = result.filter(p =>
        (p.studentName && p.studentName.toLowerCase().includes(s)) ||
        (p.studentEnrollment && p.studentEnrollment.toLowerCase().includes(s)) ||
        (p.receiptNumber && p.receiptNumber.toLowerCase().includes(s))
      );
    }

    // Date range quick filters
    if (filters.dateRange && filters.dateRange !== 'custom') {
      const today = new Date().toISOString().split('T')[0];
      let from = today;
      if (filters.dateRange === '7d') {
        from = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];
      } else if (filters.dateRange === '30d') {
        from = new Date(Date.now() - 30 * 86400000).toISOString().split('T')[0];
      } else if (filters.dateRange === 'month') {
        from = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0];
      }
      result = result.filter(p => p.paymentDate >= from && p.paymentDate <= today);
    }

    // Sort by payment date desc
    result.sort((a, b) => new Date(b.paymentDate || 0) - new Date(a.paymentDate || 0));

    setFilteredPayments(result);
    setCurrentPage(1);
  }, [allPayments, filters]);

  // Reset filters
  const resetFilters = () => {
    setFilters({
      sessionId: '', classId: '', sectionId: '', feeStructureId: '',
      paymentStatus: '', paymentMethod: '', dateRange: '', fromDate: '', toDate: '', search: ''
    });
  };

  // Load sections when class changes in filter
  const handleClassChange = (classId) => {
    setFilters(f => ({ ...f, classId, sectionId: '' }));
    if (classId) {
      api.get('/sections', { params: { classId } })
        .then(r => setSections(r.data.data || []))
        .catch(() => setSections([]));
    } else {
      setSections([]);
    }
  };

  // Quick date range handler
  const handleDateRangeChange = (range) => {
    setFilters(f => ({ ...f, dateRange: range, fromDate: '', toDate: '' }));
  };

  // Student search (step 1)
  const searchStudent = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.get(`/accounts/student-fees?search=${encodeURIComponent(studentSearch)}`);
      setStudentFees(res.data.data || []);
    } catch (e) { setError(e.response?.data?.message || e.message); }
    finally { setLoading(false); }
  };

  const selectFee = (fee) => {
    setSelectedFee(fee);
    setForm(f => ({ ...f, amount: fee.pendingBalance }));
    setStep(2);
  };

  const handlePayment = async (e) => {
    e.preventDefault();
    setError('');
    if (Number(form.amount) <= 0) { setError('Amount must be greater than 0.'); return; }
    if (Number(form.amount) > selectedFee.pendingBalance) { setError(`Amount cannot exceed pending balance of ${formatCurrency(selectedFee.pendingBalance)}.`); return; }

    setSubmitting(true);
    try {
      const res = await api.post('/accounts/fee-payments', {
        studentFeeId: selectedFee.id,
        studentId: selectedFee.studentId,
        amount: Number(form.amount),
        paymentMethod: form.paymentMethod,
        paymentDate: form.paymentDate,
        transactionRef: form.transactionRef,
        remarks: form.remarks
      });
      if (res.data.success) {
        setLastReceipt(res.data.data);
        setStep(4);
        // Refresh payments
        const payRes = await api.get('/accounts/fee-payments?limit=1000');
        setAllPayments(payRes.data.data || []);
      } else {
        setError(res.data.message);
      }
    } catch (e) { setError(e.response?.data?.message || e.message); }
    finally { setSubmitting(false); }
  };

  const reset = () => {
    setStep(1); setStudentSearch(''); setStudentFees([]); setSelectedFee(null);
    setLastReceipt(null); setError('');
    setForm({ amount: '', paymentMethod: 'cash', paymentDate: new Date().toISOString().split('T')[0], transactionRef: '', remarks: '' });
  };

  // Pagination
  const paginatedPayments = filteredPayments.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const totalPages = Math.ceil(filteredPayments.length / pageSize);

  // Render filter badge
  const hasActiveFilters = Object.values(filters).some(v => v !== '');

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        folio="01"
        eyebrow="Accounts &amp; Finance"
        title="Fee Collection"
        description="Collect student fee payments and generate receipts"
        actions={
          <>
            <button onClick={() => setShowFilters(!showFilters)} className="erp-btn erp-btn-ghost">
              <Filter className="w-3.5 h-3.5" />
              <span>Filters</span>
            </button>
            <button onClick={reset} className="erp-btn erp-btn-primary">
              <Plus className="w-3.5 h-3.5" />
              <span>New Payment</span>
            </button>
          </>
        }
      />

      {error && <InlineError>{error}</InlineError>}

      {/* Filters Panel */}
      {showFilters && (
        <Card className="p-4 space-y-4">
          <CardHeader
            title="Filters"
            actions={
              <button onClick={() => setShowFilters(false)} className="erp-icon-btn" aria-label="Close filters panel">
                <X className="w-4 h-4" />
              </button>
            }
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="erp-label" htmlFor="fee-session-filter">Academic Session</label>
              <select id="fee-session-filter" name="sessionId" value={filters.sessionId} onChange={e => setFilters(f => ({ ...f, sessionId: e.target.value }))} className="erp-input">
                <option value="">All Sessions</option>
                {sessions.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="erp-label" htmlFor="fee-class-filter">Class</label>
              <select id="fee-class-filter" name="classId" value={filters.classId} onChange={e => handleClassChange(e.target.value)} className="erp-input">
                <option value="">All Classes</option>
                {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="erp-label" htmlFor="fee-section-filter">Section</label>
              <select id="fee-section-filter" name="sectionId" value={filters.sectionId} onChange={e => setFilters(f => ({ ...f, sectionId: e.target.value }))} className="erp-input">
                <option value="">All Sections</option>
                {sections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="erp-label" htmlFor="fee-structure-filter">Fee Structure</label>
              <select id="fee-structure-filter" name="feeStructureId" value={filters.feeStructureId} onChange={e => setFilters(f => ({ ...f, feeStructureId: e.target.value }))} className="erp-input">
                <option value="">All Fee Structures</option>
                {feeStructures.map(fs => <option key={fs.id} value={fs.id}>{fs.name}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="erp-label" htmlFor="fee-payment-status-filter">Payment Status</label>
              <select id="fee-payment-status-filter" name="paymentStatus" value={filters.paymentStatus} onChange={e => setFilters(f => ({ ...f, paymentStatus: e.target.value }))} className="erp-input">
                <option value="">All Status</option>
                {PAYMENT_STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div>
              <label className="erp-label" htmlFor="fee-payment-method-filter">Payment Method</label>
              <select id="fee-payment-method-filter" name="paymentMethod" value={filters.paymentMethod} onChange={e => setFilters(f => ({ ...f, paymentMethod: e.target.value }))} className="erp-input">
                <option value="">All Methods</option>
                {PAYMENT_METHOD_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div>
              <label className="erp-label" htmlFor="fee-date-range-filter">Date Range</label>
              <select id="fee-date-range-filter" name="dateRange" value={filters.dateRange} onChange={e => handleDateRangeChange(e.target.value)} className="erp-input">
                {DATE_RANGE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div className="flex items-end gap-2">
              <button onClick={resetFilters} className="erp-btn erp-btn-ghost flex-1">
                <X className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {filters.dateRange === 'custom' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t" style={{ borderColor: 'var(--e-rule)' }}>
              <div>
                <label className="erp-label" htmlFor="fee-from-date">From Date</label>
                <input type="date" id="fee-from-date" name="fromDate" value={filters.fromDate} onChange={e => setFilters(f => ({ ...f, fromDate: e.target.value }))} className="erp-input" />
              </div>
              <div>
                <label className="erp-label" htmlFor="fee-to-date">To Date</label>
                <input type="date" id="fee-to-date" name="toDate" value={filters.toDate} onChange={e => setFilters(f => ({ ...f, toDate: e.target.value }))} className="erp-input" />
              </div>
            </div>
          )}

          <div className="pt-2 border-t" style={{ borderColor: 'var(--e-rule)' }}>
            <label className="erp-label" htmlFor="fee-search">Search (Name, Enrollment, Receipt)</label>
            <input type="text" id="fee-search" name="search" value={filters.search} onChange={e => setFilters(f => ({ ...f, search: e.target.value }))} placeholder="Search student name, enrollment, or receipt number..." className="erp-input" />
          </div>
        </Card>
      )}

      {/* Step 1: Search Student */}
      {step === 1 && (
        <Card className="p-5 space-y-4">
          <h2 className="erp-section-title">Step 1: Find Student</h2>
          <form onSubmit={searchStudent} className="flex gap-2">
            <input type="text" id="student-search" name="studentSearch" value={studentSearch} onChange={e => setStudentSearch(e.target.value)} required placeholder="Enter student name or enrollment number..." className="erp-input flex-1" />
            <button type="submit" disabled={loading} className="erp-btn erp-btn-primary">
              <Search className="w-3.5 h-3.5" />
              <span>{loading ? 'Searching...' : 'Search'}</span>
            </button>
          </form>
          {studentFees.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs" style={{ color: 'var(--e-ink-muted)' }}>{studentFees.length} result(s) found. Select a fee record:</p>
              {studentFees.map(f => (
                <button key={f.id} onClick={() => selectFee(f)} disabled={f.pendingBalance === 0} className="erp-card w-full p-3 text-left transition" style={{ borderColor: 'var(--e-rule)', background: 'var(--e-surface)' }}>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold" style={{ color: 'var(--e-ink)' }}>{f.studentName}</p>
                      <p className="text-[10px] mt-0.5" style={{ color: 'var(--e-ink-muted)' }}>{f.studentEnrollment} &bull; {f.academicYear} &bull; {f.className || '&mdash;'}{f.sectionName ? ` / ${f.sectionName}` : ''}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-bold" style={{ color: 'var(--e-negative)' }}>{formatCurrency(f.pendingBalance)} pending</p>
                      <p className="text-[10px]" style={{ color: 'var(--e-ink-muted)' }}>of {formatCurrency(f.netPayable)}</p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
          {studentFees.length === 0 && !loading && studentSearch && (
            <EmptyState title="No results found" icon={Search}>
              Try a different search term.
            </EmptyState>
          )}
        </Card>
      )}

      {/* Step 2: Fee Details */}
      {step === 2 && selectedFee && (
        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="erp-section-title mb-3">Step 2: Fee Details</h2>
            <div className="grid grid-cols-2 gap-y-2 gap-x-4">
              {[
                ['Student', selectedFee.studentName],
                ['Enrollment', selectedFee.studentEnrollment],
                ['Class', selectedFee.className || selectedFee.classId || '&mdash;'],
                ['Section', selectedFee.sectionName || '&mdash;'],
                ['Academic Year', selectedFee.academicYear],
                ['Total Fee', formatCurrency(selectedFee.netPayable)],
                ['Amount Paid', formatCurrency(selectedFee.paidAmount)],
                ['Pending Balance', formatCurrency(selectedFee.pendingBalance)],
                ['Status', selectedFee.status],
              ].map(([l, v]) => (
                <div key={l} className="flex flex-col">
                  <span className="text-[10px]" style={{ color: 'var(--e-ink-muted)' }}>{l}</span>
                  <span className="text-xs font-medium" style={{ color: 'var(--e-ink)' }}>{v}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="erp-section-title mb-4">Step 3: Payment Details</h2>
            <form onSubmit={handlePayment} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="erp-label" htmlFor="payment-amount">Amount (&minus;) <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                  <input type="number" id="payment-amount" value={form.amount} required min={1} max={selectedFee.pendingBalance} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} className="erp-input" />
                  <p className="text-[10px] mt-0.5" style={{ color: 'var(--e-ink-muted)' }}>Max: {formatCurrency(selectedFee.pendingBalance)}</p>
                </div>
                <div>
                  <label className="erp-label" htmlFor="payment-date">Payment Date <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                  <input type="date" id="payment-date" name="paymentDate" value={form.paymentDate} required onChange={e => setForm(f => ({ ...f, paymentDate: e.target.value }))} className="erp-input" />
                </div>
                <div>
                  <label className="erp-label" htmlFor="payment-method">Payment Method <span style={{ color: 'var(--e-negative)' }}>*</span></label>
                  <select id="payment-method" name="paymentMethod" value={form.paymentMethod} required onChange={e => setForm(f => ({ ...f, paymentMethod: e.target.value }))} className="erp-input">
                    {PAYMENT_METHOD_OPTIONS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="erp-label" htmlFor="transaction-ref">Transaction / Reference No</label>
                  <input type="text" id="transaction-ref" name="transactionRef" value={form.transactionRef} onChange={e => setForm(f => ({ ...f, transactionRef: e.target.value }))} placeholder="UTR / Cheque No / UPI Ref" className="erp-input" />
                </div>
                <div className="col-span-2">
                  <label className="erp-label" htmlFor="payment-remarks">Remarks</label>
                  <input type="text" id="payment-remarks" name="remarks" value={form.remarks} onChange={e => setForm(f => ({ ...f, remarks: e.target.value }))} placeholder="Optional remarks..." className="erp-input" />
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button type="submit" disabled={submitting} className="erp-btn erp-btn-primary">
                  <CreditCard className="w-4 h-4" />
                  <span>{submitting ? 'Processing...' : 'Process Payment'}</span>
                </button>
                <button type="button" onClick={() => setStep(1)} className="erp-btn erp-btn-ghost">Back</button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Step 4: Success */}
      {step === 4 && lastReceipt && (
        <Card className="p-8 text-center space-y-4" style={{ background: 'var(--e-positive-soft)', borderColor: 'var(--e-positive)' }}>
          <div className="w-16 h-16 mx-auto rounded-full flex items-center justify-center" style={{ background: 'var(--e-positive)', color: 'var(--e-on-pine)' }}>
            <CheckCircle className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-bold" style={{ color: 'var(--e-ink)' }}>Payment Successful!</h2>
          <p className="text-sm" style={{ color: 'var(--e-ink-soft)' }}>Receipt generated: <span className="font-semibold" style={{ color: 'var(--e-positive)' }}>{lastReceipt.receiptNumber}</span></p>
          <div className="grid grid-cols-2 gap-3 text-xs max-w-xs mx-auto">
            <div className="p-3 rounded-lg" style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }}>
              <p style={{ color: 'var(--e-ink-muted)' }}>Amount Paid</p>
              <p className="font-bold text-base" style={{ color: 'var(--e-positive)' }}>{formatCurrency(lastReceipt.amount)}</p>
            </div>
            <div className="p-3 rounded-lg" style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }}>
              <p style={{ color: 'var(--e-ink-muted)' }}>Remaining</p>
              <p className="font-bold text-base" style={{ color: lastReceipt.newPendingBalance > 0 ? 'var(--e-warning)' : 'var(--e-positive)' }}>
                {formatCurrency(lastReceipt.newPendingBalance)}
              </p>
            </div>
          </div>
          <div className="flex gap-3 justify-center pt-2">
            <button onClick={() => downloadReceiptWithDetails(lastReceipt, receiptSchoolSettings, user, selectedFee)} className="erp-btn erp-btn-primary">
              <Download className="w-3.5 h-3.5" />
              <span>Download Receipt</span>
            </button>
            <button onClick={reset} className="erp-btn erp-btn-ghost">New Payment</button>
          </div>
        </Card>
      )}

      {/* Payment History Table */}
      <Card>
        <CardHeader
          title={`Recent Payment History (${filteredPayments.length})`}
          actions={
            <label htmlFor="fee-page-size" className="sr-only">Items per page</label>
          }
        />
        <p className="px-4 pb-3 text-sm" style={{ color: 'var(--e-ink-muted)' }}>
          This view filters the latest 100 payments. For older payments and full search, open{' '}
          <Link className="underline" to={location.pathname.startsWith('/admin/') ? '/admin/accounts/receipts' : '/accounts/receipts'}>Fee Receipts</Link>.
        </p>
        <div className="overflow-x-auto">
          <table className="erp-table w-full">
            <thead>
              <tr>
                <th>Receipt #</th>
                <th>Transaction ID</th>
                <th>Gateway / Ref ID</th>
                <th>Date &amp; Time</th>
                <th>Student</th>
                <th>Class / Section</th>
                <th>Method</th>
                <th className="text-right">Amount</th>
                <th>Status</th>
                <th className="text-right">Receipt</th>
              </tr>
            </thead>
            <tbody>
              {filteredPayments.length === 0 && (
                <tr>
                  <td colSpan="10" className="text-center py-8">
                    <EmptyState title="No payment records found" icon={CreditCard} />
                  </td>
                </tr>
              )}
              {paginatedPayments.map((p) => {
                const paymentDateTime = p.paymentDate
                  ? new Date(p.paymentDate + 'T00:00:00').toLocaleString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                      year: 'numeric', month: 'short', day: 'numeric',
                      hour: '2-digit', minute: '2-digit', second: '2-digit',
                      hour12: true
                    })
                  : '&mdash;';
                const createdAtTime = p.createdAt
                  ? new Date(p.createdAt).toLocaleString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                      year: 'numeric', month: 'short', day: 'numeric',
                      hour: '2-digit', minute: '2-digit', second: '2-digit',
                      hour12: true
                    })
                  : null;
                const showCreatedAt = createdAtTime && createdAtTime !== paymentDateTime;

                const classLabel = p.className || classes.find(c => String(c.id) === String(p.classId))?.name;
                const sectionLabel = p.sectionName || sections.find(s => String(s.id) === String(p.sectionId))?.name;

                return (
                  <tr key={p.id}>
                    <td className="font-mono font-semibold">{p.receiptNumber || '&mdash;'}</td>
                    <td className="font-mono" style={{ color: 'var(--e-ink-muted)' }}>{p.transactionId || '&mdash;'}</td>
                    <td className="font-mono" style={{ color: 'var(--e-ink-muted)' }}>{p.razorpayPaymentId || p.transactionRef || '&mdash;'}</td>
                    <td>
                      <div className="text-xs font-mono">{paymentDateTime}</div>
                      {showCreatedAt && (
                        <div className="text-[10px]" style={{ color: 'var(--e-ink-muted)' }}>Order Created: {createdAtTime}</div>
                      )}
                    </td>
                    <td>
                      <p className="font-medium" style={{ color: 'var(--e-ink)' }}>{p.studentName}</p>
                      <p className="text-[10px]" style={{ color: 'var(--e-ink-muted)' }}>{p.studentEnrollment}</p>
                    </td>
                    <td style={{ color: 'var(--e-ink-soft)' }}>
                      {(() => {
                        if (!classLabel && !sectionLabel) return '&mdash;';
                        return `${classLabel || '&mdash;'} / ${sectionLabel || '&mdash;'}`;
                      })()}
                    </td>
                    <td className="capitalize">{getPaymentMethodLabel(p.paymentMethod)}</td>
                    <td className="text-right font-semibold">{formatCurrency(p.amount)}</td>
                    <td>
                      <Badge tone={
                        p.status === 'COMPLETED' ? 'positive' :
                        p.status === 'FAILED' ? 'negative' : 'warning'
                      }>
                        {paymentDisplayStatus(p.status)}
                      </Badge>
                    </td>
                    <td className="text-right">
                      {p.status === 'COMPLETED' ? (
                        <button onClick={() => downloadReceiptWithDetails(p, receiptSchoolSettings, user)} className="erp-btn erp-btn-ghost text-xs">
                          <Download className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </button>
                      ) : (
                        <span style={{ color: 'var(--e-ink-muted)' }}>&mdash;</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="flex items-center justify-between px-4 py-3 border-t" style={{ borderColor: 'var(--e-rule)' }}>
            <p className="text-xs" style={{ color: 'var(--e-ink-muted)' }}>
              Showing {((currentPage - 1) * pageSize) + 1} to {Math.min(currentPage * pageSize, filteredPayments.length)} of {filteredPayments.length} records
            </p>
            <div className="flex items-center gap-2">
              <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="erp-btn erp-btn-ghost text-xs">Previous</button>
              <span className="px-2 text-xs" style={{ color: 'var(--e-ink-muted)' }}>Page {currentPage} of {totalPages || 1}</span>
              <button onClick={() => setCurrentPage(p => p + 1)} disabled={currentPage >= totalPages} className="erp-btn erp-btn-ghost text-xs">Next</button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
