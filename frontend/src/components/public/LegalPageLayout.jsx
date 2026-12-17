import React, { useEffect, useState } from 'react';
import PublicLayout from './PublicLayout';
import { PageHero } from './PublicUI';
import { getApiBaseUrl } from '../../config';
import { LEGAL_LAST_UPDATED } from '../../config/legal';

const emptySite = { school: {}, classes: [], session: null };

export function Placeholder({ children }) {
  return (
    <span
      className="rounded px-1 py-0.5 text-[0.95em]"
      style={{ background: 'var(--paper-deep)', color: 'var(--brass-ink)' }}
    >
      {children}
    </span>
  );
}

export function LegalSection({ title, children }) {
  return (
    <section className="border-t pt-7" style={{ borderColor: 'var(--rule)' }}>
      <h2 className="text-xl font-medium sm:text-2xl" style={{ color: 'var(--ink)' }}>
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-[15px] leading-7" style={{ color: 'var(--ink-soft)' }}>
        {children}
      </div>
    </section>
  );
}

export function LegalList({ children }) {
  return <ul className="list-disc space-y-1.5 pl-5">{children}</ul>;
}

export function PlaceholderNotice() {
  return (
    <div
      className="rounded-lg border p-4 text-sm leading-6"
      style={{ borderColor: 'var(--rule)', background: 'var(--paper-raised)', color: 'var(--ink-soft)' }}
    >
      <strong style={{ color: 'var(--ink)' }}>Pre-launch note:</strong> details marked in
      square brackets are placeholders pending confirmation from the school. Replace them
      with verified information before publishing, and have the policy reviewed by a
      qualified legal professional.
    </div>
  );
}

export default function LegalPageLayout({ index, eyebrow, title, lede, children }) {
  const [site, setSite] = useState(emptySite);

  useEffect(() => {
    let cancelled = false;
    fetch(`${getApiBaseUrl()}/public`)
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!cancelled) setSite(payload?.data || emptySite);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const school = site.school || {};

  return (
    <PublicLayout school={school} active="legal">
      <PageHero index={index} eyebrow={eyebrow} title={title} lede={lede} />
      <div className="ps-container py-12 sm:py-16">
        <div className="max-w-3xl space-y-8">
          <p className="ps-small">Last updated: {LEGAL_LAST_UPDATED}</p>
          {children}
        </div>
      </div>
    </PublicLayout>
  );
}
