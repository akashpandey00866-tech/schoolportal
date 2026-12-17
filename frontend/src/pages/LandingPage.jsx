import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  MapPin,
} from 'lucide-react';
import PublicLayout from '../components/public/PublicLayout';
import { EmptyState, Folio, NoticeRow, SectionHeading } from '../components/public/PublicUI';
import { getApiBaseUrl } from '../config';

const emptySite = { school: {}, classes: [], session: null };

export default function LandingPage() {
  const [site, setSite] = useState(emptySite);
  const [announcements, setAnnouncements] = useState([]);
  const [facilities, setFacilities] = useState([]);
  const [gallery, setGallery] = useState([]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [siteRes, announcementsRes, contentRes] = await Promise.all([
          fetch(`${getApiBaseUrl()}/public`),
          fetch(`${getApiBaseUrl()}/public/announcements`),
          fetch(`${getApiBaseUrl()}/public-content`),
        ]);

        const [siteData, announcementsData, contentData] = await Promise.all([
          siteRes.ok ? siteRes.json() : Promise.resolve({ data: emptySite }),
          announcementsRes.ok ? announcementsRes.json() : Promise.resolve({ data: [] }),
          contentRes.ok ? contentRes.json() : Promise.resolve({ data: [] }),
        ]);

        setSite(siteData.data || emptySite);
        setAnnouncements(announcementsData.data || []);

        const items = contentData.data || [];
        setFacilities(items.filter((item) => item.type === 'facility' && item.published).slice(0, 4));
        setGallery(items.filter((item) => item.type === 'gallery' && item.published).slice(0, 4));
      } catch (error) {
        console.error('Failed to fetch landing page data:', error);
      }
    };

    fetchData();
  }, []);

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
    ['Classes', classes.length > 0 ? String(classes.length) : null],
  ].filter(([, value]) => value);

  return (
    <PublicLayout school={school} active="home">
      {/* Hero — the prospectus cover */}
      <section style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="ps-container py-14 sm:py-20 lg:py-24">
          <div className="grid items-center gap-12 lg:grid-cols-[1.35fr_.65fr] lg:gap-16">
            <div className="ps-rise">
              <Folio>Prospectus</Folio>
              <h1 className="ps-title mt-6">{school.tagline || name}</h1>
              <p className="ps-lede mt-6">
                {school.introduction ||
                  'Published information about the school, its classes and notices, and a direct admission enquiry for the school office.'}
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link to="/admissions" className="ps-btn ps-btn-primary">
                  Apply for admission
                  <ArrowRight size={16} strokeWidth={1.5} />
                </Link>
                <Link to="/notices" className="ps-btn ps-btn-ghost">
                  Read the notices
                </Link>
              </div>
            </div>

            <aside className="ps-card overflow-hidden">
              {school.coverImageUrl && (
                <img
                  src={school.coverImageUrl}
                  alt=""
                  className="h-40 w-full object-cover"
                  loading="lazy"
                  onError={(event) => {
                    event.currentTarget.style.display = 'none';
                  }}
                />
              )}
              <div className="p-6">
                <div className="flex items-center justify-between gap-3">
                  <p className="ps-small">School record</p>
                  <span className="ps-folio" aria-hidden="true">
                    Folio 01
                  </span>
                </div>
                <p className="mt-2 text-lg font-medium" style={{ color: 'var(--ink)' }}>
                  {name}
                </p>
                {record.length > 0 ? (
                  <dl className="mt-5 space-y-3">
                    {record.map(([label, value]) => (
                      <div key={label} className="flex items-baseline justify-between gap-4">
                        <dt className="text-[13px]" style={{ color: 'var(--ink-muted)' }}>
                          {label}
                        </dt>
                        <dd className="text-right text-[14px] font-medium" style={{ color: 'var(--ink)' }}>
                          {value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="mt-5 text-sm leading-6" style={{ color: 'var(--ink-soft)' }}>
                    The school office has not published profile details yet.
                  </p>
                )}
              </div>
            </aside>
          </div>
        </div>
      </section>

      {/* Ledger */}
      {metrics.length > 0 && (
        <section className="ps-section-sm" style={{ borderBottom: '1px solid var(--rule)' }}>
          <div className="ps-container">
            <div className="grid grid-cols-2 gap-x-8 gap-y-8 sm:grid-cols-4">
              {metrics.map((metric) => (
                <div key={metric.label}>
                  <p className="ps-figure">{metric.value}</p>
                  <p className="ps-figlabel">{metric.label}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* About */}
      <section className="ps-section" style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="ps-container grid gap-10 lg:grid-cols-[1fr_.9fr] lg:gap-16">
          <SectionHeading index="01" title="About the school" />
          <div>
            <p className="ps-body">
              {school.introduction ||
                'The school office has not published an introduction yet. Verified profile details appear here when they are added.'}
            </p>
            <dl className="mt-6">
              {[
                ['Principal', school.principalName],
                ['School code', school.schoolCode],
                ['Affiliation', school.affiliationCode],
                ['Address', school.address],
              ]
                .filter(([, value]) => value)
                .map(([label, value]) => (
                  <div key={label} className="flex flex-col gap-1 border-t py-3 sm:flex-row sm:justify-between sm:gap-6" style={{ borderColor: 'var(--rule)' }}>
                    <dt className="text-[13px]" style={{ color: 'var(--ink-muted)' }}>
                      {label}
                    </dt>
                    <dd className="text-[15px]" style={{ color: 'var(--ink)' }}>
                      {value}
                    </dd>
                  </div>
                ))}
            </dl>
            <Link to="/about" className="mt-6 inline-flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--pine)' }}>
              Read the school profile
              <ArrowRight size={15} strokeWidth={1.5} />
            </Link>
          </div>
        </div>
      </section>

      {/* Facilities */}
      <section className="ps-section" style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="ps-container">
          <SectionHeading
            index="02"
            title="Facilities"
            lede="Facilities published by the school office."
          />
          <div className="mt-8">
            {facilities.length > 0 ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {facilities.map((item, index) => (
                  <article key={item.id} className="ps-card p-5">
                    <div className="flex items-baseline gap-3">
                      <span className="text-xs tabular-nums" style={{ color: 'var(--brass-ink)' }}>
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <h3 className="text-lg font-medium" style={{ color: 'var(--ink)' }}>
                        {item.title}
                      </h3>
                    </div>
                    {item.body && (
                      <p className="mt-2 text-[15px] leading-7" style={{ color: 'var(--ink-soft)' }}>
                        {item.body}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState icon={MapPin} title="No facilities published yet">
                Facilities appear here when the school office publishes them.
              </EmptyState>
            )}
          </div>
          <Link to="/facilities" className="mt-6 inline-flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--pine)' }}>
            View all facilities
            <ArrowRight size={15} strokeWidth={1.5} />
          </Link>
        </div>
      </section>

      {/* Academics */}
      <section className="ps-section" style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="ps-container">
          <SectionHeading
            index="03"
            title="Classes"
            lede="The classes currently published by the school office."
          />
          <div className="mt-8">
            {classes.length > 0 ? (
              <div className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
                {classes.slice(0, 9).map((item) => (
                  <div key={item.id} className="flex items-center gap-3 border-t py-3" style={{ borderColor: 'var(--rule)' }}>
                    <GraduationCap size={18} strokeWidth={1.5} style={{ color: 'var(--ink-muted)' }} />
                    <span className="text-[15px]" style={{ color: 'var(--ink)' }}>
                      {item.name}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState icon={GraduationCap} title="No classes published yet">
                Class information appears here when the school office publishes it.
              </EmptyState>
            )}
          </div>
          <Link to="/academics" className="mt-6 inline-flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--pine)' }}>
            Explore academics
            <ArrowRight size={15} strokeWidth={1.5} />
          </Link>
        </div>
      </section>

      {/* Notices */}
      <section className="ps-section" style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="ps-container">
          <SectionHeading
            index="04"
            title="Notice board"
            lede="Latest announcements published by the school."
          />
          <div className="mt-8">
            {latestNotices.length > 0 ? (
              <div>
                {latestNotices.map((notice) => (
                  <NoticeRow key={notice.id} notice={notice} showNew />
                ))}
              </div>
            ) : (
              <EmptyState icon={CheckCircle2} title="No notices published yet">
                Announcements appear here when the school office publishes them.
              </EmptyState>
            )}
          </div>
          <Link to="/notices" className="mt-6 inline-flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--pine)' }}>
            View all notices
            <ArrowRight size={15} strokeWidth={1.5} />
          </Link>
        </div>
      </section>

      {/* Gallery — only when real published images exist */}
      {gallery.length > 0 && (
        <section className="ps-section" style={{ borderBottom: '1px solid var(--rule)' }}>
          <div className="ps-container">
            <SectionHeading index="05" title="Gallery" lede="Photographs published by the school office." />
            <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {gallery.map((item) => (
                <figure key={item.id} className="overflow-hidden rounded-md" style={{ border: '1px solid var(--rule)', aspectRatio: '4 / 3' }}>
                  <img src={item.imageUrl} alt={item.title || 'School photograph'} className="h-full w-full object-cover" />
                </figure>
              ))}
            </div>
            <Link to="/gallery" className="mt-6 inline-flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--pine)' }}>
              View the gallery
              <ArrowRight size={15} strokeWidth={1.5} />
            </Link>
          </div>
        </section>
      )}

      {/* Admission CTA */}
      <section className="ps-section ps-inverse" style={{ background: 'var(--pine)' }}>
        <div className="ps-container flex flex-col items-start gap-8 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl">
            <Folio>Admissions</Folio>
            <h2 className="ps-h2 mt-4" style={{ color: 'var(--on-pine)' }}>
              Admission enquiry
            </h2>
            <p className="mt-4 text-[15px] leading-7" style={{ color: 'rgba(255,255,255,.76)' }}>
              Send your details to the school office on the admissions page. Submitting
              an enquiry does not create a student account or confirm admission.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/admissions" className="ps-btn ps-btn-brass">
              Start an enquiry
              <ArrowRight size={16} strokeWidth={1.5} />
            </Link>
            <Link
              to="/contact"
              className="inline-flex items-center gap-2 self-center text-sm font-medium underline-offset-4 hover:underline"
              style={{ color: 'var(--on-pine)' }}
            >
              Contact the office
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
