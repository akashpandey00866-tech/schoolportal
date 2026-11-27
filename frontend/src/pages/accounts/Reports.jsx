import React, { useEffect, useState } from 'react';
import { Calendar, Download } from 'lucide-react';
import api from '../../services/api';
import LoadingSpinner from '../../components/LoadingSpinner.jsx';

// Simple helper to format currency
const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export default function Reports() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reportMeta, setReportMeta] = useState(null);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ from: '', to: '', type: 'fee_collection_summary' });
  const reportTypes = [
    { value: 'fee_collection_summary', label: 'Fee Collection Summary' },
    { value: 'outstanding_fees', label: 'Outstanding Fees' },
    { value: 'expense_summary', label: 'Expense Summary' },
    { value: 'salary_summary', label: 'Salary Summary' },
    { value: 'income_vs_expense', label: 'Income vs Expense' },
    { value: 'student_fee_status', label: 'Student Fee Status' },
    { value: 'daily_collection', label: 'Daily Collection' },
    { value: 'discount_scholarship', label: 'Discount & Scholarship' },
  ];
  const [exporting, setExporting] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/accounts/reports', { params: filters });
      const data = res.data.data || {};
      let rows = [];
      switch (filters.type) {
        case 'fee_collection_summary':
          rows = data.payments || [];
          break;
        case 'outstanding_fees':
          rows = data.fees || [];
          break;
        case 'expense_summary':
          rows = data.expenses || [];
          break;
        case 'salary_summary':
          rows = data.salaries || [];
          break;
        case 'income_vs_expense':
          rows = [{
            date: '',
            description: 'Income vs Expense',
            income: data.totalIncome,
            expense: data.totalExpense,
            balance: data.netBalance,
          }];
          break;
        case 'daily_collection':
          rows = data.payments || [];
          break;
        case 'discount_scholarship':
          rows = data.records || [];
          break;
        default:
          rows = [];
      }
      setReports(rows);
      setReportMeta(data);
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  const handleExport = async (type) => {
    // type: 'pdf' or 'excel'
    setExporting(true);
    try {
      const res = await api.get(`/accounts/reports/export/${type}`, {
        params: filters,
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      const filename = `accounts_report_${type}_${Date.now()}`;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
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

  const applyFilters = () => load();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Financial Reports</h1>

      {/* Filter bar */}
      <div className="flex items-center gap-4">
        <div className="flex items-center space-x-2">
          <Calendar className="w-4 h-4 text-slate-600" />
          <label className="text-sm">From</label>
          <input
            type="date"
            name="from"
            value={filters.from}
            onChange={handleFilterChange}
            className="border px-2 py-1 rounded"
          />
        </div>
        <div className="flex items-center space-x-2">
          <Calendar className="w-4 h-4 text-slate-600" />
          <label className="text-sm">To</label>
          <input
            type="date"
            name="to"
            value={filters.to}
            onChange={handleFilterChange}
            className="border px-2 py-1 rounded"
          />
        </div>
        <select
          name="type"
          value={filters.type}
          onChange={handleFilterChange}
          className="border px-2 py-1 rounded text-sm"
        >
          {reportTypes.map((rt) => (
            <option key={rt.value} value={rt.value}>{rt.label}</option>
          ))}
        </select>
        <button
          onClick={applyFilters}
          className="px-3 py-1 bg-teal-600 text-white rounded text-sm"
        >
          Apply
        </button>
        <button
          onClick={() => handleExport('pdf')}
          disabled={exporting}
          className="px-3 py-1 bg-indigo-600 text-white rounded text-sm flex items-center gap-1"
        >
          <Download className="w-4 h-4" /> PDF
        </button>
        <button
          onClick={() => handleExport('excel')}
          disabled={exporting}
          className="px-3 py-1 bg-green-600 text-white rounded text-sm flex items-center gap-1"
        >
          <Download className="w-4 h-4" /> Excel
        </button>
      </div>

      {error && (
        <div className="p-3 rounded bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm border">
            <thead className="bg-slate-100 dark:bg-slate-800">
              <tr>
                <th className="px-4 py-2 text-left">Date</th>
                <th className="px-4 py-2 text-left">Description</th>
                <th className="px-4 py-2 text-right">Income (₹)</th>
                <th className="px-4 py-2 text-right">Expense (₹)</th>
                <th className="px-4 py-2 text-right">Balance (₹)</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="px-4 py-2">{r.date}</td>
                  <td className="px-4 py-2">{r.description}</td>
                  <td className="px-4 py-2 text-right">{fmt(r.income)}</td>
                  <td className="px-4 py-2 text-right">{fmt(r.expense)}</td>
                  <td className="px-4 py-2 text-right font-medium">{fmt(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
