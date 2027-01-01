import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { appearanceVars, layouts, palettes } from '../../components/public/Appearance';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../queryClient.mjs';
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

function WebsiteDesign({ data, change }) {
  const color = data.homePalette || 'emerald';
  const layout = data.homeLayout || 'split';
  const choices = [
    ['homeLayout', 'Homepage layout', layout, layouts],
    ['aboutLayout', 'About School layout', data.aboutLayout || 'editorial', layouts],
    ['galleryLayout', 'Gallery layout', data.galleryLayout || 'panorama', { panorama:'Panorama', grid:'Photo grid' }],
  ];
  return <section className="space-y-5 rounded-xl border bg-white p-5 dark:bg-slate-900">
    <div><h2 className="text-lg font-bold">Website design</h2>
      <p className="text-sm">The colour palette applies to the website and all portals. Layouts apply to public pages. Visitors can customise their own homepage and reset it to these defaults.</p>
    </div>
    <fieldset className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <legend className="mb-2 text-sm font-semibold">Colour combination</legend>
      {Object.entries(palettes).map(([id,[label,primary,ink,gold]]) =>
        <label key={id} className="flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm">
          <input type="radio" name="homePalette" value={id} checked={color === id} onChange={() => change('homePalette',id)}/>
          <span className="h-6 w-9 shrink-0 rounded" style={{background:'linear-gradient(110deg,'+ink+' 33%,'+primary+' 33% 67%,'+gold+' 67%)'}}/>{label}
        </label>)}
    </fieldset>
    <div className="grid gap-4 md:grid-cols-3">{choices.map(([key,label,value,options]) =>
      <label key={key} className="text-sm font-semibold">{label}
        <select className="mt-2 w-full rounded-lg border bg-white p-3 dark:bg-slate-900" value={value}
          onChange={event => change(key,event.target.value)}>
          {Object.entries(options).map(([id,title]) => <option key={id} value={id}>{title}</option>)}
        </select>
      </label>)}
    </div>
    <label className="flex min-h-[44px] items-center gap-3 text-sm">
      <input type="checkbox" checked={data.siteDepth !== false} onChange={event => change('siteDepth',event.target.checked)}/>
      Subtle 3D effects on desktop photos and cards
    </label>
    <div style={appearanceVars({color})}>
      <div className="rounded-xl p-4" style={{background:'var(--page)', color:'var(--ink)', border:'1px solid var(--line)'}}>
        <div className="mb-4 flex items-center justify-between gap-2 text-xs font-bold">
          <span className="break-words">{data.schoolName || 'School'}</span><span>Homepage preview</span>
        </div>
        <div className={'flex items-center gap-4 ' + (layout === 'panorama' ? 'flex-col text-center' : layout === 'editorial' ? 'flex-row-reverse' : '')}>
          <div className="min-w-0 flex-1 break-words">
            <p className="text-xl font-extrabold leading-tight md:text-3xl" style={{fontFamily:layout === 'editorial' ? 'Georgia,serif' : 'inherit'}}>
              {data.homeTitle || 'Big ideas.'}<br/><span style={{color:'var(--green)'}}>{data.homeAccent || 'Busy hands.'}</span>
            </p>
            <p className="my-2 text-sm">{data.tagline}</p>
            <span className="inline-block rounded-md px-3 py-2 text-xs font-semibold text-white" style={{background:'var(--green)'}}>Admission enquiry</span>
          </div>
          <div style={{width:layout === 'panorama' ? '100%' : '46%',background:'var(--mint)', borderRadius:layout === 'editorial' ? '50% 50% 10px 10px' : '16px'}} className="overflow-hidden">
            {data.homeHidden?.includes('illustrations') ? <p className="p-5">Cover photo</p> :
              <img className="h-40 w-full object-cover" src="/landing/workshop-640.webp" alt="Sample illustration"/>}
          </div>
        </div>
      </div>
    </div>
    <p className="text-xs">Layout preview uses sample imagery. Save and open the website to see published photos. The Our school menu links to the profile, classes, facilities and gallery. Admissions includes enquiries and fees.</p>
  </section>;
}

export default function SchoolProfileWebsiteSettings() {
  const cache = useQueryClient();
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
      cache.setQueryData(queryKeys.settings.all, old => old ? { ...old, ...changes } : undefined);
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
      <WebsiteDesign data={data} change={change}/>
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

        </>}
      </section>)}
      <label className="flex items-center gap-3"><input type="checkbox" checked={!!data.publicProfilePublished}
        onChange={e => change('publicProfilePublished',e.target.checked)}/> Publish extended profile, custom headlines, tagline and cover photo</label>
      <p className="text-sm">School identity, contact information and separately published content remain public.</p>
    </fieldset>
    <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-3 rounded-xl border bg-white p-3 shadow-md md:bottom-2 dark:bg-slate-900">
      <button disabled={!dirty || saving} className="rounded-lg bg-emerald-800 px-5 py-3 text-white disabled:opacity-60">{saving ? 'Saving...' : 'Save profile'}</button>
      <a href="/" target="_blank" rel="noreferrer" className="underline">Preview website</a>
      <span role="status">{message}</span>
    </div>
  </form>;
}
