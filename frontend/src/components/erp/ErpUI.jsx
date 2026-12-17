import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Inbox, Loader2 } from 'lucide-react';

export function FolioRule({ children }) {
  return <span className="erp-folio">{children}</span>;
}

export function PageHeader({ eyebrow, title, description, actions, folio }) {
  return (
    <header
      className="flex flex-col gap-4 pb-5 sm:flex-row sm:items-end sm:justify-between"
      style={{ borderBottom: '1px solid var(--e-rule)' }}
    >
      <div className="min-w-0">
        {folio && <FolioRule>{folio}</FolioRule>}
        {eyebrow && <p className={`erp-eyebrow ${folio ? 'mt-2' : ''}`}>{eyebrow}</p>}
        <h1 className="erp-title mt-1.5">{title}</h1>
        {description && <p className="erp-lede">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Card({ children, className = '', padded = false }) {
  return <section className={`erp-card ${padded ? 'erp-card-body' : ''} ${className}`}>{children}</section>;
}

export function CardHeader({ title, description, actions }) {
  return (
    <div className="erp-card-head">
      <div className="min-w-0">
        <h2 className="erp-section-title">{title}</h2>
        {description && (
          <p className="mt-1 text-[11.5px]" style={{ color: 'var(--e-ink-muted)' }}>
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, hint, icon: Icon, to, accent = 'pine' }) {
  const accents = {
    pine: 'var(--e-pine)',
    brass: 'var(--e-brass-ink)',
    positive: 'var(--e-positive)',
    negative: 'var(--e-negative)',
    warning: 'var(--e-warning)',
    muted: 'var(--e-ink-muted)',
  };
  const color = accents[accent] || accents.pine;

  const inner = (
    <>
      <div className="flex items-start justify-between gap-3">
        <span className="erp-stat-label">{label}</span>
        {Icon && <Icon className="h-4 w-4 shrink-0" strokeWidth={1.6} style={{ color }} aria-hidden="true" />}
      </div>
      <p className="erp-stat-value">{value}</p>
      {hint && (
        <p className="mt-1.5 text-[11px] leading-5" style={{ color: 'var(--e-ink-muted)' }}>
          {hint}
        </p>
      )}
      {to && (
        <span
          className="mt-3 inline-flex items-center gap-1 text-[11px] font-medium"
          style={{ color: 'var(--e-brass-ink)' }}
        >
          Open
          <ArrowRight className="h-3 w-3" />
        </span>
      )}
    </>
  );

  if (to) {
    return (
      <Link to={to} className="erp-stat-card">
        {inner}
      </Link>
    );
  }
  return <div className="erp-stat-card">{inner}</div>;
}

export function EmptyState({ icon: Icon = Inbox, title, children, action }) {
  return (
    <div className="erp-empty">
      <Icon className="h-6 w-6" strokeWidth={1.5} aria-hidden="true" />
      <p className="text-[13px] font-medium" style={{ color: 'var(--e-ink-soft)' }}>
        {title}
      </p>
      {children && (
        <p className="max-w-md text-[11.5px] leading-5" style={{ color: 'var(--e-ink-muted)' }}>
          {children}
        </p>
      )}
      {action}
    </div>
  );
}

export function InlineError({ children }) {
  return (
    <div className="erp-note erp-note-danger" role="alert">
      <span>{children}</span>
    </div>
  );
}

export function InlineNote({ tone = 'info', children }) {
  return <div className={`erp-note erp-note-${tone}`}>{children}</div>;
}

export function Spinner({ label = 'Loading' }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12" role="status">
      <Loader2 className="h-6 w-6 animate-spin" style={{ color: 'var(--e-pine)' }} />
      <span className="text-[11px]" style={{ color: 'var(--e-ink-muted)' }}>
        {label}
      </span>
    </div>
  );
}

export function Badge({ tone = 'neutral', children }) {
  const tones = {
    neutral: { color: 'var(--e-ink-soft)', background: 'var(--e-surface-2)', borderColor: 'var(--e-rule)' },
    positive: { color: 'var(--e-positive)', background: 'var(--e-positive-soft)', borderColor: 'transparent' },
    negative: { color: 'var(--e-negative)', background: 'var(--e-negative-soft)', borderColor: 'transparent' },
    warning: { color: 'var(--e-warning)', background: 'var(--e-warning-soft)', borderColor: 'transparent' },
    info: { color: 'var(--e-info)', background: 'var(--e-info-soft)', borderColor: 'transparent' },
    brass: { color: 'var(--e-brass-ink)', background: 'var(--e-brass-soft)', borderColor: 'transparent' },
  };
  return (
    <span className="erp-chip" style={tones[tone] || tones.neutral}>
      {children}
    </span>
  );
}

export function dataTone(percent, invert = false) {
  if (percent === null || percent === undefined) return 'neutral';
  const value = Number(percent);
  if (invert) return value > 0 ? 'negative' : 'positive';
  if (value >= 75) return 'positive';
  if (value >= 50) return 'warning';
  return 'negative';
}
