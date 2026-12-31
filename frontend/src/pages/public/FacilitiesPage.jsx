import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import Campus from '../../components/public/Campus';
import { PageHero } from '../../components/public/PublicUI';
import { useLandingData } from '../../hooks/useLandingData';

export default function FacilitiesPage() {
  const { site, items, pending, failedSources, retry } = useLandingData();
  const school = site.school || {};
  const facilities = items.filter(item => item.type === 'facility');
  const loading = pending.includes('/public') || pending.includes('/public-content');
  const failure = failedSources.some(path => path !== '/public/announcements');
  return (
    <PublicLayout school={school} active="facilities">
      <PageHero eyebrow="Campus life" title="Facilities" lede="Explore learning spaces and ask the school office about a visit."/>
      {loading && <p className="home-wrap py-5" role="status">Loading facilities...</p>}
      {failure && <div className="home-wrap home-alert" role="alert">Some details are unavailable.<button onClick={retry}>Try again</button></div>}
      {!loading && !failure && !facilities.length && <p className="home-wrap pt-6">No facilities published yet.</p>}
      <Campus items={facilities} full illustrations={!loading && !failure && !school.homeHidden?.includes('illustrations')}/>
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
