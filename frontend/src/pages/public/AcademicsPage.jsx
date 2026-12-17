import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, GraduationCap } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import { EmptyState, PageHero, SectionHeading } from '../../components/public/PublicUI';
import { getApiBaseUrl } from '../../config';

const emptySite = { school: {}, classes: [], session: null };

export default function AcademicsPage() {
  const [site, setSite] = useState(emptySite);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const siteRes = await fetch(`${getApiBaseUrl()}/public`);
        const siteData = siteRes.ok ? await siteRes.json() : { data: emptySite };
        setSite(siteData.data || emptySite);
      } catch (error) {
        console.error('Failed to fetch academics page data:', error);
      }
    };

    fetchData();
  }, []);

  const school = site.school || {};
  const name = school.schoolName || 'School';
  const classes = site.classes || [];

  return (
    <PublicLayout school={school} active="academics">
      <PageHero
        index="02"
        eyebrow="Academics"
        title="Classes published by the school"
        lede="The classes and academic information maintained by the school office."
      />

      <section className="ps-section" style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="ps-container">
          <SectionHeading
            index="Classes"
            title="Class list"
            lede="Every class currently published for this school."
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

      {school.affiliationCode && (
        <section className="ps-section-sm" style={{ borderBottom: '1px solid var(--rule)' }}>
          <div className="ps-container flex flex-wrap items-center gap-x-10 gap-y-4">
            <div>
              <p className="ps-small">Affiliation</p>
              <p className="mt-1 text-[15px] font-medium" style={{ color: 'var(--ink)' }}>
                {school.affiliationCode}
              </p>
            </div>
            <div>
              <p className="ps-small">Active session</p>
              <p className="mt-1 text-[15px] font-medium" style={{ color: 'var(--ink)' }}>
                {site.session?.name || 'Not published'}
              </p>
            </div>
          </div>
        </section>
      )}

      <section className="ps-section">
        <div className="ps-container flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="ps-h2">Questions about a class?</h2>
            <p className="ps-body mt-2">The school office can help with admissions and academic information.</p>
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
        <div className="ps-container mt-8">
          <p className="ps-small flex items-center gap-2">
            <BookOpen size={15} strokeWidth={1.5} />
            {name} publishes academic details through the school office.
          </p>
        </div>
      </section>
    </PublicLayout>
  );
}
