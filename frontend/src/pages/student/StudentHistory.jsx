import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import StatusBadge from '../../components/StatusBadge';
import { generateMarksheetPDF } from '../../services/pdfService';
import { History, Award, Download } from 'lucide-react';

export default function StudentHistory() {
  const [results, setResults] = useState([]);
  const [profile, setProfile] = useState(null);
  const [schoolSettings, setSchoolSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [profileError, setProfileError] = useState(false);
  const [resultsError, setResultsError] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    async function load() {
      try {
        setLoading(true);
        const [rRes, profileRes, setRes] = await Promise.allSettled([
          api.get('/results'),
          api.get('/students/me'),
          api.get('/settings')
        ]);
        const validResults = rRes.status === 'fulfilled' && rRes.value.data?.success && Array.isArray(rRes.value.data.data);
        const validProfile = profileRes.status === 'fulfilled' && profileRes.value.data?.success && profileRes.value.data.data;
        setResults(validResults ? rRes.value.data.data : []);
        setProfile(validProfile ? profileRes.value.data.data : null);
        setResultsError(!validResults);
        setProfileError(!validProfile);
        if (setRes.status === 'fulfilled' && setRes.value.data?.success) setSchoolSettings(setRes.value.data.data || {});
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [reload]);

  const history = Array.isArray(profile?.academicHistory) ? profile.academicHistory : Array.isArray(profile?.history) ? profile.history : [];
  const refId = value => value == null ? '' : String(value._id || value.id || value);
  const historyName = (result, field) => {
    const reference = field === 'className' ? 'classId' : 'sessionId';
    const id = refId(result[reference] || result[field === 'className' ? 'legacyClassId' : 'legacySessionId']);
    return result[field] || history.find(entry => id && refId(entry[reference]) === id)?.[field] || null;
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center space-x-2">
          <History className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
          <span>Historical Academic Trajectory</span>
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Archived terms, past classes, promotion checkpoints, and historic published marksheet downloads
        </p>
      </div>

      {/* Promotion Timeline */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
          Academic Progression Log
        </h2>

        {loading ? <p role="status" className="text-xs text-slate-500">Loading academic history…</p> : profileError ? <p role="alert" className="text-xs text-rose-700">Could not load academic history. <button type="button" className="underline" onClick={() => setReload(v => v + 1)}>Retry</button></p> : history.length === 0 ? <p className="text-xs text-slate-500">No academic progression records are available.</p> : <div className="space-y-3">
          {history.map((h, idx) => (
            <div key={idx} className="flex items-center space-x-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-xs">
              <div className="w-8 h-8 rounded-full bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold">
                {idx + 1}
              </div>
              <div className="flex-1">
                <p className="font-bold text-slate-900 dark:text-white">
                  {h.className || 'Class unavailable'}{h.sectionName ? ` · Section ${h.sectionName}` : ''} &bull; {h.sessionName ? `Session ${h.sessionName}` : 'Session unavailable'}
                </p>
                <p className="text-[11px] text-slate-400 capitalize">
                  Progression Status: {h.status || 'Unavailable'}
                </p>
              </div>
            </div>
          ))}
        </div>}
      </div>

      {/* Published Marksheet Archive */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center space-x-2">
          <Award className="w-4 h-4 text-emerald-500" />
          <span>Archived Official Marksheets</span>
        </h2>

        {loading ? <p role="status" className="text-xs text-slate-500">Loading marksheets…</p> : resultsError ? <p role="alert" className="text-xs text-rose-700">Could not load marksheets. <button type="button" className="underline" onClick={() => setReload(v => v + 1)}>Retry</button></p> : results.length === 0 ? (
          <p className="text-xs text-slate-400">No archived marksheets available.</p>
        ) : (
          <div className="space-y-3">
            {results.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition text-xs"
              >
                <div>
                  <p className="font-bold text-slate-900 dark:text-white">
                    {historyName(r, 'className') || 'Class unavailable'} Marksheet ({historyName(r, 'sessionName') || 'Session unavailable'})
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Score: <strong>{r.grandTotalObtained}/{r.grandTotalMax}</strong> &bull; {r.percentage}% &bull; Grade: <strong>{r.grade}</strong>
                  </p>
                </div>

                <div className="flex items-center space-x-3">
                  <StatusBadge status={r.overallStatus} />
                  <button
                    onClick={() => generateMarksheetPDF(r, schoolSettings, false)}
                    className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
