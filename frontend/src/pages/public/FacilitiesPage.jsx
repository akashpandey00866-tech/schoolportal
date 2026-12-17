import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2 } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import { EmptyState, PageHero } from '../../components/public/PublicUI';
import { getApiBaseUrl } from '../../config';

const emptySite = { school: {}, classes: [], session: null };

export default function FacilitiesPage() {
  const [site, setSite] = useState(emptySite);
  const [facilities, setFacilities] = useState([]);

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
        setFacilities(
          (contentData.data || []).filter((item) => item.type === 'facility' && item.published)
        );
      } catch (error) {
        console.error('Failed to fetch facilities page data:', error);
      }
    };

    fetchData();
  }, []);

  const school = site.school || {};

  return (
    <PublicLayout school={school} active="facilities">
      <PageHero
        index="03"
        eyebrow="Facilities"
        title="Facilities published by the school"
        lede="A record of the facilities the school office has published."
      />

      <section className="ps-section" style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="ps-container">
          {facilities.length > 0 ? (
            <div className="grid gap-5 md:grid-cols-2">
              {facilities.map((item, index) => (
                <article key={item.id} className="ps-card overflow-hidden">
                  {item.imageUrl && (
                    <img
                      src={item.imageUrl}
                      alt={item.title || 'School facility'}
                      className="h-56 w-full object-cover"
                      loading="lazy"
                    />
                  )}
                  <div className="p-5">
                    <span className="text-xs tabular-nums" style={{ color: 'var(--brass-ink)' }}>
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <h2 className="mt-2 text-xl font-medium" style={{ color: 'var(--ink)' }}>
                      {item.title}
                    </h2>
                    {item.body && (
                      <p className="mt-2 text-[15px] leading-7" style={{ color: 'var(--ink-soft)' }}>
                        {item.body}
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState icon={Building2} title="No facilities published yet">
              Facilities appear here when the school office publishes them.
            </EmptyState>
          )}
        </div>
      </section>

      <section className="ps-section">
        <div className="ps-container flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="ps-h2">See the school in pictures</h2>
            <p className="ps-body mt-2">Published photographs are collected in the gallery.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/gallery" className="ps-btn ps-btn-primary">
              View the gallery
              <ArrowRight size={16} strokeWidth={1.5} />
            </Link>
            <Link to="/admissions" className="ps-btn ps-btn-ghost">
              Apply for admission
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
