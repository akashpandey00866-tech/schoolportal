import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Calendar, Download, Filter, X } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import LoadingSpinner from '../../components/LoadingSpinner.jsx';
import { formatCurrency } from '../../services/feeCalculation';

const ALL_REPORT_TYPES = [
  { value: 'fee_collection_summary', label: 'Fee Collection Summary' },
  { value: 'daily_collection', label: 'Daily Collection' },
  { value: 'monthly_collection', label: 'Monthly Collection' },
  { value: 'class_wise_collection', label: 'Class-wise Collection' },
  { value: 'payment_mode_breakdown', label: 'Payment Mode Breakdown' },
  { value: 'outstanding_fees', label: 'Outstanding / Pending Fees' },
  { value: 'student_fee_status', label: 'Student Fee Status' },
  { value: 'discount_scholarship', label: 'Discount & Scholarship' },
  { value: 'expense_summary', label: 'Expense Summary' },
  { value: 'salary_summary', label: 'Salary Summary', restrictedFromStaff: true },
  { value: 'income_vs_expense', label: 'Income vs Expense' },
];

export default function Reports() {
  const [searchParams] = useSearchParams();
  const initialType = searchParams.get('type') || 'fee_collection_summary';
  const { user } = useAuth();
  const isStaff = user?.role === 'accounts_staff';
  const reportTypes = ALL_REPORT_TYPES.filter((rt) => !(isStaff && rt.restrictedFromStaff));

  const [columns, setColumns] = useState([]);
  const [rows, setRows] = useState([]);
  const [summaryCards, setSummaryCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ from: '', to: '', type: initialType, sessionId: '', classId: '', category: '', financialYear: '' });
  const [exporting, setExporting] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [classes, setClasses] = useState([]);
  const [categories, setCategories] = useState([]);

  const normalizeReportView = (type, data) => {
    switch (type) {
      case 'fee_collection_summary':
      case 'daily_collection':
        return {
          cards: [
            { label: 'Total Collected', value: formatCurrency(data.totalAmount ?? data.total ?? 0) },
            { label: 'Transactions', value: data.count ?? (data.payments || []).length },
          ],
          cols: [
            { key: 'paymentDate', label: 'Date' },
            { key: 'receiptNumber', label: 'Receipt' },
            { key: 'studentName', label: 'Student' },
            { key: 'paymentMethod', label: 'Mode' },
            { key: 'amount', label: 'Amount', align: 'right', money: true },
          ],
          rows: data.payments || [],
        };
      case 'monthly_collection':
        return {
          cards: [{ label: 'Total Collected', value: formatCurrency(data.totalAmount || 0) }],
          cols: [
            { key: 'month', label: 'Month' },
            { key: 'count', label: 'Payments', align: 'right' },
            { key: 'amount', label: 'Collected', align: 'right', money: true },
          ],
          rows: data.monthly || [],
        };
      case 'class_wise_collection':
        return {
          cards: [{ label: 'Classes Covered', value: (data.classSummary || []).length }],
          cols: [
            { key: 'classId', label: 'Class' },
            { key: 'students', label: 'Students', align: 'right' },
            { key: 'netPayable', label: 'Net Payable', align: 'right', money: true },
            { key: 'collected', label: 'Collected', align: 'right', money: true },
            { key: 'pending', label: 'Pending', align: 'right', money: true },
          ],
          rows: data.classSummary || [],
        };
      case 'payment_mode_breakdown':
        return {
          cards: [{ label: 'Total Collected', value: formatCurrency(data.totalAmount || 0) }],
          cols: [
            { key: 'paymentMethod', label: 'Payment Method' },
            { key: 'count', label: 'Transactions', align: 'right' },
            { key: 'amount', label: 'Amount', align: 'right', money: true },
          ],
          rows: data.modeSummary || [],
        };
      case 'outstanding_fees':
      case 'student_fee_status': {
        const list = data.fees || data.all || [];
        return {
          cards: [
            { label: 'Records', value: list.length },
            ...(data.totalOutstanding !== undefined
              ? [{ label: 'Total Outstanding', value: formatCurrency(data.totalOutstanding) }]
              : []),
          ],
          cols: [
            { key: 'studentName', label: 'Student' },
            { key: 'studentEnrollment', label: 'Enrollment' },
            { key: 'netPayable', label: 'Net Payable', align: 'right', money: true },
            { key: 'paidAmount', label: 'Paid', align: 'right', money: true },
            { key: 'pendingBalance', label: 'Pending', align: 'right', money: true },
            { key: 'status', label: 'Status' },
          ],
          rows: list,
        };
      }
      case 'expense_summary':
        return {
          cards: [
            { label: 'Total Expenses', value: formatCurrency(data.totalAmount || 0) },
            { label: 'Entries', value: data.count || 0 },
          ],
          cols: [
            { key: 'expenseDate', label: 'Date' },
            { key: 'category', label: 'Category' },
            { key: 'title', label: 'Description' },
            { key: 'amount', label: 'Amount', align: 'right', money: true },
          ],
          rows: (data.expenses || []).map((e) => ({ ...e, title: e.title || e.description || '—' })),
        };
      case 'salary_summary':
        return {
          cards: [
            { label: 'Total Net Salary', value: formatCurrency(data.totalNet || 0) },
            { label: 'Slips Issued', value: data.count || 0 },
          ],
          cols: [
            { key: 'paymentDate', label: 'Date' },
            { key: 'employeeName', label: 'Staff Name' },
            { key: 'basicSalary', label: 'Basic', align: 'right', money: true },
            { key: 'allowances', label: 'Allowances', align: 'right', money: true },
            { key: 'deductions', label: 'Deductions', align: 'right', money: true },
            { key: 'netSalary', label: 'Net Paid', align: 'right', money: true },
          ],
          rows: data.salaries || [],
        };
      case 'discount_scholarship':
        return {
          cards: [
            { label: 'Total Concession', value: formatCurrency(data.totalDiscount || 0) },
            { label: 'Beneficiaries', value: data.count || 0 },
          ],
          cols: [
            { key: 'studentName', label: 'Student' },
            { key: 'studentEnrollment', label: 'Enrollment' },
            { key: 'discountAmount', label: 'Discount', align: 'right', money: true },
            { key: 'scholarshipAmount', label: 'Scholarship', align: 'right', money: true },
            { key: 'netPayable', label: 'Net Payable', align: 'right', money: true },
          ],
          rows: data.records || [],
        };
      case 'income_vs_expense':
        return {
          cards: [
            { label: 'Total Income', value: formatCurrency(data.totalIncome || 0) },
            { label: 'Total Expense', value: formatCurrency(data.totalExpense || 0) },
            { label: 'Net Balance', value: formatCurrency(data.netBalance || 0) },
          ],
          cols: [
            { key: 'metric', label: 'Category' },
            { key: 'amount', label: 'Amount', align: 'right', money: true },
          ],
          rows: [
            { id: 'inc', metric: 'Total Fee Income', amount: data.totalIncome || 0 },
            { id: 'op', metric: 'Operating Expenses', amount: data.totalOperatingExpense || 0 },
            { id: 'sal', metric: 'Salary Expenses', amount: data.totalSalaryExpense || 0 },
            { id: 'net', metric: 'Net Balance', amount: data.netBalance || 0 },
          ],
        };
      default:
        return { cards: [], cols: [], rows: [] };
    }
  };

  const buildQueryParams = () => ({
    type: filters.type,
    from: filters.from,
    to: filters.to,
    fromDate: filters.from,
    toDate: filters.to,
    sessionId: filters.sessionId,
    classId: filters.classId,
    category: filters.category,
    financialYear: filters.financialYear,
  });

  const load = async (overrideFilters = filters) => {
    setLoading(true);
    setError('');
    try {
      const params = {
        type: overrideFilters.type,
        from: overrideFilters.from,
        to: overrideFilters.to,
        fromDate: overrideFilters.from,
        toDate: overrideFilters.to,
      };
      const res = await api.get('/accounts/reports', { params });
      const data = res.data.data || {};
      const view = normalizeReportView(overrideFilters.type, data);
      setSummaryCards(view.cards);
      setColumns(view.cols);
      setRows(view.rows);
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    api.get('/sessions').then(r => setSessions(r.data.data || [])).catch(() => {});
    api.get('/classes').then(r => setClasses(r.data.data || [])).catch(() => {});
    api.get('/accounts/expenses').then(r => {
      const cats = [...new Set((r.data.data || []).map(e => e.category).filter(Boolean))];
      setCategories(cats);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const qpType = searchParams.get('type');
    if (qpType && qpType !== filters.type) {
      const next = { ...filters, type: qpType };
      setFilters(next);
      load(next);
    } else {
      load(filters);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleExport = async (format) => {
    setExporting(true);
    setError('');
    try {
      const res = await api.get(`/accounts/reports/export/${format}`, {
        params: buildQueryParams(),
        responseType: 'blob',
      });
      const ext = format === 'excel' ? 'xlsx' : 'pdf';
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${filters.type}_${Date.now()}.${ext}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    } finally {
      setExporting(false);
    }
  };

  const handleFilterChange = (e) => {
    const { name, value } = e.target;
    setFilters((f) => ({ ...f, [name]: value }));
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Financial Reports</h1>
        <p className="text-xs text-slate-500 mt-0.5">Live reports generated from database records with PDF and Excel export</p>
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="flex items-center space-x-2">
          <Calendar className="w-4 h-4 text-slate-600" />
          <label className="text-xs">From</label>
          <input
            type="date"
            name="from"
            value={filters.from}
            onChange={handleFilterChange}
            className="border px-2 py-1 rounded text-xs bg-white dark:bg-slate-800"
          />
        </div>
        <div className="flex items-center space-x-2">
          <Calendar className="w-4 h-4 text-slate-600" />
          <label className="text-xs">To</label>
          <input
            type="date"
            name="to"
            value={filters.to}
            onChange={handleFilterChange}
            className="border px-2 py-1 rounded text-xs bg-white dark:bg-slate-800"
          />
        </div>
        <select
          name="type"
          value={filters.type}
          onChange={handleFilterChange}
          className="border px-2 py-1 rounded text-xs bg-white dark:bg-slate-800"
        >
          {reportTypes.map((rt) => (
            <option key={rt.value} value={rt.value}>{rt.label}</option>
          ))}
        </select>
        <select
          name="sessionId"
          value={filters.sessionId}
          onChange={handleFilterChange}
          className="border px-2 py-1 rounded text-xs bg-white dark:bg-slate-800"
        >
          <option value="">All Sessions</option>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <select
          name="classId"
          value={filters.classId}
          onChange={handleFilterChange}
          className="border px-2 py-1 rounded text-xs bg-white dark:bg-slate-800"
        >
          <option value="">All Classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select
          name="category"
          value={filters.category}
          onChange={handleFilterChange}
          className="border px-2 py-1 rounded text-xs bg-white dark:bg-slate-800"
        >
          <option value="">All Categories</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>{cat}</option>
          ))}
        </select>
        <input
          type="text"
          name="financialYear"
          value={filters.financialYear}
          onChange={handleFilterChange}
          placeholder="Financial Year (e.g., 2025-2026)"
          className="border px-2 py-1 rounded text-xs bg-white dark:bg-slate-800"
        />
        <button
          onClick={() => load()}
          className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded text-xs font-medium"
        >
          Apply
        </button>
        <button
          onClick={() => {
            setFilters({ from: '', to: '', type: filters.type, sessionId: '', classId: '', category: '', financialYear: '' });
            load();
          }}
          className="px-3 py-1.5 bg-slate-600 hover:bg-slate-700 text-white rounded text-xs font-medium flex items-center gap-1"
        >
          <X className="w-3.5 h-3.5" /> Reset
        </button>
        <button
          onClick={() => handleExport('pdf')}
          disabled={exporting}
          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-xs font-medium flex items-center gap-1 disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5" /> PDF
        </button>
        <button
          onClick={() => handleExport('excel')}
          disabled={exporting}
          className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded text-xs font-medium flex items-center gap-1 disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5" /> Excel
        </button>
      </div>

      {error && (
        <div className="p-3 rounded bg-red-50 border border-red-200 text-red-700 text-xs">{error}</div>
      )}

      {summaryCards.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {summaryCards.map((c) => (
            <div key={c.label} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500">{c.label}</p>
              <p className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">{c.value}</p>
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {rows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">No records match the selected report filters.</div>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-slate-100 dark:bg-slate-800">
                <tr>
                  {columns.map((col) => (
                    <th key={col.key} className={`px-4 py-2.5 font-semibold ${col.align === 'right' ? 'text-right' : 'text-left'}`}>
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, idx) => (
                  <tr key={r.id || idx} className="border-t border-slate-100 dark:border-slate-800">
                    {columns.map((col) => (
                      <td key={col.key} className={`px-4 py-2.5 ${col.align === 'right' ? 'text-right font-medium' : ''}`}>
                        {col.money ? formatCurrency(r[col.key]) : (r[col.key] ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
