import React from 'react';
import { ArrowUpRight } from 'lucide-react';

export function AttendanceHeader({ eyebrow, title, description, actions }) {
  return <header className="att-header"><div><div className="att-eyebrow"><span />{eyebrow}</div><h1>{title}</h1><p>{description}</p></div><div className="att-header-actions">{actions}</div></header>;
}

export function AttendanceMetric({ label, value, detail, icon: Icon, tone = 'blue' }) {
  return <article className={`att-metric att-tone-${tone}`}><div className="att-metric-top"><span>{label}</span><span className="att-metric-icon">{Icon && <Icon size={19} strokeWidth={1.8} />}</span></div><strong>{value}</strong><div className="att-metric-detail"><ArrowUpRight size={13} /> {detail}</div></article>;
}

export function AttendanceSectionHeading({ eyebrow, title, description, action }) {
  return <div className="att-section-heading"><div>{eyebrow && <span className="att-section-eyebrow">{eyebrow}</span>}<h2>{title}</h2>{description && <p>{description}</p>}</div>{action}</div>;
}
