import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight, Image as ImageIcon, X } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import { EmptyState, PageHero } from '../../components/public/PublicUI';
import { getApiBaseUrl } from '../../config';

const emptySite = { school: {}, classes: [], session: null };

export default function GalleryPage() {
  const [site, setSite] = useState(emptySite);
  const [gallery, setGallery] = useState([]);
  const [selectedIndex, setSelectedIndex] = useState(null);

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
        setGallery(
          (contentData.data || []).filter((item) => item.type === 'gallery' && item.published && item.imageUrl)
        );
      } catch (error) {
        console.error('Failed to fetch gallery page data:', error);
      }
    };

    fetchData();
  }, []);

  useEffect(() => {
    if (selectedIndex === null) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setSelectedIndex(null);
      if (event.key === 'ArrowRight') setSelectedIndex((index) => (index + 1) % gallery.length);
      if (event.key === 'ArrowLeft') {
        setSelectedIndex((index) => (index - 1 + gallery.length) % gallery.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedIndex, gallery.length]);

  const school = site.school || {};
  const selected = selectedIndex === null ? null : gallery[selectedIndex];

  return (
    <PublicLayout school={school} active="gallery">
      <PageHero
        index="04"
        eyebrow="Gallery"
        title="School photographs"
        lede="Photographs published by the school office."
      />

      <section className="ps-section" style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="ps-container">
          {gallery.length > 0 ? (
            <div className="school-gallery grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
              {gallery.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedIndex(index)}
                  className="group relative block overflow-hidden rounded-md"
                  style={{ border: '1px solid var(--rule)', aspectRatio: '4 / 3' }}
                  aria-label={`Open photograph: ${item.title || 'School photograph'}`}
                >
                  <img
                    src={item.imageUrl}
                    alt={item.title || 'School photograph'}
                    className="h-full w-full object-cover"
                    loading={index === 0 ? 'eager' : 'lazy'}
                  />
                  {item.title && (
                    <span className="absolute inset-x-0 bottom-0 bg-black/55 px-3 py-2 text-left text-xs text-white">
                      {item.title}
                    </span>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <EmptyState icon={ImageIcon} title="No photographs published yet">
              Photographs appear here when the school office publishes them.
            </EmptyState>
          )}
        </div>
      </section>

      <section className="ps-section">
        <div className="ps-container flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="ps-h2">Visit the school</h2>
            <p className="ps-body mt-2">Arrange a visit or begin an admission enquiry.</p>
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

      {selected && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4"
          style={{ background: 'rgba(10, 16, 13, 0.94)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Photograph preview"
          onClick={() => setSelectedIndex(null)}
        >
          <button
            type="button"
            onClick={() => setSelectedIndex(null)}
            className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-md"
            style={{ background: 'rgba(255,255,255,0.12)', color: '#fff' }}
            aria-label="Close photograph"
          >
            <X size={20} strokeWidth={1.5} />
          </button>

          {gallery.length > 1 && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                setSelectedIndex((index) => (index - 1 + gallery.length) % gallery.length);
              }}
              className="absolute left-3 grid h-10 w-10 place-items-center rounded-md sm:left-6"
              style={{ background: 'rgba(255,255,255,0.12)', color: '#fff' }}
              aria-label="Previous photograph"
            >
              <ChevronLeft size={22} strokeWidth={1.5} />
            </button>
          )}

          <figure
            className="max-h-[86vh] max-w-5xl"
            onClick={(event) => event.stopPropagation()}
          >
            <img
              src={selected.imageUrl}
              alt={selected.title || 'School photograph'}
              className="max-h-[74vh] w-auto max-w-full rounded-md object-contain"
            />
            {(selected.title || selected.body) && (
              <figcaption className="mt-3 text-center text-sm text-white/80">
                {selected.title}
                {selected.body ? ` — ${selected.body}` : ''}
              </figcaption>
            )}
          </figure>

          {gallery.length > 1 && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                setSelectedIndex((index) => (index + 1) % gallery.length);
              }}
              className="absolute right-3 grid h-10 w-10 place-items-center rounded-md sm:right-6"
              style={{ background: 'rgba(255,255,255,0.12)', color: '#fff' }}
              aria-label="Next photograph"
            >
              <ChevronRight size={22} strokeWidth={1.5} />
            </button>
          )}
        </div>
      )}
    </PublicLayout>
  );
}
