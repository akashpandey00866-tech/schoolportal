import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileText,
  GraduationCap,
  LogIn,
  MapPin,
  Phone,
} from 'lucide-react';
import PublicLayout from '../components/public/PublicLayout';
import { Folio, SectionHeading } from '../components/public/PublicUI';
import { useLandingData } from '../hooks/useLandingData';
import './landing.css';

export default function LandingPage() {
  const { site, announcements, facilities, gallery, loading, failedSources, retry } = useLandingData();
  const [imageFailed, setImageFailed] = useState(false);
  const [zoom, setZoom] = useState(0.85);
  useEffect(() => setImageFailed(false), [gallery]);

  const school = site.school || {};
  const name = school.schoolName || 'School';
  const classes = site.classes || [];
  const latestNotices = announcements.slice(0, 3);

  const metrics = [
    classes.length > 0 && { value: classes.length, label: 'Published classes' },
    facilities.length > 0 && { value: facilities.length, label: 'Facilities listed' },
    announcements.length > 0 && { value: announcements.length, label: 'Notices published' },
    school.establishmentYear && { value: school.establishmentYear, label: 'Established' },
  ].filter(Boolean);

  const record = [
    ['Affiliation', school.affiliationCode],
    ['Active session', site.session?.name],
    ['Established', school.establishmentYear],
    ['Principal', school.principalName],
  ].filter(([, value]) => value);

  const aboutSummary = school.introduction || (failedSources.includes('/public')
    ? 'The school profile could not be loaded.'
    : 'The school office has not published an introduction yet. Verified profile details appear here when they are added.');

  const classSummary =
    classes.length > 0
      ? `${classes.length} ${classes.length === 1 ? 'class' : 'classes'} published: ${classes
          .slice(0, 3)
          .map((item) => item.name)
          .join(', ')}${classes.length > 3 ? ', and more.' : '.'}`
      : failedSources.includes('/public') ? 'Class information could not be loaded.' : 'Class information appears here when the school office publishes it.';

  const facilitySummary =
    facilities.length > 0
      ? `${facilities.length} ${facilities.length === 1 ? 'facility' : 'facilities'} listed: ${facilities
          .slice(0, 3)
          .map((item) => item.title)
          .join(', ')}${facilities.length > 3 ? ', and more.' : '.'}`
      : failedSources.includes('/public-content') ? 'Facilities could not be loaded.' : 'Facilities appear here when the school office publishes them.';

  const noticeSummary =
    latestNotices.length > 0
      ? `${latestNotices.length} recent ${latestNotices.length === 1 ? 'notice' : 'notices'} · Latest: ${latestNotices[0].title}`
      : failedSources.includes('/public/announcements') ? 'Announcements could not be loaded.' : 'Announcements appear here when the school office publishes them.';

  const contactSummary =
    [school.address, school.phone, school.email].filter(Boolean).join(' · ') ||
    (failedSources.includes('/public') ? 'Contact details could not be loaded.' : 'Contact details appear here when the school office publishes them.');

  const highlights = [
    {
      key: 'about',
      title: 'About the school',
      icon: GraduationCap,
      body: aboutSummary,
      to: '/about',
      linkLabel: 'Read the school profile',
    },
    {
      key: 'academics',
      title: 'Academics',
      icon: BookOpen,
      body: classSummary,
      to: '/academics',
      linkLabel: 'Explore academics',
    },
    {
      key: 'facilities',
      title: 'Facilities',
      icon: MapPin,
      body: facilitySummary,
      to: '/facilities',
      linkLabel: 'View facilities',
    },
    {
      key: 'notices',
      title: 'Notice board',
      icon: CheckCircle2,
      body: noticeSummary,
      to: '/notices',
      linkLabel: 'View all notices',
    },
    {
      key: 'admissions',
      title: 'Admissions',
      icon: FileText,
      body: 'Send an admission enquiry to the school office. Submitting an enquiry does not create a student account or confirm admission.',
      to: '/admissions',
      linkLabel: 'Admission enquiry',
    },
    {
      key: 'contact',
      title: 'Contact & location',
      icon: Phone,
      body: contactSummary,
      to: '/contact',
      linkLabel: 'Contact the office',
    },
  ];

  return (
    <PublicLayout school={school} active="home" minimal>
      {!loading && failedSources.length > 0 && <div className="ps-container pt-5"><div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3 text-sm" style={{ borderColor: 'var(--rule)', background: 'var(--paper-raised)', color: 'var(--ink)' }}><span>Some school information could not be loaded.</span><button type="button" className="ps-btn ps-btn-ghost ps-btn-sm" onClick={retry}>Try again</button></div></div>}
      {/* Adapted from the centred 21st education hero using school-published data. */}
      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="ps-container">
          <div className="landing-intro">
            <Folio>Welcome to our school</Folio>
            <h1 id="landing-title" className="landing-title">{name}</h1>
            <p className="landing-lede">{school.tagline || 'School information, notices and admissions, with one secure sign-in.'}</p>
            <div className="landing-actions">
              <Link to="/admissions" className="ps-btn ps-btn-primary"><FileText size={17} strokeWidth={1.5} /> Admission enquiry</Link>
              <Link to="/login" className="ps-btn ps-btn-ghost"><LogIn size={17} strokeWidth={1.5} /> Student / staff login</Link>
            </div>
          </div>
          <div className={`landing-overview${gallery.length && !imageFailed ? ' has-photo' : ''}`}>
            {gallery.length > 0 && !imageFailed && <Link to="/gallery" className="landing-photo" aria-label="View school gallery"><img src={gallery[0].imageUrl} alt={gallery[0].title || 'Photograph published by the school'} onError={() => setImageFailed(true)} /><span>View school gallery <ArrowRight size={16} /></span></Link>}
            <div className="landing-overview-content">
              <div className="landing-overview-head"><div><span className="ps-small">School at a glance</span><h2>{name}</h2></div><GraduationCap size={24} strokeWidth={1.4} aria-hidden="true" /></div>
              {loading ? <div className="landing-overview-skeleton" role="status" aria-label="Loading school information">{[1, 2, 3].map(row => <div className="ps-skeleton h-5 w-full" key={row} />)}</div> : metrics.length > 0 ? <div className="landing-metrics">{metrics.map(metric => <div key={metric.label}><strong>{metric.value}</strong><span>{metric.label}</span></div>)}</div> : record.length > 0 ? <dl className="landing-record">{record.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : <p className="landing-empty">{failedSources.includes('/public') ? 'The school profile could not be loaded.' : 'The school office has not published profile details yet.'}</p>}
              <div className="landing-shortcuts"><Link to="/academics">Academics <ArrowRight size={15} /></Link><Link to="/notices">Notice board <ArrowRight size={15} /></Link><Link to="/contact">Contact <ArrowRight size={15} /></Link></div>
            </div>
          </div>
        </div>
      </section>

      {/* Key highlights */}
      <section className="ps-section landing-highlights">
        <div className="ps-container">
          <SectionHeading
            index="01"
            title="Key highlights"
            lede="A quick overview of the school and its published information."
          />
          <div className="landing-highlights-list mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 sm:gap-4 sm:mt-10">
            {loading ? <div className="ps-card p-6 md:col-span-2" role="status" aria-label="Loading school highlights"><div className="ps-skeleton h-5 w-1/3" /><div className="ps-skeleton mt-4 h-4 w-full" /><div className="ps-skeleton mt-3 h-4 w-2/3" /></div> : highlights.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.key}
                  className="ps-card landing-highlight flex h-full min-w-0 flex-col p-5 sm:p-6"
                >
                  <span
                    className="landing-highlight-icon grid h-10 w-10 shrink-0 place-items-center rounded-lg"
                    style={{ background: 'var(--paper-deep)', color: 'var(--pine)' }}
                  >
                    <Icon size={19} strokeWidth={1.5} />
                  </span>
                  <h3
                    className="landing-highlight-title mt-4 break-words text-lg font-medium"
                    style={{ color: 'var(--ink)' }}
                  >
                    {item.title}
                  </h3>
                  <p
                    className="landing-highlight-description mt-2 break-words text-[15px] leading-7"
                    style={{ color: 'var(--ink-soft)' }}
                  >
                    {item.body}
                  </p>
                  <Link
                    to={item.to}
                    className="landing-highlight-link mt-auto inline-flex min-h-[44px] w-fit items-center gap-2 pt-3 text-sm font-medium"
                    style={{ color: 'var(--pine)' }}
                  >
                    {item.linkLabel}
                    <ArrowRight size={15} strokeWidth={1.5} />
                  </Link>
                </article>
              );
            })}
          </div>
        </div>
      </section>
      <div
        className="fixed bottom-3 right-3 z-40 flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] shadow-md backdrop-blur"
        style={{ background: 'var(--surface, #ffffff)', borderColor: 'var(--rule, #e2e8f0)', color: 'var(--ink, #0f172a)' }}
      >
        <button type="button" onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(2))))} aria-label="Minimize view" className="px-1.5 font-bold">−</button>
        <button type="button" onClick={() => setZoom(0.85)} className="px-1 font-medium">{Math.round(zoom * 100)}%</button>
        <button type="button" onClick={() => setZoom((z) => Math.min(1.2, Number((z + 0.1).toFixed(2))))} aria-label="Maximize view" className="px-1.5 font-bold">+</button>
      </div>
      <style>{`.landing-page-zoom { zoom: ${zoom}; }`}</style>
    </PublicLayout>
  );
}
