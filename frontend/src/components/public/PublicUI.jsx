import React from 'react';
import { FileText } from 'lucide-react';

export function Folio({ children }) {
  return <span className="ps-folio">{children}</span>;
}

export function PageHero({ index, eyebrow, title, lede, children }) {
  return (
    <section style={{ borderBottom: '1px solid var(--rule)' }}>
      <div className="ps-container py-14 sm:py-20 lg:py-24">
        <div className="max-w-3xl">
          {index && <Folio>{index}</Folio>}
          {eyebrow && <p className="ps-eyebrow mt-4">{eyebrow}</p>}
          <h1 className="ps-page-title mt-4">{title}</h1>
          {lede && <p className="ps-lede mt-5">{lede}</p>}
          {children && <div className="mt-8">{children}</div>}
        </div>
      </div>
    </section>
  );
}

export function SectionHeading({ index, title, lede, className = '' }) {
  return (
    <div className={className}>
      {index && <Folio>{index}</Folio>}
      <h2 className="ps-h2 mt-4">{title}</h2>
      {lede && <p className="ps-lede mt-3">{lede}</p>}
    </div>
  );
}

export function EmptyState({ icon: Icon = FileText, title, children }) {
  return (
    <div className="ps-card flex flex-col items-center px-6 py-14 text-center">
      <Icon size={28} strokeWidth={1.5} style={{ color: 'var(--ink-muted)' }} />
      <p className="mt-4 text-lg font-medium" style={{ color: 'var(--ink)' }}>
        {title}
      </p>
      {children && (
        <p className="mt-2 max-w-md text-sm leading-6" style={{ color: 'var(--ink-soft)' }}>
          {children}
        </p>
      )}
    </div>
  );
}

export function NoticeRow({ notice, showNew = false }) {
  const published = notice.publishedAt ? new Date(notice.publishedAt) : null;
  const isNew = published && published > new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  return (
    <article className="ps-row">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={{ color: 'var(--ink-muted)' }}>
        <time className="tabular-nums" dateTime={notice.publishedAt || undefined}>
          {published
            ? published.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
            : 'Date not published'}
        </time>
        {showNew && isNew && (
          <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--brass-ink)' }}>
            <span className="h-1 w-1 rounded-full" style={{ background: 'var(--brass)' }} />
            New
          </span>
        )}
      </div>
      <h3 className="mt-2 text-lg font-medium" style={{ color: 'var(--ink)' }}>
        {notice.title}
      </h3>
      {notice.summary && (
        <p className="mt-1.5 max-w-3xl text-[15px] leading-7" style={{ color: 'var(--ink-soft)' }}>
          {notice.summary}
        </p>
      )}
    </article>
  );
}
