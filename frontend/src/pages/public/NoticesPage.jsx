import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bell } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import { EmptyState, NoticeRow, PageHero } from '../../components/public/PublicUI';
import { getApiBaseUrl } from '../../config';

const emptySite = { school: {}, classes: [], session: null };
const FILTERS = [
  { key: 'all', label: 'All notices' },
  { key: 'recent', label: 'This week' },
  { key: 'month', label: 'This month' },
];

export default function NoticesPage() {
  const [site, setSite] = useState(emptySite);
  const [announcements, setAnnouncements] = useState([]);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [siteRes, announcementsRes] = await Promise.all([
          fetch(`${getApiBaseUrl()}/public`),
          fetch(`${getApiBaseUrl()}/public/announcements`),
        ]);

        const [siteData, announcementsData] = await Promise.all([
          siteRes.ok ? siteRes.json() : Promise.resolve({ data: emptySite }),
          announcementsRes.ok ? announcementsRes.json() : Promise.resolve({ data: [] }),
        ]);

        setSite(siteData.data || emptySite);
        setAnnouncements(announcementsData.data || []);
      } catch (error) {
        console.error('Failed to fetch notices page data:', error);
      }
    };

    fetchData();
  }, []);

  const school = site.school || {};

  const filtered = announcements.filter((item) => {
    if (filter === 'all') return true;
    const days = filter === 'recent' ? 7 : 30;
    return new Date(item.publishedAt) > new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  });

  return (
    <PublicLayout school={school} active="notices">
      <PageHero
        index="05"
        eyebrow="Notice board"
        title="Announcements"
        lede="Notices and circulars published by the school office."
      />

      <section className="ps-section" style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="ps-container">
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter notices">
            {FILTERS.map((option) => {
              const isActive = filter === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setFilter(option.key)}
                  className="rounded-md px-3 py-2 text-sm"
                  style={{
                    color: isActive ? 'var(--ink)' : 'var(--ink-muted)',
                    background: isActive ? 'var(--paper-deep)' : 'transparent',
                    border: `1px solid ${isActive ? 'var(--rule)' : 'transparent'}`,
                    transition: 'color 150ms, background-color 150ms',
                  }}
                  aria-pressed={isActive}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <div className="mt-8">
            {filtered.length > 0 ? (
              <div>
                {filtered.map((notice) => (
                  <NoticeRow key={notice.id} notice={notice} showNew />
                ))}
              </div>
            ) : (
              <EmptyState icon={Bell} title="No notices in this period">
                Published announcements will appear here. Try another filter.
              </EmptyState>
            )}
          </div>
        </div>
      </section>

      <section className="ps-section">
        <div className="ps-container flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="ps-h2">Questions about a notice?</h2>
            <p className="ps-body mt-2">Contact the school office for clarification.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/contact" className="ps-btn ps-btn-primary">
              Contact the school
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
