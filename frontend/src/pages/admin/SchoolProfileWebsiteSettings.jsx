import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';

const groups = [
  ['Homepage', [
    ['homeTitle','Headline, first line',60,'Big ideas.'],
    ['homeAccent','Headline, highlighted line',60,'Busy hands.'],
    ['tagline','Intro below headline',220],
    ['coverImageUrl','Cover photo URL'],
  ]],
  ['School identity and contact', [
    ['schoolName','School name'], ['logoUrl','Logo URL'], ['affiliationCode','Affiliation'],
    ['recognitionDetails','Recognition details',4000], ['establishmentYear','Establishment year'],
    ['schoolTimings','School timings'], ['workingDays','Working days'], ['address','Address',4000],
    ['phone','Contact number'], ['email','Official email'], ['website','Website'], ['locationUrl','Map location URL'],
  ]],
  ['School profile', [
    ['introduction','Introduction',4000], ['history','History',4000], ['vision','Vision',4000],
    ['mission','Mission',4000], ['principalName','Principal name'],
    ['principalMessage',"Principal's message",4000], ['admissionInformation','Admission information',4000],
  ]],
];
const sections = {
  banner: 'Latest notice strip', notices: 'Notice board', about: 'About and school facts',
  principal: 'Principal message', facilities: 'Facilities', gallery: 'Photo gallery',
  news: 'Events, achievements and staff', admissions: 'Admission information',
  illustrations: 'AI illustrations when photos are missing',
};

export default function SchoolProfileWebsiteSettings() {
  const [profile, setProfile] = useState(null);
  const [changes, setChanges] = useState({});
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const dirty = Object.keys(changes).length > 0;
  useEffect(() => {
    api.get('/settings').then(response => setProfile(response.data.data || {}))
      .catch(() => setMessage('Unable to load school profile. Reload to try again.'));
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await api.put('/settings', changes);
      setProfile(old => ({ ...old, ...changes }));
      setChanges({});
      setMessage('Saved. Open the website to check the published version.');
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to save. Your edits are still here.');
    } finally { setSaving(false); }
  }

  if (!profile) return <p role="status">{message || 'Loading school profile...'}</p>;
  const data = { ...profile, ...changes };
  const hidden = data.homeHidden || [];
  const change = (key, value) => {
    setMessage('');
    setChanges(old => ({ ...old, [key]: value }));
  };
  return <form onSubmit={save} className="mx-auto max-w-5xl space-y-5">
    <h1 className="text-2xl font-bold">School Profile &amp; Website Settings</h1>
    <p>Manage the desktop and mobile homepage. <Link className="underline" target="_blank" rel="noreferrer" to="/admin/public-website">Edit notices, gallery, facilities and enquiries</Link></p>
    <fieldset disabled={saving} className="min-w-0 space-y-5">
      {groups.map(([title, fields], index) => <section key={title} className="space-y-4 rounded-xl border bg-white p-5 dark:bg-slate-900">
        <h2 className="text-lg font-bold">{title}</h2>
        {index === 0 && <p className="text-sm">Leave headlines empty for the default wording. A published cover takes priority over gallery photos. Published overview, principal and admission items override profile descriptions.</p>}
        <div className="grid gap-4 md:grid-cols-2">
          {fields.map(([key,label,limit = 2048,placeholder]) => {
            const Field = limit === 4000 ? 'textarea' : 'input';
            return <label key={key} className={limit === 4000 ? 'md:col-span-2' : ''}>
              <span className="text-sm font-semibold">{label}</span>
              <Field rows={4} maxLength={limit} value={data[key] || ''} placeholder={placeholder}
                onChange={e => change(key,e.target.value)} className="mt-1 w-full rounded-lg border bg-transparent p-3"/>
            </label>;
          })}
        </div>
        {index === 0 && <>
          <h3 className="font-bold">Show on homepage</h3>
          <p className="text-sm">Visibility settings apply on save. Hiding a section leaves its separate page and links available.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(sections).map(([key,label]) => <label key={key} className="flex min-h-[44px] items-center gap-3">
              <input type="checkbox" checked={!hidden.includes(key)} onChange={e => change('homeHidden',
                e.target.checked ? hidden.filter(value => value !== key) : [...hidden,key])}/>{label}
            </label>)}
          </div>
          <div className="rounded-xl bg-emerald-50 p-5 text-emerald-950">
            <small>Headline preview</small>
            <p className="break-words text-3xl font-extrabold">{data.homeTitle || 'Big ideas.'}<br/>
              <span className="text-emerald-700">{data.homeAccent || 'Busy hands.'}</span></p>
            <p className="break-words">{data.tagline}</p>
          </div>
        </>}
      </section>)}
      <label className="flex items-center gap-3"><input type="checkbox" checked={!!data.publicProfilePublished}
        onChange={e => change('publicProfilePublished',e.target.checked)}/> Publish extended profile, custom headlines, tagline and cover photo</label>
      <p className="text-sm">School identity, contact information and separately published content remain public.</p>
    </fieldset>
    <div className="flex flex-wrap items-center gap-4">
      <button disabled={!dirty || saving} className="rounded-lg bg-emerald-800 px-5 py-3 text-white disabled:opacity-60">{saving ? 'Saving...' : 'Save profile'}</button>
      <a href="/" target="_blank" rel="noreferrer" className="underline">Preview website</a>
      <span role="status">{message}</span>
    </div>
  </form>;
}
