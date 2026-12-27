import React, { useEffect, useState } from 'react';
import { Download, Eye, FileText } from 'lucide-react';
import api from '../../services/api';
import { Card, EmptyState, InlineError, PageHeader, Spinner } from '../../components/erp/ErpUI';
import { useReceiptSchoolSettings } from '../../hooks/useReceiptSchoolSettings';
import { downloadSalarySlipPDF, generateSalarySlipPDF } from '../../services/salarySlipPdfService';

const period = slip => {
  const month = Number(slip.month);
  return month >= 1 && month <= 12 && slip.year ? `${new Date(2020, month - 1, 1).toLocaleString('en-IN', { month: 'long' })} ${slip.year}` : 'Period unavailable';
};
const money = value => value == null || value === '' || !Number.isFinite(Number(value)) ? 'Not available' : `₹${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function TeacherSalarySlips() {
  const [slips, setSlips] = useState([]);
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [preview, setPreview] = useState('');
  const [previewError, setPreviewError] = useState('');
  const school = useReceiptSchoolSettings(settings);
  useEffect(() => {
    let active = true;
    Promise.allSettled([api.get('/teachers/my-salary-slips'), api.get('/settings')]).then(([salaryResult, settingsResult]) => {
      if (!active) return;
      if (salaryResult.status === 'fulfilled') setSlips(Array.isArray(salaryResult.value.data?.data) ? salaryResult.value.data.data : []);
      else setError(salaryResult.reason?.response?.data?.message || 'Could not load salary slips. Please try again later.');
      if (settingsResult.status === 'fulfilled') setSettings(settingsResult.value.data?.data || {});
      setLoading(false);
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!selected) return undefined;
    let url = '';
    try { url = URL.createObjectURL(generateSalarySlipPDF(selected, school).output('blob')); setPreview(url); setPreviewError(''); }
    catch { setPreview(''); setPreviewError('Could not prepare salary slip preview.'); }
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [selected, school]);
  const openSlip = slip => { setPreview(''); setSelected(slip); };

  return <div className="max-w-5xl space-y-5">
    <PageHeader eyebrow="Teacher desk" title="My salary slips" description="View and download your recorded salary slips." />
    {loading ? <Spinner label="Loading salary slips" /> : error ? <InlineError>{error}</InlineError> : slips.length === 0 ? <Card><EmptyState icon={FileText} title="No salary slips available">Your salary slips will appear here once recorded by the accounts team.</EmptyState></Card> :
      <div className="grid gap-3 sm:grid-cols-2">{slips.map((slip, index) => <Card key={slip.id || `${slip.slipNumber}-${index}`} className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3"><div><h2 className="erp-section-title">{period(slip)}</h2><p className="mt-1 text-xs" style={{ color: 'var(--e-ink-muted)' }}>{slip.slipNumber || 'Slip number unavailable'}</p></div><span className="erp-chip">{slip.status || 'Status unavailable'}</span></div>
        <dl className="mt-4 grid grid-cols-2 gap-3 border-t pt-4 text-sm" style={{ borderColor: 'var(--e-rule)' }}><div><dt className="text-xs" style={{ color: 'var(--e-ink-muted)' }}>Net salary</dt><dd className="mt-1 font-semibold tabular-nums">{money(slip.netSalary)}</dd></div><div><dt className="text-xs" style={{ color: 'var(--e-ink-muted)' }}>Payment date</dt><dd className="mt-1 font-semibold">{slip.paymentDate || 'Not available'}</dd></div></dl>
        <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => openSlip(slip)} className="erp-btn erp-btn-secondary"><Eye size={16} aria-hidden="true" /> View slip</button><button type="button" onClick={() => downloadSalarySlipPDF(slip, school)} className="erp-btn erp-btn-secondary"><Download size={16} aria-hidden="true" /> Download</button></div>
      </Card>)}</div>}
    {selected && <section aria-label="Salary slip preview" className="overflow-hidden rounded-xl border" style={{ borderColor: 'var(--e-rule)', background: 'var(--e-surface)' }}><div className="flex flex-wrap items-center justify-between gap-3 p-4"><h2 className="erp-section-title">Salary slip · {period(selected)}</h2><button type="button" className="erp-btn erp-btn-secondary" onClick={() => { setSelected(null); setPreview(''); }}>Close preview</button></div>{preview ? <iframe title="Salary slip PDF preview" src={preview} className="h-[70vh] min-h-[400px] w-full border-t" /> : <p role={previewError ? 'alert' : 'status'} className="p-4 text-sm">{previewError || 'Preparing preview…'}</p>}</section>}
  </div>;
}
