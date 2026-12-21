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
import { getApiBaseUrl } from '../config';

const emptySite = { school: {}, classes: [], session: null };

export default function LandingPage() {
  const [site, setSite] = useState(emptySite);
  const [announcements, setAnnouncements] = useState([]);
  const [facilities, setFacilities] = useState([]);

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
        setFacilities(items.filter((item) => item.type === 'facility' && item.published));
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
  ].filter(([, value]) => value);

  const aboutSummary =
    school.introduction ||
    'The school office has not published an introduction yet. Verified profile details appear here when they are added.';

  const classSummary =
    classes.length > 0
      ? `${classes.length} ${classes.length === 1 ? 'class' : 'classes'} published: ${classes
          .slice(0, 3)
          .map((item) => item.name)
          .join(', ')}${classes.length > 3 ? ', and more.' : '.'}`
      : 'Class information appears here when the school office publishes it.';

  const facilitySummary =
    facilities.length > 0
      ? `${facilities.length} ${facilities.length === 1 ? 'facility' : 'facilities'} listed: ${facilities
          .slice(0, 3)
          .map((item) => item.title)
          .join(', ')}${facilities.length > 3 ? ', and more.' : '.'}`
      : 'Facilities appear here when the school office publishes them.';

  const noticeSummary =
    latestNotices.length > 0
      ? `${latestNotices.length} recent ${latestNotices.length === 1 ? 'notice' : 'notices'} · Latest: ${latestNotices[0].title}`
      : 'Announcements appear here when the school office publishes them.';

  const contactSummary =
    [school.address, school.phone, school.email].filter(Boolean).join(' · ') ||
    'Contact details appear here when the school office publishes them.';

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
      {/* Hero */}
      <section style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="ps-container py-12 sm:py-16 lg:py-24">
          <div className="grid items-center gap-10 lg:grid-cols-[1.25fr_.75fr] lg:gap-16">
            <div className="ps-rise min-w-0">
              <Folio>School portal</Folio>
              <h1 className="ps-title mt-5 sm:mt-6">{school.tagline || name}</h1>
              <p className="ps-lede mt-5 sm:mt-6">
                School information, notices and admissions, with one secure sign-in.
              </p>
              <div className="mt-7 sm:mt-8">
                <Link
                  to="/login"
                  className="ps-btn ps-btn-primary min-h-[44px] w-full sm:w-auto"
                >
                  <LogIn size={17} strokeWidth={1.5} />
                  Login
                </Link>
              </div>
            </div>

            <aside className="ps-card min-w-0 p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <p className="ps-small">School record</p>
                <span className="ps-folio shrink-0" aria-hidden="true">
                  Folio 01
                </span>
              </div>
              <p className="mt-2 break-words text-lg font-medium" style={{ color: 'var(--ink)' }}>
                {name}
              </p>

              {metrics.length > 0 ? (
                <div className="mt-5 grid grid-cols-2 gap-x-5 gap-y-5">
                  {metrics.map((metric) => (
                    <div key={metric.label} className="min-w-0">
                      <p className="ps-figure break-words">{metric.value}</p>
                      <p className="ps-figlabel">{metric.label}</p>
                    </div>
                  ))}
                </div>
              ) : record.length > 0 ? (
                <dl className="mt-5 space-y-3">
                  {record.map(([label, value]) => (
                    <div key={label} className="flex items-baseline justify-between gap-4">
                      <dt className="shrink-0 text-[13px]" style={{ color: 'var(--ink-muted)' }}>
                        {label}
                      </dt>
                      <dd
                        className="min-w-0 break-words text-right text-[14px] font-medium"
                        style={{ color: 'var(--ink)' }}
                      >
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
            </aside>
          </div>
        </div>
      </section>

      {/* Key highlights */}
      <section className="ps-section">
        <div className="ps-container">
          <SectionHeading
            index="01"
            title="Key highlights"
            lede="A quick overview of the school and its published information."
          />
          <div className="mt-8 grid auto-rows-fr gap-4 md:grid-cols-2 lg:grid-cols-3 lg:gap-5 sm:mt-10">
            {highlights.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.key}
                  className="ps-card flex h-full min-w-0 flex-col p-5 sm:p-6"
                >
                  <span
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-lg"
                    style={{ background: 'var(--paper-deep)', color: 'var(--pine)' }}
                  >
                    <Icon size={19} strokeWidth={1.5} />
                  </span>
                  <h3
                    className="mt-4 break-words text-lg font-medium"
                    style={{ color: 'var(--ink)' }}
                  >
                    {item.title}
                  </h3>
                  <p
                    className="mt-2 line-clamp-3 break-words text-[15px] leading-7"
                    style={{ color: 'var(--ink-soft)' }}
                  >
                    {item.body}
                  </p>
                  <Link
                    to={item.to}
                    className="mt-auto inline-flex min-h-[44px] w-fit items-center gap-2 pt-3 text-sm font-medium"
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
    </PublicLayout>
  );
}
