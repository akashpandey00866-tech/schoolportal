import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, GraduationCap } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import { EmptyState, PageHero, SectionHeading } from '../../components/public/PublicUI';
import { getApiBaseUrl } from '../../config';
import { getPublicLegalDetails } from '../../config/legal';

const emptySite = { school: {}, classes: [], session: null };

export default function AboutPage() {
  const [site, setSite] = useState(emptySite);
  const [content, setContent] = useState([]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [siteRes, contentRes] = await Promise.all([
          fetch(`${getApiBaseUrl()}/public`),
          fetch(`${getApiBaseUrl()}/public-content`),
        ]);

        const [siteData, contentData] = await Promise.all([
          siteRes.ok ? siteRes.json() : Promise.resolve({ data: emptySite }),
          contentRes.ok ? contentRes.json() : Promise.resolve({ data: [] }),
        ]);

        setSite(siteData.data || emptySite);
        setContent(contentData.data || []);
      } catch (error) {
        console.error('Failed to fetch about page data:', error);
      }
    };

    fetchData();
  }, []);

  const school = site.school || {};
  const name = school.schoolName || 'School';
  const classes = site.classes || [];
  const achievements = content.filter((item) => item.type === 'achievement' && item.published);
  const legal = getPublicLegalDetails(school);

  const fields = [
    ['Principal', school.principalName],
    ['School code', school.schoolCode],
    ['Affiliation', school.affiliationCode],
    ['Established', school.establishmentYear],
    ['Active session', site.session?.name],
    ['Address', school.address],
    ['Phone', school.phone],
    ['Email', school.email],
  ].filter(([, value]) => value);

  return (
    <PublicLayout school={school} active="about">
      <PageHero
        index="01"
        eyebrow="School profile"
        title={`About ${name}`}
        lede={school.tagline || 'The school profile published by the school office.'}
      />

      <section className="ps-section" style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="ps-container grid gap-10 lg:grid-cols-[.85fr_1.15fr] lg:gap-16">
          <SectionHeading index="Record" title="Verified profile" />
          <div>
            {fields.length > 0 ? (
              <dl>
                {fields.map(([label, value]) => (
                  <div
                    key={label}
                    className="flex flex-col gap-1 border-t py-3 sm:flex-row sm:justify-between sm:gap-8"
                    style={{ borderColor: 'var(--rule)' }}
                  >
                    <dt className="text-[13px]" style={{ color: 'var(--ink-muted)' }}>
                      {label}
                    </dt>
                    <dd className="text-[15px] sm:text-right" style={{ color: 'var(--ink)' }}>
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <EmptyState icon={Building2} title="Profile details not published yet">
                Verified school details appear here when the school office publishes them.
              </EmptyState>
            )}
          </div>
        </div>
      </section>

      <section className="ps-section" style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="ps-container grid gap-10 lg:grid-cols-[.85fr_1.15fr] lg:gap-16">
          <SectionHeading index="Introduction" title="About the school" />
          <div>
            {school.introduction ? (
              <p className="ps-body whitespace-pre-line">{school.introduction}</p>
            ) : (
              <EmptyState icon={Building2} title="No introduction published yet">
                The school office has not added an introduction to the profile.
              </EmptyState>
            )}
          </div>
        </div>
      </section>

      <section className="ps-section" style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="ps-container">
          <SectionHeading
            index="Classes"
            title="Classes"
            lede="The classes currently published by the school office."
          />
          <div className="mt-8">
            {classes.length > 0 ? (
              <div className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
                {classes.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-3 border-t py-3"
                    style={{ borderColor: 'var(--rule)' }}
                  >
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
        </div>
      </section>

      {achievements.length > 0 && (
        <section className="ps-section" style={{ borderBottom: '1px solid var(--rule)' }}>
          <div className="ps-container">
            <SectionHeading
              index="Highlights"
              title="Published highlights"
              lede="Recognition shared by the school office."
            />
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              {achievements.map((item) => (
                <article key={item.id} className="ps-card p-5">
                  <h3 className="text-lg font-medium" style={{ color: 'var(--ink)' }}>
                    {item.title}
                  </h3>
                  {item.body && (
                    <p className="mt-2 text-[15px] leading-7" style={{ color: 'var(--ink-soft)' }}>
                      {item.body}
                    </p>
                  )}
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="ps-section" style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="ps-container grid gap-10 lg:grid-cols-[.85fr_1.15fr] lg:gap-16">
          <SectionHeading index="Portal" title="About this portal" />
          <div className="space-y-4">
            <p className="ps-body">
              This website and school management portal are maintained by the School office
              for publishing school information, notices and admission enquiries, and for
              authorised school users to manage academic, attendance and fee records.
            </p>
            <dl>
              {[
                ['Legal entity', legal.legalEntityName],
                ['Registered address', legal.registeredAddress],
                ['Registration / affiliation', legal.registrationInfo],
                ['Support hours', legal.supportHours],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="flex flex-col gap-1 border-t py-3 sm:flex-row sm:justify-between sm:gap-8"
                  style={{ borderColor: 'var(--rule)' }}
                >
                  <dt className="text-[13px]" style={{ color: 'var(--ink-muted)' }}>
                    {label}
                  </dt>
                  <dd className="text-[15px] sm:max-w-[26rem] sm:text-right" style={{ color: 'var(--ink)' }}>
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="ps-body">
              Read our{' '}
              <Link to="/privacy-policy" className="underline underline-offset-2" style={{ color: 'var(--pine)' }}>
                Privacy Policy
              </Link>
              ,{' '}
              <Link to="/terms" className="underline underline-offset-2" style={{ color: 'var(--pine)' }}>
                Terms &amp; Conditions
              </Link>{' '}
              and{' '}
              <Link to="/refund-policy" className="underline underline-offset-2" style={{ color: 'var(--pine)' }}>
                Refund &amp; Cancellation Policy
              </Link>
              .
            </p>
          </div>
        </div>
      </section>

      <section className="ps-section">
        <div className="ps-container flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="ps-h2">Considering the school?</h2>
            <p className="ps-body mt-2">Start an admission enquiry or contact the school office.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/admissions" className="ps-btn ps-btn-primary">
              Apply for admission
              <ArrowRight size={16} strokeWidth={1.5} />
            </Link>
            <Link to="/contact" className="ps-btn ps-btn-ghost">
              Contact
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
