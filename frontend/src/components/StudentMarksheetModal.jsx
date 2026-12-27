import React, { useEffect } from 'react';
import { Download, Printer, X } from 'lucide-react';
import { generateMarksheetPDF } from '../services/pdfService';
import StudentResultSheet from './StudentResultSheet';

export default function StudentMarksheetModal({ isOpen, result, schoolSettings, onClose }) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = event => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);
  if (!isOpen || !result) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-6">
      <div role="dialog" aria-modal="true" aria-label="Academic Marksheet Preview" className="flex max-h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-neutral-300 bg-white text-black shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-300 px-4 py-3">
          <h2 className="text-sm font-bold">Official Academic Marksheet Preview</h2>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => generateMarksheetPDF(result, schoolSettings, true)} className="inline-flex items-center gap-1 rounded border border-neutral-400 px-3 py-2 text-xs font-semibold hover:bg-neutral-100"><Printer className="h-4 w-4" /> Print</button>
            <button type="button" onClick={() => generateMarksheetPDF(result, schoolSettings, false)} className="inline-flex items-center gap-1 rounded bg-black px-3 py-2 text-xs font-semibold text-white hover:bg-neutral-800"><Download className="h-4 w-4" /> Download PDF</button>
            <button type="button" onClick={onClose} aria-label="Close dialog" className="rounded p-2 hover:bg-neutral-100"><X className="h-4 w-4" /></button>
          </div>
        </div>
        <div className="min-h-0 overflow-y-auto bg-neutral-100 p-3 sm:p-5"><StudentResultSheet result={result} schoolSettings={schoolSettings} /></div>
      </div>
    </div>
  );
}
