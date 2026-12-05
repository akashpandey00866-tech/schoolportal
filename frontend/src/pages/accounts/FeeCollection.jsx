import React, { useEffect, useState } from 'react';
import { Search, CreditCard, Download, CheckCircle, AlertCircle, Filter, X, ChevronDown } from 'lucide-react';
import api from '../../services/api';
import { downloadReceiptPDF } from '../../services/receiptPdfService';
import { formatCurrency, formatDateForDisplay, getPaymentMethodLabel, PAYMENT_METHOD_LABELS } from '../../services/feeCalculation';

const PAYMENT_METHOD_OPTIONS = Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => ({ value, label }));
const PAYMENT_STATUS_OPTIONS = [
  { value: 'PAID', label: 'Paid' },
  { value: 'PARTIAL', label: 'Partial' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'OVERDUE', label: 'Overdue' },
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
  const [step, setStep] = useState(1);
  const [studentSearch, setStudentSearch] = useState('');
  const [studentFees, setStudentFees] = useState([]);
  const [selectedFee, setSelectedFee] = useState(null);
  const [schoolSettings, setSchoolSettings] = useState({});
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
      // Map fee status to payment status logic
      if (filters.paymentStatus === 'PAID') {
        result = result.filter(p => p.status === 'COMPLETED');
      } else if (filters.paymentStatus === 'FAILED') {
        result = result.filter(p => p.status === 'FAILED');
      } else {
        // For fee-based statuses, we'd need student fee data
        // For now, filter by payment status
        result = result.filter(p => p.status === filters.paymentStatus);
      }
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
    if (range === 'custom') {
      // Keep custom dates
    }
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Fee Collection</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">Collect student fee payments and generate receipts</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowFilters(!showFilters)} className="px-3 py-1.5 bg-slate-600 hover:bg-slate-700 text-white rounded text-xs font-medium flex items-center gap-1">
            <Filter className="w-3.5 h-3.5" /> Filters
          </button>
          <button onClick={reset} className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded text-xs font-medium">New Payment</button>
        </div>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 text-red-700 text-xs">{error}</div>}

      {/* Filters Panel */}
      {showFilters && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Filters</h2>
            <button onClick={() => setShowFilters(false)} className="p-1 text-slate-400 hover:text-slate-600" aria-label="Close filters panel"><X className="w-4 h-4" /></button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="fee-session-filter">Academic Session</label>
              <select id="fee-session-filter" name="sessionId" value={filters.sessionId} onChange={e => setFilters(f => ({ ...f, sessionId: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                <option value="">All Sessions</option>
                {sessions.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="fee-class-filter">Class</label>
              <select id="fee-class-filter" name="classId" value={filters.classId} onChange={e => handleClassChange(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                <option value="">All Classes</option>
                {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="fee-section-filter">Section</label>
              <select id="fee-section-filter" name="sectionId" value={filters.sectionId} onChange={e => setFilters(f => ({ ...f, sectionId: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                <option value="">All Sections</option>
                {sections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="fee-structure-filter">Fee Structure</label>
              <select id="fee-structure-filter" name="feeStructureId" value={filters.feeStructureId} onChange={e => setFilters(f => ({ ...f, feeStructureId: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                <option value="">All Fee Structures</option>
                {feeStructures.map(fs => <option key={fs.id} value={fs.id}>{fs.name}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="fee-payment-status-filter">Payment Status</label>
              <select id="fee-payment-status-filter" name="paymentStatus" value={filters.paymentStatus} onChange={e => setFilters(f => ({ ...f, paymentStatus: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                <option value="">All Status</option>
                {PAYMENT_STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="fee-payment-method-filter">Payment Method</label>
              <select id="fee-payment-method-filter" name="paymentMethod" value={filters.paymentMethod} onChange={e => setFilters(f => ({ ...f, paymentMethod: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                <option value="">All Methods</option>
                {PAYMENT_METHOD_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="fee-date-range-filter">Date Range</label>
              <select id="fee-date-range-filter" name="dateRange" value={filters.dateRange} onChange={e => handleDateRangeChange(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                {DATE_RANGE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div className="flex items-end gap-2">
              <button onClick={resetFilters} className="flex-1 px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1">
                <X className="w-3.5 h-3.5" /> Reset
              </button>
            </div>
          </div>

          {filters.dateRange === 'custom' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="fee-from-date">From Date</label>
                <input type="date" id="fee-from-date" name="fromDate" value={filters.fromDate} onChange={e => setFilters(f => ({ ...f, fromDate: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="fee-to-date">To Date</label>
                <input type="date" id="fee-to-date" name="toDate" value={filters.toDate} onChange={e => setFilters(f => ({ ...f, toDate: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="fee-search">Search (Name, Enrollment, Receipt)</label>
            <input type="text" id="fee-search" name="search" value={filters.search} onChange={e => setFilters(f => ({ ...f, search: e.target.value }))}
              placeholder="Search student name, enrollment, or receipt number..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
        </div>
      )}

      {/* Step 1: Search Student */}
      {step === 1 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Step 1: Find Student</h2>
          <form onSubmit={searchStudent} className="flex gap-2">
            <input type="text" id="student-search" name="studentSearch" value={studentSearch} onChange={e => setStudentSearch(e.target.value)}
              required placeholder="Enter student name or enrollment number..."
              className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
            <button type="submit" disabled={loading}
              className="flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-medium disabled:opacity-50">
              <Search className="w-3.5 h-3.5" /> {loading ? 'Searching...' : 'Search'}
            </button>
          </form>
          {studentFees.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs text-slate-500">{studentFees.length} result(s) found. Select a fee record:</p>
              {studentFees.map(f => (
                <button key={f.id} onClick={() => selectFee(f)}
                  disabled={f.pendingBalance === 0}
                  className={`w-full p-3 rounded-lg border text-left transition ${f.pendingBalance === 0 ? 'border-slate-100 dark:border-slate-800 opacity-50 cursor-not-allowed' : 'border-teal-200 dark:border-teal-800 hover:bg-teal-50 dark:hover:bg-teal-950/30 cursor-pointer'}`}>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">{f.studentName}</p>
                    <p className="text-[10px] text-slate-400">{f.studentEnrollment} • {f.academicYear} • {f.classId}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-bold text-rose-600 dark:text-rose-400">{formatCurrency(f.pendingBalance)} pending</p>
                    <p className="text-[10px] text-slate-400">of {formatCurrency(f.netPayable)}</p>
                  </div>
                </div>
              </button>
            ))}
          </div>
          )}
          {studentFees.length === 0 && !loading && studentSearch && (
            <p className="text-xs text-slate-400 text-center py-4">No results found. Try a different search term.</p>
          )}
        </div>
      )}

      {/* Step 2: Fee Details */}
      {step === 2 && selectedFee && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-3">Step 2: Fee Details</h2>
            <div className="grid grid-cols-2 gap-y-2 gap-x-4">
              {[
                ['Student', selectedFee.studentName],
                ['Enrollment', selectedFee.studentEnrollment],
                ['Class', selectedFee.classId],
                ['Academic Year', selectedFee.academicYear],
                ['Total Fee', formatCurrency(selectedFee.netPayable)],
                ['Amount Paid', formatCurrency(selectedFee.paidAmount)],
                ['Pending Balance', formatCurrency(selectedFee.pendingBalance)],
                ['Status', selectedFee.status],
              ].map(([l, v]) => (
                <div key={l} className="flex flex-col">
                  <span className="text-[10px] text-slate-400">{l}</span>
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200">{v}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-4">Step 3: Payment Details</h2>
            <form onSubmit={handlePayment} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Amount (₹) *</label>
                  <input type="number" value={form.amount} required min={1} max={selectedFee.pendingBalance}
                    onChange={e => setForm(f => ({ ...f, amount: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
                  <p className="text-[10px] text-slate-400 mt-0.5">Max: {formatCurrency(selectedFee.pendingBalance)}</p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="payment-date">Payment Date *</label>
                  <input type="date" id="payment-date" name="paymentDate" value={form.paymentDate} required
                    onChange={e => setForm(f => ({ ...f, paymentDate: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="payment-method">Payment Method *</label>
                  <select id="payment-method" name="paymentMethod" value={form.paymentMethod} required onChange={e => setForm(f => ({ ...f, paymentMethod: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500">
                    {PAYMENT_METHOD_OPTIONS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="transaction-ref">Transaction / Reference No</label>
                  <input type="text" id="transaction-ref" name="transactionRef" value={form.transactionRef} onChange={e => setForm(f => ({ ...f, transactionRef: e.target.value }))}
                    placeholder="UTR / Cheque No / UPI Ref"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1" htmlFor="payment-remarks">Remarks</label>
                  <input type="text" id="payment-remarks" name="remarks" value={form.remarks} onChange={e => setForm(f => ({ ...f, remarks: e.target.value }))}
                    placeholder="Optional remarks..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button type="submit" disabled={submitting}
                  className="flex items-center gap-2 px-5 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold disabled:opacity-50">
                  <CreditCard className="w-4 h-4" />
                  {submitting ? 'Processing...' : 'Process Payment'}
                </button>
                <button type="button" onClick={() => setStep(1)}
                  className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-lg text-xs hover:bg-slate-50 dark:hover:bg-slate-800">
                  Back
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Step 4: Success */}
      {step === 4 && lastReceipt && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
          <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-950/40 rounded-full flex items-center justify-center mx-auto">
            <CheckCircle className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Payment Successful!</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">Receipt generated: <span className="font-semibold text-teal-700 dark:text-teal-400">{lastReceipt.receiptNumber}</span></p>
          <div className="grid grid-cols-2 gap-3 text-xs max-w-xs mx-auto">
            <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-3">
              <p className="text-slate-400">Amount Paid</p>
              <p className="font-bold text-emerald-700 dark:text-emerald-400 text-base">{formatCurrency(lastReceipt.amount)}</p>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-3">
              <p className="text-slate-400">Remaining</p>
              <p className={`font-bold text-base ${lastReceipt.newPendingBalance > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                {formatCurrency(lastReceipt.newPendingBalance)}
              </p>
            </div>
          </div>
          <div className="flex gap-3 justify-center pt-2">
            <button onClick={() => downloadReceiptPDF(lastReceipt, schoolSettings, null)}
              className="flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-medium">
              <Download className="w-3.5 h-3.5" /> Download Receipt
            </button>
            <button onClick={reset}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-lg text-xs hover:bg-slate-50 dark:hover:bg-slate-800">
              New Payment
            </button>
          </div>
        </div>
      )}

      {/* Payment History Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Payment History ({filteredPayments.length})</h2>
          <div className="flex items-center gap-2">
            <label htmlFor="fee-page-size" className="sr-only">Items per page</label>
            <select id="fee-page-size" name="pageSize" value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}
              className="px-2 py-1 text-xs border rounded">
              <option value={10}>10 per page</option>
              <option value={20}>20 per page</option>
              <option value={50}>50 per page</option>
              <option value={100}>100 per page</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 uppercase text-[10px] border-b border-slate-100 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 text-left">Receipt #</th>
                <th className="px-4 py-3 text-left">Transaction ID</th>
                <th className="px-4 py-3 text-left">Gateway / Ref ID</th>
                <th className="px-4 py-3 text-left">Date & Time</th>
                <th className="px-4 py-3 text-left">Student</th>
                <th className="px-4 py-3 text-left">Class / Section</th>
                <th className="px-4 py-3 text-left">Method</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredPayments.length === 0 && (
                  <tr>
                    <td colSpan="10" className="px-4 py-8 text-center text-slate-400">No payment records found matching the current filters.</td>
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
                    : '—';
                  const createdAtTime = p.createdAt
                    ? new Date(p.createdAt).toLocaleString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                        year: 'numeric', month: 'short', day: 'numeric',
                        hour: '2-digit', minute: '2-digit', second: '2-digit',
                        hour12: true
                      })
                    : null;
                  const showCreatedAt = createdAtTime && createdAtTime !== paymentDateTime;

                  return (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono font-semibold">{p.receiptNumber || '—'}</td>
                      <td className="px-4 py-3 font-mono text-slate-500">{p.transactionId || '—'}</td>
                      <td className="px-4 py-3 font-mono text-slate-500">{p.razorpayPaymentId || p.transactionRef || '—'}</td>
                      <td className="px-4 py-3">
                        <div className="text-xs font-mono">{paymentDateTime}</div>
                        {showCreatedAt && (
                          <div className="text-[10px] text-slate-400">Order Created: {createdAtTime}</div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800 dark:text-slate-200">{p.studentName}</p>
                        <p className="text-[10px] text-slate-400">{p.studentEnrollment}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{p.classId ? `${p.classId} / ${p.sectionId || '—'}` : '—'}</td>
                      <td className="px-4 py-3 capitalize">{getPaymentMethodLabel(p.paymentMethod)}</td>
                      <td className="px-4 py-3 text-right font-semibold">{formatCurrency(p.amount)}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${p.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400' : p.status === 'FAILED' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'}`}>
                          {p.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {p.status === 'COMPLETED' ? (
                          <button
                            onClick={() => downloadReceiptPDF(p, schoolSettings, null)}
                            className="inline-flex items-center gap-1 text-indigo-600 hover:underline font-medium"
                          >
                            <Download className="w-3.5 h-3.5" /> PDF
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs text-slate-500">
                Showing {((currentPage - 1) * pageSize) + 1} to {Math.min(currentPage * pageSize, filteredPayments.length)} of {filteredPayments.length} records
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="px-3 py-1 text-xs border rounded disabled:opacity-50"
                >
                  Previous
                </button>
                <span className="px-2 text-xs text-slate-600">
                  Page {currentPage} of {totalPages || 1}
                </span>
                <button
                  onClick={() => setCurrentPage(p => p + 1)}
                  disabled={currentPage >= totalPages}
                  className="px-3 py-1 text-xs border rounded disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
  );
}